import { orderHistory, viewCart } from "@/lib/commerce";
import { json, requireUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const u = await requireUser();
  if (u instanceof Response) return u;
  const [cart, history] = await Promise.all([viewCart(u), orderHistory(u, 3)]);
  return json({ cart, orders: history.orders });
}
