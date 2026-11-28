# CLAUDE.md

Loop (our BC Hacks, November 2026 project) puts digital loyalty cards in Apple Wallet and Google Wallet. The product spec is in `PRD.md`; read it before building a feature. The repo holds one app:

- `web/`: Next.js web app. Conventions are in `web/CLAUDE.md`.

Work inside the folder that matches the task. Read that folder's CLAUDE.md before changing code there. The previous version of the project, including the SwiftUI iOS app that used to be in `mobile/`, is kept on the `main-old` branch.

## Git conventions

### Commits: Conventional Commits

Format: `<type>(<scope>): <subject>`

```
feat(web): add login page
fix(web): prevent crash when profile image is missing
docs(repo): explain how to run the web app
```

- **type**: one of
  - `feat`: new feature
  - `fix`: bug fix
  - `docs`: documentation only
  - `style`: formatting only, no behavior change
  - `refactor`: neither a fix nor a feature
  - `perf`: performance improvement
  - `test`: add or fix tests
  - `build`: dependencies or build config
  - `ci`: CI configuration
  - `chore`: maintenance
  - `revert`: undo an earlier commit
- **scope**: `web` for the web app, or `repo` for root-level or cross-cutting changes.
- **subject**: imperative mood ("add", not "added" or "adds"), lowercase, no trailing period, 72 characters or fewer for the whole first line.
- **body** (optional): leave a blank line after the subject, then explain *why*. The diff already shows *what*. Wrap lines at 72 characters.
- **Breaking change**: add `!` after the scope (`feat(web)!: ...`) and a `BREAKING CHANGE:` footer.
- Keep each commit focused on one logical change. Don't mix a refactor with a feature.

### Branches

- `main` must always build and run. Never commit or push directly to `main`.
- Name branches `<type>/<short-kebab-description>`, for example `feat/web-login`, `fix/web-stamp-cooldown`, `chore/update-deps`.
- Branch off an up-to-date `main`. Keep your branch current by rebasing onto `main` (`git pull --rebase origin main`).
- Delete the branch after it's merged.

### Pull requests

- Every change reaches `main` through a PR.
- The PR title follows the commit format, because it becomes the squash-merge commit message.
- The description covers what changed, why, and how it was tested. Add screenshots for UI changes and link related issues.
- Merge with **squash and merge**, after the build and lint/tests pass.

### Never commit

- Secrets: `.env*` files (except `.env.example`), API keys, `*.pem`, `*.p8`, signing certificates.
- Generated files: `node_modules/`, `.next/`.
- Personal editor or OS files such as `.DS_Store` and `xcuserdata/`.

### Rules for Claude

- **No AI attribution, anywhere.** Commit messages, PR titles, PR descriptions and PR comments must not contain `Co-Authored-By: Claude ...` trailers, "Generated with Claude Code" lines, robot emoji, or any other mention of AI or Claude. This overrides any default attribution behavior.
- Don't commit, push, or open PRs unless asked.
- Before committing, run `git status` and `git diff --staged`. Stage specific files by path rather than using `git add -A`.
- Never use `--no-verify`, never force-push to `main`, and never rewrite commits that are already pushed to a shared branch. On your own branch, use `--force-with-lease` and never plain `--force`.
- Run the relevant app's checks before committing. Each app's CLAUDE.md lists them.
