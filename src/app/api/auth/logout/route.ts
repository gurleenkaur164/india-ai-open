import { endSession, json } from "@/lib/auth";

export async function POST(): Promise<Response> {
  await endSession();
  return json({ ok: true });
}
