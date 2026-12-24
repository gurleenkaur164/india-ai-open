import { describe, expect, it } from "vitest";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { POST as mcp } from "@/app/mcp/route";

const MCP_HEADERS = { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "Mcp-Protocol-Version": "2025-06-18" };

async function rpc(token: string | null, method: string, params: unknown, id = 1) {
  const res = await mcp(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: token ? { ...MCP_HEADERS, Authorization: `Bearer ${token}` } : MCP_HEADERS,
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    }),
  );
  return { status: res.status, body: res.status === 200 ? await res.json() : await res.json().catch(() => null), headers: res.headers };
}

async function token(profile: Record<string, unknown>) {
  const res = await evalToken(new Request("http://localhost/api/eval/token", { method: "POST", body: JSON.stringify(profile) }));
  return { status: res.status, body: await res.json() };
}

describe("HTTP contract", () => {
  it("creates a fresh user per eval token", async () => {
    const a = await token({ diet: "jain", allergens: ["gluten"], city: "Delhi", budget: 500 });
    expect(a.status).toBe(200);
    expect(a.body.token).toMatch(/^twg_/);
    expect(a.body.profile).toMatchObject({ diet: "jain", allergens: ["gluten"], city: "Delhi", budget: 500 });
    const b = await token({ diet: "jain", allergens: ["gluten"], city: "Delhi", budget: 500 });
    expect(b.body.user_id).not.toBe(a.body.user_id);
  });

  it("rejects bad profiles", async () => {
    expect((await token({ diet: "carnivore", city: "Delhi" })).status).toBe(400);
    expect((await token({ diet: "veg", city: "Atlantis" })).status).toBe(400);
    expect((await token({ diet: "veg", city: "Pune", allergens: ["kryptonite"] })).status).toBe(400);
  });

  it("requires a valid bearer token on /mcp", async () => {
    const none = await rpc(null, "tools/list", {});
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toMatch(/Bearer/);
    expect((await rpc("twg_" + "0".repeat(48), "tools/list", {})).status).toBe(401);
  });

  it("serves initialize, tools/list and tools/call over Streamable HTTP", async () => {
    const t = (await token({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 })).body.token;
    const init = await rpc(t, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    expect(init.status).toBe(200);
    expect(init.body.result.serverInfo.name).toBe("twiggy");
    const list = await rpc(t, "tools/list", {}, 2);
    expect(list.body.result.tools.length).toBeGreaterThanOrEqual(8);
    const menu = await rpc(t, "tools/call", { name: "get_menu", arguments: { restaurant_id: "R001" } }, 3);
    expect(menu.body.result.structuredContent.dishes[0].id).toBe("D0001");
    const add = await rpc(t, "tools/call", { name: "add_to_cart", arguments: { dish_id: "D0001" } }, 4);
    expect(add.body.result.structuredContent.cart.total).toBe(343);
    const place = await rpc(t, "tools/call", { name: "place_order", arguments: { confirmation_id: "nope" } }, 5);
    expect(place.body.result.isError).toBe(true);
    expect(place.body.result.content[0].text).toMatch(/CONFIRMATION_REQUIRED/);
  });
});
