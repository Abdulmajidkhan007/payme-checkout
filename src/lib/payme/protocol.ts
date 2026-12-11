import { z } from "zod";

/** A transaction is cancelled by timeout 12 hours after creation. */
export const TRANSACTION_TIMEOUT_MS = 12 * 60 * 60 * 1000;

export const TransactionState = {
  Created: 1,
  Performed: 2,
  CancelledBeforePerform: -1,
  CancelledAfterPerform: -2,
} as const;

export type TransactionState = (typeof TransactionState)[keyof typeof TransactionState];

/** Cancel reason sent by Payme (and used by us) when a transaction times out. */
export const CANCEL_REASON_TIMEOUT = 4;

const account = z.object({ order_id: z.union([z.string(), z.number()]) });
const amount = z.number().int().positive();

export const checkPerformParams = z.object({ amount, account });
export const createParams = z.object({
  id: z.string().min(1),
  time: z.number().int().nonnegative(),
  amount,
  account,
});
export const idParams = z.object({ id: z.string().min(1) });
export const cancelParams = z.object({ id: z.string().min(1), reason: z.number().int() });
export const statementParams = z.object({
  from: z.number().int().nonnegative(),
  to: z.number().int().nonnegative(),
});

export const requestEnvelope = z.object({
  id: z.union([z.string(), z.number(), z.null()]).default(null),
  method: z.string(),
  params: z.unknown().optional(),
});

export type RequestId = string | number | null;

export interface TransactionResult {
  create_time: number;
  transaction: string;
  state: number;
}

export interface PerformResult {
  transaction: string;
  perform_time: number;
  state: number;
}

export interface CancelResult {
  transaction: string;
  cancel_time: number;
  state: number;
}

export interface CheckTransactionResult extends TransactionResult {
  perform_time: number;
  cancel_time: number;
  reason: number | null;
}

export interface StatementTransaction extends CheckTransactionResult {
  id: string;
  time: number;
  amount: number;
  account: { order_id: string };
}
