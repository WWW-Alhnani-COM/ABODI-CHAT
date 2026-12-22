import test from "node:test";
import assert from "node:assert/strict";
import { getClientIp, FixedWindowRateLimiter } from "../src/lib/rate-limit.mjs";

test("allows the configured number of attempts and rejects the next one", () => {
  const limiter = new FixedWindowRateLimiter({ limit: 2, windowMs: 1_000 });
  assert.equal(limiter.consume("198.51.100.1", 10_000).allowed, true);
  assert.equal(limiter.consume("198.51.100.1", 10_001).allowed, true);
  const rejected = limiter.consume("198.51.100.1", 10_002);
  assert.equal(rejected.allowed, false);
  assert.equal(rejected.remaining, 0);
  assert.equal(rejected.retryAfterSeconds, 1);
});

test("starts a new window after expiry", () => {
  const limiter = new FixedWindowRateLimiter({ limit: 1, windowMs: 1_000 });
  assert.equal(limiter.consume("client", 5_000).allowed, true);
  assert.equal(limiter.consume("client", 5_500).allowed, false);
  assert.equal(limiter.consume("client", 6_000).allowed, true);
});

test("tracks different client keys independently", () => {
  const limiter = new FixedWindowRateLimiter({ limit: 1, windowMs: 1_000 });
  assert.equal(limiter.consume("client-a", 1_000).allowed, true);
  assert.equal(limiter.consume("client-b", 1_000).allowed, true);
  assert.equal(limiter.consume("client-a", 1_001).allowed, false);
});

test("extracts the first proxy address and safely handles missing headers", () => {
  const headers = new Headers({ "x-forwarded-for": "198.51.100.4, 10.0.0.2" });
  assert.equal(getClientIp(headers), "198.51.100.4");
  assert.equal(getClientIp(new Headers({ "x-real-ip": "203.0.113.8" })), "203.0.113.8");
  assert.equal(getClientIp(new Headers()), "unknown");
  assert.equal(getClientIp({ "x-forwarded-for": "192.0.2.9, 10.0.0.4" }), "192.0.2.9");
  assert.equal(getClientIp({ "x-real-ip": "203.0.113.10" }), "203.0.113.10");
});
