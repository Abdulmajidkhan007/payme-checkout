import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/db/client";
import { createOrder, getOrderDetails, UnknownProductError } from "@/lib/orders";
import { resetDatabase } from "./helpers";

beforeEach(resetDatabase);

describe("createOrder", () => {
  it("computes the total in tiyin from database prices and merges duplicate lines", async () => {
    const db = getDb();
    const order = await createOrder(db, {
      items: [
        { productId: "p1", quantity: 2 },
        { productId: "p1", quantity: 1 },
      ],
    });
    expect(order.amountTiyin).toBe(3_000_000);
    expect(order.status).toBe("pending");
    expect((await getOrderDetails(db, order.id))?.items).toHaveLength(1);
  });

  it("rejects unknown products", async () => {
    await expect(createOrder(getDb(), { items: [{ productId: "ghost", quantity: 1 }] })).rejects.toBeInstanceOf(
      UnknownProductError,
    );
  });
});
