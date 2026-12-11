import { AddToCartButton } from "@/components/add-to-cart-button";
import { getDb } from "@/db/client";
import { formatTiyin } from "@/lib/money";
import { listProducts } from "@/lib/orders";

export const dynamic = "force-dynamic";

export default async function CatalogPage() {
  const products = await listProducts(getDb());

  return (
    <section>
      <h1 className="mb-6 text-2xl font-semibold">Catalog</h1>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {products.map((product) => (
          <li
            key={product.id}
            className="flex flex-col justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div>
              <h2 className="font-medium">{product.name}</h2>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{product.description}</p>
            </div>
            <div className="space-y-3">
              <p className="font-semibold">{formatTiyin(product.priceTiyin)}</p>
              <AddToCartButton productId={product.id} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
