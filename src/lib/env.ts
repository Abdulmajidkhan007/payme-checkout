import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  PAYME_MERCHANT_ID: z.string().min(1),
  PAYME_KEY: z.string().min(1),
  PAYME_CHECKOUT_URL: z.url().default("https://checkout.paycom.uz"),
  APP_URL: z.url().default("http://localhost:3000"),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/** Parsed lazily so `next build` does not require runtime secrets. */
export function getEnv(): Env {
  cached ??= envSchema.parse(process.env);
  return cached;
}
