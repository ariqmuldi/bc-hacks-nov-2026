// Deletes the embedded database and every stored file, for a clean local start.
// Does nothing to a Postgres server configured through DATABASE_URL.
import fs from "node:fs";
import path from "node:path";
import { dataDir, env } from "@/lib/env";

const dir = dataDir();
if (env.databaseUrl) {
  console.log("DATABASE_URL is set. Drop and recreate that database yourself; only local files are removed here.");
}
for (const name of ["pglite", "pglite.lock", "storage", "tmp"]) {
  fs.rmSync(path.join(dir, name), { recursive: true, force: true });
}
console.log(`Cleared ${dir}. The schema is recreated the next time the app starts.`);
