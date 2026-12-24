import { requireUser } from "@/lib/auth";
import { CITY_CENTERS } from "@/lib/domain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface Weather {
  temp: number;
  rain: boolean;
}

const cache = new Map<string, { at: number; w: Weather | null }>();

async function weather(city: string): Promise<Weather | null> {
  const hit = cache.get(city);
  if (hit && Date.now() - hit.at < 15 * 60_000) return hit.w;
  const c = CITY_CENTERS[city];
  let w: Weather | null = null;
  try {
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lng}&current=temperature_2m,precipitation,weather_code`, { signal: AbortSignal.timeout(2000) });
    const j = await res.json();
    w = { temp: Math.round(j.current.temperature_2m), rain: j.current.precipitation > 0 || (j.current.weather_code >= 51 && j.current.weather_code <= 82) };
  } catch {
    w = null;
  }
  cache.set(city, { at: Date.now(), w });
  return w;
}

export async function GET(): Promise<Response> {
  const u = await requireUser();
  if (u instanceof Response) return u;
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()));
  const w = await weather(u.city);
  const chips: string[] = [];
  let headline: string;
  if (hour < 11) {
    headline = "Good morning";
    chips.push("A light South Indian breakfast under ₹200", "Something with filter coffee vibes, quick delivery");
  } else if (hour < 16) {
    headline = "Lunch time";
    chips.push("A filling lunch under ₹300 in 30 minutes", "Biryani for two, medium spicy");
  } else if (hour < 19) {
    headline = "Evening snack o'clock";
    chips.push("Street food snack under ₹150", "Kuch chatpata bhejo, jaldi");
  } else {
    headline = "Dinner time";
    chips.push("Order something spicy under ₹300 that arrives in 30 minutes", "A light healthy dinner");
  }
  if (w?.rain) chips.unshift("It's raining, send something hot and comforting");
  else if (w && w.temp >= 33) chips.unshift("It's hot out, something cool and light");
  chips.push("My usual, please");
  return Response.json({ headline, weather: w, city: u.city, chips: chips.slice(0, 4) });
}
