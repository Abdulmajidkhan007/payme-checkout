import { CartView } from "@/components/cart-view";
import { getDb } from "@/db/client";
import { listProducts } from "@/lib/orders";

export const dynamic = "force-dynamic";

export default async function CartPage() {
  const products = await listProducts(getDb());
  return (
    <section>
      <h1 className="mb-6 text-2xl font-semibold">Cart</h1>
      <CartView products={products} />
    </section>
  );
}
