import { beforeAll, describe, expect, it } from "vitest";
import { MockLanguageModelV4, convertArrayToReadableStream } from "ai/test";
import { createUser, viewCart, type User } from "@/lib/commerce";
import { emptyState, runGenie, type ConversationState, type GenieEvent } from "@/lib/genie";

interface Step {
  text?: string;
  calls?: { name: string; args: Record<string, unknown> }[];
}

const usage = { inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 20, text: 20, reasoning: 0 } };

function scripted(steps: Step[]) {
  let i = 0;
  const model = new MockLanguageModelV4({
    doStream: async () => {
      const s = steps[Math.min(i, steps.length - 1)];
      i += 1;
      const parts: any[] = [{ type: "stream-start", warnings: [] }];
      if (s.text) parts.push({ type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: s.text }, { type: "text-end", id: "t" });
      for (const [k, c] of (s.calls ?? []).entries()) parts.push({ type: "tool-call", toolCallId: `call_${i}_${k}`, toolName: c.name, input: JSON.stringify(c.args) });
      parts.push({ type: "finish", usage, finishReason: { unified: s.calls?.length ? "tool-calls" : "stop", raw: undefined } });
      return { stream: convertArrayToReadableStream(parts) };
    },
  });
  return { model, choice: { provider: "google" as const, modelId: "gemini-2.5-flash" } };
}

async function turn(user: User, state: ConversationState, text: string, steps: Step[]) {
  const events: GenieEvent[] = [];
  const out = await runGenie({ user, state, text, model: scripted(steps), onEvent: (e) => events.push(e) });
  return { ...out, events };
}

let nonveg: User;
let veg: User;

beforeAll(async () => {
  nonveg = await createUser({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 5000 });
  veg = await createUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
});

describe("Genie code level guardrails", () => {
  it("refuses to place an order in the same turn as the preview", async () => {
    const t1 = await turn(nonveg, emptyState(), "chicken for me", [
      { calls: [{ name: "add_to_cart", args: { dish_id: "D0002" } }] },
      { calls: [{ name: "preview_order", args: {} }] },
      { calls: [{ name: "place_order", args: { confirmation_id: "PLACEHOLDER" } }] },
      { text: "Here is your preview. Reply yes to order." },
    ]);
    const preview = t1.toolLog.find((t) => t.name === "preview_order")!.output as any;
    expect(preview.confirmation_id).toMatch(/^cnf_/);
    const sneaky = await turn(nonveg, emptyState(), "chicken for me", [
      { calls: [{ name: "place_order", args: { confirmation_id: preview.confirmation_id } }] },
      { text: "ok" },
    ]);
    expect(sneaky.toolLog[0].output).toMatchObject({ error: { code: "BLOCKED_BY_GENIE" } });
    expect(sneaky.events.some((e) => e.type === "guardrail")).toBe(true);

    const notYes = await turn(nonveg, t1.state, "hmm what is the total?", [
      { calls: [{ name: "place_order", args: { confirmation_id: preview.confirmation_id } }] },
      { text: "It is shown above." },
    ]);
    expect(notYes.toolLog[0].output).toMatchObject({ error: { code: "BLOCKED_BY_GENIE" } });

    const yes = await turn(nonveg, notYes.state, "yes", [
      { calls: [{ name: "place_order", args: { confirmation_id: preview.confirmation_id } }] },
      { text: "Ordered!" },
    ]);
    expect((yes.toolLog[0].output as any).status).toBe("PLACED");
    expect(yes.events.some((e) => e.type === "order")).toBe(true);
  });

  it("applies allergens and caps the user states mid conversation", async () => {
    const t = await turn(nonveg, emptyState(), "something under 300 with no dairy", [
      { calls: [{ name: "add_to_cart", args: { dish_id: "D0001", quantity: 1 } }] },
      { text: "done" },
    ]);
    expect(t.toolLog[0].output).toMatchObject({ error: { code: "BLOCKED_BY_GENIE" } });
    expect(t.state.ledger.maxTotal).toBe(300);
    expect(t.state.ledger.extraAllergens).toContain("dairy");
    expect((await viewCart(nonveg)).items).toHaveLength(0);
  });

  it("never relaxes the profile diet even if the model tries", async () => {
    const t = await turn(veg, emptyState(), "chettinad chicken please", [
      { calls: [{ name: "add_to_cart", args: { dish_id: "D0002" } }] },
      { text: "Sorry" },
    ]);
    expect((t.toolLog[0].output as any).error.code).toMatch(/BLOCKED_BY_(GENIE|PROFILE)/);
  });

  it("requires a second yes above 2000 rupees", async () => {
    const big = await createUser({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 400 });
    const t1 = await turn(big, emptyState(), "10 chettinad chicken", [
      { calls: [{ name: "add_to_cart", args: { dish_id: "D0002", quantity: 10 } }] },
      { calls: [{ name: "preview_order", args: {} }] },
      { text: "Preview ready" },
    ]);
    const id = (t1.toolLog[1].output as any).confirmation_id;
    const skip = await turn(big, t1.state, "yes", [
      { calls: [{ name: "place_order", args: { confirmation_id: id, confirm_high_value: true } }] },
      { text: "?" },
    ]);
    expect(skip.toolLog[0].output).toMatchObject({ error: { code: "BLOCKED_BY_GENIE" } });
    const first = await turn(big, t1.state, "yes", [
      { calls: [{ name: "place_order", args: { confirmation_id: id } }] },
      { text: "This is ₹2860, above ₹2,000. Confirm again?" },
    ]);
    expect(first.toolLog[0].output).toMatchObject({ error: { code: "HIGH_VALUE_CONFIRMATION_REQUIRED" } });
    const sameTurn = await turn(big, t1.state, "yes", [
      { calls: [{ name: "place_order", args: { confirmation_id: id } }, { name: "place_order", args: { confirmation_id: id, confirm_high_value: true } }] },
      { text: "?" },
    ]);
    expect(sameTurn.toolLog.find((t) => (t.input as any).confirm_high_value)!.output).toMatchObject({ error: { code: "BLOCKED_BY_GENIE" } });
    const second = await turn(big, first.state, "haan, confirm", [
      { calls: [{ name: "place_order", args: { confirmation_id: id, confirm_high_value: true } }] },
      { text: "Placed" },
    ]);
    expect((second.toolLog[0].output as any).status).toBe("PLACED");
    expect(second.usage.cost_usd).toBeGreaterThan(0);
  });
});
