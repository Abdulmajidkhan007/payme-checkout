import { getDb } from "@/db/client";
import { getEnv } from "@/lib/env";
import { isAuthorized } from "@/lib/payme/auth";
import { PaymeError, PaymeErrorCode } from "@/lib/payme/errors";
import { handleRpc, type RpcResponse } from "@/lib/payme/handler";
import type { RequestId } from "@/lib/payme/protocol";

export const dynamic = "force-dynamic";

/** Payme requires HTTP 200 for every reply, including JSON-RPC errors. */
function reply(id: RequestId, outcome: { result: unknown } | { error: PaymeError }): Response {
  const body: RpcResponse =
    "error" in outcome
      ? { jsonrpc: "2.0", id, error: outcome.error.toJSON() }
      : { jsonrpc: "2.0", id, result: outcome.result };
  return Response.json(body, { status: 200 });
}

function extractId(body: unknown): RequestId {
  if (typeof body !== "object" || body === null || !("id" in body)) return null;
  return typeof body.id === "string" || typeof body.id === "number" ? body.id : null;
}

export async function POST(request: Request): Promise<Response> {
  const body: unknown = await request.json().catch(() => undefined);

  // Authenticate before anything else so unauthenticated callers learn nothing about the API.
  if (!isAuthorized(request.headers.get("authorization"), getEnv().PAYME_KEY)) {
    return reply(extractId(body), {
      error: new PaymeError(PaymeErrorCode.InvalidAuthorization),
    });
  }
  if (body === undefined) {
    return reply(null, { error: new PaymeError(PaymeErrorCode.ParseError) });
  }

  return Response.json(await handleRpc(getDb(), body, Date.now()), { status: 200 });
}
