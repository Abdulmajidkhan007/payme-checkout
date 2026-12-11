"use client";

import { cart } from "@/lib/cart-store";

export function AddToCartButton({ productId }: { productId: string }) {
  return (
    <button
      type="button"
      onClick={() => cart.add(productId)}
      className="w-full rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500 active:bg-emerald-700"
    >
      Add to cart
    </button>
  );
}
