import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { RATE_LIMITS, SlidingWindowRateLimiter, getClientIp } from "../../../../server/rate-limit.mjs";
import {
  createSecret,
  hashSecret,
  hasSameOrigin,
  isValidInviteToken,
  setSessionCookie,
} from "@/lib/room-auth";

export const runtime = "nodejs";

const joinRoomLimiter = new SlidingWindowRateLimiter(RATE_LIMITS.joinRoom);

export async function POST(request: NextRequest) {
  if (!hasSameOrigin(request)) {
    return NextResponse.json({ error: "طلب غير صالح." }, { status: 403 });
  }

  const rateLimit = joinRoomLimiter.consume(getClientIp(request.headers));
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "تجاوزت الحد المسموح لمحاولات الانضمام. حاول لاحقاً." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "بيانات الدعوة غير صالحة." }, { status: 400 });
  }

  const token = (body as { token?: unknown } | null)?.token;
  if (!isValidInviteToken(token)) {
    return NextResponse.json({ error: "رمز الدعوة غير صالح." }, { status: 400 });
  }

  const inviteHash = hashSecret(token);
  const sessionToken = createSecret();
  const sessionHash = hashSecret(sessionToken);
  const client = await getDb().connect();

  try {
    await client.query("BEGIN");

    // Locking the room serializes all joins to that room. The invite row is
    // locked too, so a QR token can only be consumed once.
    const inviteResult = await client.query(
      `SELECT i.id AS invite_id, i.room_id, i.expires_at, i.consumed_at, r.status
       FROM room_invites i
       JOIN rooms r ON r.id = i.room_id
       WHERE i.token_hash = $1
       FOR UPDATE OF r, i`,
      [inviteHash],
    );

    const invite = inviteResult.rows[0] as {
      invite_id: string;
      room_id: string;
      expires_at: Date;
      consumed_at: Date | null;
      status: string;
    } | undefined;

    if (!invite || invite.status !== "active" || invite.consumed_at ||
        new Date(invite.expires_at).getTime() <= Date.now()) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "انتهت صلاحية الدعوة أو تم استخدامها." },
        { status: 410 },
      );
    }

    const occupied = await client.query(
      "SELECT 1 FROM room_members WHERE room_id = $1 AND participant_slot = 2 LIMIT 1",
      [invite.room_id],
    );

    if (occupied.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "الغرفة مكتملة؛ الحد الأقصى شخصان." },
        { status: 409 },
      );
    }

    await client.query(
      `INSERT INTO room_members
        (room_id, participant_slot, session_token_hash, session_expires_at)
       VALUES ($1, 2, $2, now() + interval '30 days')`,
      [invite.room_id, sessionHash],
    );

    await client.query(
      "UPDATE room_invites SET consumed_at = now() WHERE id = $1",
      [invite.invite_id],
    );

    await client.query("COMMIT");

    const response = NextResponse.json({
      roomId: invite.room_id,
      participantSlot: 2,
    });
    setSessionCookie(response, sessionToken);
    return response;
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json(
      { error: "تعذر الانضمام إلى الغرفة حالياً." },
      { status: 500 },
    );
  } finally {
    client.release();
  }
}
