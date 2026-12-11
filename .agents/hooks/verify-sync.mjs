import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

try {
  const raw = readStdin();
  if (!raw.trim()) {
    process.stdout.write('{}\n');
    process.exit(0);
  }

  const input = JSON.parse(raw);

  // Never loop if continuation is already active or turn ended abnormally
  if (input?.continuationActive || (input?.terminationReason && input.terminationReason !== 'NO_TOOL_CALL')) {
    process.stdout.write('{}\n');
    process.exit(0);
  }

  const artifactDir = input?.artifactDirectoryPath;
  const convId = input?.conversationId || 'default';
  if (!artifactDir) {
    process.stdout.write('{}\n');
    process.exit(0);
  }

  const stateFile = path.join(artifactDir, 'scratch', '.agy_hms_edits.json');
  if (!fs.existsSync(stateFile)) {
    process.stdout.write('{}\n');
    process.exit(0);
  }

  const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const tracked = Array.isArray(state[convId]) ? state[convId] : [];
  if (tracked.length === 0) {
    process.stdout.write('{}\n');
    process.exit(0);
  }

  // Check if any of the turn's edited files still have uncommitted changes
  const statusRes = spawnSync('git', ['status', '--porcelain', '--', ...tracked], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });

  const dirtyLines = (statusRes.stdout || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (dirtyLines.length === 0) {
    // All edited files are already committed — clear tracker and allow stop
    delete state[convId];
    fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), 'utf8');
    process.stdout.write('{}\n');
    process.exit(0);
  }

  const pendingFiles = dirtyLines.map((l) => l.slice(3).trim().replace(/^"|"$/g, ''));
  process.stdout.write(
    JSON.stringify({
      decision: 'continue',
      reason:
        `Grand Horizon Hotel automatic live deployment check: you edited ${pendingFiles.length} repository file(s) during this task that are not yet synced and deployed (${pendingFiles.join(', ')}). ` +
        `Run \`node scripts/agy-deploy-live.mjs --message "<summary>" --files ${pendingFiles.join(' ')}\` to validate, build, commit, push to GitHub, deploy to https://grand-horizon-hotel.pages.dev, and report the live verification status.`,
    }) + '\n'
  );
  process.exit(0);
} catch {
  process.stdout.write('{}\n');
}
