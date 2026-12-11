import { and, asc, between, eq, inArray } from "drizzle-orm";
import type { Db, Tx } from "@/db/client";
import { orders, paymeTransactions, type Order, type PaymeTransaction } from "@/db/schema";
import { PaymeError, PaymeErrorCode } from "./errors";
import {
  CANCEL_REASON_TIMEOUT,
  TRANSACTION_TIMEOUT_MS,
  TransactionState,
  type CancelResult,
  type CheckTransactionResult,
  type PerformResult,
  type StatementTransaction,
  type TransactionResult,
} from "./protocol";

/**
 * Outcome of a unit of work inside a DB transaction.
 * Failures are returned (not thrown) so side effects such as a timeout cancellation still commit.
 */
type Outcome<T> = { ok: true; value: T } | { ok: false; error: PaymeError };

const ok = <T>(value: T): Outcome<T> => ({ ok: true, value });
const fail = (code: PaymeErrorCode, data?: string): Outcome<never> => ({
  ok: false,
  error: new PaymeError(code, data),
});

function unwrap<T>(outcome: Outcome<T>): T {
  if (!outcome.ok) throw outcome.error;
  return outcome.value;
}

function parseOrderId(raw: string | number): number | null {
  const text = String(raw);
  if (!/^\d{1,9}$/.test(text)) return null;
  return Number(text);
}

async function lockOrder(tx: Tx, orderId: number): Promise<Order | undefined> {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
  return order;
}

async function findTransaction(
  tx: Tx,
  paymeId: string,
  lock: boolean,
): Promise<PaymeTransaction | undefined> {
  const query = tx.select().from(paymeTransactions).where(eq(paymeTransactions.paymeId, paymeId));
  const [row] = await (lock ? query.for("update") : query);
  return row;
}

function validateOrder(order: Order | undefined, amountTiyin: number): Outcome<Order> {
  if (!order) return fail(PaymeErrorCode.OrderNotFound, "order_id");
  if (order.status !== "pending") return fail(PaymeErrorCode.OrderNotPayable, "order_id");
  if (order.amountTiyin !== amountTiyin) return fail(PaymeErrorCode.InvalidAmount, "amount");
  return ok(order);
}

const isExpired = (row: PaymeTransaction, now: number): boolean =>
  now - row.createTime > TRANSACTION_TIMEOUT_MS;

async function expire(tx: Tx, row: PaymeTransaction, now: number): Promise<void> {
  await tx
    .update(paymeTransactions)
    .set({
      state: TransactionState.CancelledBeforePerform,
      cancelTime: now,
      reason: CANCEL_REASON_TIMEOUT,
    })
    .where(eq(paymeTransactions.id, row.id));
}

const toCreateResult = (row: PaymeTransaction): TransactionResult => ({
  create_time: row.createTime,
  transaction: row.paymeId,
  state: row.state,
});

const toCheckResult = (row: PaymeTransaction): CheckTransactionResult => ({
  ...toCreateResult(row),
  perform_time: row.performTime ?? 0,
  cancel_time: row.cancelTime ?? 0,
  reason: row.reason,
});

/** Locks the order that owns `paymeId` and returns the locked transaction row. */
async function lockTransaction(
  tx: Tx,
  paymeId: string,
): Promise<Outcome<{ row: PaymeTransaction; order: Order }>> {
  const preview = await findTransaction(tx, paymeId, false);
  if (!preview) return fail(PaymeErrorCode.TransactionNotFound);

  const order = await lockOrder(tx, preview.orderId);
  // Re-read under the order lock: another request may have changed it in the meantime.
  const row = await findTransaction(tx, paymeId, true);
  if (!order || !row) return fail(PaymeErrorCode.TransactionNotFound);
  return ok({ row, order });
}

export async function checkPerformTransaction(
  db: Db,
  params: { amount: number; account: { order_id: string | number } },
): Promise<{ allow: true }> {
  const orderId = parseOrderId(params.account.order_id);
  const outcome = await db.transaction(async (tx) => {
    const order = orderId === null ? undefined : await lockOrder(tx, orderId);
    return validateOrder(order, params.amount);
  });
  unwrap(outcome);
  return { allow: true };
}

export async function createTransaction(
  db: Db,
  params: { id: string; time: number; amount: number; account: { order_id: string | number } },
  now: number,
): Promise<TransactionResult> {
  const outcome = await db.transaction(async (tx): Promise<Outcome<TransactionResult>> => {
    const preview = await findTransaction(tx, params.id, false);
    const orderId = preview?.orderId ?? parseOrderId(params.account.order_id);
    const order = orderId === null ? undefined : await lockOrder(tx, orderId);
    if (!order) return fail(PaymeErrorCode.OrderNotFound, "order_id");

    // The order lock serialises concurrent calls: look the transaction up again after it.
    const existing = await findTransaction(tx, params.id, true);
    if (existing) {
      if (existing.state !== TransactionState.Created) return fail(PaymeErrorCode.CannotPerform);
      if (isExpired(existing, now)) {
        await expire(tx, existing, now);
        return fail(PaymeErrorCode.CannotPerform);
      }
      return ok(toCreateResult(existing));
    }

    const valid = validateOrder(order, params.amount);
    if (!valid.ok) return valid;

    const [active] = await tx
      .select({ id: paymeTransactions.id })
      .from(paymeTransactions)
      .where(
        and(
          eq(paymeTransactions.orderId, order.id),
          inArray(paymeTransactions.state, [TransactionState.Created, TransactionState.Performed]),
        ),
      );
    if (active) return fail(PaymeErrorCode.OrderBusy, "order_id");

    const [created] = await tx
      .insert(paymeTransactions)
      .values({
        paymeId: params.id,
        orderId: order.id,
        amountTiyin: params.amount,
        state: TransactionState.Created,
        paymeTime: params.time,
        createTime: now,
      })
      .returning();
    if (!created) throw new Error("Transaction insert returned no row");
    return ok(toCreateResult(created));
  });
  return unwrap(outcome);
}

export async function performTransaction(
  db: Db,
  params: { id: string },
  now: number,
): Promise<PerformResult> {
  const outcome = await db.transaction(async (tx): Promise<Outcome<PerformResult>> => {
    const locked = await lockTransaction(tx, params.id);
    if (!locked.ok) return locked;
    const { row, order } = locked.value;

    if (row.state === TransactionState.Performed) {
      return ok({ transaction: row.paymeId, perform_time: row.performTime ?? 0, state: row.state });
    }
    if (row.state !== TransactionState.Created) return fail(PaymeErrorCode.CannotPerform);
    if (isExpired(row, now)) {
      await expire(tx, row, now);
      return fail(PaymeErrorCode.CannotPerform);
    }

    await tx
      .update(paymeTransactions)
      .set({ state: TransactionState.Performed, performTime: now })
      .where(eq(paymeTransactions.id, row.id));
    await tx.update(orders).set({ status: "paid" }).where(eq(orders.id, order.id));
    return ok({
      transaction: row.paymeId,
      perform_time: now,
      state: TransactionState.Performed,
    });
  });
  return unwrap(outcome);
}

export async function cancelTransaction(
  db: Db,
  params: { id: string; reason: number },
  now: number,
): Promise<CancelResult> {
  const outcome = await db.transaction(async (tx): Promise<Outcome<CancelResult>> => {
    const locked = await lockTransaction(tx, params.id);
    if (!locked.ok) return locked;
    const { row, order } = locked.value;

    if (
      row.state === TransactionState.CancelledBeforePerform ||
      row.state === TransactionState.CancelledAfterPerform
    ) {
      return ok({ transaction: row.paymeId, cancel_time: row.cancelTime ?? 0, state: row.state });
    }

    if (row.state === TransactionState.Created) {
      await tx
        .update(paymeTransactions)
        .set({
          state: TransactionState.CancelledBeforePerform,
          cancelTime: now,
          reason: params.reason,
        })
        .where(eq(paymeTransactions.id, row.id));
      return ok({
        transaction: row.paymeId,
        cancel_time: now,
        state: TransactionState.CancelledBeforePerform,
      });
    }

    // Performed: refund, unless the goods were already handed over.
    if (order.fulfilled) return fail(PaymeErrorCode.CannotCancel);
    await tx
      .update(paymeTransactions)
      .set({
        state: TransactionState.CancelledAfterPerform,
        cancelTime: now,
        reason: params.reason,
      })
      .where(eq(paymeTransactions.id, row.id));
    await tx.update(orders).set({ status: "cancelled" }).where(eq(orders.id, order.id));
    return ok({
      transaction: row.paymeId,
      cancel_time: now,
      state: TransactionState.CancelledAfterPerform,
    });
  });
  return unwrap(outcome);
}

export async function checkTransaction(
  db: Db,
  params: { id: string },
): Promise<CheckTransactionResult> {
  const [row] = await db
    .select()
    .from(paymeTransactions)
    .where(eq(paymeTransactions.paymeId, params.id));
  if (!row) throw new PaymeError(PaymeErrorCode.TransactionNotFound);
  return toCheckResult(row);
}

export async function getStatement(
  db: Db,
  params: { from: number; to: number },
): Promise<{ transactions: StatementTransaction[] }> {
  const rows = await db
    .select()
    .from(paymeTransactions)
    .where(between(paymeTransactions.paymeTime, params.from, params.to))
    .orderBy(asc(paymeTransactions.paymeTime), asc(paymeTransactions.createTime));

  return {
    transactions: rows.map((row) => ({
      id: row.paymeId,
      time: row.paymeTime,
      amount: row.amountTiyin,
      account: { order_id: String(row.orderId) },
      ...toCheckResult(row),
    })),
  };
}
