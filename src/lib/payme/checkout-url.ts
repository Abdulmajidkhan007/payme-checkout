export interface CheckoutUrlInput {
  checkoutBaseUrl: string;
  merchantId: string;
  orderId: number;
  amountTiyin: number;
  returnUrl: string;
}

/**
 * Builds a Payme checkout link: `<base>/<base64("m=...;ac.order_id=...;a=...;c=...")>`.
 * `a` is in tiyin, as required by Payme.
 */
export function buildCheckoutUrl(input: CheckoutUrlInput): string {
  const payload = [
    `m=${input.merchantId}`,
    `ac.order_id=${input.orderId}`,
    `a=${input.amountTiyin}`,
    `c=${input.returnUrl}`,
  ].join(";");

  const base = input.checkoutBaseUrl.replace(/\/+$/, "");
  return `${base}/${Buffer.from(payload, "utf8").toString("base64")}`;
}
