import fs from 'node:fs';
import path from 'node:path';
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
  const filePath = input?.toolCall?.args?.Path || input?.toolCall?.args?.path || '';
  const artifactDir = input?.artifactDirectoryPath;
  const convId = input?.conversationId || 'default';

  if (filePath && artifactDir && !input?.error) {
    const absTarget = path.resolve(filePath);
    const rel = path.relative(REPO_ROOT, absTarget).replace(/\\/g, '/');

    // Only track files inside the Grand Horizon Hotel Git repo (excluding .git and node_modules)
    const insideRepo = rel && !rel.startsWith('..') && !path.isAbsolute(rel);
    const ignored =
      rel === '.git' ||
      rel.startsWith('.git/') ||
      rel.includes('node_modules/') ||
      /(^|\/)\.env($|\.)/i.test(rel) && !rel.endsWith('.env.example');

    if (insideRepo && !ignored) {
      const scratchDir = path.join(artifactDir, 'scratch');
      fs.mkdirSync(scratchDir, { recursive: true });
      const stateFile = path.join(scratchDir, '.agy_hms_edits.json');

      let state = {};
      if (fs.existsSync(stateFile)) {
        try {
          state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
        } catch {
          state = {};
        }
      }

      const existing = Array.isArray(state[convId]) ? state[convId] : [];
      if (!existing.includes(rel)) {
        existing.push(rel);
      }
      state[convId] = existing;
      fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), 'utf8');
    }
  }
} catch {
  // Hooks fail open safely
}

process.stdout.write('{}\n');
