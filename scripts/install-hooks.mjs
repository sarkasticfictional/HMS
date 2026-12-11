import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const HOOKS_DIR = path.join(ROOT, '.git', 'hooks');

if (!fs.existsSync(HOOKS_DIR)) {
  console.error('[hooks] No .git/hooks directory found. Initialize or clone a Git repository first.');
  process.exit(1);
}

const PRE_COMMIT_HOOK = `#!/bin/sh
# Portable pre-commit guard (blocks .env, DB files, private keys, and Office lock files)
node scripts/pre-commit-check.mjs
`;

const POST_COMMIT_HOOK = `#!/bin/sh
# Portable post-commit hook: automatically pushes commits to origin
if [ "$SKIP_AUTO_PUSH" = "1" ]; then
  exit 0
fi

BRANCH=$(git symbolic-ref --short HEAD 2>/dev/null)
if [ -z "$BRANCH" ]; then
  exit 0
fi

if git remote get-url origin >/dev/null 2>&1; then
  echo "[post-commit] Auto-pushing '$BRANCH' to origin..."
  git push origin "$BRANCH" || echo "[post-commit] Auto-push failed (offline or auth required). Run 'git push' later."
fi
`;

function writeHook(name, content) {
  const hookPath = path.join(HOOKS_DIR, name);
  fs.writeFileSync(hookPath, content.replace(/\r\n/g, '\n'), { encoding: 'utf8', mode: 0o755 });
  try {
    fs.chmodSync(hookPath, 0o755);
  } catch {
    // Windows chmod is a no-op
  }
  console.log(`[hooks] Installed ${path.relative(ROOT, hookPath)}`);
}

writeHook('pre-commit', PRE_COMMIT_HOOK);
writeHook('post-commit', POST_COMMIT_HOOK);
console.log('[hooks] Done. Every commit will automatically push to origin (set SKIP_AUTO_PUSH=1 to skip).');
