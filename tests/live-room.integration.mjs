import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { request as httpRequest } from "node:http";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { Pool } from "@neondatabase/serverless";
import WebSocket from "ws";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) {
  console.error("TEST_DATABASE_URL is required for the database-backed integration test.");
  process.exit(2);
}

const port = Number(process.env.TEST_PORT || 3191);
const baseUrl = `http://127.0.0.1:${port}`;
const pool = new Pool({ connectionString: databaseUrl, max: 5 });
const server = spawn(process.execPath, ["server.mjs"], {
  env: {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    DATABASE_URL: databaseUrl,
    NEXT_TELEMETRY_DISABLED: "1",
  },
  stdio: "inherit",
});

const hash = (value) => createHash("sha256").update(value, "utf8").digest("hex");
const secret = () => randomBytes(32).toString("base64url");
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

function createClient(token) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
    headers: {
      Origin: baseUrl,
      Cookie: `abodi_session=${token}`,
    },
  });
  const messages = [];
  const waiters = [];
  socket.on("message", (raw) => {
    let message;
    try { message = JSON.parse(raw.toString()); } catch { return; }
    messages.push(message);
    for (let index = waiters.length - 1; index >= 0; index -= 1) {
      const waiter = waiters[index];
      if (waiter.predicate(message)) {
        waiters.splice(index, 1);
        clearTimeout(waiter.timer);
        waiter.resolve(message);
      }
    }
  });
  return {
    socket,
    messages,
    waitFor(predicate, timeoutMs = 8000) {
      const existing = messages.find(predicate);
      if (existing) return Promise.resolve(existing);
      return new Promise((resolve, reject) => {
        const waiter = {
          predicate,
          resolve,
          timer: setTimeout(() => {
            const index = waiters.indexOf(waiter);
            if (index >= 0) waiters.splice(index, 1);
            reject(new Error("Timed out waiting for WebSocket message."));
          }, timeoutMs),
        };
        waiters.push(waiter);
      });
    },
    send(message) {
      assert(socket.readyState === WebSocket.OPEN, "WebSocket is not open.");
      socket.send(JSON.stringify(message));
    },
    close() {
      if (socket.readyState === WebSocket.OPEN) socket.close();
      else socket.terminate();
    },
  };
}

function requestApi(path, { body } = {}) {
  return new Promise((resolve, reject) => {
    const request = httpRequest(new URL(path, baseUrl), {
      method: "POST",
      headers: {
        Origin: baseUrl,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
    }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        let parsed = null;
        try { parsed = raw ? JSON.parse(raw) : null; } catch { /* Non-JSON response. */ }
        resolve({ status: response.statusCode, headers: response.headers, body: parsed });
      });
    });
    request.on("error", reject);
    if (body !== undefined) request.write(body);
    request.end();
  });
}

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Server exited with code ${server.exitCode}.`);
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await delay(500);
  }
  throw new Error("Server did not become ready within 30 seconds.");
}

async function expectUnauthorizedSocket() {
  await new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
      headers: { Origin: baseUrl },
    });
    const timer = setTimeout(() => {
      socket.terminate();
      reject(new Error("Unauthenticated WebSocket did not receive an HTTP rejection."));
    }, 5000);
    socket.on("unexpected-response", (_request, response) => {
      clearTimeout(timer);
      socket.terminate();
      if (response.statusCode === 401) resolve();
      else reject(new Error(`Expected unauthenticated HTTP 401, got ${response.statusCode}.`));
    });
    socket.on("open", () => {
      clearTimeout(timer);
      socket.terminate();
      reject(new Error("Unauthenticated WebSocket unexpectedly connected."));
    });
    socket.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

let roomId;
const clients = [];
const rateLimitedRoomIds = [];
try {
  await waitForServer();

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await requestApi("/api/rooms");
    assert(response.status === 201, `Expected room creation HTTP 201, got ${response.status}.`);
    const created = response.body;
    rateLimitedRoomIds.push(created.roomId);
  }
  const blockedRoomCreation = await requestApi("/api/rooms");
  assert(blockedRoomCreation.status === 429, `Expected room creation rate limit HTTP 429, got ${blockedRoomCreation.status}.`);
  assert(blockedRoomCreation.headers["retry-after"], "Room creation rate limit did not include Retry-After.");

  const firstToken = secret();
  const secondToken = secret();
  const inviteToken = secret();

  const room = await pool.query("INSERT INTO rooms DEFAULT VALUES RETURNING id");
  roomId = room.rows[0].id;
  const first = await pool.query(
    `INSERT INTO room_members (room_id, participant_slot, session_token_hash, session_expires_at)
     VALUES ($1, 1, $2, now() + interval '1 hour') RETURNING id`,
    [roomId, hash(firstToken)],
  );
  const second = await pool.query(
    `INSERT INTO room_members (room_id, participant_slot, session_token_hash, session_expires_at)
     VALUES ($1, 2, $2, now() + interval '1 hour') RETURNING id`,
    [roomId, hash(secondToken)],
  );
  await pool.query(
    `INSERT INTO room_invites (room_id, token_hash, expires_at)
     VALUES ($1, $2, now() + interval '10 minutes')`,
    [roomId, hash(inviteToken)],
  );

  const firstClient = createClient(firstToken);
  clients.push(firstClient);
  await once(firstClient.socket, "open");
  await firstClient.waitFor((message) => message.type === "snapshot");

  const secondClient = createClient(secondToken);
  clients.push(secondClient);
  await once(secondClient.socket, "open");
  await secondClient.waitFor((message) => message.type === "snapshot");

  firstClient.send({ type: "draft", content: "مسودة العضو الأول" });
  secondClient.send({ type: "draft", content: "مسودة العضو الثاني" });
  await Promise.all([
    firstClient.waitFor((message) => message.type === "draft" && message.content === "مسودة العضو الثاني"),
    secondClient.waitFor((message) => message.type === "draft" && message.content === "مسودة العضو الأول"),
  ]);

  const drafts = await pool.query(
    "SELECT member_id, content FROM live_drafts WHERE room_id = $1 ORDER BY member_id",
    [roomId],
  );
  assert(drafts.rowCount === 2, "Expected exactly one independent draft row per participant.");
  const draftByMember = new Map(drafts.rows.map((row) => [row.member_id, row.content]));
  assert(draftByMember.get(first.rows[0].id) === "مسودة العضو الأول", "First member draft was overwritten.");
  assert(draftByMember.get(second.rows[0].id) === "مسودة العضو الثاني", "Second member draft was overwritten.");

  firstClient.send({ type: "clear", content: "" });
  await secondClient.waitFor((message) => message.type === "clear" && message.participantSlot === 1);
  const afterClear = await pool.query(
    "SELECT member_id, content FROM live_drafts WHERE room_id = $1",
    [roomId],
  );
  const cleared = new Map(afterClear.rows.map((row) => [row.member_id, row.content]));
  assert(cleared.get(first.rows[0].id) === "", "Clearing did not empty the first member's draft.");
  assert(cleared.get(second.rows[0].id) === "مسودة العضو الثاني", "Clearing one draft changed the other member's draft.");

  secondClient.send({ type: "complete", content: "الرسالة المكتملة من العضو الثاني" });
  await Promise.all([
    firstClient.waitFor((message) => message.type === "completed" && message.content === "الرسالة المكتملة من العضو الثاني"),
    secondClient.waitFor((message) => message.type === "completed" && message.content === "الرسالة المكتملة من العضو الثاني"),
  ]);
  const finalState = await pool.query(
    `SELECT r.last_completed_message, d.member_id, d.content
     FROM rooms r JOIN live_drafts d ON d.room_id = r.id
     WHERE r.id = $1`,
    [roomId],
  );
  assert(finalState.rows[0]?.last_completed_message === "الرسالة المكتملة من العضو الثاني", "Completed message was not stored as the room's latest message.");
  const finalDrafts = new Map(finalState.rows.map((row) => [row.member_id, row.content]));
  assert(finalDrafts.get(first.rows[0].id) === "", "Completing the second member's message changed the first member's draft.");
  assert(finalDrafts.get(second.rows[0].id) === "", "Completing a message did not clear its author's draft.");

  const thirdJoin = await requestApi("/api/rooms/join", { body: JSON.stringify({ token: inviteToken }) });
  assert(thirdJoin.status === 409, `Expected third participant to be rejected with HTTP 409, got ${thirdJoin.status}.`);

  await expectUnauthorizedSocket();

  console.log("Database-backed live room integration test passed:");
  console.log("- Two authenticated participants connected to the same room.");
  console.log("- Simultaneous drafts remained isolated in separate database rows.");
  console.log("- Clearing one draft did not affect the other.");
  console.log("- Completing a message updated the room's latest message and cleared only the author's draft.");
  console.log("- A third participant was rejected with HTTP 409.");
  console.log("- Room creation was throttled after five attempts from the same IP.");
  console.log("- Unauthenticated WebSocket access was rejected with HTTP 401.");
} finally {
  for (const client of clients) client.close();
  if (roomId) {
    await pool.query("DELETE FROM rooms WHERE id = $1", [roomId]).catch(() => undefined);
  }
  if (rateLimitedRoomIds.length) {
    await pool.query("DELETE FROM rooms WHERE id = ANY($1::uuid[])", [rateLimitedRoomIds]).catch(() => undefined);
  }
  await pool.end();
  server.kill("SIGTERM");
  await Promise.race([once(server, "exit"), delay(3000)]);
  if (server.exitCode === null) server.kill("SIGKILL");
}
