import { CommerceError, createUser, profileView } from "@/lib/commerce";
import { json, startSession } from "@/lib/auth";
import { ProfileBody } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: Request): Promise<Response> {
  const parsed = ProfileBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid profile" }, 400);
  try {
    const user = await createUser({ ...parsed.data, name: parsed.data.name || "Guest", email: `guest+${crypto.randomUUID()}@twiggy.local` });
    await startSession(user.id);
    return json({ user: profileView(user) });
  } catch (e) {
    if (e instanceof CommerceError) return json({ error: e.message }, 400);
    throw e;
  }
}
