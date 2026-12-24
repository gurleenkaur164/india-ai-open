import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { userFromToken } from "@/lib/commerce";
import { buildTwiggyServer } from "@/lib/mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate",
};

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

function unauthorized(message: string): Response {
  return withCors(
    Response.json(
      { jsonrpc: "2.0", error: { code: -32001, message }, id: null },
      { status: 401, headers: { "WWW-Authenticate": `Bearer realm="twiggy", error="invalid_token", error_description="${message}"` } },
    ),
  );
}

async function handle(req: Request): Promise<Response> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return unauthorized("Missing bearer token. Get one from POST /api/eval/token or your Twiggy profile page.");
  const user = await userFromToken(token);
  if (!user) return unauthorized("Invalid or revoked token.");
  const server = buildTwiggyServer(user);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return withCors(await transport.handleRequest(req));
  } finally {
    void server.close();
  }
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS });
}
