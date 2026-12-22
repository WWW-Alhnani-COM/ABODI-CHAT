import "server-only";
import { Pool } from "@neondatabase/serverless";

const globalForDb = globalThis as typeof globalThis & {
  abodiPool?: Pool;
};

export function getDb() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  if (!globalForDb.abodiPool) {
    globalForDb.abodiPool = new Pool({
      connectionString,
      max: 5,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
    });
  }

  return globalForDb.abodiPool;
}
