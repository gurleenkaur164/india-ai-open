import bcrypt from "bcryptjs";
import { getUserWithPassword, profileView } from "@/lib/commerce";
import { json, startSession } from "@/lib/auth";
import { LoginBody } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(req: Request): Promise<Response> {
  const parsed = LoginBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Enter your email and password." }, 400);
  const user = await getUserWithPassword(parsed.data.email);
  const ok = user?.password_hash ? await bcrypt.compare(parsed.data.password, user.password_hash) : false;
  if (!user || !ok) return json({ error: "Wrong email or password." }, 401);
  await startSession(user.id);
  return json({ user: profileView(user) });
}
