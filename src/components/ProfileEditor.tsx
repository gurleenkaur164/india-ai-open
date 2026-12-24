"use client";

import { useEffect, useState } from "react";
import { ProfileFields, type ProfileValue } from "./ProfileFields";

export default function ProfileEditor({ initial, email }: { initial: ProfileValue; email: string }) {
  const [p, setP] = useState<ProfileValue>(initial);
  const [msg, setMsg] = useState("");
  const [token, setToken] = useState("");
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(location.origin), []);

  const save = async () => {
    const res = await fetch("/api/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) });
    setMsg(res.ok ? "Profile saved." : (await res.json()).error);
  };
  const issue = async () => {
    const res = await fetch("/api/tokens", { method: "POST" });
    setToken((await res.json()).token);
  };
  const revoke = async () => {
    await fetch("/api/tokens", { method: "DELETE" });
    setToken("");
    setMsg("All MCP tokens revoked.");
  };
  const config = JSON.stringify(
    { mcpServers: { twiggy: { command: "npx", args: ["mcp-remote", `${origin}/mcp`, "-".repeat(2) + "header", `Authorization: Bearer ${token || "YOUR_TOKEN"}`] } } },
    null,
    2,
  );

  return (
    <main className="auth">
      <div className="welcome-card wide">
        <p className="small">
          <a href="/">Back to Genie</a>
        </p>
        <h1 className="display">Your profile</h1>
        <p className="small">Signed in as {email.endsWith("@twiggy.local") ? "a guest" : email}</p>
        <ProfileFields value={p} onChange={setP} />
        <button className="primary" onClick={save}>Save profile</button>
        {msg && <p className="note">{msg}</p>}
        <h2 className="display">Use Twiggy from Claude, Cursor or MCP Inspector</h2>
        <p>Create a personal token. It acts as you: same profile, same cart, same guardrails.</p>
        <div className="actions">
          <button onClick={issue}>Create MCP token</button>
          <button className="ghost" onClick={revoke}>Revoke all tokens</button>
        </div>
        {token && (
          <p className="token">
            <code>{token}</code>
            <span className="small">Copy it now; Twiggy stores only a hash.</span>
          </p>
        )}
        <p className="small">Server URL: <code>{origin}/mcp</code> (Streamable HTTP, header Authorization: Bearer token)</p>
        <pre className="code">{config}</pre>
      </div>
    </main>
  );
}
