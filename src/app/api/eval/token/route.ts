import * as z from "zod";
import { CommerceError, createUser, issueToken } from "@/lib/commerce";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()).max(10).default([]),
  city: z.string().min(2),
  budget: z.number().int().positive().max(100000).default(500),
  address: z.string().max(200).optional(),
});

export async function POST(req: Request): Promise<Response> {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid profile", issues: parsed.error.issues }, { status: 400 });
  try {
    const user = await createUser({ ...parsed.data, is_eval: true, name: "Eval user" });
    const token = await issueToken(user.id, "eval");
    return Response.json({ token, user_id: user.id, profile: { diet: user.diet, allergens: user.allergens, city: user.city, budget: user.budget } });
  } catch (e) {
    if (e instanceof CommerceError) return Response.json({ error: e.message, code: e.code }, { status: 400 });
    throw e;
  }
}
