import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/auto-refresh";
import { getDb } from "@/db/client";
import type { Order } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { formatTiyin } from "@/lib/money";
import { getOrderDetails } from "@/lib/orders";
import { buildCheckoutUrl } from "@/lib/payme/checkout-url";

export const dynamic = "force-dynamic";

const statusStyles: Record<Order["status"], { label: string; className: string }> = {
  pending: { label: "Pending payment", className: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
  paid: { label: "Paid", className: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" },
  cancelled: { label: "Cancelled", className: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200" },
};

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();

  const details = await getOrderDetails(getDb(), Number(id));
  if (!details) notFound();

  const { order, items } = details;
  const status = statusStyles[order.status];
  const env = getEnv();
  const payUrl =
    order.status === "pending"
      ? buildCheckoutUrl({
          checkoutBaseUrl: env.PAYME_CHECKOUT_URL,
          merchantId: env.PAYME_MERCHANT_ID,
          orderId: order.id,
          amountTiyin: order.amountTiyin,
          returnUrl: `${env.APP_URL}/orders/${order.id}`,
        })
      : null;

  return (
    <section className="space-y-6">
      {order.status === "pending" ? <AutoRefresh intervalMs={5000} /> : null}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">Order #{order.id}</h1>
        <span className={`rounded-full px-3 py-1 text-sm font-medium ${status.className}`}>{status.label}</span>
      </div>

      <ul className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
        {items.map(({ product, quantity, unitPriceTiyin }) => (
          <li key={product.id} className="flex justify-between gap-3 p-4">
            <span>
              {product.name} × {quantity}
            </span>
            <span className="tabular-nums">{formatTiyin(unitPriceTiyin * quantity)}</span>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-lg font-semibold">Total: {formatTiyin(order.amountTiyin)}</p>
        {payUrl ? (
          <a
            href={payUrl}
            className="rounded-lg bg-sky-600 px-5 py-2.5 font-medium text-white hover:bg-sky-500"
          >
            Pay with Payme
          </a>
        ) : null}
      </div>
    </section>
  );
}
