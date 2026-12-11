import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { orders, paymeTransactions } from "@/db/schema";
import { account, createOrderRow, resetDatabase, rpc } from "./helpers";

const T0 = 1_700_000_000_000;

beforeEach(resetDatabase);

describe("parallel requests", () => {
  it("two CreateTransaction calls with the same id yield one row and identical results", async () => {
    const order = await createOrderRow();
    const params = { id: "tx-1", time: T0, amount: order.amountTiyin, account: account(order) };

    const [a, b] = await Promise.all([rpc("CreateTransaction", params), rpc("CreateTransaction", params)]);

    expect(a.body.error).toBeUndefined();
    expect(b.body.result).toEqual(a.body.result);
    expect(await getDb().select().from(paymeTransactions)).toHaveLength(1);
  });

  it("two CreateTransaction calls with different ids: exactly one wins (-31052 for the other)", async () => {
    const order = await createOrderRow();
    const make = (id: string) => ({ id, time: T0, amount: order.amountTiyin, account: account(order) });

    const results = await Promise.all([
      rpc("CreateTransaction", make("tx-a")),
      rpc("CreateTransaction", make("tx-b")),
    ]);

    const failures = results.filter((r) => r.body.error);
    expect(failures).toHaveLength(1);
    expect(failures[0]?.body.error.code).toBe(-31052);
    expect(await getDb().select().from(paymeTransactions)).toHaveLength(1);
  });

  it("many parallel PerformTransaction calls perform exactly once", async () => {
    const order = await createOrderRow();
    await rpc("CreateTransaction", { id: "tx-1", time: T0, amount: order.amountTiyin, account: account(order) });

    const results = await Promise.all(Array.from({ length: 8 }, () => rpc<{ perform_time: number }>("PerformTransaction", { id: "tx-1" })));

    expect(new Set(results.map((r) => r.body.result.perform_time)).size).toBe(1);
    const [row] = await getDb().select().from(paymeTransactions);
    expect(row?.state).toBe(2);
    const [stored] = await getDb().select().from(orders).where(eq(orders.id, order.id));
    expect(stored?.status).toBe("paid");
  });

  it("racing Perform and Cancel never leaves a paid order with a cancelled transaction", async () => {
    const order = await createOrderRow();
    await rpc("CreateTransaction", { id: "tx-1", time: T0, amount: order.amountTiyin, account: account(order) });

    await Promise.all([rpc("PerformTransaction", { id: "tx-1" }), rpc("CancelTransaction", { id: "tx-1", reason: 1 })]);

    const [row] = await getDb().select().from(paymeTransactions);
    const [stored] = await getDb().select().from(orders).where(eq(orders.id, order.id));
    const consistent =
      (row?.state === -1 && stored?.status === "pending") ||
      (row?.state === 2 && stored?.status === "paid") ||
      (row?.state === -2 && stored?.status === "cancelled");
    expect(consistent).toBe(true);
  });
});
