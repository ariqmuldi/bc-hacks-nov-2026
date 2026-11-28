import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { randomBytes } from "node:crypto";
import path from "node:path";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";

type Holder = { promise?: Promise<Db>; mode?: "postgres" | "embedded" };

const migrationsFolder = path.join(process.cwd(), "drizzle");

function install(db: Db, mode: "postgres" | "embedded"): Db {
  const globalForDb = globalThis as unknown as { __loopDb?: Holder };
  globalForDb.__loopDb ??= {};
  globalForDb.__loopDb.promise = Promise.resolve(db);
  globalForDb.__loopDb.mode = mode;
  return db;
}

/**
 * A fresh database with the real migrations applied. It is also installed as the
 * app-wide handle, so code that calls getDb() (push delivery, for example) uses it
 * instead of the developer's local database.
 *
 * By default this is an in-memory embedded Postgres. To run the same tests against a
 * real server, set LOOP_TEST_DATABASE_URL to a connection string whose user may create
 * databases; each test file then gets its own throwaway database:
 *
 *   LOOP_TEST_DATABASE_URL=postgres://localhost:5432/postgres npm test
 */
export async function createTestDb(): Promise<Db> {
  const serverUrl = process.env.LOOP_TEST_DATABASE_URL;
  if (!serverUrl) {
    const connected = drizzle(new PGlite(), { schema });
    await migrate(connected, { migrationsFolder });
    return install(connected as unknown as Db, "embedded");
  }

  const { default: postgres } = await import("postgres");
  const pg = await import("drizzle-orm/postgres-js");
  const pgMigrator = await import("drizzle-orm/postgres-js/migrator");
  const name = `loop_test_${randomBytes(6).toString("hex")}`;
  const admin = postgres(serverUrl, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database "${name}"`);
  await admin.end({ timeout: 5 });

  const target = new URL(serverUrl);
  target.pathname = `/${name}`;
  const client = postgres(target.toString(), { max: 5, prepare: false, onnotice: () => {} });
  const connected = pg.drizzle(client, { schema });
  await pgMigrator.migrate(connected, { migrationsFolder });
  return install(connected as unknown as Db, "postgres");
}
