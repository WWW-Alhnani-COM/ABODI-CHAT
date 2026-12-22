import { createServer } from "node:http";
import { createHash } from "node:crypto";
import next from "next";
import { Pool } from "@neondatabase/serverless";
import { WebSocketServer, WebSocket } from "ws";
import { parseClientMessage } from "./server/live-protocol.mjs";
import { RATE_LIMITS, SlidingWindowRateLimiter, getClientIp } from "./server/rate-limit.mjs";

const dev = process.env.NODE_ENV !== "production";
const hostname = "0.0.0.0";
const port = Number(process.env.PORT || 3000);
const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
const socketsByRoom = new Map();
const websocketConnectionLimiter = new SlidingWindowRateLimiter(RATE_LIMITS.websocket);

const hash = (value) => createHash("sha256").update(value, "utf8").digest("hex");
const send = (socket, payload) => {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
};
const broadcast = (roomId, sender, payload) => {
  for (const socket of socketsByRoom.get(roomId) ?? []) {
    if (socket !== sender) send(socket, payload);
  }
};
const parseCookie = (header, name) => {
  const item = (header ?? "").split(";").map((part) => part.trim()).find((part) => part.startsWith(name + "="));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : null;
};

await app.prepare();
const server = createServer((req, res) => handle(req, res));
const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

server.on("upgrade", async (request, socket, head) => {
  const requestUrl = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
  if (requestUrl.pathname !== "/ws") {
    if (dev) return;
    socket.destroy();
    return;
  }

  const origin = request.headers.origin;
  const expectedOrigin = `${request.headers["x-forwarded-proto"] === "https" ? "https" : "http"}://${request.headers.host}`;
  if (!origin || origin !== expectedOrigin) {
    socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    socket.destroy();
    return;
  }

  const connectionLimit = websocketConnectionLimiter.consume(getClientIp(request.headers));
  if (!connectionLimit.allowed) {
    socket.write(
      `HTTP/1.1 429 Too Many Requests\\r\\nRetry-After: ${connectionLimit.retryAfterSeconds}\\r\\nConnection: close\\r\\n\\r\\n`,
    );
    socket.destroy();
    return;
  }

  const token = parseCookie(request.headers.cookie, "abodi_session");
  if (!token) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }

  try {
    const result = await pool.query(
      `SELECT m.id AS member_id, m.room_id, m.participant_slot
       FROM room_members m JOIN rooms r ON r.id = m.room_id
       WHERE m.session_token_hash = $1 AND m.session_expires_at > now()
         AND r.status = 'active' LIMIT 1`,
      [hash(token)],
    );
    const member = result.rows[0];
    if (!member) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      ws.roomId = member.room_id;
      ws.memberId = member.member_id;
      ws.slot = member.participant_slot;
      ws.sessionHash = hash(token);
      wss.emit("connection", ws, request);
    });
  } catch {
    socket.write("HTTP/1.1 503 Service Unavailable\r\n\r\n");
    socket.destroy();
  }
});

wss.on("connection", async (ws) => {
  const roomId = ws.roomId;
  const memberId = ws.memberId;
  let ready = false;
  const pendingMessages = [];
  let messageQueue = Promise.resolve();
  const queueMessage = (raw) => {
    messageQueue = messageQueue.then(async () => {
    const message = parseClientMessage(raw.toString());
    if (!message) {
      send(ws, { type: "error", message: "صيغة الرسالة غير صالحة أو تجاوزت الحد المسموح." });
      return;
    }

    const content = message.content;
    try {
      const activeSession = await pool.query(
        `SELECT 1 FROM room_members m JOIN rooms r ON r.id = m.room_id
         WHERE m.id = $1 AND m.room_id = $2 AND m.session_token_hash = $3
           AND m.session_expires_at > now() AND r.status = 'active' LIMIT 1`,
        [memberId, roomId, ws.sessionHash],
      );
      if (!activeSession.rowCount) {
        ws.close(4401, "Session expired");
        return;
      }
      if (message.type === "draft" || message.type === "clear") {
        const nextContent = message.type === "clear" ? "" : content;
        await pool.query(
          `INSERT INTO live_drafts (room_id, member_id, content, updated_at)
           VALUES ($1, $2, $3, now())
           ON CONFLICT (member_id) DO UPDATE SET content = EXCLUDED.content, updated_at = now()`,
          [roomId, memberId, nextContent],
        );
        broadcast(roomId, ws, { type: message.type, content: nextContent, participantSlot: ws.slot });
        return;
      }

      if (message.type === "complete") {
        if (!content.trim()) {
          send(ws, { type: "error", message: "اكتب نصاً قبل إنهاء الكتابة." });
          return;
        }
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const member = await client.query(
            `SELECT id FROM room_members
             WHERE id = $1 AND room_id = $2 AND session_expires_at > now()
             FOR UPDATE`,
            [memberId, roomId],
          );
          if (!member.rowCount) throw new Error("Session expired");
          await client.query(
            `UPDATE rooms SET last_completed_message = $1,
               last_completed_by_member_id = $2, last_completed_at = now(), updated_at = now()
             WHERE id = $3 AND status = 'active'`,
            [content, memberId, roomId],
          );
          await client.query(
            `INSERT INTO live_drafts (room_id, member_id, content, updated_at)
             VALUES ($1, $2, '', now())
             ON CONFLICT (member_id) DO UPDATE SET content = '', updated_at = now()`,
            [roomId, memberId],
          );
          await client.query("COMMIT");
          send(ws, { type: "completed", content, participantSlot: ws.slot });
          broadcast(roomId, ws, { type: "completed", content, participantSlot: ws.slot });
        } catch (error) {
          await client.query("ROLLBACK").catch(() => undefined);
          send(ws, { type: "error", message: error instanceof Error ? error.message : "تعذر إنهاء الكتابة." });
        } finally {
          client.release();
        }
        return;
      }

      send(ws, { type: "error", message: "Unknown message type." });
    } catch {
      send(ws, { type: "error", message: "تعذر حفظ المسودة." });
    }
    }).catch(() => send(ws, { type: "error", message: "تعذر معالجة الرسالة." }));
  };
  ws.on("message", (raw) => {
    if (!ready) {
      pendingMessages.push(raw);
      return;
    }
    queueMessage(raw);
  });
  if (!socketsByRoom.has(roomId)) socketsByRoom.set(roomId, new Set());
  socketsByRoom.get(roomId).add(ws);

  try {
    const result = await pool.query(
      `SELECT r.last_completed_message, r.last_completed_at,
              own.content AS own_draft, peer.content AS peer_draft
       FROM rooms r
       LEFT JOIN live_drafts own ON own.room_id = r.id AND own.member_id = $2
       LEFT JOIN room_members peer_member ON peer_member.room_id = r.id AND peer_member.participant_slot <> $3
       LEFT JOIN live_drafts peer ON peer.room_id = r.id AND peer.member_id = peer_member.id
       WHERE r.id = $1 AND r.status = 'active'`,
      [roomId, memberId, ws.slot],
    );
    if (!result.rows[0]) {
      ws.close(4404, "Room unavailable");
      return;
    }
    const row = result.rows[0];
    send(ws, {
      type: "snapshot",
      lastCompletedMessage: row.last_completed_message,
      lastCompletedAt: row.last_completed_at,
      ownDraft: row.own_draft ?? "",
      peerDraft: row.peer_draft ?? "",
      peerConnected: [...(socketsByRoom.get(roomId) ?? [])].some((peerSocket) => peerSocket !== ws && peerSocket.slot !== ws.slot),
    });
    ready = true;
    for (const pending of pendingMessages.splice(0)) queueMessage(pending);
    broadcast(roomId, ws, { type: "presence", connected: true });
  } catch {
    ws.close(1011, "Unable to load room");
    return;
  }



  ws.on("close", () => {
    const roomSockets = socketsByRoom.get(roomId);
    roomSockets?.delete(ws);
    if (roomSockets?.size === 0) socketsByRoom.delete(roomId);
    if (roomSockets?.size) broadcast(roomId, ws, { type: "presence", connected: false });
  });
});

server.listen(port, hostname, () => {
  console.log(`ABODI CHAT listening on http://${hostname}:${port}`);
});
