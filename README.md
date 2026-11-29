a# Loop

Digital loyalty cards that live in Apple Wallet and Google Wallet. Customers join with a tap at the counter, and businesses get a direct marketing channel to their regulars. Built for BC Hacks (November 2026).

*"Loop" is a working name.* The full product spec is in [`PRD.md`](PRD.md).

## Repo layout

| Path | What it is | Stack |
|---|---|---|
| [`PRD.md`](PRD.md) | Product requirements | |
| [`web/`](web/) | Business dashboard, customer tap/join/card pages, staff mode, admin console, and the API | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Postgres (embedded for local use) |
| [`mobile/`](mobile/) | Consumer app: find nearby programs, hold all your cards, track savings | SwiftUI, Swift 6, iOS 18+, project generated with XcodeGen |
| [`docs/api.md`](docs/api.md) | The contract between the web API and the iOS app | |

Each folder has its own `README.md` (how to set up and run it) and `CLAUDE.md` (coding conventions for Claude Code). The root [`CLAUDE.md`](CLAUDE.md) has the git conventions everyone follows: Conventional Commits, branch naming and PRs.

## Quick start

**Web**

```bash
cd web
npm install
npm run dev        # http://localhost:3000
```

No database or keys are needed. The first run loads demo data; click **Explore the demo café** on the home page, or sign in as `demo@loop.app` / `loopdemo`.

**Mobile** (requires macOS and Xcode with an iOS simulator)

```bash
brew install xcodegen
cd mobile
xcodegen generate  # creates Loop.xcodeproj
open Loop.xcodeproj
```

Run it in a simulator while the web app is running and it lists the demo businesses from `http://localhost:3000`.

See [`web/README.md`](web/README.md) and [`mobile/README.md`](mobile/README.md) for details, including a short walkthrough of the whole loop.

## Notes

- Secrets go in `.env.local` (web) and are never committed. See `.gitignore`.
- The Xcode project file is generated, not committed. Edit `mobile/project.yml` instead.
- Real Apple Wallet and Google Wallet passes, push notifications and AI writing each need their own keys. Without them the app still runs end to end and says what's switched off. [`web/README.md`](web/README.md) lists what has and hasn't been tested with real credentials.
