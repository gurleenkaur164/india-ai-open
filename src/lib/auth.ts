import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { getUser, type User } from "./commerce";

const COOKIE = "twiggy_session";

function secret(): Uint8Array {
  const s = process.env.AUTH_SECRET;
  if (!s && process.env.NODE_ENV === "production") throw new Error("AUTH_SECRET is not set");
  return new TextEncoder().encode(s || "local development secret, never used in production");
}

export async function startSession(userId: string): Promise<void> {
  const jwt = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuedAt().setExpirationTime("7d").sign(secret());
  const jar = await cookies();
  jar.set(COOKIE, jwt, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 7 });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    return payload.sub ? await getUser(payload.sub) : null;
  } catch {
    return null;
  }
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

export async function requireUser(): Promise<User | Response> {
  const u = await currentUser();
  return u ?? json({ error: "Please log in." }, 401);
}
