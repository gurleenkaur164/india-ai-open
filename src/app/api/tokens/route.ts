import { issueToken, listTokens, revokeTokens } from "@/lib/commerce";
import { json, requireUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const u = await requireUser();
  if (u instanceof Response) return u;
  return json({ tokens: await listTokens(u.id) });
}

export async function POST(): Promise<Response> {
  const u = await requireUser();
  if (u instanceof Response) return u;
  return json({ token: await issueToken(u.id, "personal") });
}

export async function DELETE(): Promise<Response> {
  const u = await requireUser();
  if (u instanceof Response) return u;
  await revokeTokens(u.id);
  return json({ ok: true });
}
