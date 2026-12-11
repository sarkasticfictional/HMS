---
description: Mandatory automatic GitHub synchronization workflow for the Grand Horizon Hotel project after every completed development task.
---

# Grand Horizon Hotel — Automatic GitHub Synchronization Rule

This project (`Grand Horizon Hotel`) is linked to GitHub (`origin`: `https://github.com/sarkasticfictional/HMS.git`) and Cloudflare Workers.

## Mandatory Post-Task Synchronization Workflow

Whenever you complete a development task that creates, modifies, fixes, or deletes any file inside this Git repository (`dimakhkharab/`), you **MUST automatically synchronize** the completed work to GitHub before finishing your response — do **not** wait for the user to ask you to commit or push:

1. **Complete and test** the requested code, UI, database, or configuration changes first. Never commit or push incomplete or broken work.
2. **Identify exact task files:** List only the files created, modified, or deleted during the current task. Never sweep in unrelated pre-existing uncommitted user files (`git add -A` is forbidden when unrelated uncommitted files exist).
3. **Review and verify no secrets:** Inspect `git diff` for your changed files and ensure no real `.env` files, passwords, API keys, private keys, or SQLite `.db` files are staged.
4. **Run the safe sync helper:** Execute `scripts/agy-git-sync.mjs` with an accurate, meaningful commit message and explicit `--files` paths:
   ```powershell
   node scripts/agy-git-sync.mjs --message "<type>: <clear summary of completed change>" --files <file1> <file2> ...
   ```
   *(On Windows inside the sandbox, `git push` requires outbound network access — retry only the push/sync step outside the sandbox if DNS/network blocks it.)*
5. **Verify GitHub received the commit:** Confirm `remoteVerified: true` (matching local `HEAD` and `origin/<branch>` SHA).
6. **Report in your final reply:** Always include the repository, branch, commit ID (short hash), commit message, files synced, and verification result.

## Strict Safety Rules

- **NEVER** run `git push --force` or `git push --force-with-lease`.
- **NEVER** delete existing branches or rewrite existing Git history (`reset --hard`, `rebase -i`, `commit --amend` on pushed commits).
- **NEVER** discard or overwrite uncommitted user changes.
- **NEVER** commit real `.env`, `.dev.vars`, `*.db`, `*.db-wal`, `*.db-shm`, `*.pem`, `*.key`, or hardcoded API keys/secrets.
- **NEVER** modify the existing `origin` remote URL or create a new repository.
- If a **merge conflict** occurs, abort safely, preserve the local commit, and stop to notify the user.
- If **GitHub authentication** fails, preserve the local commit and explain clearly how to re-authenticate.

## Cloudflare Deployment Compatibility

- Preserve `wrangler.jsonc`, `wrangler.public.jsonc`, and `worker/` configurations unless the user explicitly asks to change them.
- Pushing completed commits to GitHub allows any connected Cloudflare deployment integration to trigger automatically without duplicate configs.
