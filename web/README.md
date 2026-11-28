# Web app

The web app for Loop, our BC Hacks project, built with [Next.js](https://nextjs.org).

## Stack

- Next.js 16 (App Router, Turbopack, Cache Components)
- React 19
- TypeScript
- Tailwind CSS 4
- ESLint

## Getting started

Requires Node.js 20 or newer.

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000). The page reloads as you edit files in `src/`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |

## Project structure

```
web/
├── src/app/          # routes (App Router): layout.tsx, page.tsx, globals.css
├── public/           # static files served from /
├── next.config.ts
└── CLAUDE.md         # coding conventions (also read by Claude Code)
```

## Environment variables

Put secrets in `.env.local`. It is git-ignored. If you add a variable the app needs, also add it with a placeholder value to `.env.example`, which is committed, so teammates know to set it.

## Deploying

The easiest route is [Vercel](https://vercel.com/new). Set the project root directory to `web`.
