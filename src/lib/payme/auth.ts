import { timingSafeEqual } from "node:crypto";

/**
 * Payme authenticates with HTTP Basic `Paycom:<KEY>`.
 * Both buffers are zero-padded to the same length so `timingSafeEqual` never throws and the
 * comparison time does not depend on the supplied header length.
 */
export function isAuthorized(header: string | null, merchantKey: string): boolean {
  if (header === null || !header.startsWith("Basic ")) return false;

  const decoded = Buffer.from(header.slice("Basic ".length), "base64").toString("utf8");
  const expected = Buffer.from(`Paycom:${merchantKey}`);
  const received = Buffer.from(decoded);

  const length = Math.max(expected.length, received.length);
  const a = Buffer.alloc(length);
  const b = Buffer.alloc(length);
  expected.copy(a);
  received.copy(b);

  return timingSafeEqual(a, b) && expected.length === received.length;
}
