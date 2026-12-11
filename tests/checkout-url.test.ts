import { describe, expect, it } from "vitest";
import { buildCheckoutUrl } from "@/lib/payme/checkout-url";

describe("buildCheckoutUrl", () => {
  it("encodes m, ac.order_id, a (tiyin) and c as base64 after the base URL", () => {
    const url = buildCheckoutUrl({
      checkoutBaseUrl: "https://test.paycom.uz/",
      merchantId: "merchant-1",
      orderId: 42,
      amountTiyin: 150_000,
      returnUrl: "http://localhost:3000/orders/42",
    });

    expect(url.startsWith("https://test.paycom.uz/")).toBe(true);
    const decoded = Buffer.from(url.slice("https://test.paycom.uz/".length), "base64").toString("utf8");
    expect(decoded).toBe("m=merchant-1;ac.order_id=42;a=150000;c=http://localhost:3000/orders/42");
  });
});
