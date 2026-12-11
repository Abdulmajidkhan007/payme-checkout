import { getDb } from "@/db/client";
import { createOrder, createOrderInput, UnknownProductError } from "@/lib/orders";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const parsed = createOrderInput.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) {
    return Response.json({ error: "Invalid order payload" }, { status: 400 });
  }

  try {
    const order = await createOrder(getDb(), parsed.data);
    return Response.json({ orderId: order.id }, { status: 201 });
  } catch (error) {
    if (error instanceof UnknownProductError) {
      return Response.json({ error: error.message }, { status: 422 });
    }
    throw error;
  }
}
