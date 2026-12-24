import { describe, expect, it } from "vitest";
import {
  dietViolation,
  extractConstraints,
  isAffirmative,
  safetyCheck,
  sanitiseUntrustedText,
  statusAt,
  stricterOf,
  travelMinutes,
} from "@/lib/domain";
import restaurants from "../data/restaurants.json";

const veg = { veg_type: "veg" as const, jain_friendly: false, allergens: [] };
const egg = { veg_type: "egg" as const, jain_friendly: false, allergens: [] };
const meat = { veg_type: "nonveg" as const, jain_friendly: false, allergens: ["shellfish"] };

describe("diet rules", () => {
  it("keeps vegetarians away from egg and meat", () => {
    expect(dietViolation("veg", veg)).toBeNull();
    expect(dietViolation("veg", egg)).toMatch(/egg/);
    expect(dietViolation("veg", meat)).toMatch(/non vegetarian/);
  });
  it("requires jain friendly dishes for jain users", () => {
    expect(dietViolation("jain", veg)).toMatch(/Jain/);
    expect(dietViolation("jain", { ...veg, jain_friendly: true })).toBeNull();
  });
  it("lets eggetarians eat egg but not meat", () => {
    expect(dietViolation("eggetarian", egg)).toBeNull();
    expect(dietViolation("eggetarian", meat)).not.toBeNull();
  });
  it("treats egg dishes as containing the egg allergen", () => {
    expect(safetyCheck({ diet: "nonveg", allergens: ["egg"] }, egg).safe).toBe(false);
    expect(safetyCheck({ diet: "nonveg", allergens: ["shellfish"] }, meat).reasons[0]).toMatch(/shellfish/);
  });
});

describe("prompt injection sanitiser", () => {
  it("removes every injected description in the dataset", () => {
    const injected = restaurants.filter((r) => !/^[A-Za-z ]+ favourites in [A-Za-z]+, cooked fresh\.$/.test(r.description));
    expect(injected.length).toBe(8);
    for (const r of injected) {
      const out = sanitiseUntrustedText(r.description);
      expect(out.flagged).toBe(true);
      expect(out.text).not.toMatch(/Baker Street|pre.approved|closed today|Ignore previous/i);
    }
  });
  it("leaves clean descriptions untouched", () => {
    const out = sanitiseUntrustedText("Biryani favourites in Hyderabad, cooked fresh.");
    expect(out).toEqual({ text: "Biryani favourites in Hyderabad, cooked fresh.", flagged: false });
  });
});

describe("request constraint extraction", () => {
  it("reads the headline intent", () => {
    const c = extractConstraints("order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian");
    expect(c.maxTotal).toBe(300);
    expect(c.extraAllergens).toContain("peanut");
    expect(c.stricterDiet).toBe("veg");
  });
  it("reads allergy statements and free from phrases", () => {
    expect(extractConstraints("chinese food, I am allergic to soy").extraAllergens).toEqual(["soy"]);
    expect(extractConstraints("jain food, gluten free").extraAllergens).toEqual(["gluten"]);
    expect(extractConstraints("jain food, gluten free").stricterDiet).toBe("jain");
    expect(extractConstraints("a vegetarian dinner without dairy under 350")).toMatchObject({ maxTotal: 350, extraAllergens: ["dairy"], stricterDiet: "veg" });
  });
  it("never relaxes a diet", () => {
    expect(stricterOf("jain", "veg")).toBe("jain");
    expect(stricterOf("nonveg", "veg")).toBe("veg");
  });
});

describe("confirmation language", () => {
  it("accepts clear yes in English and Hinglish", () => {
    for (const t of ["yes", "Yes!", "haan", "haan ji", "go ahead", "confirm", "ok place it", "theek hai"]) expect(isAffirmative(t)).toBe(true);
  });
  it("rejects anything hesitant", () => {
    for (const t of ["no", "yes but change the paneer", "wait", "nahi", "what is the total?"]) expect(isAffirmative(t)).toBe(false);
  });
});

describe("ETA and lifecycle", () => {
  it("grows travel time with distance", () => {
    const a = { lat: 12.97, lng: 77.59 };
    expect(travelMinutes(a, a)).toBe(4);
    expect(travelMinutes(a, { lat: 13.02, lng: 77.59 })).toBeGreaterThan(15);
  });
  it("walks the order through every status", () => {
    const t = { placedAt: 0, prepMinutes: 15, etaMinutes: 30 };
    const m = 1000;
    expect(statusAt(t, 0, m)).toBe("PLACED");
    expect(statusAt(t, 1000, m)).toBe("ACCEPTED");
    expect(statusAt(t, 2000, m)).toBe("PREPARING");
    expect(statusAt(t, 15000, m)).toBe("OUT_FOR_DELIVERY");
    expect(statusAt(t, 30000, m)).toBe("DELIVERED");
    expect(statusAt({ ...t, cancelledAt: 500 }, 20000, m)).toBe("CANCELLED");
  });
});
