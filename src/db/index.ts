import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { attachDatabasePool } from "@vercel/functions";
import * as schema from "./schema";

function getConnectionString(): string {
  const raw =
    process.env.DATABASE_URL ??
    process.env.POSTGRES_URL ??
    process.env.POSTGRES_PRISMA_URL ??
    process.env.DATABASE_URL_UNPOOLED ??
    process.env.POSTGRES_URL_NON_POOLING;

  if (!raw) {
    throw new Error(
      "Missing PostgreSQL connection string (DATABASE_URL / POSTGRES_URL)."
    );
  }

  try {
    const parsed = new URL(raw);
    const isLocal =
      parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (!isLocal) {
      // Strip sslmode so node-postgres uses our explicit rejectUnauthorized: false config
      parsed.searchParams.delete("sslmode");
    }
    return parsed.toString();
  } catch {
    return raw;
  }
}

function isRemoteConnection(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1";
  } catch {
    return true;
  }
}

let _pool: Pool | null = null;
let _db: ReturnType<typeof drizzle<typeof schema>> | null = null;

/**
 * Lazily returns the shared pg Pool and attaches it to Fluid Compute lifecycle.
 */
export function getPool(): Pool {
  if (!_pool) {
    const connectionString = getConnectionString();
    _pool = new Pool({
      connectionString,
      max: 10,
      ssl: isRemoteConnection(connectionString)
        ? { rejectUnauthorized: false }
        : undefined,
    });
    attachDatabasePool(_pool);
  }
  return _pool;
}

/**
 * Lazily returns the Drizzle ORM client without Proxy wrappers (build-safe).
 */
export function getDb() {
  if (!_db) {
    _db = drizzle(getPool(), { schema });
  }
  return _db;
}

export { schema };
