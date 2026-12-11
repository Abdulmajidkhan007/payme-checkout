import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { orders, products, type Order } from "@/db/schema";
import { POST } from "@/app/api/payme/route";

export const PAYME_KEY = "test-merchant-key";

export function basicAuth(key: string = PAYME_KEY, user = "Paycom"): string {
  return `Basic ${Buffer.from(`${user}:${key}`).toString("base64")}`;
}

export interface RpcOk<T> {
  jsonrpc: "2.0";
  id: number | string | null;
  result: T;
}
export interface RpcFail {
  jsonrpc: "2.0";
  id: number | string | null;
  error: { code: number; message: { ru: string; uz: string; en: string }; data?: string };
}

/** Calls the real route handler, exactly as Payme would over HTTP. */
export async function rpc<T = unknown>(
  method: string,
  params: unknown,
  options: { authorization?: string | null; id?: number } = {},
): Promise<{ status: number; body: RpcOk<T> & RpcFail }> {
  const headers = new Headers({ "content-type": "application/json" });
  const authorization = options.authorization === undefined ? basicAuth() : options.authorization;
  if (authorization !== null) headers.set("authorization", authorization);

  const response = await POST(
    new Request("http://localhost/api/payme", {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: options.id ?? 1, method, params }),
    }),
  );
  return { status: response.status, body: (await response.json()) as RpcOk<T> & RpcFail };
}

export async function resetDatabase(): Promise<void> {
  const db = getDb();
  await db.execute(sql`TRUNCATE payme_transactions, order_items, orders, products RESTART IDENTITY CASCADE`);
  await db.insert(products).values({ id: "p1", name: "Test", description: "Test", priceTiyin: 1_000_000 });
}

export async function createOrderRow(amountTiyin = 1_000_000, fulfilled = false): Promise<Order> {
  const [order] = await getDb().insert(orders).values({ amountTiyin, fulfilled }).returning();
  if (!order) throw new Error("order not created");
  return order;
}

export const account = (order: Order) => ({ order_id: String(order.id) });
