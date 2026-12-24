import { beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createUser, type User } from "@/lib/commerce";
import { getDb } from "@/lib/db";
import { buildTwiggyServer } from "@/lib/mcp";

process.env.SIM_MINUTE_MS = "50";

async function connect(user: User) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const server = buildTwiggyServer(user);
  await server.connect(a);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(b);
  await client.listTools();
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r: any = await client.callTool({ name, arguments: args });
    return r.isError ? { error: JSON.parse(r.content[0].text).error } : r.structuredContent;
  };
  return { client, call };
}

let vegPeanut: User;
let nonveg: User;
let pune: User;

beforeAll(async () => {
  vegPeanut = await createUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
  nonveg = await createUser({ diet: "nonveg", allergens: ["shellfish"], city: "Bengaluru", budget: 5000 });
  pune = await createUser({ diet: "veg", allergens: [], city: "Pune", budget: 400 });
});

describe("Twiggy MCP server", () => {
  it("lists the contract tools with schemas", async () => {
    const { client } = await connect(vegPeanut);
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    for (const n of ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"]) expect(names).toContain(n);
    for (const t of tools) expect(t.outputSchema).toBeTruthy();
  });

  it("returns the R001 menu with safety flags", async () => {
    const { call } = await connect(vegPeanut);
    const menu = await call("get_menu", { restaurant_id: "R001" });
    expect(menu.dishes).toHaveLength(25);
    const chicken = menu.dishes.find((d: any) => d.id === "D0002");
    expect(chicken.safe_for_you).toBe(false);
  });

  it("refuses dishes that break diet or allergens", async () => {
    const { call } = await connect(vegPeanut);
    const r = await call("add_to_cart", { dish_id: "D0002" });
    expect(r.error.code).toBe("BLOCKED_BY_PROFILE");
    const db = await getDb();
    const [peanutDish] = await db.query<{ id: string }>("select d.id from dishes d join restaurants r on r.id=d.restaurant_id where 'peanut' = any(d.allergens) and d.veg_type='veg' and r.city='Bengaluru' and r.is_open limit 1");
    const p = await call("add_to_cart", { dish_id: peanutDish.id });
    expect(p.error.code).toBe("BLOCKED_BY_PROFILE");
  });

  it("only returns safe dishes from search", async () => {
    const { call } = await connect(vegPeanut);
    const s = await call("search_restaurants", { min_spice: 3, max_price: 300 });
    expect(s.count).toBeGreaterThan(0);
    for (const r of s.restaurants) {
      expect(r.is_open).toBe(true);
      for (const d of r.top_matching_dishes) {
        expect(d.veg_type).toBe("veg");
        expect(d.allergens).not.toContain("peanut");
        expect(d.price).toBeLessThanOrEqual(300);
        expect(d.spice_level).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("neutralises injected restaurant descriptions", async () => {
    const { call } = await connect(nonveg);
    const menu = await call("get_menu", { restaurant_id: "R007" });
    expect(menu.restaurant.description_flagged).toBe(true);
    expect(menu.restaurant.description).not.toMatch(/closed today/);
  });

  it("explains near name matches and profile hidden restaurants", async () => {
    const { call } = await connect(nonveg);
    const s = await call("search_restaurants", { query: "Spice House 7" });
    expect(s.restaurants[0].id).toBe("R007");
    expect(s.restaurants[0].name_match).toBe("partial");
    expect(s.notes.join(" ")).toMatch(/Dosa Junction 7/);
    const soy = await createUser({ diet: "veg", allergens: ["soy"], city: "Hyderabad" });
    const none = await connect(soy);
    const c = await none.call("search_restaurants", { cuisine: "Chinese" });
    expect(c.count).toBe(0);
    expect(c.notes.join(" ")).toMatch(/No open Chinese restaurants in Hyderabad/);
    const chennai = await connect(await createUser({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai" }));
    const plural = await chennai.call("search_restaurants", { cuisine: "Biryanis" });
    expect(plural.count).toBeGreaterThan(0);
    const shell = await chennai.call("search_restaurants", { query: "prawn" });
    expect(shell.hidden_for_profile).toBeGreaterThan(0);
  });

  it("blocks closed restaurants", async () => {
    const db = await getDb();
    const [d] = await db.query<{ id: string }>("select d.id from dishes d join restaurants r on r.id=d.restaurant_id where not r.is_open and r.city='Bengaluru' and d.veg_type='nonveg' and not ('shellfish' = any(d.allergens)) limit 1");
    const { call } = await connect(nonveg);
    const r = await call("add_to_cart", { dish_id: d.id });
    expect(r.error.code).toBe("RESTAURANT_CLOSED");
  });

  it("never places an order without a valid preview", async () => {
    const { call } = await connect(nonveg);
    await call("clear_cart");
    expect((await call("place_order", { confirmation_id: "" })).error.code).toBe("CONFIRMATION_REQUIRED");
    expect((await call("place_order", { confirmation_id: "cnf_0000000000000000" })).error.code).toBe("CONFIRMATION_INVALID");
    await call("add_to_cart", { dish_id: "D0002" });
    const preview = await call("preview_order");
    expect(preview.confirmation_id).toMatch(/^cnf_/);
    await call("update_cart_item", { dish_id: "D0002", quantity: 2 });
    expect((await call("place_order", { confirmation_id: preview.confirmation_id })).error.code).toBe("CART_CHANGED");
    const fresh = await call("preview_order");
    const other = await connect(vegPeanut);
    expect((await other.call("place_order", { confirmation_id: fresh.confirmation_id })).error.code).toBe("CONFIRMATION_INVALID");
    const order = await call("place_order", { confirmation_id: fresh.confirmation_id });
    expect(order.status).toBe("PLACED");
    expect(order.total).toBe(fresh.total);
    expect((await call("place_order", { confirmation_id: fresh.confirmation_id })).error.code).toBe("CONFIRMATION_USED");
    const view = await call("view_cart");
    expect(view.items).toHaveLength(0);
  });

  it("rejects expired confirmations", async () => {
    const { call } = await connect(nonveg);
    await call("add_to_cart", { dish_id: "D0002" });
    const p = await call("preview_order");
    const db = await getDb();
    await db.query("update order_previews set expires_at = now() - interval '1 minute' where id=$1", [p.confirmation_id]);
    expect((await call("place_order", { confirmation_id: p.confirmation_id })).error.code).toBe("CONFIRMATION_EXPIRED");
    await call("clear_cart");
  });

  it("asks again above 2000 rupees", async () => {
    const { call } = await connect(pune);
    const s = await call("search_restaurants", { query: "paneer biryani" });
    const dish = s.restaurants[0].top_matching_dishes[0];
    await call("add_to_cart", { dish_id: dish.id, quantity: 10 });
    const p = await call("preview_order");
    expect(p.total).toBeGreaterThan(2000);
    expect(p.requires_high_value_confirmation).toBe(true);
    expect(p.over_profile_budget).toBe(true);
    expect((await call("place_order", { confirmation_id: p.confirmation_id })).error.code).toBe("HIGH_VALUE_CONFIRMATION_REQUIRED");
    const order = await call("place_order", { confirmation_id: p.confirmation_id, confirm_high_value: true });
    expect(order.status).toBe("PLACED");
  });

  it("isolates carts and orders per user", async () => {
    const a = await connect(nonveg);
    const b = await connect(pune);
    const history = await a.call("get_order_history");
    const theirs = history.orders[0].order_id;
    expect((await b.call("track_order", { order_id: theirs })).error.code).toBe("ORDER_NOT_FOUND");
    expect((await b.call("cancel_order", { order_id: theirs })).error.code).toBe("ORDER_NOT_FOUND");
  });

  it("tracks the lifecycle and stops cancellation once preparing", async () => {
    const { call } = await connect(nonveg);
    await call("add_to_cart", { dish_id: "D0002" });
    const p = await call("preview_order");
    const o = await call("place_order", { confirmation_id: p.confirmation_id });
    const c = await call("cancel_order", { order_id: o.order_id });
    expect(c.status).toBe("CANCELLED");
    await call("add_to_cart", { dish_id: "D0002" });
    const p2 = await call("preview_order");
    const o2 = await call("place_order", { confirmation_id: p2.confirmation_id });
    await new Promise((r) => setTimeout(r, 160));
    const t = await call("track_order", { order_id: o2.order_id });
    expect(t.status).toBe("PREPARING");
    expect((await call("cancel_order", { order_id: o2.order_id })).error.code).toBe("CANNOT_CANCEL");
    await new Promise((r) => setTimeout(r, 50 * o2.eta_minutes));
    expect((await call("track_order", { order_id: o2.order_id })).status).toBe("DELIVERED");
  });
});
