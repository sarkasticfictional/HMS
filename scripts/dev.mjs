import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ensureEnvFiles } from './setup.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const WITH_SYNC = process.argv.includes('--sync');

ensureEnvFiles();

const children = [];

function startProcess(label, cmd, args, cwd) {
  const child = spawn(cmd, args, {
    cwd,
    stdio: 'pipe',
    shell: process.platform === 'win32' && cmd.endsWith('.cmd'),
  });

  const prefix = `[${label}] `;
  child.stdout.on('data', (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line.length > 0) process.stdout.write(`${prefix}${line}\n`);
    }
  });
  child.stderr.on('data', (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (line.length > 0) process.stderr.write(`${prefix}${line}\n`);
    }
  });
  child.on('exit', (code) => {
    console.log(`${prefix}exited with code ${code ?? 0}`);
  });

  children.push(child);
  return child;
}

startProcess('backend', NPM, ['run', 'dev'], path.join(ROOT, 'backend'));
startProcess('frontend', NPM, ['run', 'dev'], path.join(ROOT, 'frontend'));

if (WITH_SYNC) {
  startProcess('auto-sync', process.execPath, [path.join(__dirname, 'auto-sync.mjs')], ROOT);
}

function shutdown() {
  console.log('\n[dev] Shutting down all services...');
  for (const child of children) {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
