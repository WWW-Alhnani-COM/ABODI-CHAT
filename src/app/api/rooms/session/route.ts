import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import {
  clearSessionCookie,\n  hasSameOrigin,
  getCurrentMember,
  hashSecret,
  SESSION_COOKIE,
} from "@/lib/room-auth";

export const runtime = "nodejs";

export async function GET() {
  const member = await getCurrentMember();
  if (!member) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  return NextResponse.json({
    authenticated: true,
    roomId: member.room_id,
    participantSlot: member.participant_slot,
  });
}

export async function DELETE(request: NextRequest) {\n  if (!hasSameOrigin(request)) {\n    return NextResponse.json({ error: "طلب غير صالح." }, { status: 403 });\n  }
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;

  if (token) {
    await getDb().query(
      "UPDATE room_members SET session_expires_at = now() WHERE session_token_hash = $1",
      [hashSecret(token)],
    );
  }

  const response = NextResponse.json({ authenticated: false });
  clearSessionCookie(response);
  return response;
}
