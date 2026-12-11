import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { orderItems, orders, products, type Order, type OrderItem, type Product } from "@/db/schema";

export const createOrderInput = z.object({
  items: z
    .array(z.object({ productId: z.string().min(1), quantity: z.number().int().min(1).max(99) }))
    .min(1)
    .max(20),
});

export type CreateOrderInput = z.infer<typeof createOrderInput>;

export class UnknownProductError extends Error {
  constructor(readonly productId: string) {
    super(`Unknown product: ${productId}`);
    this.name = "UnknownProductError";
  }
}

/** Creates an order; prices come from the database, never from the client. */
export async function createOrder(db: Db, input: CreateOrderInput): Promise<Order> {
  // Merge duplicate lines so one product appears once per order.
  const quantities = new Map<string, number>();
  for (const { productId, quantity } of input.items) {
    quantities.set(productId, (quantities.get(productId) ?? 0) + quantity);
  }

  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(products)
      .where(inArray(products.id, [...quantities.keys()]));
    const byId = new Map(rows.map((row) => [row.id, row]));

    let amountTiyin = 0;
    const lines: Omit<OrderItem, "id" | "orderId">[] = [];
    for (const [productId, quantity] of quantities) {
      const product = byId.get(productId);
      if (!product) throw new UnknownProductError(productId);
      amountTiyin += product.priceTiyin * quantity;
      lines.push({ productId, quantity, unitPriceTiyin: product.priceTiyin });
    }

    const [order] = await tx.insert(orders).values({ amountTiyin }).returning();
    if (!order) throw new Error("Order insert returned no row");
    await tx.insert(orderItems).values(lines.map((line) => ({ ...line, orderId: order.id })));
    return order;
  });
}

export interface OrderDetails {
  order: Order;
  items: { product: Product; quantity: number; unitPriceTiyin: number }[];
}

export async function getOrderDetails(db: Db, orderId: number): Promise<OrderDetails | null> {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!order) return null;

  const rows = await db
    .select({ item: orderItems, product: products })
    .from(orderItems)
    .innerJoin(products, eq(orderItems.productId, products.id))
    .where(eq(orderItems.orderId, orderId));

  return {
    order,
    items: rows.map(({ item, product }) => ({
      product,
      quantity: item.quantity,
      unitPriceTiyin: item.unitPriceTiyin,
    })),
  };
}

export async function listProducts(db: Db): Promise<Product[]> {
  return db.select().from(products).orderBy(products.priceTiyin);
}
