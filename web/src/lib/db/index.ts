import "server-only";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { dataDir, env } from "@/lib/env";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

type DbState = {
  db: Db;
  migrate: () => Promise<void>;
  close: () => Promise<void>;
};

// Next can evaluate this module more than once in one process (route bundles,
// instrumentation, hot reload). The connection lives on globalThis so there is
// only ever one, which matters most for the single-connection embedded database.
type Globals = {
  __trialcutDb?: DbState;
  __trialcutDbReady?: Promise<void>;
};
const globals = globalThis as unknown as Globals;

const MIGRATIONS = path.join(process.cwd(), "drizzle");

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * The embedded database can only be open in one process. A second one fails
 * with a clear message instead of corrupting the files.
 */
function takeEmbeddedLock(dir: string): void {
  const lockFile = `${dir}.lock`;
  const holder = (): number => {
    try {
      return Number(fs.readFileSync(lockFile, "utf8")) || 0;
    } catch {
      return 0;
    }
  };
  // A restarting dev server can overlap with the one it replaces for a moment.
  for (let waited = 0; waited < 4000; waited += 200) {
    const pid = holder();
    if (!pid || pid === process.pid || !pidAlive(pid)) break;
    sleepSync(200);
  }
  const pid = holder();
  if (pid && pid !== process.pid && pidAlive(pid)) {
    throw new Error(
      `The embedded database is already open in process ${pid} (is the dev server running?). ` +
        "Stop it first, or set DATABASE_URL to use a Postgres server that allows several connections.",
    );
  }
  fs.writeFileSync(lockFile, String(process.pid));
  process.once("exit", () => {
    if (holder() === process.pid) fs.rmSync(lockFile, { force: true });
  });
}

function create(): DbState {
  const url = env.databaseUrl;
  if (url) {
    const client = postgres(url, { max: 10, onnotice: () => {} });
    const database = drizzlePostgres(client, { schema });
    return {
      db: database as unknown as Db,
      migrate: () => migratePostgres(database, { migrationsFolder: MIGRATIONS }),
      close: () => client.end({ timeout: 5 }),
    };
  }

  const dir = path.join(dataDir(), "pglite");
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  takeEmbeddedLock(dir);
  const client = new PGlite(dir);
  const database = drizzlePglite(client, { schema });
  return {
    db: database as unknown as Db,
    migrate: () => migratePglite(database, { migrationsFolder: MIGRATIONS }),
    close: () => client.close(),
  };
}

function state(): DbState {
  return (globals.__trialcutDb ??= create());
}

/**
 * The database. Connecting is lazy, so importing this module during `next build`
 * never opens a connection.
 */
export const db: Db = new Proxy({} as Db, {
  get(_target, prop) {
    const real = state().db;
    const value = Reflect.get(real, prop);
    return typeof value === "function" ? value.bind(real) : value;
  },
});

/** Applies pending migrations once per process. Safe to call from anywhere, any number of times. */
export function ensureDatabase(): Promise<void> {
  return (globals.__trialcutDbReady ??= state()
    .migrate()
    .catch((error: unknown) => {
      globals.__trialcutDbReady = undefined;
      throw error;
    }));
}

export async function closeDatabase(): Promise<void> {
  const current = globals.__trialcutDb;
  if (!current) return;
  globals.__trialcutDb = undefined;
  globals.__trialcutDbReady = undefined;
  await current.close();
}

export { schema };
