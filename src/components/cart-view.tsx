"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Product } from "@/db/schema";
import { cart, useCart } from "@/lib/cart-store";
import { formatTiyin } from "@/lib/money";

export function CartView({ products }: { products: readonly Product[] }) {
  const router = useRouter();
  const lines = useCart();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const byId = new Map(products.map((product) => [product.id, product]));
  const rows = lines.flatMap((line) => {
    const product = byId.get(line.productId);
    return product ? [{ product, quantity: line.quantity }] : [];
  });
  const total = rows.reduce((sum, row) => sum + row.product.priceTiyin * row.quantity, 0);

  async function placeOrder(): Promise<void> {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: rows.map((r) => ({ productId: r.product.id, quantity: r.quantity })) }),
      });
      if (!response.ok) throw new Error("Could not create the order");
      const data = (await response.json()) as { orderId: number };
      cart.clear();
      router.push(`/orders/${data.orderId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unexpected error");
      setPending(false);
    }
  }

  if (rows.length === 0) {
    return <p className="text-zinc-600 dark:text-zinc-400">Your cart is empty.</p>;
  }

  return (
    <div className="space-y-6">
      <ul className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
        {rows.map(({ product, quantity }) => (
          <li key={product.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-medium">{product.name}</p>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">{formatTiyin(product.priceTiyin)}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={`Decrease ${product.name}`}
                onClick={() => cart.setQuantity(product.id, quantity - 1)}
                className="size-8 rounded-lg border border-zinc-300 dark:border-zinc-700"
              >
                −
              </button>
              <span className="w-6 text-center tabular-nums">{quantity}</span>
              <button
                type="button"
                aria-label={`Increase ${product.name}`}
                onClick={() => cart.setQuantity(product.id, quantity + 1)}
                className="size-8 rounded-lg border border-zinc-300 dark:border-zinc-700"
              >
                +
              </button>
            </div>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-lg font-semibold">Total: {formatTiyin(total)}</p>
        <button
          type="button"
          disabled={pending}
          onClick={placeOrder}
          className="rounded-lg bg-emerald-600 px-5 py-2.5 font-medium text-white hover:bg-emerald-500 disabled:opacity-60"
        >
          {pending ? "Creating order…" : "Place order"}
        </button>
      </div>
      {error ? <p role="alert" className="text-red-600 dark:text-red-400">{error}</p> : null}
    </div>
  );
}
