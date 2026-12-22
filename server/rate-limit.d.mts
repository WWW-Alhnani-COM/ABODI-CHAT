export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export class SlidingWindowRateLimiter {
  constructor(options: { limit: number; windowMs: number; maxKeys?: number });
  consume(key: string, now?: number): RateLimitResult;
  prune(now?: number): void;
}

export function getClientIp(headers: { get(name: string): string | null }): string;

export const RATE_LIMITS: Readonly<{
  createRoom: Readonly<{ limit: number; windowMs: number }>;
  joinRoom: Readonly<{ limit: number; windowMs: number }>;
  websocket: Readonly<{ limit: number; windowMs: number }>;
}>;
