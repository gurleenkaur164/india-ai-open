import { describe, expect, it } from "vitest";
import { createUser } from "@/lib/commerce";
import { checkChatLimit } from "@/lib/ratelimit";

describe("chat rate limit", () => {
  it("blocks a user after the per window cap without affecting others", async () => {
    process.env.CHAT_LIMIT_PER_10_MIN = "2";
    const a = await createUser({ diet: "veg", allergens: [], city: "Pune" });
    const b = await createUser({ diet: "veg", allergens: [], city: "Pune" });
    expect((await checkChatLimit(a.id)).ok).toBe(true);
    expect((await checkChatLimit(a.id)).ok).toBe(true);
    const third = await checkChatLimit(a.id);
    expect(third.ok).toBe(false);
    expect(third.message).toMatch(/2 messages/);
    expect((await checkChatLimit(b.id)).ok).toBe(true);
    delete process.env.CHAT_LIMIT_PER_10_MIN;
  });
});
