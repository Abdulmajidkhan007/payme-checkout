import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { orders, paymeTransactions } from "@/db/schema";
import { handleRpc } from "@/lib/payme/handler";
import { account, basicAuth, createOrderRow, resetDatabase, rpc } from "./helpers";

const T0 = 1_700_000_000_000;

beforeEach(resetDatabase);

async function orderStatus(id: number): Promise<string | undefined> {
  const [row] = await getDb().select().from(orders).where(eq(orders.id, id));
  return row?.status;
}

describe("authentication", () => {
  it("rejects a missing Authorization header with -32504 (HTTP 200)", async () => {
    const res = await rpc("CheckTransaction", { id: "x" }, { authorization: null });
    expect(res.status).toBe(200);
    expect(res.body.error.code).toBe(-32504);
    expect(res.body.id).toBe(1);
  });

  it.each([
    ["wrong key", basicAuth("wrong-key")],
    ["wrong login", basicAuth("test-merchant-key", "Admin")],
    ["longer key", basicAuth("test-merchant-key-and-more")],
    ["not basic", "Bearer test-merchant-key"],
  ])("rejects %s", async (_name, authorization) => {
    const res = await rpc("CheckTransaction", { id: "x" }, { authorization });
    expect(res.body.error.code).toBe(-32504);
  });

  it("does not touch the database for unauthenticated calls", async () => {
    const order = await createOrderRow();
    await rpc("CreateTransaction", { id: "tx", time: T0, amount: order.amountTiyin, account: account(order) }, { authorization: basicAuth("nope") });
    expect(await getDb().select().from(paymeTransactions)).toHaveLength(0);
  });
});

describe("protocol errors", () => {
  it("returns -32601 for an unknown method", async () => {
    expect((await rpc("Nope", {})).body.error.code).toBe(-32601);
  });

  it("returns -32602 for malformed params", async () => {
    expect((await rpc("CheckTransaction", { id: 42 })).body.error.code).toBe(-32602);
  });
});

describe("CheckPerformTransaction", () => {
  it("allows a pending order with the right amount", async () => {
    const order = await createOrderRow(5_000_000);
    const res = await rpc("CheckPerformTransaction", { amount: 5_000_000, account: account(order) });
    expect(res.body.result).toEqual({ allow: true });
  });

  it("returns -31001 for a wrong amount", async () => {
    const order = await createOrderRow(5_000_000);
    const res = await rpc("CheckPerformTransaction", { amount: 4_999_999, account: account(order) });
    expect(res.body.error.code).toBe(-31001);
  });

  it("returns -31050 for an unknown or malformed order id", async () => {
    expect((await rpc("CheckPerformTransaction", { amount: 100, account: { order_id: "999" } })).body.error.code).toBe(-31050);
    expect((await rpc("CheckPerformTransaction", { amount: 100, account: { order_id: "abc" } })).body.error.code).toBe(-31050);
  });

  it("returns -31051 for an order that is already paid", async () => {
    const order = await createOrderRow();
    await getDb().update(orders).set({ status: "paid" }).where(eq(orders.id, order.id));
    const res = await rpc("CheckPerformTransaction", { amount: order.amountTiyin, account: account(order) });
    expect(res.body.error.code).toBe(-31051);
  });
});

describe("CreateTransaction", () => {
  it("creates a transaction in state 1", async () => {
    const order = await createOrderRow();
    const res = await rpc<{ create_time: number; transaction: string; state: number }>("CreateTransaction", {
      id: "tx-1", time: T0, amount: order.amountTiyin, account: account(order),
    });
    expect(res.body.result.state).toBe(1);
    expect(res.body.result.transaction).toBe("tx-1");
    expect(res.body.result.create_time).toBeGreaterThan(0);
  });

  it("is idempotent: a retry returns the identical result and keeps one row", async () => {
    const order = await createOrderRow();
    const params = { id: "tx-1", time: T0, amount: order.amountTiyin, account: account(order) };
    const first = await rpc("CreateTransaction", params);
    const second = await rpc("CreateTransaction", params);
    expect(second.body.result).toEqual(first.body.result);
    expect(await getDb().select().from(paymeTransactions)).toHaveLength(1);
  });

  it("returns -31001 for a wrong amount and creates nothing", async () => {
    const order = await createOrderRow(5_000_000);
    const res = await rpc("CreateTransaction", { id: "tx-1", time: T0, amount: 1, account: account(order) });
    expect(res.body.error.code).toBe(-31001);
    expect(await getDb().select().from(paymeTransactions)).toHaveLength(0);
  });

  it("returns -31050 for an unknown order", async () => {
    const res = await rpc("CreateTransaction", { id: "tx-1", time: T0, amount: 100, account: { order_id: "404" } });
    expect(res.body.error.code).toBe(-31050);
  });

  it("allows only one active transaction per order (-31052)", async () => {
    const order = await createOrderRow();
    await rpc("CreateTransaction", { id: "tx-1", time: T0, amount: order.amountTiyin, account: account(order) });
    const other = await rpc("CreateTransaction", { id: "tx-2", time: T0, amount: order.amountTiyin, account: account(order) });
    expect(other.body.error.code).toBe(-31052);
  });

  it("allows a new transaction after the previous one was cancelled", async () => {
    const order = await createOrderRow();
    await rpc("CreateTransaction", { id: "tx-1", time: T0, amount: order.amountTiyin, account: account(order) });
    await rpc("CancelTransaction", { id: "tx-1", reason: 1 });
    const again = await rpc<{ state: number }>("CreateTransaction", { id: "tx-2", time: T0, amount: order.amountTiyin, account: account(order) });
    expect(again.body.result.state).toBe(1);
  });

  it("cancels an expired transaction (12h) and answers -31008", async () => {
    const order = await createOrderRow();
    const db = getDb();
    const params = { id: "tx-1", time: T0, amount: order.amountTiyin, account: account(order) };
    await handleRpc(db, { id: 1, method: "CreateTransaction", params }, T0);

    const late = await handleRpc(db, { id: 2, method: "CreateTransaction", params }, T0 + 12 * 3600_000 + 1);
    expect("error" in late && late.error.code).toBe(-31008);

    const [row] = await db.select().from(paymeTransactions);
    expect(row?.state).toBe(-1);
    expect(row?.reason).toBe(4);
  });
});

describe("PerformTransaction", () => {
  async function created() {
    const order = await createOrderRow();
    await rpc("CreateTransaction", { id: "tx-1", time: T0, amount: order.amountTiyin, account: account(order) });
    return order;
  }

  it("performs the payment and marks the order paid", async () => {
    const order = await created();
    const res = await rpc<{ state: number; perform_time: number }>("PerformTransaction", { id: "tx-1" });
    expect(res.body.result.state).toBe(2);
    expect(res.body.result.perform_time).toBeGreaterThan(0);
    expect(await orderStatus(order.id)).toBe("paid");
  });

  it("is idempotent: a retry returns the same perform_time", async () => {
    await created();
    const first = await rpc("PerformTransaction", { id: "tx-1" });
    const second = await rpc("PerformTransaction", { id: "tx-1" });
    expect(second.body.result).toEqual(first.body.result);
  });

  it("returns -31003 for an unknown transaction", async () => {
    expect((await rpc("PerformTransaction", { id: "nope" })).body.error.code).toBe(-31003);
  });

  it("returns -31008 for a cancelled transaction", async () => {
    await created();
    await rpc("CancelTransaction", { id: "tx-1", reason: 1 });
    expect((await rpc("PerformTransaction", { id: "tx-1" })).body.error.code).toBe(-31008);
  });

  it("refuses to perform an expired transaction and cancels it with reason 4", async () => {
    const order = await created();
    const db = getDb();
    await db.update(paymeTransactions).set({ createTime: Date.now() - 13 * 3600_000 });
    const res = await rpc("PerformTransaction", { id: "tx-1" });
    expect(res.body.error.code).toBe(-31008);
    const [row] = await db.select().from(paymeTransactions);
    expect(row).toMatchObject({ state: -1, reason: 4 });
    expect(await orderStatus(order.id)).toBe("pending");
  });
});

describe("CancelTransaction", () => {
  it("cancels a created transaction (state -1) and keeps the order payable", async () => {
    const order = await createOrderRow();
    await rpc("CreateTransaction", { id: "tx-1", time: T0, amount: order.amountTiyin, account: account(order) });
    const res = await rpc<{ state: number; cancel_time: number }>("CancelTransaction", { id: "tx-1", reason: 3 });
    expect(res.body.result.state).toBe(-1);
    expect(await orderStatus(order.id)).toBe("pending");
  });

  it("refunds a performed transaction (state -2) and cancels the order", async () => {
    const order = await createOrderRow();
    await rpc("CreateTransaction", { id: "tx-1", time: T0, amount: order.amountTiyin, account: account(order) });
    await rpc("PerformTransaction", { id: "tx-1" });
    const res = await rpc<{ state: number }>("CancelTransaction", { id: "tx-1", reason: 5 });
    expect(res.body.result.state).toBe(-2);
    expect(await orderStatus(order.id)).toBe("cancelled");
  });

  it("is idempotent: a retry returns the same cancel_time and does not rewrite the row", async () => {
    const order = await createOrderRow();
    await rpc("CreateTransaction", { id: "tx-1", time: T0, amount: order.amountTiyin, account: account(order) });
    await rpc("PerformTransaction", { id: "tx-1" });
    const first = await rpc("CancelTransaction", { id: "tx-1", reason: 5 });
    const second = await rpc("CancelTransaction", { id: "tx-1", reason: 2 });
    expect(second.body.result).toEqual(first.body.result);
    const [row] = await getDb().select().from(paymeTransactions);
    expect(row?.reason).toBe(5);
  });

  it("returns -31007 when the order is already fulfilled", async () => {
    const order = await createOrderRow(1_000_000, true);
    await rpc("CreateTransaction", { id: "tx-1", time: T0, amount: order.amountTiyin, account: account(order) });
    await rpc("PerformTransaction", { id: "tx-1" });
    expect((await rpc("CancelTransaction", { id: "tx-1", reason: 5 })).body.error.code).toBe(-31007);
    expect(await orderStatus(order.id)).toBe("paid");
  });

  it("returns -31003 for an unknown transaction", async () => {
    expect((await rpc("CancelTransaction", { id: "nope", reason: 1 })).body.error.code).toBe(-31003);
  });
});

describe("CheckTransaction", () => {
  it("reports the lifecycle of a transaction", async () => {
    const order = await createOrderRow();
    await rpc("CreateTransaction", { id: "tx-1", time: T0, amount: order.amountTiyin, account: account(order) });

    const created = await rpc<Record<string, number | string | null>>("CheckTransaction", { id: "tx-1" });
    expect(created.body.result).toMatchObject({ transaction: "tx-1", state: 1, perform_time: 0, cancel_time: 0, reason: null });

    await rpc("PerformTransaction", { id: "tx-1" });
    const performed = await rpc<{ state: number; perform_time: number }>("CheckTransaction", { id: "tx-1" });
    expect(performed.body.result.state).toBe(2);
    expect(performed.body.result.perform_time).toBeGreaterThan(0);
  });

  it("returns -31003 for an unknown transaction", async () => {
    expect((await rpc("CheckTransaction", { id: "nope" })).body.error.code).toBe(-31003);
  });
});

describe("GetStatement", () => {
  it("lists transactions by Payme time within [from, to]", async () => {
    const a = await createOrderRow(100);
    const b = await createOrderRow(200);
    const c = await createOrderRow(300);
    await rpc("CreateTransaction", { id: "tx-a", time: T0, amount: 100, account: account(a) });
    await rpc("CreateTransaction", { id: "tx-b", time: T0 + 1000, amount: 200, account: account(b) });
    await rpc("CreateTransaction", { id: "tx-c", time: T0 + 99_000, amount: 300, account: account(c) });

    const res = await rpc<{ transactions: { id: string; amount: number; account: { order_id: string } }[] }>(
      "GetStatement", { from: T0, to: T0 + 5000 },
    );
    expect(res.body.result.transactions.map((t) => t.id)).toEqual(["tx-a", "tx-b"]);
    expect(res.body.result.transactions[1]).toMatchObject({ amount: 200, account: { order_id: String(b.id) } });
  });
});
