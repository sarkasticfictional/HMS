import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function checkNodeVersion() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 13)) {
    console.error(
      `[setup] Node.js v22.13+ is required for built-in node:sqlite (detected v${process.versions.node}).`
    );
    process.exit(1);
  }
}

export function ensureEnvFiles() {
  const pairs = [
    ['backend/.env.example', 'backend/.env'],
    ['frontend/.env.example', 'frontend/.env'],
  ];

  for (const [exampleRel, targetRel] of pairs) {
    const examplePath = path.join(ROOT, exampleRel);
    const targetPath = path.join(ROOT, targetRel);
    if (!fs.existsSync(targetPath) && fs.existsSync(examplePath)) {
      fs.copyFileSync(examplePath, targetPath);
      console.log(`[setup] Created ${targetRel} from ${exampleRel}`);
    }
  }
}

function runNpm(cwd, args) {
  console.log(`[setup] Running "${NPM} ${args.join(' ')}" in ${path.relative(ROOT, cwd) || '.'}...`);
  const res = spawnSync(NPM, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    process.exit(res.status || 1);
  }
}

function main() {
  const args = new Set(process.argv.slice(2));
  checkNodeVersion();
  ensureEnvFiles();

  if (args.has('--build-only')) {
    runNpm(path.join(ROOT, 'frontend'), ['run', 'build']);
    return;
  }

  runNpm(path.join(ROOT, 'backend'), ['install']);
  runNpm(path.join(ROOT, 'frontend'), ['install']);

  // Install portable Git hooks if inside a Git repo
  if (fs.existsSync(path.join(ROOT, '.git'))) {
    const res = spawnSync(process.execPath, [path.join(__dirname, 'install-hooks.mjs')], {
      cwd: ROOT,
      stdio: 'inherit',
    });
    if (res.status !== 0) {
      console.warn('[setup] Warning: Git hooks installation returned a non-zero exit code.');
    }
  }

  console.log('\n[setup] Project is ready! Run:');
  console.log('  npm run dev        -> Start backend + frontend together');
  console.log('  npm run dev:sync   -> Start backend + frontend + GitHub auto-sync');
  console.log('  npm run sync       -> Run GitHub auto-sync watcher standalone');
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  main();
}
