import { spawnSync } from 'node:child_process';

const BLOCKED_PATH_PATTERNS = [
  /(^|\/)\.env($|\.)/i,
  /(^|\/)~\$/i,
  /\.db(-wal|-shm)?$/i,
  /(^|\/)backend\/data\/registered_users\.json$/i,
  /\.(pem|key|p12|pfx)$/i,
];

const ALLOWLIST_PATHS = new Set(['backend/.env.example', 'frontend/.env.example']);

const res = spawnSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR'], {
  encoding: 'utf8',
});

if (res.status !== 0) {
  console.error('[pre-commit] Failed to inspect staged files.');
  process.exit(1);
}

const stagedFiles = res.stdout
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter(Boolean);

const blocked = stagedFiles.filter((file) => {
  if (ALLOWLIST_PATHS.has(file)) return false;
  return BLOCKED_PATH_PATTERNS.some((re) => re.test(file));
});

if (blocked.length > 0) {
  console.error('[pre-commit] Blocked sensitive/runtime/temp files from being committed:');
  for (const file of blocked) {
    console.error(`  - ${file}`);
  }
  console.error('Remove them from staging or ensure they are listed in .gitignore.');
  process.exit(1);
}
