import { CommerceError, profileView, updateProfile } from "@/lib/commerce";
import { json, requireUser } from "@/lib/auth";
import { ProfileBody } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const u = await requireUser();
  if (u instanceof Response) return u;
  return json({ user: { ...profileView(u), email: u.email } });
}

export async function PUT(req: Request): Promise<Response> {
  const u = await requireUser();
  if (u instanceof Response) return u;
  const parsed = ProfileBody.partial().safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid profile" }, 400);
  try {
    const next = await updateProfile(u.id, parsed.data);
    return json({ user: profileView(next) });
  } catch (e) {
    if (e instanceof CommerceError) return json({ error: e.message }, 400);
    throw e;
  }
}
