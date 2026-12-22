import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  createSecret,
  hashSecret,
  hasSameOrigin,
  setSessionCookie,
} from "@/lib/room-auth";

export const runtime = "nodejs";

const INVITE_TTL_MINUTES = 10;

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "طلب غير صالح." }, { status: 403 });
  }

  const sessionToken = createSecret();
  const inviteToken = createSecret();
  const sessionHash = hashSecret(sessionToken);
  const inviteHash = hashSecret(inviteToken);
  const client = await getDb().connect();

  try {
    await client.query("BEGIN");

    const roomResult = await client.query(
      "INSERT INTO rooms DEFAULT VALUES RETURNING id",
    );
    const roomId = roomResult.rows[0].id as string;

    await client.query(
      `INSERT INTO room_members
        (room_id, participant_slot, session_token_hash, session_expires_at)
       VALUES ($1, 1, $2, now() + interval '30 days')`,
      [roomId, sessionHash],
    );

    await client.query(
      `INSERT INTO room_invites (room_id, token_hash, expires_at)
       VALUES ($1, $2, now() + ($3 * interval '1 minute'))`,
      [roomId, inviteHash, INVITE_TTL_MINUTES],
    );

    await client.query("COMMIT");

    const inviteUrl = new URL("/join", request.nextUrl.origin);
    inviteUrl.searchParams.set("token", inviteToken);

    const response = NextResponse.json({
      roomId,
      inviteUrl: inviteUrl.toString(),
      inviteExpiresInSeconds: INVITE_TTL_MINUTES * 60,
    }, { status: 201 });

    setSessionCookie(response, sessionToken);
    return response;
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json(
      { error: "تعذر إنشاء الغرفة حالياً." },
      { status: 500 },
    );
  } finally {
    client.release();
  }
}
