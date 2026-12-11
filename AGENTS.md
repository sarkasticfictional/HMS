---
description: Mandatory automatic build, GitHub sync, Cloudflare Pages deployment, and live verification workflow for Grand Horizon Hotel after every completed development task.
---

# Grand Horizon Hotel — Automatic Development-to-Production Workflow

This project (**Grand Horizon Hotel**) is deployed on **Cloudflare Pages** (`grand-horizon-hotel`) at **`https://grand-horizon-hotel.pages.dev`** with Cloudflare Pages Functions (`functions/api/[[path]].js`, `functions/uploads/[[path]].js`), Cloudflare D1 (`hms-hotel-db`), and GitHub (`origin`: `https://github.com/sarkasticfictional/HMS.git`, branch `main`).

## Mandatory Post-Task Workflow

Whenever you complete any development task that creates, modifies, fixes, or deletes files inside `dimakhkharab/`, you **MUST automatically execute the full delivery pipeline** before finishing your turn — never wait for the user to ask you to commit, push, or deploy:

1. **Complete & test locally** the requested feature, fix, UI update, or backend/DB change. Never commit or deploy incomplete or broken work.
2. **Identify ONLY your task's files:** Never sweep in unrelated pre-existing uncommitted user files.
3. **Run the unified validate → build → commit → push → deploy → verify pipeline:**
   ```powershell
   node scripts/agy-deploy-live.mjs --message "<type>: <clear summary of completed change>" --files <file1> <file2> ...
   ```
   What `scripts/agy-deploy-live.mjs` enforces automatically:
   - Scans `--files` for sensitive paths and hardcoded secrets (`.env`, `.dev.vars`, `*.db*`, private keys, live API keys) — blocks before touching Git or production.
   - Runs the Vite production frontend build (`frontend/dist`) and validates the Cloudflare Pages Functions bundle (`functions/`). **If either build fails, it stops immediately without pushing or touching production.**
   - Commits **only** the specified `--files` (`git commit --only`), pushes safely to `origin/main` (never force-push), and verifies GitHub received the exact commit SHA.
   - Stamps gitignored `frontend/dist/build-info.json` with the commit SHA and deploys to Cloudflare Pages project `grand-horizon-hotel` (preserving D1 bindings, env vars, encrypted secrets, and database records).
   - Verifies live production on `https://grand-horizon-hotel.pages.dev`: matches `build-info.json` commit SHA, verifies freshly built JS/CSS assets, SPA route refreshes, static images, and `/api/health`, `/api/settings`, `/api/rooms` against D1.
4. **Report structured deployment status** in your final response:
   - Changes completed
   - Build status (`passed` / `failed`)
   - GitHub synchronization status (branch, commit ID, `remoteVerified`)
   - Cloudflare Pages deployment status (`grand-horizon-hotel`, deployment URL)
   - Live website URL (`https://grand-horizon-hotel.pages.dev`)
   - Live verification result (exact checks passed)
   - Errors, if any

## Strict Safety Rules

- **NEVER** force-push, delete branches, rewrite Git history, or discard uncommitted user changes.
- **NEVER** commit real `.env`, `.dev.vars`, `*.db*`, private keys, or API secrets.
- **NEVER** reset, wipe, or overwrite production Cloudflare D1 database records during deployment.
- **NEVER** migrate away from Cloudflare Pages (`grand-horizon-hotel.pages.dev`) or create duplicate Cloudflare projects.
- **NEVER** claim deployment succeeded without verifying `https://grand-horizon-hotel.pages.dev` actually serves the new commit.
- If a build, merge conflict, auth, or deployment error occurs, stop safely, preserve the previous working production deployment and local changes, and report the exact error.
