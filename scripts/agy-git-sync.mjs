import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

// Blocked sensitive / runtime / temp file paths
const BLOCKED_PATH_PATTERNS = [
  /(^|\/)\.env($|\.)/i,
  /(^|\/)\.dev\.vars($|\.)/i,
  /(^|\/)~\$/i,
  /\.db(-wal|-shm)?$/i,
  /(^|\/)backend\/data\/registered_users\.json$/i,
  /\.(pem|key|p12|pfx)$/i,
  /(^|\/)secrets?\.tmp\.json$/i,
];

const ALLOWLIST_PATHS = new Set([
  'backend/.env.example',
  'frontend/.env.example',
  '.env.example',
]);

// High-confidence secret content detectors (scanned on staged file additions)
const SECRET_CONTENT_PATTERNS = [
  { name: 'Private Key Block', regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
  { name: 'GitHub Personal Access Token', regex: /\bgh[pousr]_[A-Za-z0-9_]{30,}\b/ },
  { name: 'GitHub Fine-Grained Token', regex: /\bgithub_pat_[A-Za-z0-9_]{30,}\b/ },
  { name: 'Stripe Live Secret Key', regex: /\bsk_live_[A-Za-z0-9]{16,}\b/ },
  { name: 'AWS Access Key ID', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Hardcoded Khalti/Stripe/PayPal Secret Assignment', regex: /^\s*(KHALTI_SECRET_KEY|STRIPE_SECRET_KEY|PAYPAL_CLIENT_SECRET)\s*=\s*["']?[A-Za-z0-9_\-]{12,}["']?\s*$/m },
];

function runGit(args, extraEnv = {}) {
  return spawnSync('git', args, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...extraEnv },
  });
}

function parseCliArgs(argv) {
  let message = '';
  let checkOnly = false;
  let noPush = false;
  const files = [];

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--message' || a === '-m') {
      message = argv[i + 1] || '';
      i += 1;
    } else if (a === '--check-only') {
      checkOnly = true;
    } else if (a === '--no-push') {
      noPush = true;
    } else if (a === '--files' || a === '-f') {
      while (i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        files.push(argv[i + 1]);
        i += 1;
      }
    } else if (!a.startsWith('-')) {
      files.push(a);
    }
  }

  return { message: message.trim(), checkOnly, noPush, files };
}

function normalizeRepoPath(p) {
  const abs = path.isAbsolute(p) ? path.resolve(p) : path.resolve(REPO_ROOT, p);
  const rel = path.relative(REPO_ROOT, abs).replace(/\\/g, '/');
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Path is outside the Grand Horizon Hotel repository: ${p}`);
  }
  return rel;
}

function checkRepoSafetyState() {
  const gitDir = path.join(REPO_ROOT, '.git');
  if (!fs.existsSync(gitDir)) {
    throw new Error('Git is not initialized in this repository.');
  }
  for (const stateMarker of ['MERGE_HEAD', 'REBASE_HEAD', 'CHERRY_PICK_HEAD', 'rebase-merge', 'rebase-apply']) {
    if (fs.existsSync(path.join(gitDir, stateMarker))) {
      throw new Error(`A Git merge/rebase operation is already in progress (${stateMarker}). Resolve it before syncing.`);
    }
  }

  const remoteRes = runGit(['remote', 'get-url', 'origin']);
  if (remoteRes.status !== 0 || !remoteRes.stdout.trim()) {
    throw new Error('Git remote "origin" is not configured.');
  }

  const branchRes = runGit(['symbolic-ref', '--short', 'HEAD']);
  if (branchRes.status !== 0 || !branchRes.stdout.trim()) {
    throw new Error('Repository is in a detached HEAD state. Switch to a branch before syncing.');
  }

  return {
    remoteUrl: remoteRes.stdout.trim(),
    branch: branchRes.stdout.trim(),
  };
}

function scanFilesForSecrets(repoRelativePaths) {
  const violations = [];

  for (const rel of repoRelativePaths) {
    if (ALLOWLIST_PATHS.has(rel)) continue;

    if (BLOCKED_PATH_PATTERNS.some((re) => re.test(rel))) {
      violations.push({ file: rel, reason: 'Blocked sensitive/runtime/temp file path' });
      continue;
    }

    const fullPath = path.join(REPO_ROOT, rel);
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) continue;

    // Skip binary or very large files (> 2 MB)
    const stat = fs.statSync(fullPath);
    if (stat.size > 2 * 1024 * 1024) continue;

    const raw = fs.readFileSync(fullPath);
    if (raw.includes(0)) continue; // binary
    const text = raw.toString('utf8');

    for (const rule of SECRET_CONTENT_PATTERNS) {
      if (rule.regex.test(text)) {
        violations.push({ file: rel, reason: `Potential secret detected (${rule.name})` });
      }
    }
  }

  return violations;
}

function main() {
  const { message, checkOnly, noPush, files } = parseCliArgs(process.argv.slice(2));
  const { remoteUrl, branch } = checkRepoSafetyState();

  if (files.length === 0) {
    console.error('[agy-git-sync] ERROR: You must pass explicit task files with --files <path1> <path2> ...');
    console.error('[agy-git-sync] This ensures unrelated uncommitted user files are NEVER accidentally committed.');
    process.exit(1);
  }

  const normalizedFiles = Array.from(new Set(files.map(normalizeRepoPath)));

  // Scan requested files BEFORE staging anything
  const violations = scanFilesForSecrets(normalizedFiles);
  if (violations.length > 0) {
    console.error('[agy-git-sync] BLOCKED: Sensitive file or secret pattern detected:');
    for (const v of violations) {
      console.error(`  - ${v.file}: ${v.reason}`);
    }
    process.exit(2);
  }

  if (checkOnly) {
    console.log(
      JSON.stringify(
        {
          status: 'check_passed',
          repository: remoteUrl,
          branch,
          filesChecked: normalizedFiles,
        },
        null,
        2
      )
    );
    process.exit(0);
  }

  if (!message) {
    console.error('[agy-git-sync] ERROR: A meaningful commit message is required (--message "...").');
    process.exit(1);
  }

  // Stage ONLY the explicit task files (preserves any unrelated staged user changes untouched)
  const addRes = runGit(['add', '--', ...normalizedFiles]);
  if (addRes.status !== 0) {
    console.error('[agy-git-sync] git add failed:', (addRes.stderr || addRes.stdout).trim());
    process.exit(1);
  }

  // Check if anything actually changed among ONLY the specified files
  const stagedRes = runGit(['diff', '--cached', '--name-only', '--', ...normalizedFiles]);
  const stagedFiles = stagedRes.stdout
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (stagedFiles.length === 0) {
    console.log(
      JSON.stringify(
        {
          status: 'no_changes',
          repository: remoteUrl,
          branch,
          message: 'No trackable changes found in the specified files.',
        },
        null,
        2
      )
    );
    process.exit(0);
  }

  // Re-run secret scan on exact staged task list
  const stagedViolations = scanFilesForSecrets(stagedFiles);
  if (stagedViolations.length > 0) {
    runGit(['reset', 'HEAD', '--', ...stagedFiles]);
    console.error('[agy-git-sync] BLOCKED & UNSTAGED sensitive files:');
    for (const v of stagedViolations) console.error(`  - ${v.file}: ${v.reason}`);
    process.exit(2);
  }

  // Commit ONLY the explicit task files (--only leaves unrelated user-staged index changes intact!)
  const commitRes = runGit(['commit', '--only', '-m', message, '--', ...stagedFiles], { SKIP_AUTO_PUSH: '1' });
  if (commitRes.status !== 0) {
    console.error('[agy-git-sync] git commit failed:', (commitRes.stderr || commitRes.stdout).trim());
    process.exit(1);
  }

  const headHash = runGit(['rev-parse', 'HEAD']).stdout.trim();
  const shortHash = runGit(['rev-parse', '--short', 'HEAD']).stdout.trim();

  if (noPush) {
    console.log(
      JSON.stringify(
        {
          status: 'committed_local_only',
          repository: remoteUrl,
          branch,
          commitHash: headHash,
          shortHash,
          commitMessage: message,
          filesCommitted: stagedFiles,
          remoteVerified: false,
        },
        null,
        2
      )
    );
    process.exit(0);
  }

  // Push safely (NEVER force push)
  let pushRes = runGit(['push', 'origin', branch]);

  if (pushRes.status !== 0) {
    const errText = (pushRes.stderr || pushRes.stdout || '').trim();
    const isNonFastForward = /non-fast-forward|fetch first|rejected/i.test(errText);

    if (isNonFastForward) {
      console.error('[agy-git-sync] Remote branch has newer commits. Fetching and attempting safe fast-forward/merge...');
      const fetchRes = runGit(['fetch', 'origin', branch]);
      if (fetchRes.status !== 0) {
        console.error('[agy-git-sync] Fetch failed. Local commit preserved:', shortHash);
        process.exit(3);
      }

      // Check if working tree has dirty unrelated files before attempting merge
      const dirtyRes = runGit(['status', '--porcelain']);
      if (dirtyRes.stdout.trim()) {
        console.error(
          `[agy-git-sync] Remote has newer commits and working tree has unrelated uncommitted changes. Local commit ${shortHash} is preserved safely — please pull/merge manually without losing your uncommitted changes.`
        );
        process.exit(4);
      }

      const mergeRes = runGit(['merge', '--no-edit', `origin/${branch}`]);
      if (mergeRes.status !== 0) {
        runGit(['merge', '--abort']);
        console.error(
          `[agy-git-sync] MERGE CONFLICT with origin/${branch}. Merge aborted safely and local commit ${shortHash} is preserved. Resolve manually before pushing.`
        );
        process.exit(4);
      }

      pushRes = runGit(['push', 'origin', branch]);
    }
  }

  if (pushRes.status !== 0) {
    const errText = (pushRes.stderr || pushRes.stdout || '').trim();
    const isAuth = /authentication failed|permission denied|could not read username|403|401/i.test(errText);
    console.error(`[agy-git-sync] Push failed (local commit ${shortHash} preserved safely): ${errText}`);
    if (isAuth) {
      console.error(
        '[agy-git-sync] Authentication issue detected. Refresh GitHub credentials via Git Credential Manager or `gh auth login`, then run `git push origin ' +
          branch +
          '`.'
      );
    }
    process.exit(3);
  }

  // Verify GitHub received our exact latest commit
  const finalHead = runGit(['rev-parse', 'HEAD']).stdout.trim();
  const finalShort = runGit(['rev-parse', '--short', 'HEAD']).stdout.trim();
  const lsRemote = runGit(['ls-remote', 'origin', `refs/heads/${branch}`]);
  const remoteSha = (lsRemote.stdout.trim().split(/\s+/)[0] || '').trim();
  const remoteVerified = lsRemote.status === 0 && remoteSha === finalHead;

  console.log(
    JSON.stringify(
      {
        status: remoteVerified ? 'synced' : 'pushed_unverified',
        repository: remoteUrl,
        branch,
        commitHash: finalHead,
        shortHash: finalShort,
        remoteHash: remoteSha,
        commitMessage: message,
        filesCommitted: stagedFiles,
        remoteVerified,
      },
      null,
      2
    )
  );

  if (!remoteVerified) {
    process.exit(5);
  }
}

try {
  main();
} catch (err) {
  console.error('[agy-git-sync] ERROR:', err.message);
  process.exit(1);
}
