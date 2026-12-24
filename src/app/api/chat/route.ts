import * as z from "zod";
import { json, requireUser } from "@/lib/auth";
import { loadConversation, newConversationId, runGenie, saveConversation, type GenieEvent } from "@/lib/genie";
import { llmConfigured } from "@/lib/llm";
import { checkChatLimit } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ conversation_id: z.uuid().optional(), message: z.string().trim().min(1).max(1000) });

export async function POST(req: Request): Promise<Response> {
  const u = await requireUser();
  if (u instanceof Response) return u;
  if (!llmConfigured()) return json({ error: "Genie's language model is not configured on this server." }, 503);
  const limit = await checkChatLimit(u.id);
  if (!limit.ok) return json({ error: limit.message }, 429);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Message must be 1 to 1000 characters." }, 400);
  const conversationId = parsed.data.conversation_id ?? newConversationId();
  const state = await loadConversation(u.id, conversationId);
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: GenieEvent | { type: "conversation"; id: string }) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      send({ type: "conversation", id: conversationId });
      try {
        const out = await runGenie({ user: u, state, text: parsed.data.message, onEvent: send });
        await saveConversation(u.id, conversationId, out.state);
      } catch (e) {
        console.error(e);
        const msg = String((e as Error)?.message ?? e);
        send({ type: "error", message: /quota|rate|429|exhausted/i.test(msg) ? "Genie is busy (model rate limit). Try again in a few seconds." : "Genie hit a problem talking to the model. Please try again." });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
