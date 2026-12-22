export class FixedWindowRateLimiter {
  constructor({ limit, windowMs, maxKeys = 10_000 }) {
    if (!Number.isInteger(limit) || limit < 1) throw new TypeError("limit must be a positive integer");
    if (!Number.isFinite(windowMs) || windowMs < 1) throw new TypeError("windowMs must be positive");
    this.limit = limit;
    this.windowMs = windowMs;
    this.maxKeys = maxKeys;
    this.entries = new Map();
    this.operations = 0;
  }

  consume(key, now = Date.now()) {
    const normalizedKey = String(key || "unknown");
    let entry = this.entries.get(normalizedKey);

    if (!entry || now - entry.windowStart >= this.windowMs || now < entry.windowStart) {
      entry = { windowStart: now, count: 0 };
      this.entries.set(normalizedKey, entry);
    }

    this.operations += 1;
    if (this.operations % 256 === 0 || this.entries.size > this.maxKeys) {
      this.prune(now);
    }

    if (entry.count >= this.limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.windowStart + this.windowMs - now) / 1000)),
      };
    }

    entry.count += 1;
    return {
      allowed: true,
      remaining: this.limit - entry.count,
      retryAfterSeconds: 0,
    };
  }

  prune(now = Date.now()) {
    for (const [key, entry] of this.entries) {
      if (now - entry.windowStart >= this.windowMs || now < entry.windowStart) {
        this.entries.delete(key);
      }
    }

    if (this.entries.size > this.maxKeys) {
      const excess = this.entries.size - this.maxKeys;
      let removed = 0;
      for (const key of this.entries.keys()) {
        this.entries.delete(key);
        removed += 1;
        if (removed >= excess) break;
      }
    }
  }
}

export function getClientIp(headers) {
  const readHeader = (name) => {
    if (typeof headers?.get === "function") return headers.get(name);
    const value = headers?.[name] ?? headers?.[name.toLowerCase()];
    return Array.isArray(value) ? value[0] : value;
  };

  const forwardedFor = readHeader("x-forwarded-for");
  const firstForwardedIp = forwardedFor?.split(",")[0]?.trim();
  if (firstForwardedIp) return firstForwardedIp;

  const realIp = readHeader("x-real-ip")?.trim();
  return realIp || "unknown";
}

export const RATE_LIMITS = Object.freeze({
  createRoom: { limit: 5, windowMs: 10 * 60 * 1000 },
  joinRoom: { limit: 10, windowMs: 10 * 60 * 1000 },
  websocket: { limit: 5, windowMs: 60 * 1000 },
});
