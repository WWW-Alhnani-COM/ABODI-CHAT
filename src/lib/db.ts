import "server-only";
import { Pool } from "@neondatabase/serverless";

const globalForDb = globalThis as typeof globalThis & {
  abodiPool?: Pool;
};

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  return new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
  });
}

export const db = globalForDb.abodiPool ?? createPool();

if (process.env.NODE_ENV !== "production") {
  globalForDb.abodiPool = db;
}
