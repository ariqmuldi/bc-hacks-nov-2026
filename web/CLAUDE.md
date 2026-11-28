# CLAUDE.md — web

The Next.js web app for Loop, our BC Hacks project (product spec: `../PRD.md`). The sibling iOS app lives in `../mobile/`. Repo-wide git conventions are in `../CLAUDE.md`.

## Stack

- **Next.js 16** with the App Router (no `pages/` directory) and Turbopack
- **React 19**, **TypeScript** (strict)
- **Tailwind CSS 4**: global styles and theme tokens live in `src/app/globals.css`, and there is no `tailwind.config`
- `cacheComponents: true` and `partialPrefetching: true` are set in `next.config.ts`
- Package manager: **npm** (`package-lock.json` is committed)

## Read the docs first

Next.js 16 has breaking changes that may differ from your training data. Before writing Next.js code, read the relevant guide in `node_modules/next/dist/docs/` (start with `01-app/01-getting-started/`) and follow any deprecation notices.

## Commands (run from `web/`)

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server at http://localhost:3000 |
| `npm run lint` | ESLint |
| `npm run build` | Production build, which also type-checks |
| `npm test` | Vitest: services run against an in-memory database |
| `npm run typecheck` | Route types + `tsc`, faster than a full build |
| `npm run db:generate` | New SQL migration after editing `src/lib/db/schema.ts` |

Before calling a change done, run `npm run lint`, `npm test` and `npm run build`, and make sure all three pass.

## How this app is put together

Read `README.md` for the map of routes and integrations. The rules below are the ones that are easy to get wrong.

### Where code goes
- `src/lib/domain/`: business rules as pure functions (stamps, segments, guardrails, statistics). No database, no Next.js imports. Unit-test everything here.
- `src/lib/services/`: database-backed operations. Each takes `db` (or a transaction) and usually `now`, so tests can run them against an in-memory database at a chosen time. Pages and actions call services; they don't write queries inline unless the query is trivial.
- `src/lib/auth/dal.ts`: the only place that decides who is calling. Every page, action and route handler starts from `requireBusiness()`, `getSessionUser()`, `getStaffContext()` or the device-token helpers, and every action re-checks that the ids it was given belong to that caller.

### Database
- Postgres via Drizzle. With no `DATABASE_URL` the app uses PGlite (embedded) in `web/.data`; both must keep working, so there are rules for raw SQL (`rows()` in `src/lib/db/client.ts`):
  - cast counts and sums (`count(*)::int`, `sum(x)::int`, `avg(x)::float8`);
  - pass dates with `at(date)` from `src/lib/db/sql.ts`, never a bare `Date`;
  - select instants as epoch milliseconds, never raw timestamps.
- Inside `db.transaction(async (tx) => ...)` use `tx` for every query. Using `db` there deadlocks the embedded database.
- In a Drizzle query on a single table, a column interpolated into `sql\`...\`` is written without its table name. That silently breaks correlated subqueries (the inner and outer column look the same). Write those subqueries as raw SQL with explicit aliases.
- Schema changes: edit `src/lib/db/schema.ts`, run `npm run db:generate`, commit the new file in `drizzle/`. Migrations run at startup. Don't edit a migration that has shipped.
- Never open the database during `next build` (the client throws if you do).

### Rendering with Cache Components
- Page and layout default exports stay synchronous and wrap an async component in `<Suspense>`.
- Reading the clock or the database is request-time work. The auth helpers call `connection()` for you; on public pages call `await requestNow()` from `src/lib/request.ts` first. A stray `new Date()` before that shows up as a "Blocking Route" issue in the dev overlay.
- After a mutation in a Server Action, call `refresh()` from `next/cache` (or `redirect`).
- `error.tsx` receives `{ error, retry }`.

### Messaging
- Anything sent to a customer goes through `dispatchCampaignMessage` or `recordSentMessage`, so consent, the weekly cap, quiet hours and holdouts are applied in one place. Don't write to `cards.currentMessage` directly.
- Changing `cards.currentMessage` is what notifies a lock screen. Design and profile changes must not touch it.

### Charts
- Use the components in `src/components/charts/` (`ChartFrame` gives every chart a table view). One hue for magnitude, a legend for two or more series, values at bar tips, never two y-axes. Chart colors are the `series-*` tokens in `globals.css`.

## Project structure

```
src/
├── app/                  # routing only: pages, layouts and route handlers
│   ├── layout.tsx        # root layout (<html>, <body>, fonts, metadata)
│   ├── page.tsx          # "/"
│   ├── globals.css
│   ├── (marketing)/      # route group: organizes routes without changing the URL
│   ├── dashboard/
│   │   ├── page.tsx
│   │   ├── loading.tsx
│   │   ├── error.tsx
│   │   └── _components/  # private folder: components used only by this route
│   └── api/<name>/route.ts   # route handlers (only for external/webhook APIs)
├── components/           # shared React components (components/ui/ for primitives)
├── lib/                  # auth/, db/, domain/, services/, wallet/, push/ (see below)
├── hooks/                # shared client hooks (use-*.ts)
├── test/                 # test helpers (in-memory database)
├── proxy.ts              # optimistic redirects for signed-out visitors
└── instrumentation.ts    # starts the background scheduler
```

Create these folders when you first need them. Keep `app/` about routing and put reusable code in the other folders.

## Next.js conventions

### Routing and file conventions
- Route files use Next's reserved names: `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`, `template.tsx`, `route.ts`, `default.tsx`.
- Dynamic segments use `[id]`, catch-all segments `[...slug]`, route groups `(group)`, and private folders `_folder`.
- Request interception goes in **`src/proxy.ts`**. The old `middleware.ts` name is deprecated in Next 16.
- In pages, layouts and route handlers, `params` and `searchParams` are **Promises**, so await them: `const { id } = await params`.

### Server vs Client Components
- Components are **Server Components by default**. Add `"use client"` only when a component needs state, effects, event handlers or browser APIs.
- Push `"use client"` as far down the tree as you can: make a small interactive leaf, not a client page.
- Only pass serializable props from Server to Client Components.
- Mark server-only modules (database access, secrets) with `import "server-only"`.

### Data fetching, mutations and caching
- Fetch data in Server Components with `async`/`await`. Don't fetch initial data in `useEffect`.
- Mutate data with **Server Actions** (`"use server"`), usually in an `actions.ts` next to the route. Validate every input and check auth inside the action, because actions are public endpoints.
- Use route handlers (`route.ts`) only for things that need a URL, such as webhooks, external clients or the mobile app.
- Cache Components is on: cache with the `"use cache"` directive plus `cacheLife` and `cacheTag`, and wrap dynamic or uncached data in `<Suspense>` with a fallback. Read `01-app/01-getting-started/08-caching.md` before changing caching.
- Use `loading.tsx` or `<Suspense>` for loading states and `error.tsx` (a Client Component) for errors.

### Built-ins
- `next/link` for internal navigation, never a bare `<a>`.
- `next/image` for images.
- `next/font` for fonts.
- The `metadata` export or `generateMetadata` for titles and SEO, never a manual `<head>`.

### Environment variables
- Secrets go in `.env.local`, which is git-ignored. Document every variable in `.env.example`.
- Only `NEXT_PUBLIC_*` variables reach the browser. Never put a secret in a `NEXT_PUBLIC_` variable.

## TypeScript and React style

- Strict TypeScript. Don't use `any` (use `unknown` and narrow it), and avoid non-null `!` unless you've proven the value exists.
- Name component files in kebab-case (`user-card.tsx`) and export the component in PascalCase (`UserCard`). Name hooks `use-thing.ts` exporting `useThing`.
- Use named exports, except where Next requires a default export (`page`, `layout`, `error`, and similar).
- Import from `src/` with the `@/` alias (`@/components/...`) and avoid long `../../` chains.
- Use function components only. Type props with a `type Props = {...}`.
- Style with Tailwind utility classes. Avoid inline `style={{}}` and separate CSS files unless there's a strong reason.
- Accessibility: use semantic HTML, give images `alt` text, use labels on form inputs, and make interactive elements real `<button>` or `<a>` elements.

## Git (web)

- Use scope `web` in commits: `feat(web): add event list page`.
- Commit `package-lock.json` along with any dependency change.
- Never commit `.env.local`, `.next/` or `node_modules/`.
