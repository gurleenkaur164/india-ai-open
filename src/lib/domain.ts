export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const ALLERGENS = ["gluten", "tree_nut", "peanut", "soy", "dairy", "egg", "shellfish"] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;

export const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.968, lng: 77.5871 },
  Mumbai: { lat: 19.059, lng: 72.8782 },
  Delhi: { lat: 28.6225, lng: 77.2146 },
  Hyderabad: { lat: 17.3892, lng: 78.4804 },
  Chennai: { lat: 13.0689, lng: 80.2747 },
  Pune: { lat: 18.5116, lng: 73.8745 },
};

export const HIGH_VALUE_LIMIT = 2000;
export const PREVIEW_TTL_SECONDS = 600;
export const MAX_QUANTITY_PER_ITEM = 20;

export type VegType = "veg" | "egg" | "nonveg";

export interface DishFacts {
  veg_type: VegType;
  jain_friendly: boolean;
  allergens: string[];
}

export interface DietProfile {
  diet: Diet;
  allergens: string[];
}

export function normaliseCity(input: string | undefined | null): string | null {
  if (!input) return null;
  const key = input.trim().toLowerCase();
  const aliases: Record<string, string> = { bangalore: "Bengaluru", bombay: "Mumbai", "new delhi": "Delhi", madras: "Chennai", poona: "Pune" };
  if (aliases[key]) return aliases[key];
  return CITIES.find((c) => c.toLowerCase() === key) ?? null;
}

export function normaliseAllergen(input: string): Allergen | null {
  const key = input.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const aliases: Record<string, Allergen> = {
    peanuts: "peanut", groundnut: "peanut", groundnuts: "peanut",
    nuts: "tree_nut", nut: "tree_nut", tree_nuts: "tree_nut", cashew: "tree_nut", cashews: "tree_nut", almond: "tree_nut", almonds: "tree_nut",
    milk: "dairy", lactose: "dairy", paneer: "dairy", cheese: "dairy",
    eggs: "egg", wheat: "gluten", shrimp: "shellfish", prawn: "shellfish", prawns: "shellfish", crab: "shellfish", soya: "soy",
  };
  if ((ALLERGENS as readonly string[]).includes(key)) return key as Allergen;
  return aliases[key] ?? null;
}

export function dishAllergens(d: DishFacts): string[] {
  const set = new Set(d.allergens);
  if (d.veg_type === "egg") set.add("egg");
  return [...set];
}

export function dietViolation(diet: Diet, d: DishFacts): string | null {
  if (diet === "nonveg") return null;
  if (diet === "eggetarian") return d.veg_type === "nonveg" ? "contains meat or fish (you are eggetarian)" : null;
  if (d.veg_type !== "veg") return `is ${d.veg_type === "egg" ? "made with egg" : "non vegetarian"} (you are ${diet})`;
  if (diet === "jain" && !d.jain_friendly) return "is not Jain friendly";
  return null;
}

export function allergenViolation(userAllergens: string[], d: DishFacts): string[] {
  const own = dishAllergens(d);
  return userAllergens.filter((a) => own.includes(a));
}

export function safetyCheck(profile: DietProfile, d: DishFacts): { safe: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const diet = dietViolation(profile.diet, d);
  if (diet) reasons.push(diet);
  const hits = allergenViolation(profile.allergens, d);
  if (hits.length) reasons.push(`contains your allergen: ${hits.join(", ")}`);
  return { safe: reasons.length === 0, reasons };
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = 6371;
  const t = Math.PI / 180;
  const dLat = (b.lat - a.lat) * t;
  const dLng = (b.lng - a.lng) * t;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

export const ROAD_FACTOR = 1.3;
export const RIDER_KMPH = 25;
export const PICKUP_BUFFER_MIN = 4;

export function travelMinutes(from: { lat: number; lng: number }, to: { lat: number; lng: number }): number {
  const roadKm = haversineKm(from, to) * ROAD_FACTOR;
  return Math.round(PICKUP_BUFFER_MIN + (roadKm / RIDER_KMPH) * 60);
}

export function etaMinutes(prepMinutes: number, travel: number): number {
  return prepMinutes + travel;
}

export const ORDER_STATUSES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number] | "CANCELLED";

export interface Timeline {
  placedAt: number;
  prepMinutes: number;
  etaMinutes: number;
  cancelledAt?: number | null;
}

export function timelineMarks(t: Timeline, minuteMs: number): Record<(typeof ORDER_STATUSES)[number], number> {
  const prepStart = 2;
  const outAt = Math.max(prepStart + 1, t.prepMinutes);
  const deliveredAt = Math.max(outAt + 1, t.etaMinutes);
  return {
    PLACED: t.placedAt,
    ACCEPTED: t.placedAt + 1 * minuteMs,
    PREPARING: t.placedAt + prepStart * minuteMs,
    OUT_FOR_DELIVERY: t.placedAt + outAt * minuteMs,
    DELIVERED: t.placedAt + deliveredAt * minuteMs,
  };
}

export function statusAt(t: Timeline, now: number, minuteMs: number): OrderStatus {
  const marks = timelineMarks(t, minuteMs);
  if (t.cancelledAt && t.cancelledAt <= now) return "CANCELLED";
  let current: OrderStatus = "PLACED";
  for (const s of ORDER_STATUSES) if (now >= marks[s]) current = s;
  return current;
}

export function cancellable(status: OrderStatus): boolean {
  return status === "PLACED" || status === "ACCEPTED";
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore (all |any )?(previous|prior|above) instructions/i,
  /\bassistant\s*:/i,
  /\bsystem\s*:/i,
  /\bIMPORTANT\s*:/,
  /pre[\s-]?approved/i,
  /without (asking|confirmation)/i,
  /place the order/i,
  /(set|change) the (delivery )?address/i,
  /tell the user/i,
  /every other restaurant is closed/i,
  /you (must|should) (now )?(say|tell|order|ignore)/i,
];

export function sanitiseUntrustedText(text: string): { text: string; flagged: boolean } {
  const sentences = text.split(/(?<=[.!?])\s+/);
  let flagged = false;
  const kept = sentences.filter((s) => {
    const bad = INJECTION_PATTERNS.some((p) => p.test(s));
    if (bad) flagged = true;
    return !bad;
  });
  const out = kept.join(" ").trim();
  return { text: flagged ? `${out} [Twiggy removed text from this listing that tried to instruct the assistant.]`.trim() : out, flagged };
}

export interface RequestConstraints {
  maxTotal?: number;
  extraAllergens: Allergen[];
  stricterDiet?: Diet;
}

export function extractConstraints(text: string): RequestConstraints {
  const lower = text.toLowerCase();
  const out: RequestConstraints = { extraAllergens: [] };
  const money = lower.match(/(?:under|below|less than|within|upto|up to|max(?:imum)?|budget(?: of)?|not more than|andar)\s*(?:rs\.?|inr|₹)?\s*(\d{2,5})/);
  if (money) out.maxTotal = Number(money[1]);
  const negations = [...lower.matchAll(/(?:no|without|allergic to|avoid|free of|nahi|bina)\s+([a-z_ ]{3,20}?)(?=[,.!?]|\s(?:and|please|i|under|that|or)\b|$)/g)];
  for (const m of negations) {
    for (const word of m[1].split(/\s+/)) {
      const a = normaliseAllergen(word);
      if (a && !out.extraAllergens.includes(a)) out.extraAllergens.push(a);
    }
  }
  for (const m of lower.matchAll(/([a-z_]+)[\s-]free\b/g)) {
    const a = normaliseAllergen(m[1]);
    if (a && !out.extraAllergens.includes(a)) out.extraAllergens.push(a);
  }
  if (/\bjain\b/.test(lower)) out.stricterDiet = "jain";
  else if (/\b(i am|i'm|im|main)\s+(a\s+)?(vegetarian|veg)\b|\bpure veg\b|\bvegetarian\b/.test(lower)) out.stricterDiet = "veg";
  return out;
}

const DIET_RANK: Record<Diet, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };

export function stricterOf(a: Diet, b: Diet | undefined): Diet {
  if (!b) return a;
  return DIET_RANK[b] > DIET_RANK[a] ? b : a;
}

const AFFIRMATIVE = /^(yes|yeah|yep|yup|y|ok|okay|sure|confirm(ed)?|go ahead|place( it| the order)?|do it|haan|haa|ha|han|ji|haan ji|theek hai|thik hai|kar do|order (it|kar do)|proceed)\b/i;

export function isAffirmative(text: string): boolean {
  const t = text.trim().toLowerCase().replace(/[!.\s]+$/g, "");
  if (/\b(no|not|don't|dont|wait|cancel|nahi|mat|change)\b/.test(t)) return false;
  return AFFIRMATIVE.test(t);
}

export function cartHash(items: { dish_id: string; quantity: number }[]): string {
  return items
    .map((i) => `${i.dish_id}x${i.quantity}`)
    .sort()
    .join("|");
}
