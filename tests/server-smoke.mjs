import { spawn } from "node:child_process";
import { request as httpRequest } from "node:http";
import WebSocket from "ws";

const port = 3187;
const baseUrl = `http://localhost:${port}`;
const child = spawn(process.execPath, ["server.mjs"], {
  env: {
    ...process.env,
    NODE_ENV: "production",
    PORT: String(port),
    DATABASE_URL: "postgresql://test:test@127.0.0.1:5432/test?sslmode=disable",
    NEXT_TELEMETRY_DISABLED: "1",
  },
  stdio: "ignore",
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForHttp() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Server exited with code ${child.exitCode}`);
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch {
      // The server is still starting.
    }
    await sleep(500);
  }
  throw new Error("Custom server did not become ready within 20 seconds.");
}

function requestJoin() {
  return new Promise((resolve, reject) => {
    const request = httpRequest(`${baseUrl}/api/rooms/join`, {
      method: "POST",
      headers: { Origin: baseUrl, "Content-Type": "application/json" },
    }, (response) => {
      response.resume();
      resolve({ status: response.statusCode, headers: response.headers });
    });
    request.on("error", reject);
    request.end("{");
  });
}

function expectUpgradeStatus(origin, expectedStatus) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://localhost:${port}/ws`, {
      headers: { Origin: origin },
    });
    let settled = false;

    socket.on("unexpected-response", (_request, response) => {
      settled = true;
      socket.terminate();
      if (response.statusCode === expectedStatus) resolve();
      else reject(new Error(`Expected HTTP ${expectedStatus}, received ${response.statusCode}`));
    });
    socket.on("open", () => {
      if (settled) return;
      settled = true;
      socket.close();
      reject(new Error("WebSocket upgrade unexpectedly succeeded without a valid session."));
    });
    socket.on("error", (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
  });
}

try {
  await waitForHttp();

  for (let attempt = 0; attempt < 10; attempt += 1) {
    const response = await requestJoin();
    if (response.status !== 400) {
      throw new Error(`Expected QR join validation HTTP 400, received ${response.status}.`);
    }
  }
  const throttledJoin = await requestJoin();
  if (throttledJoin.status !== 429 || !throttledJoin.headers["retry-after"]) {
    throw new Error("QR join rate limit did not return HTTP 429 with Retry-After.");
  }

  await expectUpgradeStatus("https://invalid.example", 403);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await expectUpgradeStatus(baseUrl, 401);
  }
  await expectUpgradeStatus(baseUrl, 429);
  process.stdout.write("Custom server smoke test passed, including WebSocket rate limiting.\n");
} finally {
  child.kill("SIGTERM");
}
