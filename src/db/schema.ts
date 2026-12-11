import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const orderStatus = pgEnum("order_status", ["pending", "paid", "cancelled"]);

export const products = pgTable("products", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  /** Price in tiyin (1 UZS = 100 tiyin). */
  priceTiyin: bigint("price_tiyin", { mode: "number" }).notNull(),
});

export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  status: orderStatus("status").notNull().default("pending"),
  /** Total in tiyin, calculated on the server from product prices. */
  amountTiyin: bigint("amount_tiyin", { mode: "number" }).notNull(),
  /** A fulfilled order can no longer be refunded (Payme error -31007). */
  fulfilled: boolean("fulfilled").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const orderItems = pgTable("order_items", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  productId: text("product_id")
    .notNull()
    .references(() => products.id),
  quantity: integer("quantity").notNull(),
  unitPriceTiyin: bigint("unit_price_tiyin", { mode: "number" }).notNull(),
});

export const paymeTransactions = pgTable(
  "payme_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Payme's transaction id; the idempotency key for every JSON-RPC retry. */
    paymeId: text("payme_id").notNull().unique(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id),
    amountTiyin: bigint("amount_tiyin", { mode: "number" }).notNull(),
    /** 1 created, 2 performed, -1 cancelled before perform, -2 cancelled after perform. */
    state: smallint("state").notNull(),
    /** Payme-side creation time (ms since epoch), echoed back in GetStatement. */
    paymeTime: bigint("payme_time", { mode: "number" }).notNull(),
    createTime: bigint("create_time", { mode: "number" }).notNull(),
    performTime: bigint("perform_time", { mode: "number" }),
    cancelTime: bigint("cancel_time", { mode: "number" }),
    reason: smallint("reason"),
  },
  (t) => [
    index("payme_transactions_order_idx").on(t.orderId),
    // At most one live (created or performed) transaction per order.
    uniqueIndex("payme_transactions_one_active_per_order")
      .on(t.orderId)
      .where(sql`${t.state} in (1, 2)`),
  ],
);

export type Product = typeof products.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type PaymeTransaction = typeof paymeTransactions.$inferSelect;
