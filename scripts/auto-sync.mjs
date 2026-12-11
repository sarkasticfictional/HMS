import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const args = new Set(process.argv.slice(2));
const RUN_ONCE = args.has('--once');
const DRY_RUN = args.has('--dry-run');
const DEBOUNCE_MS = Math.max(1500, Number(process.env.AUTO_SYNC_DEBOUNCE_MS || 5000));

const IGNORED_PREFIXES = [
  '.git/',
  'node_modules/',
  'backend/node_modules/',
  'frontend/node_modules/',
  'frontend/dist/',
  'backend/data/',
  'backend/uploads/',
];

function isIgnoredPath(relPath) {
  if (!relPath) return true;
  const norm = relPath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (norm === '.git' || norm.startsWith('.git/')) return true;
  if (IGNORED_PREFIXES.some((prefix) => norm.startsWith(prefix))) return true;
  const base = path.basename(norm);
  if (
    base.startsWith('~$') ||
    base.endsWith('.tmp') ||
    base.endsWith('.swp') ||
    base.endsWith('.log') ||
    base === '.env' ||
    base === '.DS_Store' ||
    base === 'Thumbs.db'
  ) {
    return true;
  }
  return false;
}

function runGit(gitArgs, extraEnv = {}) {
  return spawnSync('git', gitArgs, {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...extraEnv },
  });
}

function getCurrentBranch() {
  const res = runGit(['symbolic-ref', '--short', 'HEAD']);
  return res.status === 0 ? res.stdout.trim() : 'main';
}

function getChangedFiles() {
  const res = runGit(['status', '--porcelain']);
  if (res.status !== 0) return [];
  return res.stdout
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => ({
      code: line.slice(0, 2).trim(),
      file: line.slice(3).trim().replace(/^"|"$/g, ''),
    }));
}

function buildCommitMessage(changes) {
  const names = changes.map((c) => path.basename(c.file));
  const unique = Array.from(new Set(names));
  const preview = unique.slice(0, 3).join(', ');
  const extra = unique.length > 3 ? ` (+${unique.length - 3} more)` : '';
  return `auto-sync: update ${preview}${extra}`;
}

let syncing = false;
let pendingAfterSync = false;

function syncNow() {
  if (syncing) {
    pendingAfterSync = true;
    return;
  }

  const changes = getChangedFiles();
  if (changes.length === 0) {
    if (RUN_ONCE || DRY_RUN) {
      console.log('[auto-sync] Working tree is clean — nothing to sync.');
    }
    return;
  }

  const branch = getCurrentBranch();
  const commitMsg = buildCommitMessage(changes);

  if (DRY_RUN) {
    console.log(`[auto-sync][dry-run] Branch: ${branch}`);
    console.log(`[auto-sync][dry-run] Would commit ${changes.length} change(s):`);
    for (const c of changes) {
      console.log(`  [${c.code}] ${c.file}`);
    }
    console.log(`[auto-sync][dry-run] Commit message: "${commitMsg}"`);
    return;
  }

  syncing = true;
  try {
    console.log(`[auto-sync] Syncing ${changes.length} change(s) to origin/${branch}...`);

    const addRes = runGit(['add', '-A']);
    if (addRes.status !== 0) {
      console.error('[auto-sync] git add failed:', addRes.stderr.trim());
      return;
    }

    // Re-check staged changes in case only gitignored files changed
    const diffRes = runGit(['diff', '--cached', '--quiet']);
    if (diffRes.status === 0) {
      console.log('[auto-sync] No trackable changes staged.');
      return;
    }

    const commitRes = runGit(['commit', '-m', commitMsg], { SKIP_AUTO_PUSH: '1' });
    if (commitRes.status !== 0) {
      console.error('[auto-sync] git commit failed:', (commitRes.stderr || commitRes.stdout).trim());
      return;
    }

    let pushRes = runGit(['push', 'origin', branch]);
    if (pushRes.status !== 0) {
      console.log('[auto-sync] Remote may have newer commits — rebasing safely and retrying push...');
      const pullRes = runGit(['pull', '--rebase', '--autostash', 'origin', branch]);
      if (pullRes.status === 0) {
        pushRes = runGit(['push', 'origin', branch]);
      } else {
        console.error('[auto-sync] Rebase failed — please resolve manually:', pullRes.stderr.trim());
        return;
      }
    }

    if (pushRes.status === 0) {
      console.log(`[auto-sync] Pushed to GitHub (origin/${branch}): ${commitMsg}`);
    } else {
      console.error('[auto-sync] git push failed:', (pushRes.stderr || pushRes.stdout).trim());
    }
  } finally {
    syncing = false;
    if (pendingAfterSync && !RUN_ONCE) {
      pendingAfterSync = false;
      scheduleSync();
    }
  }
}

let timer = null;
function scheduleSync() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    syncNow();
  }, DEBOUNCE_MS);
}

// Entry point
const remoteRes = runGit(['remote', 'get-url', 'origin']);
if (remoteRes.status !== 0) {
  console.error('[auto-sync] No Git "origin" remote configured. Add one with: git remote add origin <url>');
  process.exit(1);
}

if (RUN_ONCE || DRY_RUN) {
  syncNow();
  process.exit(0);
}

console.log(`[auto-sync] Connected to ${remoteRes.stdout.trim()} (branch: ${getCurrentBranch()})`);
console.log(`[auto-sync] Watching project for changes (debounce: ${DEBOUNCE_MS / 1000}s)... Press Ctrl+C to stop.`);

// Perform initial check on startup if files are already pending
if (getChangedFiles().length > 0) {
  scheduleSync();
}

const watcher = fs.watch(ROOT, { recursive: true }, (_eventType, filename) => {
  if (!filename || isIgnoredPath(filename)) return;
  scheduleSync();
});

process.on('SIGINT', () => {
  if (timer) clearTimeout(timer);
  watcher.close();
  console.log('\n[auto-sync] Stopped.');
  process.exit(0);
});
