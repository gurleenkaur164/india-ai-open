import bcrypt from "bcryptjs";
import { CommerceError, createUser, profileView } from "@/lib/commerce";
import { json, startSession } from "@/lib/auth";
import { SignupBody } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: Request): Promise<Response> {
  const parsed = SignupBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid details" }, 400);
  const { password, ...profile } = parsed.data;
  try {
    const user = await createUser({ ...profile, password_hash: await bcrypt.hash(password, 10) });
    await startSession(user.id);
    return json({ user: profileView(user) });
  } catch (e) {
    if (e instanceof CommerceError) return json({ error: e.message }, 400);
    throw e;
  }
}
