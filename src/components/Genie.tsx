"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface Profile {
  name: string;
  diet: string;
  allergens: string[];
  city: string;
  address: string;
  budget: number;
}

interface CartItem {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

interface Cart {
  restaurant: { id: string; name: string } | null;
  items: CartItem[];
  item_count: number;
  total: number;
  eta_minutes: number | null;
}

interface Order {
  order_id: string;
  status: string;
  restaurant: { id: string; name: string };
  total: number;
  eta_minutes: number;
  minutes_remaining: number;
  can_cancel: boolean;
}

interface ToolTrace {
  id: string;
  name: string;
  input: unknown;
  output?: unknown;
  ok?: boolean;
  ms?: number;
}

type Block = { kind: "text"; text: string } | { kind: "tool"; trace: ToolTrace } | { kind: "guard"; text: string };

interface Message {
  id: string;
  role: "user" | "genie" | "status";
  blocks: Block[];
  meta?: string;
}

const STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const STEP_LABEL: Record<string, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Cooking",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

const TOOL_LABEL: Record<string, string> = {
  search_restaurants: "Searched restaurants",
  get_menu: "Read a menu",
  add_to_cart: "Added to cart",
  update_cart_item: "Updated cart",
  clear_cart: "Cleared cart",
  view_cart: "Checked cart",
  preview_order: "Prepared order preview",
  place_order: "Placed order",
  track_order: "Tracked order",
  cancel_order: "Cancelled order",
  get_order_history: "Looked at past orders",
  get_profile: "Read your profile",
};

function uid(): string {
  return Math.random().toString(36).slice(2);
}

function renderInline(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>));
}

function RichText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="rich">
      {lines.map((l, i) => {
        const bullet = l.match(/^\s*[*•]\s+(.*)$/) ?? l.match(/^\s*-\s+(.*)$/);
        if (bullet) return <p key={i} className="li">{renderInline(bullet[1])}</p>;
        if (!l.trim()) return <br key={i} />;
        return <p key={i}>{renderInline(l)}</p>;
      })}
    </div>
  );
}

function summarise(input: unknown): string {
  if (!input || typeof input !== "object") return "";
  return Object.entries(input as Record<string, unknown>)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
    .join(", ");
}

function ToolChip({ t }: { t: ToolTrace }) {
  const [open, setOpen] = useState(false);
  const state = t.ok === undefined ? "running" : t.ok ? "ok" : "fail";
  const err = t.ok === false ? (t.output as { error?: { message?: string } })?.error?.message : undefined;
  return (
    <div className={`tool ${state}`}>
      <button className="tool-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="dot" aria-hidden />
        <span className="tool-name">{TOOL_LABEL[t.name] ?? t.name}</span>
        <code>{t.name}</code>
        {t.ms !== undefined && <span className="ms">{t.ms} ms</span>}
      </button>
      {err && <p className="tool-err">{err}</p>}
      {open && (
        <div className="tool-body">
          <p className="small">Input: {summarise(t.input) || "none"}</p>
          <pre>{JSON.stringify(t.output, null, 2)?.slice(0, 4000)}</pre>
        </div>
      )}
    </div>
  );
}

function Ticket({ cart, onClear }: { cart: Cart | null; onClear: () => void }) {
  if (!cart || !cart.items.length) {
    return (
      <div className="ticket empty">
        <p className="ticket-title display">Your ticket is empty</p>
        <p className="small">Dishes Genie adds show up here, priced, as they happen.</p>
      </div>
    );
  }
  return (
    <div className="ticket">
      <p className="ticket-title display">{cart.restaurant?.name}</p>
      <p className="small">{cart.restaurant?.id}</p>
      <ul>
        {cart.items.map((i) => (
          <li key={i.dish_id}>
            <span className="qty">{i.quantity}x</span>
            <span className="iname">{i.name}</span>
            <span className="amt">₹{i.line_total}</span>
          </li>
        ))}
      </ul>
      <div className="ticket-total">
        <span>Total</span>
        <span className="display">₹{cart.total}</span>
      </div>
      {cart.eta_minutes !== null && <p className="small">Arrives in about {cart.eta_minutes} min</p>}
      {cart.total > 2000 && <p className="flag">Above ₹2,000: Genie will ask you twice.</p>}
      <button className="ghost small-btn" onClick={onClear}>Clear ticket</button>
    </div>
  );
}

function Tracker({ order }: { order: Order }) {
  const idx = STEPS.indexOf(order.status);
  return (
    <div className="tracker" aria-live="polite">
      <p className="display tracker-title">
        {order.status === "CANCELLED" ? "Order cancelled" : order.status === "DELIVERED" ? "Delivered. Enjoy!" : `${STEP_LABEL[order.status]} at ${order.restaurant.name}`}
      </p>
      {order.status !== "CANCELLED" && (
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s} className={i < idx ? "done" : i === idx ? "now" : ""}>
              {STEP_LABEL[s]}
            </li>
          ))}
        </ol>
      )}
      <p className="small">
        {order.order_id}, ₹{order.total}
        {order.minutes_remaining > 0 ? `, about ${order.minutes_remaining} min left` : ""}
      </p>
    </div>
  );
}

export default function Genie({ profile, llmReady }: { profile: Profile; llmReady: boolean }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [cart, setCart] = useState<Cart | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [chips, setChips] = useState<string[]>([]);
  const [headline, setHeadline] = useState("");
  const [listening, setListening] = useState(false);
  const [speak, setSpeak] = useState(false);
  const [voiceOk, setVoiceOk] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const source = useRef<EventSource | null>(null);
  const recog = useRef<any>(null);

  useEffect(() => {
    fetch("/api/cart").then(async (r) => {
      if (!r.ok) return;
      const j = await r.json();
      setCart(j.cart);
      const live = j.orders?.find((o: Order) => o.status !== "DELIVERED" && o.status !== "CANCELLED");
      if (live) watchOrder(live);
    });
    fetch("/api/suggestions").then(async (r) => {
      if (!r.ok) return;
      const j = await r.json();
      setChips(j.chips);
      setHeadline(`${j.headline} in ${j.city}${j.weather ? `, ${j.weather.temp}°C${j.weather.rain ? " and raining" : ""}` : ""}`);
    });
    setVoiceOk(typeof window !== "undefined" && ("webkitSpeechRecognition" in window || "SpeechRecognition" in window));
    return () => source.current?.close();
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const pushStatus = useCallback((text: string) => {
    setMessages((m) => [...m, { id: uid(), role: "status", blocks: [{ kind: "text", text }] }]);
  }, []);

  const watchOrder = useCallback(
    (o: Order) => {
      setOrder(o);
      source.current?.close();
      if (o.status === "DELIVERED" || o.status === "CANCELLED") return;
      const es = new EventSource(`/api/orders/stream?id=${encodeURIComponent(o.order_id)}`);
      source.current = es;
      let lastStatus = o.status;
      es.addEventListener("status", (ev) => {
        const next: Order = JSON.parse((ev as MessageEvent).data);
        setOrder(next);
        if (next.status !== lastStatus) {
          lastStatus = next.status;
          pushStatus(`${next.restaurant.name}: ${STEP_LABEL[next.status]}${next.minutes_remaining ? `, about ${next.minutes_remaining} min to go` : ""}`);
        }
      });
      es.addEventListener("end", () => es.close());
      es.addEventListener("failure", () => es.close());
    },
    [pushStatus],
  );

  const send = async (text: string) => {
    const msg = text.trim();
    if (!msg || busy) return;
    setInput("");
    setBusy(true);
    const genieId = uid();
    setMessages((m) => [...m, { id: uid(), role: "user", blocks: [{ kind: "text", text: msg }] }, { id: genieId, role: "genie", blocks: [] }]);
    const update = (fn: (blocks: Block[]) => Block[], meta?: string) =>
      setMessages((m) => m.map((x) => (x.id === genieId ? { ...x, blocks: fn(x.blocks), meta: meta ?? x.meta } : x)));
    let spoken = "";
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversation_id: conversationId, message: msg }) });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        update((b) => [...b, { kind: "text", text: j.error ?? "Genie could not answer. Try again." }]);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const e = JSON.parse(line);
          if (e.type === "conversation") setConversationId(e.id);
          else if (e.type === "text") {
            spoken += e.delta;
            update((b) => {
              const last = b[b.length - 1];
              if (last?.kind === "text") return [...b.slice(0, -1), { kind: "text", text: last.text + e.delta }];
              return [...b, { kind: "text", text: e.delta.replace(/^\n+/, "") }];
            });
          } else if (e.type === "tool_call") update((b) => [...b, { kind: "tool", trace: { id: e.id, name: e.name, input: e.input } }]);
          else if (e.type === "tool_result")
            update((b) => b.map((x) => (x.kind === "tool" && x.trace.id === e.id ? { kind: "tool", trace: { ...x.trace, output: e.output, ok: e.ok, ms: e.ms } } : x)));
          else if (e.type === "guardrail") update((b) => [...b, { kind: "guard", text: e.message }]);
          else if (e.type === "cart") setCart(e.cart);
          else if (e.type === "order") watchOrder(e.order);
          else if (e.type === "done") update((b) => b, `${e.usage.tool_calls} tool calls, ${(e.usage.latency_ms / 1000).toFixed(1)} s`);
          else if (e.type === "error") update((b) => [...b, { kind: "text", text: e.message }]);
        }
      }
    } catch {
      update((b) => [...b, { kind: "text", text: "Connection dropped. Your cart is safe; send the message again." }]);
    } finally {
      setBusy(false);
      if (speak && spoken && "speechSynthesis" in window) {
        const u = new SpeechSynthesisUtterance(spoken.replace(/\*\*/g, "").replace(/₹/g, "rupees "));
        u.lang = "en-IN";
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      }
    }
  };

  const clearCart = async () => {
    await send("Please clear my cart.");
  };

  const toggleMic = () => {
    if (listening) {
      recog.current?.stop();
      return;
    }
    const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!SR) return;
    const r = new SR();
    r.lang = "en-IN";
    r.interimResults = true;
    r.onresult = (ev: any) => {
      const text = Array.from(ev.results as ArrayLike<any>).map((x: any) => x[0].transcript).join(" ");
      setInput(text);
      if (ev.results[ev.results.length - 1].isFinal) {
        r.stop();
        void send(text);
      }
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recog.current = r;
    setListening(true);
    setSpeak(true);
    r.start();
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    location.href = "/";
  };

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand display">twiggy <em>genie</em></span>
        <span className="profile-line">
          {profile.diet === "nonveg" ? "Non veg" : profile.diet === "jain" ? "Jain" : profile.diet === "eggetarian" ? "Eggetarian" : "Vegetarian"}
          {profile.allergens.length ? `, no ${profile.allergens.map((a) => a.replace("_", " ")).join(", ")}` : ""}, {profile.city}, ₹{profile.budget} budget
        </span>
        <nav>
          <a href="/profile">Profile and MCP</a>
          <button className="linkish" onClick={logout}>Log out</button>
        </nav>
      </header>
      <div className="workspace">
        <section className="chat">
          <div className="scroll" ref={scroller}>
            {!messages.length && (
              <div className="intro">
                <h1 className="display">{headline || "What are you hungry for?"}</h1>
                <p>Tell Genie what you feel like. It shows you a priced ticket and waits for your yes before ordering.</p>
                {!llmReady && <p className="error">The language model is not configured on this server yet.</p>}
                <div className="chips">
                  {chips.map((c) => (
                    <button key={c} onClick={() => send(c)}>{c}</button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`msg ${m.role}`}>
                {m.blocks.map((b, i) =>
                  b.kind === "tool" ? <ToolChip key={i} t={b.trace} /> : b.kind === "guard" ? <p key={i} className="guard">Guardrail: {b.text}</p> : <RichText key={i} text={b.text} />,
                )}
                {m.role === "genie" && !m.blocks.length && <p className="thinking">Genie is thinking</p>}
                {m.meta && <p className="meta">{m.meta}</p>}
              </div>
            ))}
          </div>
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
          >
            {voiceOk && (
              <button type="button" className={listening ? "mic on" : "mic"} onClick={toggleMic} aria-label={listening ? "Stop listening" : "Speak your order"}>
                {listening ? "Listening" : "Speak"}
              </button>
            )}
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Kuch spicy under ₹300, no peanuts" maxLength={1000} aria-label="Message Genie" />
            <button className="primary" disabled={busy || !input.trim()}>Send</button>
          </form>
          {voiceOk && (
            <label className="speak-toggle small">
              <input type="checkbox" checked={speak} onChange={(e) => setSpeak(e.target.checked)} /> Read replies aloud
            </label>
          )}
        </section>
        <aside className="side">
          <Ticket cart={cart} onClear={clearCart} />
          {order && <Tracker order={order} />}
        </aside>
      </div>
    </div>
  );
}
