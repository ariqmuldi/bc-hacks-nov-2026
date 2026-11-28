import "server-only";
import type { SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import path from "node:path";
import { dataDir } from "@/lib/env";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbOrTx = Db | Tx;

type Holder = { promise?: Promise<Db>; mode?: "postgres" | "embedded" };
const globalForDb = globalThis as unknown as { __loopDb?: Holder };
const holder: Holder = (globalForDb.__loopDb ??= {});

const migrationsFolder = path.join(process.cwd(), "drizzle");

/** Arbitrary fixed id for the startup advisory lock. */
const BOOT_LOCK_ID = 5_667_001;

async function open(): Promise<Db> {
  if (process.env.NEXT_PHASE === "phase-production-build") {
    // Several build workers opening the embedded database at once would corrupt it,
    // and build-time data would go stale anyway. Read request data (cookies, params)
    // or call connection() before touching the database.
    throw new Error("The database was accessed during `next build`. Defer this read to request time.");
  }
  const { ensureSeeded } = await import("./seed");
  const url = process.env.DATABASE_URL;
  if (url) {
    const { default: postgres } = await import("postgres");
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");

    // Several server instances can start at the same moment (serverless cold starts).
    // A session-level advisory lock on one dedicated connection makes sure only one of
    // them migrates and seeds; the others wait, then find the work already done.
    const boot = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
    try {
      await boot`select pg_advisory_lock(${BOOT_LOCK_ID})`;
      const bootDb = drizzle(boot, { schema });
      await migrate(bootDb, { migrationsFolder });
      await ensureSeeded(bootDb as unknown as Db);
      await boot`select pg_advisory_unlock(${BOOT_LOCK_ID})`;
    } finally {
      await boot.end({ timeout: 5 });
    }

    const client = postgres(url, { max: 5, prepare: false, onnotice: () => {} });
    holder.mode = "postgres";
    return drizzle(client, { schema }) as unknown as Db;
  }

  if (process.env.VERCEL) {
    throw new Error(
      "DATABASE_URL is not set. The embedded database needs a writable disk, which this host doesn't have. " +
        "Add a Postgres database and set DATABASE_URL.",
    );
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const client = new PGlite(dataDir("pglite"));
  const connected = drizzle(client, { schema });
  await migrate(connected, { migrationsFolder });
  const db = connected as unknown as Db;
  await ensureSeeded(db);
  holder.mode = "embedded";
  return db;
}

/**
 * The shared database handle. With DATABASE_URL set it connects to that Postgres;
 * otherwise it runs an embedded Postgres (PGlite) stored in ./.data, so the app
 * works with no setup. Migrations and demo data are applied on first use.
 */
export function getDb(): Promise<Db> {
  holder.promise ??= open().catch((error: unknown) => {
    holder.promise = undefined;
    throw error;
  });
  return holder.promise;
}

export function databaseMode(): "postgres" | "embedded" | "unknown" {
  return holder.mode ?? (process.env.DATABASE_URL ? "postgres" : "unknown");
}

/**
 * Runs raw SQL and returns plain rows on either driver.
 *
 * The two drivers parse some types differently, so in raw SQL always:
 *   - cast counts and sums: `count(*)::int`, `sum(x)::int`, `avg(x)::float8`
 *   - return instants as epoch milliseconds: `(extract(epoch from t) * 1000)::float8`
 */
export async function rows<T>(db: DbOrTx, query: SQL): Promise<T[]> {
  const result: unknown = await db.execute(query);
  if (Array.isArray(result)) return result as T[];
  if (result !== null && typeof result === "object" && "rows" in result) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

export { schema };
