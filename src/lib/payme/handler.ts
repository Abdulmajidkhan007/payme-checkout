import type { ZodType } from "zod";
import type { Db } from "@/db/client";
import { PaymeError, PaymeErrorCode } from "./errors";
import {
  cancelParams,
  checkPerformParams,
  createParams,
  idParams,
  requestEnvelope,
  statementParams,
  type RequestId,
} from "./protocol";
import {
  cancelTransaction,
  checkPerformTransaction,
  checkTransaction,
  createTransaction,
  getStatement,
  performTransaction,
} from "./service";

export type RpcResponse =
  | { jsonrpc: "2.0"; id: RequestId; result: unknown }
  | { jsonrpc: "2.0"; id: RequestId; error: ReturnType<PaymeError["toJSON"]> };

const rpcError = (id: RequestId, error: PaymeError): RpcResponse => ({
  jsonrpc: "2.0",
  id,
  error: error.toJSON(),
});

function parseParams<T>(schema: ZodType<T>, params: unknown): T {
  const parsed = schema.safeParse(params);
  if (!parsed.success) throw new PaymeError(PaymeErrorCode.InvalidParams);
  return parsed.data;
}

async function dispatch(db: Db, method: string, params: unknown, now: number): Promise<unknown> {
  switch (method) {
    case "CheckPerformTransaction":
      return checkPerformTransaction(db, parseParams(checkPerformParams, params));
    case "CreateTransaction":
      return createTransaction(db, parseParams(createParams, params), now);
    case "PerformTransaction":
      return performTransaction(db, parseParams(idParams, params), now);
    case "CancelTransaction":
      return cancelTransaction(db, parseParams(cancelParams, params), now);
    case "CheckTransaction":
      return checkTransaction(db, parseParams(idParams, params));
    case "GetStatement":
      return getStatement(db, parseParams(statementParams, params));
    default:
      throw new PaymeError(PaymeErrorCode.MethodNotFound, method);
  }
}

/** Executes one already-authenticated JSON-RPC request body and returns the response object. */
export async function handleRpc(db: Db, body: unknown, now: number): Promise<RpcResponse> {
  const envelope = requestEnvelope.safeParse(body);
  if (!envelope.success) return rpcError(null, new PaymeError(PaymeErrorCode.InvalidRequest));

  const { id, method, params } = envelope.data;
  try {
    return { jsonrpc: "2.0", id, result: await dispatch(db, method, params, now) };
  } catch (error) {
    if (error instanceof PaymeError) return rpcError(id, error);
    console.error("Unhandled Payme method error", error);
    return rpcError(id, new PaymeError(PaymeErrorCode.InternalError));
  }
}
