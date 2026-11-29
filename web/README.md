# Web app

The web side of Loop, our BC Hacks project: the business dashboard, the pages customers see when they tap, staff mode, the admin console, and the API the iOS app talks to. Built with [Next.js](https://nextjs.org). The product spec is in [`../PRD.md`](../PRD.md).

## Getting started

Requires Node.js 20.9 or newer. Nothing else: no database to install and no keys to set.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). On first run the app creates an embedded database in `web/.data` and fills it with demo data: ten fictional businesses around a university campus, and a café with five months of customer history.

| Sign in as | Email | Password |
|---|---|---|
| Demo café owner (dashboard) | `demo@loop.app` | `loopdemo` |
| Platform admin (`/admin`) | `admin@loop.app` | `loopadmin` |
| Staff at the demo café (`/staff/the-library-cafe`) | PIN `1234` or `2468` | |

The **Explore the demo café** button on the home and sign-in pages signs you in as the demo owner in one click.

To start fresh, stop the server and delete `web/.data`, or use **Reset everything to the demo** in the admin console.

## Try the whole loop in a few minutes

1. **Design the card.** Dashboard → Card design. Change a color or the stamp icon and publish.
2. **Be the customer.** Dashboard → Try it as a customer → Tap the phone. Join, and the card appears with its welcome stamp. The tap also shows up in Live activity on the dashboard home.
3. **See the anti-fraud rules.** Tap again right away: the 30-minute cooldown refuses it.
4. **Use the counter display.** Dashboard → Tap keys → Counter display shows a QR code that changes after every use. Scan it with a phone (see [Testing on a phone](#testing-on-a-phone)).
5. **Send a message.** Dashboard → Campaigns → New broadcast. Pick an audience, write the text, preview it on a lock screen and send. It lands on every matching card.
6. **Check the results.** Dashboard → Campaigns shows who came back and how that compares with the holdout group.
7. **Invite a friend.** Open your card (the link after joining), copy the invite link under "Invite a friend" and open it in a private window. The friend's card starts with 2 stamps; your card gets +1 when the friend first taps at the counter. Owners set the bonuses, or turn invites off, in Dashboard → Program.
8. **Open the app.** Run the iOS app in a simulator (see [`../mobile/README.md`](../mobile/README.md)). It lists the same businesses from this server, and cards you add there show up under Customers.

## What's in the app

| Area | Where | Notes |
|---|---|---|
| Landing page | `/` | |
| Sign in, sign up | `/login`, `/signup` | Email and password; sessions are signed cookies. |
| Onboarding | `/onboarding` | Create a business from a template, then a checklist to go live. |
| Dashboard | `/dashboard` | Home, Customers, Campaigns, Analytics, Activity, Assistant, Card design, Program & offers, Tap keys, Team, Settings. |
| Try it as a customer | `/dashboard/demo` | The real customer pages in a phone frame. |
| Tap screen | `/t/<tap key>` | What a customer's phone opens after a tap: join, stamp, or redeem. |
| Join by QR | `/j/<business>` | From the counter poster. Can join, never stamp. |
| Invite link | `/r/<code>` | A member's refer-a-friend link. Remembers the invite, then opens the join page. |
| Web card | `/c/<card token>` | The customer's card, live. Also where they manage messages and delete their data. |
| My cards | `/wallet` | Every card on this phone. |
| Counter display | `/counter/<tap key>` | Rotating one-time QR for a tablet at the till. |
| Poster | `/poster/<business>` | Printable join poster. |
| Staff mode | `/staff/<business>` | PIN sign-in, scan or look up a card, group orders, redeem, undo. |
| Admin console | `/admin` | Verify businesses, pause one, run background work, reset the demo. |
| Mobile API | `/api/v1/*` | Contract in [`../docs/api.md`](../docs/api.md). |
| Apple Wallet web service | `/api/wallet/v1/*` | Used by iPhones to register for and fetch pass updates. |

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build (also type-checks) |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Generate route types and run `tsc` |
| `npm test` | Run the tests (Vitest) |
| `npm run db:generate` | Create a SQL migration after changing `src/lib/db/schema.ts` |

## How it's built

- **Next.js 16** (App Router, Turbopack, Cache Components), **React 19**, **TypeScript**, **Tailwind CSS 4**.
- **Database: PostgreSQL through [Drizzle](https://orm.drizzle.team).** With no `DATABASE_URL`, the app runs [PGlite](https://pglite.dev), a real Postgres compiled to WebAssembly that stores its files in `web/.data`. Set `DATABASE_URL` and the same code talks to any hosted Postgres. Migrations in `drizzle/` are applied automatically at startup.
- **Rules live in `src/lib/domain/`** as plain functions with no database access: stamp arithmetic, customer segments, messaging guardrails, lift statistics, secure-tag verification. They are the easiest place to read how the product behaves, and they are unit-tested.
- **`src/lib/services/`** does the database work: joining, stamping, redeeming, undo, campaigns and the automation engine, analytics, tap verification.
- **Background work** (automations, queued messages, campaign health checks, the demo simulator) runs once a minute inside the server process. On hosts where nothing stays running, schedule `GET /api/cron/automations` instead.
- **The demo simulator** keeps the sample businesses busy by sending simulated customers through the same join, stamp and redeem code real customers use. It only touches businesses flagged as demo data, which the dashboard labels. Turn it off with `LOOP_DEMO_SIMULATOR=false`.

```
web/
├── drizzle/              # SQL migrations (generated; commit them)
├── src/
│   ├── app/              # routes: pages, layouts, server actions, route handlers
│   ├── components/       # shared UI (ui/ primitives, charts/, wallet-card, ...)
│   ├── hooks/
│   ├── lib/
│   │   ├── auth/         # passwords, signed cookies, "who is calling" helpers
│   │   ├── db/           # schema, client, demo seed
│   │   ├── domain/       # pure business rules
│   │   ├── services/     # database-backed operations
│   │   ├── wallet/       # Apple and Google Wallet
│   │   └── push/         # APNs
│   ├── proxy.ts          # redirects signed-out visitors away from the dashboard
│   └── instrumentation.ts  # starts the background scheduler
└── CLAUDE.md             # coding conventions (also read by Claude Code)
```

## What works without any setup, and what needs keys

Everything in the table above works on a fresh checkout. These integrations switch on when their environment variables are set (all documented in [`.env.example`](.env.example)); Dashboard → Settings shows which ones are active on the running server.

| Integration | Without it | Status |
|---|---|---|
| **Apple Wallet passes** | Customers get the web card and the in-app card. The "Add to Apple Wallet" button is hidden, not faked. | Implemented and unit-tested. With a real Pass Type ID certificate, passes verify against Apple's root CA, the update web service answers correctly, and Apple's push service accepts the certificate. **Not yet added to, or updated on, a real iPhone.** |
| **Google Wallet** | No "Add to Google Wallet" button. | Implemented against Google's documented API; **not run with real Google credentials.** |
| **Push to the iOS app** | The app polls while open and posts local notifications. | Implemented; **not run with a real APNs key.** |
| **AI assistant** | Summaries and message drafts come from built-in rules and templates. | Uses the Anthropic API when `ANTHROPIC_API_KEY` or `ANTHROPIC_AUTH_TOKEN` is set; **not run with a real key.** |
| **Hosted Postgres** | Embedded database in `web/.data`. | Verified against a local PostgreSQL 17 server: the full test suite, and the production build booting, migrating, seeding and serving the API. **Not tried on a managed service** such as Neon. |

### Apple Wallet setup

You need a paid Apple Developer account.

1. In the developer portal, create a **Pass Type ID** (for example `pass.com.yourteam.loop`) and a certificate for it. Download the certificate, open it in Keychain Access and export it as `pass.p12`.
2. Split it into a certificate and a key:
   ```bash
   openssl pkcs12 -in pass.p12 -clcerts -nokeys -out pass-cert.pem
   openssl pkcs12 -in pass.p12 -nocerts -out pass-key.pem
   ```
3. Download Apple's **WWDR G4** intermediate certificate and convert it: `openssl x509 -inform DER -in AppleWWDRCAG4.cer -out wwdr.pem`.
4. Write the settings into `.env.local`. The script checks the certificate first and writes nothing if it's wrong:
   ```bash
   APPLE_PASS_KEY_PASSPHRASE='<key passphrase>' npm run wallet:import -- \
     --cert pass-cert.pem --key pass-key.pem --wwdr wwdr.pem \
     --pass-type-id pass.com.yourteam.loop --team-id ABCDE12345 \
     --app-url https://<your-domain>
   ```
   To copy a certificate from another project's env file instead: `npm run wallet:import -- --from-env <path/to/.env> --app-url https://<your-domain>`. It reads Loop's names and the raw-PEM `APPLE_SIGNER_CERT`/`APPLE_PRIVATE_KEY`/`APPLE_WWDR_CERT` style.
5. `APP_URL` must be a public **HTTPS** address that won't change. Every pass stores `${APP_URL}/api/wallet` when it's downloaded and calls it for updates, so a pass issued under another address never updates. The `loop_device` cookie and the URLs written to NFC tags depend on it too. A free ngrok account comes with one fixed `*.ngrok-free.dev` domain: `ngrok http --url=https://<your-domain> 3000`.
6. Restart the dev server, then check everything, including a real connection to Apple's push service:
   ```bash
   npm run wallet:check -- --apns
   ```
   Dashboard → Settings should show Apple Wallet as active.

ngrok's free plan shows a "You are about to visit" page the first time a phone's browser opens the address. Wallet's own update requests aren't affected. Tap through it once on the demo phone before a demo, or use a paid ngrok plan or a deployment.

How lock-screen messages work: every message changes the "Latest" field on the pass. The server sends an empty push, the phone downloads the new pass, and iOS shows the changed text as a notification. A design change leaves that field alone, so it updates silently.

## Testing on a phone

The tap flow is meant for phones. Three ways to reach your dev server from one:

- **Same Wi-Fi:** open the `Network` address `next dev` prints (for example `http://192.168.1.20:3000`).
- **Tunnel:** `ngrok http 3000`, then open the HTTPS address it gives you. Required for anything that needs HTTPS, such as Apple Wallet.
- **A deployment** (below).

QR codes, posters and tap links are built from the address you opened the dashboard with, so open the dashboard through the same address you want the phone to use, or set `APP_URL`.

Plain NFC stickers (NTAG213/215) can be written with any NFC app: write the tap key's URL from Dashboard → Tap keys as a URL record. iPhones read them without an app. Those stickers can be copied, so for real use either program NTAG 424 DNA tags (Dashboard → Tap keys → Secure tag shows the keys and URL template) or use the counter display.

## Deploying

The app runs anywhere Node runs. On [Vercel](https://vercel.com/new), set the project root to `web` and add:

- `DATABASE_URL`: a Postgres database (Neon from the Vercel Marketplace works).
- `SESSION_SECRET`: 16+ random characters.
- `APP_URL`: the deployment's public address.
- `CRON_SECRET`, plus a cron job that calls `GET /api/cron/automations` every few minutes. The in-process scheduler doesn't run on serverless hosts.

New businesses appear in the consumer app only after an admin verifies them at `/admin` (under `next dev` they're verified automatically).

## Known gaps

- **Real credentials.** Nothing has run with a real Google Wallet issuer, APNs key or Anthropic key. Apple Wallet passes have been signed and verified with a real certificate but not yet tried on an iPhone (see the table above).
- **Real hardware.** The tap flow was tested in a desktop browser with one-time codes. It has not been tried with an NFC tag, on a phone, or with the staff-mode camera scanner.
- **Consent.** The "send me offers" box on the join screen starts checked. Whether that is valid consent under anti-spam law (CASL in Canada) needs the legal review the PRD calls for.
- **Card recovery.** Customers can add a phone number or email as a backup, but there is no flow yet that uses it to restore a card on a new phone (PRD PASS-10).
- **Not built yet from the PRD:** points programs and tiers (PROG-08, 09), several programs per business, multi-location (DASH-25), billing (DASH-26), multi-step message sequences (AUTO-13), weather and local-event triggers, "ask your data" and autopilot for the assistant (AI-05, AI-08), network challenges (APP-12), and benchmarks across businesses (DASH-21).
- **Dependencies.** `npm audit` reports high-severity advisories in `joi`, which `passkit-generator` uses internally to validate pass fields, and moderate ones in `esbuild` through `drizzle-kit` (a development tool). The fixes npm offers are downgrades to old major versions, so they were not applied.
- **Demo numbers are simulated.** The sample businesses, customers and campaign results come from a generator with a fixed seed, chosen so the sample campaigns show a positive lift. Businesses flagged as demo data are labelled in the dashboard.

## Tests

```bash
npm test
```

The tests run the real services against an in-memory database with the real migrations: stamping and the cooldown, daily limits, rewards and carry-over, undo, offers, conversion attribution, one-time tap codes, secure-tag signatures (checked against the worked example in NXP's application note), the weekly message cap, quiet hours, win-back, automatic campaign pausing, the mobile API, pass signing with a throwaway certificate, and the consistency of the demo data.

To run the same tests against a real Postgres server (each test file gets its own throwaway database):

```bash
LOOP_TEST_DATABASE_URL=postgres://localhost:5432/postgres npm test
```

The iOS app has contract tests that call a running server; see [`../mobile/README.md`](../mobile/README.md).
