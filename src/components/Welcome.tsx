"use client";

import { useState } from "react";
import { ProfileFields, type ProfileValue } from "./ProfileFields";

export default function Welcome() {
  const [p, setP] = useState<ProfileValue>({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500, address: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const start = async () => {
    setBusy(true);
    setErr("");
    const res = await fetch("/api/auth/guest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) });
    if (res.ok) location.reload();
    else {
      setErr((await res.json()).error ?? "Could not start a session.");
      setBusy(false);
    }
  };

  return (
    <main className="welcome">
      <section className="welcome-hero">
        <p className="brand display">twiggy</p>
        <h1 className="display">Say what you&apos;re hungry for.<br />Genie handles the menu.</h1>
        <p className="lede">
          Try &ldquo;something spicy under ₹300 that arrives in 30 minutes, no peanuts&rdquo;. Genie searches 120 kitchens across six cities, fills your cart, and
          never orders until you say yes.
        </p>
        <ul className="promises">
          <li>Your diet and allergies are checked by Twiggy&apos;s servers on every dish, not just by the AI.</li>
          <li>Orders above ₹2,000 need a second yes.</li>
          <li>The same tools work from Claude, ChatGPT or Cursor through our MCP server.</li>
        </ul>
      </section>
      <section className="welcome-card">
        <h2 className="display">Set up your plate</h2>
        <ProfileFields value={p} onChange={setP} />
        {err && <p className="error">{err}</p>}
        <button className="primary" disabled={busy} onClick={start}>
          {busy ? "Setting up" : "Start ordering as a guest"}
        </button>
        <p className="small">
          Have an account? <a href="/login">Log in</a> or <a href="/signup">create one</a> to keep your history and get an MCP token.
        </p>
      </section>
    </main>
  );
}
