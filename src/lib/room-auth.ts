import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const SESSION_COOKIE = "abodi_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

export function createSecret() {
  return randomBytes(32).toString("base64url");
}

export function hashSecret(secret: string) {
  return createHash("sha256").update(secret, "utf8").digest("hex");
}

export function setSessionCookie(response: NextResponse, token: string) {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getCurrentMember() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const result = await getDb().query(
    `SELECT m.id AS member_id, m.room_id, m.participant_slot
     FROM room_members m
     JOIN rooms r ON r.id = m.room_id
     WHERE m.session_token_hash = $1
       AND m.session_expires_at > now()
       AND r.status = 'active'
     LIMIT 1`,
    [hashSecret(token)],
  );

  return (result.rows[0] as {
    member_id: string;
    room_id: string;
    participant_slot: number;
  } | undefined) ?? null;
}

export function hasSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host");
  const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProtocol || request.nextUrl.protocol.replace(/:$/, "");
  const proxyAwareOrigin = host ? `${protocol}://${host}` : null;

  return origin === request.nextUrl.origin || origin === proxyAwareOrigin;
}

export function isValidInviteToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{40,50}$/.test(value);
}
