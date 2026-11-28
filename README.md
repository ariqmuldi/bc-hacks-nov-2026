# Loop

Digital loyalty cards that live in Apple Wallet and Google Wallet. Customers join with a tap at the counter, and businesses get a direct marketing channel to their regulars. Built for BC Hacks (November 2026).

*"Loop" is a working name.* The full product spec is in [`PRD.md`](PRD.md).

## Repo layout

| Path | What it is | Stack |
|---|---|---|
| [`PRD.md`](PRD.md) | Product requirements | |
| [`web/`](web/) | Web app | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| [`mobile/`](mobile/) | iOS app | SwiftUI, Swift 6, iOS 18+, project generated with XcodeGen |

Each folder has its own `README.md` (how to set up and run it) and `CLAUDE.md` (coding conventions for Claude Code). The root [`CLAUDE.md`](CLAUDE.md) has the git conventions everyone follows: Conventional Commits, branch naming and PRs.

## Quick start

**Web**

```bash
cd web
npm install
npm run dev        # http://localhost:3000
```

**Mobile** (requires macOS and Xcode)

```bash
brew install xcodegen
cd mobile
xcodegen generate  # creates Loop.xcodeproj
open Loop.xcodeproj
```

See [`web/README.md`](web/README.md) and [`mobile/README.md`](mobile/README.md) for details.

## Notes

- Secrets go in `.env.local` (web) and are never committed. See `.gitignore`.
- The Xcode project file is generated, not committed. Edit `mobile/project.yml` instead.
