"use client";

import { useState } from "react";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    if (res.ok) location.href = "/";
    else setErr((await res.json()).error ?? "Login failed.");
  };
  return (
    <main className="auth">
      <form className="welcome-card" onSubmit={submit}>
        <p className="brand display">twiggy</p>
        <h1 className="display">Log in</h1>
        <label className="field">
          Email
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label className="field">
          Password
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </label>
        {err && <p className="error">{err}</p>}
        <button className="primary" type="submit">Log in</button>
        <p className="small">
          New here? <a href="/signup">Create an account</a>
        </p>
      </form>
    </main>
  );
}
