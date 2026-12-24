import { getDb } from "@/lib/db";
import { llmConfigured, modelChoice } from "@/lib/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const db = await getDb();
  const [r] = await db.query<{ restaurants: number; dishes: number }>("select (select count(*) from restaurants)::int as restaurants, (select count(*) from dishes)::int as dishes");
  const m = modelChoice();
  return Response.json({ ok: true, catalogue: r, llm: llmConfigured() ? `${m.provider}:${m.modelId}` : "not configured" });
}
