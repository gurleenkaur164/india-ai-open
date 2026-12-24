import { CommerceError, trackOrder } from "@/lib/commerce";
import { requireUser } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request): Promise<Response> {
  const u = await requireUser();
  if (u instanceof Response) return u;
  const id = new URL(req.url).searchParams.get("id") ?? undefined;
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stream = new ReadableStream({
    async start(controller) {
      const started = Date.now();
      let last = "";
      const tick = async () => {
        try {
          const o = await trackOrder(u, id);
          const key = `${o.status}:${o.minutes_remaining}`;
          if (key !== last) {
            last = key;
            controller.enqueue(encoder.encode(`event: status\ndata: ${JSON.stringify(o)}\n\n`));
          }
          if (o.status === "DELIVERED" || o.status === "CANCELLED") {
            controller.enqueue(encoder.encode(`event: end\ndata: {}\n\n`));
            return controller.close();
          }
        } catch (e) {
          controller.enqueue(encoder.encode(`event: failure\ndata: ${JSON.stringify({ message: e instanceof CommerceError ? e.message : "Tracking failed" })}\n\n`));
          return controller.close();
        }
        if (Date.now() - started > 50_000) return controller.close();
        timer = setTimeout(tick, 2500);
      };
      controller.enqueue(encoder.encode("retry: 1500\n\n"));
      await tick();
    },
    cancel() {
      if (timer) clearTimeout(timer);
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" } });
}
