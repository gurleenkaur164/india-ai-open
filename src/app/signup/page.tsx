"use client";

import { useState } from "react";
import { ProfileFields, type ProfileValue } from "@/components/ProfileFields";

export default function Signup() {
  const [p, setP] = useState<ProfileValue>({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500, address: "", name: "" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...p, email, password }) });
    if (res.ok) location.href = "/";
    else setErr((await res.json()).error ?? "Sign up failed.");
  };
  return (
    <main className="auth">
      <form className="welcome-card wide" onSubmit={submit}>
        <p className="brand display">twiggy</p>
        <h1 className="display">Create your account</h1>
        <div className="row2">
          <label className="field">
            Name
            <input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} autoComplete="name" />
          </label>
          <label className="field">
            Email
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </label>
        </div>
        <label className="field">
          Password (8 characters or more)
          <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        </label>
        <ProfileFields value={p} onChange={setP} />
        {err && <p className="error">{err}</p>}
        <button className="primary" type="submit">Create account</button>
        <p className="small">
          Already registered? <a href="/login">Log in</a>
        </p>
      </form>
    </main>
  );
}
