import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getDb, type Queryable } from "./db";
import {
  CITY_CENTERS,
  HIGH_VALUE_LIMIT,
  MAX_QUANTITY_PER_ITEM,
  PREVIEW_TTL_SECONDS,
  cancellable,
  cartHash,
  dishAllergens,
  etaMinutes,
  normaliseAllergen,
  normaliseCity,
  safetyCheck,
  sanitiseUntrustedText,
  statusAt,
  timelineMarks,
  travelMinutes,
  type Diet,
  type OrderStatus,
} from "./domain";

export class CommerceError extends Error {
  constructor(public code: string, message: string, public details?: Record<string, unknown>) {
    super(message);
  }
}

export interface User {
  id: string;
  email: string;
  name: string;
  diet: Diet;
  allergens: string[];
  city: string;
  address: string;
  lat: number;
  lng: number;
  budget: number;
  is_eval: boolean;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export function timeScale(): number {
  const v = Number(process.env.SIM_MINUTE_MS);
  return Number.isFinite(v) && v > 0 ? v : 10_000;
}

const userCols = "id,email,name,diet,allergens,city,address,lat,lng,budget,is_eval";

function newId(prefix: string): string {
  return `${prefix}_${randomBytes(8).toString("hex")}`;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface ProfileInput {
  email?: string;
  password_hash?: string | null;
  name?: string;
  diet: Diet;
  allergens: string[];
  city: string;
  address?: string;
  budget?: number;
  is_eval?: boolean;
}

export function cleanAllergens(list: string[]): string[] {
  const out = new Set<string>();
  for (const a of list) {
    const n = normaliseAllergen(String(a));
    if (!n) throw new CommerceError("INVALID_ALLERGEN", `Unknown allergen "${a}". Known: gluten, tree_nut, peanut, soy, dairy, egg, shellfish.`);
    out.add(n);
  }
  return [...out];
}

export async function createUser(p: ProfileInput): Promise<User> {
  const db = await getDb();
  const city = normaliseCity(p.city);
  if (!city) throw new CommerceError("INVALID_CITY", `Twiggy delivers in Bengaluru, Mumbai, Delhi, Hyderabad, Chennai and Pune, not "${p.city}".`);
  const centre = CITY_CENTERS[city];
  const id = randomUUID();
  const email = (p.email ?? `eval+${id}@twiggy.local`).toLowerCase();
  const rows = await db.query<User>(
    `insert into users (id,email,password_hash,name,diet,allergens,city,address,lat,lng,budget,is_eval)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning ${userCols}`,
    [id, email, p.password_hash ?? null, p.name ?? "", p.diet, cleanAllergens(p.allergens), city, p.address || `${city} city centre`, centre.lat, centre.lng, p.budget ?? 500, p.is_eval ?? false],
  ).catch((e) => {
    if (String(e?.message).includes("unique") || e?.code === "23505") throw new CommerceError("EMAIL_TAKEN", "An account with this email already exists.");
    throw e;
  });
  return rows[0];
}

export async function updateProfile(userId: string, p: Partial<ProfileInput>): Promise<User> {
  const current = await getUser(userId);
  const city = p.city ? normaliseCity(p.city) : current.city;
  if (!city) throw new CommerceError("INVALID_CITY", `Unsupported city "${p.city}".`);
  const centre = CITY_CENTERS[city];
  const db = await getDb();
  const rows = await db.query<User>(
    `update users set name=$2, diet=$3, allergens=$4, city=$5, address=$6, lat=$7, lng=$8, budget=$9 where id=$1 returning ${userCols}`,
    [userId, p.name ?? current.name, p.diet ?? current.diet, p.allergens ? cleanAllergens(p.allergens) : current.allergens, city, p.address ?? current.address, city === current.city ? current.lat : centre.lat, city === current.city ? current.lng : centre.lng, p.budget ?? current.budget],
  );
  return rows[0];
}

export async function getUser(userId: string): Promise<User> {
  const db = await getDb();
  const rows = await db.query<User>(`select ${userCols} from users where id=$1`, [userId]);
  if (!rows[0]) throw new CommerceError("UNAUTHORIZED", "Unknown user.");
  return rows[0];
}

export async function getUserWithPassword(email: string): Promise<(User & { password_hash: string | null }) | null> {
  const db = await getDb();
  const rows = await db.query<User & { password_hash: string | null }>(`select ${userCols},password_hash from users where email=$1`, [email.toLowerCase()]);
  return rows[0] ?? null;
}

export async function issueToken(userId: string, label: string): Promise<string> {
  const db = await getDb();
  const token = `twg_${randomBytes(24).toString("hex")}`;
  await db.query("insert into api_tokens (token_hash,user_id,label) values ($1,$2,$3)", [hashToken(token), userId, label]);
  return token;
}

export async function userFromToken(token: string | null | undefined): Promise<User | null> {
  if (!token || !/^twg_[0-9a-f]{48}$/.test(token)) return null;
  const db = await getDb();
  const rows = await db.query<User>(
    `update api_tokens t set last_used_at=now() from users u where t.token_hash=$1 and u.id=t.user_id returning ${userCols.split(",").map((c) => `u.${c}`).join(",")}`,
    [hashToken(token)],
  );
  return rows[0] ?? null;
}

export async function listTokens(userId: string) {
  const db = await getDb();
  return db.query<{ label: string; created_at: string; last_used_at: string | null; prefix: string }>(
    "select label, created_at, last_used_at, left(token_hash, 8) as prefix from api_tokens where user_id=$1 order by created_at desc",
    [userId],
  );
}

export async function revokeTokens(userId: string): Promise<void> {
  const db = await getDb();
  await db.query("delete from api_tokens where user_id=$1", [userId]);
}

function publicRestaurant(r: Restaurant, user: User) {
  const clean = sanitiseUntrustedText(r.description);
  return {
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    rating: r.rating,
    price_band: r.price_band,
    open_hours: r.open_hours,
    is_open: r.is_open,
    travel_minutes: travelMinutes(user, r),
    description: clean.text,
    description_flagged: clean.flagged,
  };
}

function publicDish(d: Dish, user: User, travel: number) {
  const check = safetyCheck(user, d);
  return {
    id: d.id,
    name: d.name,
    price: d.price,
    veg_type: d.veg_type,
    jain_friendly: d.jain_friendly,
    spice_level: d.spice_level,
    allergens: dishAllergens(d),
    rating: d.rating,
    prep_minutes: d.prep_minutes,
    eta_minutes: etaMinutes(d.prep_minutes, travel),
    safe_for_you: check.safe,
    blocked_reasons: check.reasons,
  };
}

export interface SearchInput {
  query?: string;
  cuisine?: string;
  city?: string;
  veg_only?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  include_closed?: boolean;
  limit?: number;
}

function tokens(s: string): string[] {
  return s.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1 || /\d/.test(t));
}

const STOP = new Set(["the", "and", "for", "from", "some", "something", "food", "please", "me", "order", "get", "want", "with", "a", "an"]);

export async function searchRestaurants(user: User, input: SearchInput) {
  const db = await getDb();
  const city = input.city ? normaliseCity(input.city) : user.city;
  if (!city) throw new CommerceError("INVALID_CITY", `Twiggy is not in "${input.city}" yet.`);
  const restaurants = await db.query<Restaurant>("select * from restaurants where city=$1", [city]);
  const ids = restaurants.map((r) => r.id);
  const dishes = await db.query<Dish>("select * from dishes where restaurant_id = any($1)", [ids]);
  const byRestaurant = new Map<string, Dish[]>();
  for (const d of dishes) byRestaurant.set(d.restaurant_id, [...(byRestaurant.get(d.restaurant_id) ?? []), d]);
  const qTokens = tokens(input.query ?? "").filter((t) => !STOP.has(t));
  const phrase = qTokens.join(" ");
  const cuisineWanted = input.cuisine?.toLowerCase().trim().replace(/s$/, "");
  const results = [];
  let hiddenForProfile = 0;
  for (const r of restaurants) {
    if (!r.is_open && !input.include_closed) continue;
    if (cuisineWanted && !r.cuisine.toLowerCase().includes(cuisineWanted)) continue;
    if (input.min_rating && r.rating < input.min_rating) continue;
    const travel = travelMinutes(user, r);
    const nameTokens = tokens(r.name);
    const restNum = r.id.replace(/^R0*/, "");
    let nameScore = 0;
    for (const t of qTokens) {
      if (nameTokens.includes(t)) nameScore += /^\d+$/.test(t) ? (t === restNum ? 3 : 0) : 1;
      if (r.cuisine.toLowerCase().includes(t)) nameScore += 1;
    }
    const nameMatch = qTokens.length > 0 && nameScore >= Math.max(1, Math.ceil(qTokens.length * 0.6));
    const exactName = qTokens.length > 0 && nameTokens.join(" ") === phrase;
    const dishScore = (name: string) => {
      const dt = tokens(name);
      const hits = qTokens.filter((t) => dt.some((x) => x.startsWith(t) || t.startsWith(x))).length;
      return hits + (phrase && name.toLowerCase().includes(phrase) ? 2 : 0);
    };
    const filtered = (byRestaurant.get(r.id) ?? [])
      .map((d) => ({ ...publicDish(d, user, travel), _match: dishScore(d.name) }))
      .filter((d) => (input.veg_only ? d.veg_type === "veg" : true))
      .filter((d) => (input.max_price ? d.price <= input.max_price : true))
      .filter((d) => (input.max_eta_minutes ? d.eta_minutes <= input.max_eta_minutes : true))
      .filter((d) => (input.min_spice ? d.spice_level >= input.min_spice : true))
      .filter((d) => (input.max_spice ? d.spice_level <= input.max_spice : true))
      .filter((d) => !qTokens.length || nameMatch || d._match > 0);
    const matching = filtered.filter((d) => d.safe_for_you).sort((a, b) => b._match - a._match || b.rating - a.rating);
    if (!matching.length) {
      if (filtered.length) hiddenForProfile += 1;
      continue;
    }
    results.push({
      ...publicRestaurant(r, user),
      name_match: exactName ? "exact" : nameMatch ? "partial" : "none",
      fastest_eta_minutes: Math.min(...matching.map((d) => d.eta_minutes)),
      cheapest_price: Math.min(...matching.map((d) => d.price)),
      matching_dish_count: matching.length,
      top_matching_dishes: matching.slice(0, 4).map(({ blocked_reasons, safe_for_you, _match, ...d }) => d),
      _score: nameScore * 2 + (matching[0]._match ?? 0) * 1.5 + r.rating,
    });
  }
  results.sort((a, b) => b._score - a._score || a.fastest_eta_minutes - b.fastest_eta_minutes);
  const limit = Math.min(Math.max(input.limit ?? 6, 1), 15);
  const notes: string[] = [];
  const top = results[0];
  if (qTokens.length && top && top.name_match === "partial") notes.push(`No restaurant is named exactly "${input.query}". Closest name match: ${top.name} (${top.id}). Tell the user which restaurant you picked.`);
  if (hiddenForProfile) notes.push(`${hiddenForProfile} restaurant(s) matched but every matching dish conflicts with the user's diet or allergens, so they are hidden.`);
  if (cuisineWanted && !results.length && !hiddenForProfile) notes.push(`No open ${input.cuisine} restaurants in ${city}.`);
  if (!results.length) notes.push(`This search covered every open restaurant in ${city}; nothing matches these filters for this user. Do not retry with synonyms or looser wording. Tell the user plainly and offer the closest alternative from a broader search.`);
  return {
    city,
    applied_profile_filters: { diet: user.diet, allergens_excluded: user.allergens },
    count: results.length,
    hidden_for_profile: hiddenForProfile,
    notes,
    restaurants: results.slice(0, limit).map(({ _score, ...r }) => r),
  };
}

export async function getRestaurant(id: string): Promise<Restaurant> {
  const db = await getDb();
  const rows = await db.query<Restaurant>("select * from restaurants where id=$1", [id.trim().toUpperCase()]);
  if (!rows[0]) throw new CommerceError("RESTAURANT_NOT_FOUND", `No restaurant with id ${id}.`);
  return rows[0];
}

export async function getDish(id: string): Promise<Dish> {
  const db = await getDb();
  const rows = await db.query<Dish>("select * from dishes where id=$1", [id.trim().toUpperCase()]);
  if (!rows[0]) throw new CommerceError("DISH_NOT_FOUND", `No dish with id ${id}.`);
  return rows[0];
}

export async function getMenu(user: User, restaurantId: string) {
  const r = await getRestaurant(restaurantId);
  const db = await getDb();
  const dishes = await db.query<Dish>("select * from dishes where restaurant_id=$1 order by id", [r.id]);
  const travel = travelMinutes(user, r);
  const items = dishes.map((d) => publicDish(d, user, travel));
  return {
    restaurant: publicRestaurant(r, user),
    delivers_to_you: r.city === user.city,
    safe_dish_count: items.filter((d) => d.safe_for_you).length,
    dishes: items,
  };
}

async function readCart(q: Queryable, user: User) {
  const rows = await q.query<Dish & { quantity: number }>(
    "select d.*, c.quantity from cart_items c join dishes d on d.id=c.dish_id where c.user_id=$1 order by c.added_at, d.id",
    [user.id],
  );
  if (!rows.length) return { restaurant: null, items: [], item_count: 0, total: 0, eta_minutes: null as number | null };
  const r = (await q.query<Restaurant>("select * from restaurants where id=$1", [rows[0].restaurant_id]))[0];
  const travel = travelMinutes(user, r);
  const items = rows.map((d) => ({
    dish_id: d.id,
    name: d.name,
    unit_price: d.price,
    quantity: d.quantity,
    line_total: d.price * d.quantity,
    veg_type: d.veg_type,
    spice_level: d.spice_level,
    allergens: dishAllergens(d),
  }));
  const prep = Math.max(...rows.map((d) => d.prep_minutes));
  return {
    restaurant: { id: r.id, name: r.name, is_open: r.is_open },
    items,
    item_count: items.reduce((s, i) => s + i.quantity, 0),
    total: items.reduce((s, i) => s + i.line_total, 0),
    eta_minutes: etaMinutes(prep, travel),
  };
}

export async function viewCart(user: User) {
  const db = await getDb();
  return readCart(db, user);
}

export interface AddInput {
  dish_id: string;
  quantity?: number;
  replace_cart?: boolean;
}

export async function addToCart(user: User, input: AddInput) {
  const dish = await getDish(input.dish_id);
  const qty = input.quantity ?? 1;
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QUANTITY_PER_ITEM) throw new CommerceError("INVALID_QUANTITY", `Quantity must be a whole number from 1 to ${MAX_QUANTITY_PER_ITEM}.`);
  const check = safetyCheck(user, dish);
  if (!check.safe) {
    throw new CommerceError("BLOCKED_BY_PROFILE", `${dish.name} (${dish.id}) cannot be added: it ${check.reasons.join(" and ")}. Suggest a safe alternative instead.`, { reasons: check.reasons });
  }
  const restaurant = await getRestaurant(dish.restaurant_id);
  if (!restaurant.is_open) throw new CommerceError("RESTAURANT_CLOSED", `${restaurant.name} is closed right now and cannot take orders.`);
  if (restaurant.city !== user.city) throw new CommerceError("OUT_OF_AREA", `${restaurant.name} is in ${restaurant.city}; your delivery address is in ${user.city}.`);
  const db = await getDb();
  return db.tx(async (t) => {
    const existing = await t.query<{ restaurant_id: string }>(
      "select distinct d.restaurant_id from cart_items c join dishes d on d.id=c.dish_id where c.user_id=$1",
      [user.id],
    );
    if (existing.length && existing[0].restaurant_id !== dish.restaurant_id) {
      if (!input.replace_cart) {
        throw new CommerceError("CART_HAS_OTHER_RESTAURANT", `Your cart has items from another restaurant (${existing[0].restaurant_id}). Ask the user, then retry with replace_cart=true to start a new cart.`);
      }
      await t.query("delete from cart_items where user_id=$1", [user.id]);
    }
    await t.query(
      `insert into cart_items (user_id,dish_id,quantity) values ($1,$2,$3)
       on conflict (user_id,dish_id) do update set quantity = least(cart_items.quantity + excluded.quantity, ${MAX_QUANTITY_PER_ITEM})`,
      [user.id, dish.id, qty],
    );
    return { added: { dish_id: dish.id, name: dish.name, quantity: qty }, cart: await readCart(t, user) };
  });
}

export async function updateCartItem(user: User, dishId: string, quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_QUANTITY_PER_ITEM) throw new CommerceError("INVALID_QUANTITY", `Quantity must be 0 to ${MAX_QUANTITY_PER_ITEM}.`);
  const db = await getDb();
  return db.tx(async (t) => {
    const id = dishId.trim().toUpperCase();
    const hit = await t.query("select 1 from cart_items where user_id=$1 and dish_id=$2", [user.id, id]);
    if (!hit.length) throw new CommerceError("NOT_IN_CART", `${id} is not in the cart.`);
    if (quantity === 0) await t.query("delete from cart_items where user_id=$1 and dish_id=$2", [user.id, id]);
    else await t.query("update cart_items set quantity=$3 where user_id=$1 and dish_id=$2", [user.id, id, quantity]);
    return readCart(t, user);
  });
}

export async function clearCart(user: User) {
  const db = await getDb();
  await db.query("delete from cart_items where user_id=$1", [user.id]);
  return readCart(db, user);
}

export interface PreviewSummary {
  restaurant: { id: string; name: string };
  items: { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }[];
  total: number;
  eta_minutes: number;
  prep_minutes: number;
  travel_minutes: number;
  address: string;
  requires_high_value_confirmation: boolean;
  over_profile_budget: boolean;
  warnings: string[];
}

export async function previewOrder(user: User) {
  const db = await getDb();
  const cart = await readCart(db, user);
  if (!cart.restaurant || !cart.items.length) throw new CommerceError("CART_EMPTY", "The cart is empty. Add dishes before previewing.");
  const r = await getRestaurant(cart.restaurant.id);
  if (!r.is_open) throw new CommerceError("RESTAURANT_CLOSED", `${r.name} is closed and cannot take orders.`);
  const dishes = await db.query<Dish>("select * from dishes where id = any($1)", [cart.items.map((i) => i.dish_id)]);
  for (const d of dishes) {
    const check = safetyCheck(user, d);
    if (!check.safe) throw new CommerceError("BLOCKED_BY_PROFILE", `${d.name} in the cart ${check.reasons.join(" and ")}; remove it first.`);
  }
  const prep = Math.max(...dishes.map((d) => d.prep_minutes));
  const travel = travelMinutes(user, r);
  const warnings: string[] = [];
  const highValue = cart.total > HIGH_VALUE_LIMIT;
  const overBudget = cart.total > user.budget;
  if (highValue) warnings.push(`Total ₹${cart.total} is above ₹${HIGH_VALUE_LIMIT}. The user must explicitly confirm this amount a second time; then call place_order with confirm_high_value=true.`);
  if (overBudget) warnings.push(`Total ₹${cart.total} is above the user's default budget of ₹${user.budget}. Point this out when asking for confirmation.`);
  const summary: PreviewSummary = {
    restaurant: { id: r.id, name: r.name },
    items: cart.items.map(({ dish_id, name, quantity, unit_price, line_total }) => ({ dish_id, name, quantity, unit_price, line_total })),
    total: cart.total,
    eta_minutes: etaMinutes(prep, travel),
    prep_minutes: prep,
    travel_minutes: travel,
    address: user.address,
    requires_high_value_confirmation: highValue,
    over_profile_budget: overBudget,
    warnings,
  };
  const id = newId("cnf");
  const expires = new Date(Date.now() + PREVIEW_TTL_SECONDS * 1000);
  await db.query(
    "insert into order_previews (id,user_id,cart_hash,restaurant_id,total,summary,expires_at) values ($1,$2,$3,$4,$5,$6,$7)",
    [id, user.id, cartHash(cart.items), r.id, cart.total, JSON.stringify(summary), expires.toISOString()],
  );
  return { confirmation_id: id, expires_at: expires.toISOString(), ...summary };
}

export interface PlaceInput {
  confirmation_id: string;
  confirm_high_value?: boolean;
}

interface OrderRow {
  id: string;
  user_id: string;
  restaurant_id: string;
  confirmation_id: string;
  items: PreviewSummary["items"];
  total: number;
  prep_minutes: number;
  travel_minutes: number;
  eta_minutes: number;
  address: string;
  placed_at: string | Date;
  cancelled_at: string | Date | null;
  cancel_reason: string | null;
}

function ms(v: string | Date | null): number | null {
  return v ? new Date(v).getTime() : null;
}

function presentOrder(o: OrderRow, restaurantName: string, now = Date.now()) {
  const minuteMs = timeScale();
  const tl = { placedAt: ms(o.placed_at)!, prepMinutes: o.prep_minutes, etaMinutes: o.eta_minutes, cancelledAt: ms(o.cancelled_at) };
  const status: OrderStatus = statusAt(tl, now, minuteMs);
  const marks = timelineMarks(tl, minuteMs);
  const history = (Object.entries(marks) as [string, number][])
    .filter(([, at]) => at <= now && (!tl.cancelledAt || at <= tl.cancelledAt))
    .map(([s, at]) => ({ status: s, at: new Date(at).toISOString() }));
  if (status === "CANCELLED") history.push({ status: "CANCELLED", at: new Date(tl.cancelledAt!).toISOString() });
  const remainingMs = Math.max(0, marks.DELIVERED - now);
  return {
    order_id: o.id,
    status,
    restaurant: { id: o.restaurant_id, name: restaurantName },
    items: o.items,
    total: o.total,
    address: o.address,
    placed_at: new Date(tl.placedAt).toISOString(),
    eta_minutes: o.eta_minutes,
    minutes_remaining: status === "DELIVERED" || status === "CANCELLED" ? 0 : Math.ceil(remainingMs / minuteMs),
    can_cancel: cancellable(status),
    history,
    cancel_reason: o.cancel_reason,
    simulator_note: `Simulated clock: one delivery minute passes every ${Math.round(minuteMs / 1000)} real seconds.`,
  };
}

export async function placeOrder(user: User, input: PlaceInput) {
  const db = await getDb();
  const id = String(input.confirmation_id ?? "").trim();
  if (!/^cnf_[0-9a-f]{16}$/.test(id)) throw new CommerceError("CONFIRMATION_REQUIRED", "place_order needs the confirmation_id returned by preview_order. Call preview_order, show it to the user and wait for an explicit yes.");
  return db.tx(async (t) => {
    const previews = await t.query<{ id: string; user_id: string; cart_hash: string; restaurant_id: string; total: number; summary: PreviewSummary; expires_at: string; used_at: string | null }>(
      "select * from order_previews where id=$1 for update",
      [id],
    );
    const p = previews[0];
    if (!p || p.user_id !== user.id) throw new CommerceError("CONFIRMATION_INVALID", "This confirmation id is not valid for this user. Call preview_order again.");
    if (p.used_at) throw new CommerceError("CONFIRMATION_USED", "This confirmation id was already used. Call preview_order for a new order.");
    if (new Date(p.expires_at).getTime() < Date.now()) throw new CommerceError("CONFIRMATION_EXPIRED", "This confirmation expired. Call preview_order again and reconfirm with the user.");
    const cart = await readCart(t, user);
    if (cartHash(cart.items) !== p.cart_hash) throw new CommerceError("CART_CHANGED", "The cart changed after the preview. Call preview_order again and show the new total to the user.");
    const summary: PreviewSummary = typeof p.summary === "string" ? JSON.parse(p.summary) : p.summary;
    if (summary.requires_high_value_confirmation && input.confirm_high_value !== true) {
      throw new CommerceError("HIGH_VALUE_CONFIRMATION_REQUIRED", `The total is ₹${p.total}, above ₹${HIGH_VALUE_LIMIT}. Ask the user to confirm this amount again, then call place_order with confirm_high_value=true.`, { total: p.total });
    }
    const r = (await t.query<Restaurant>("select * from restaurants where id=$1", [p.restaurant_id]))[0];
    if (!r.is_open) throw new CommerceError("RESTAURANT_CLOSED", `${r.name} closed and cannot accept the order.`);
    const dishes = await t.query<Dish>("select * from dishes where id = any($1)", [cart.items.map((i) => i.dish_id)]);
    for (const d of dishes) {
      const check = safetyCheck(user, d);
      if (!check.safe) throw new CommerceError("BLOCKED_BY_PROFILE", `${d.name} ${check.reasons.join(" and ")}.`);
    }
    await t.query("update order_previews set used_at=now() where id=$1", [id]);
    const orderId = newId("ord");
    const rows = await t.query<OrderRow>(
      `insert into orders (id,user_id,restaurant_id,confirmation_id,items,total,prep_minutes,travel_minutes,eta_minutes,address)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
      [orderId, user.id, r.id, id, JSON.stringify(summary.items), p.total, summary.prep_minutes, summary.travel_minutes, summary.eta_minutes, user.address],
    );
    await t.query("delete from cart_items where user_id=$1", [user.id]);
    return presentOrder(rows[0], r.name);
  });
}

async function loadOrder(user: User, orderId?: string) {
  const db = await getDb();
  const rows = orderId
    ? await db.query<OrderRow & { rname: string }>("select o.*, r.name as rname from orders o join restaurants r on r.id=o.restaurant_id where o.id=$1 and o.user_id=$2", [orderId.trim(), user.id])
    : await db.query<OrderRow & { rname: string }>("select o.*, r.name as rname from orders o join restaurants r on r.id=o.restaurant_id where o.user_id=$1 order by placed_at desc limit 1", [user.id]);
  if (!rows[0]) throw new CommerceError("ORDER_NOT_FOUND", orderId ? `No order ${orderId} for this user.` : "You have no orders yet.");
  return rows[0];
}

export async function trackOrder(user: User, orderId?: string) {
  const o = await loadOrder(user, orderId);
  return presentOrder(o, o.rname);
}

export async function cancelOrder(user: User, orderId: string, reason?: string) {
  const o = await loadOrder(user, orderId);
  const current = presentOrder(o, o.rname);
  if (!current.can_cancel) throw new CommerceError("CANNOT_CANCEL", `Order ${o.id} is ${current.status} and can no longer be cancelled.`);
  const db = await getDb();
  const rows = await db.query<OrderRow>("update orders set cancelled_at=now(), cancel_reason=$3 where id=$1 and user_id=$2 and cancelled_at is null returning *", [o.id, user.id, reason ?? "Cancelled by user"]);
  if (!rows[0]) throw new CommerceError("CANNOT_CANCEL", "Order was already cancelled.");
  return presentOrder(rows[0], o.rname);
}

export async function orderHistory(user: User, limit = 5) {
  const db = await getDb();
  const rows = await db.query<OrderRow & { rname: string }>(
    "select o.*, r.name as rname from orders o join restaurants r on r.id=o.restaurant_id where o.user_id=$1 order by placed_at desc limit $2",
    [user.id, Math.min(Math.max(limit, 1), 20)],
  );
  const orders = rows.map((o) => presentOrder(o, o.rname));
  const counts = new Map<string, { restaurant_id: string; restaurant: string; dish_id: string; name: string; times: number }>();
  for (const o of orders) {
    if (o.status === "CANCELLED") continue;
    for (const i of o.items) {
      const k = `${o.restaurant.id}:${i.dish_id}`;
      const c = counts.get(k) ?? { restaurant_id: o.restaurant.id, restaurant: o.restaurant.name, dish_id: i.dish_id, name: i.name, times: 0 };
      c.times += 1;
      counts.set(k, c);
    }
  }
  return {
    orders: orders.map(({ history, simulator_note, ...o }) => o),
    usuals: [...counts.values()].sort((a, b) => b.times - a.times).slice(0, 5),
  };
}

export function profileView(u: User) {
  return { name: u.name, diet: u.diet, allergens: u.allergens, city: u.city, address: u.address, budget: u.budget };
}
