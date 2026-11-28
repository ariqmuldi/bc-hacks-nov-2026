import { defineConfig } from "drizzle-kit";

// Used only by `npm run db:generate` to turn src/lib/db/schema.ts into SQL
// migrations under ./drizzle. The app applies those migrations itself at startup.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
});
