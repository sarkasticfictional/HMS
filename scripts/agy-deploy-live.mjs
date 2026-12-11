import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.join(REPO_ROOT, 'frontend');
const FRONTEND_DIST = path.join(FRONTEND_DIR, 'dist');
const WORKER_DIR = path.join(REPO_ROOT, 'worker');
const WRANGLER_BIN = path.join(
  WORKER_DIR,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler'
);

const PAGES_PROJECT = 'grand-horizon-hotel';
const PRODUCTION_BRANCH = 'main';
const LIVE_URL = 'https://grand-horizon-hotel.pages.dev';

function parseArgs(argv) {
  let message = '';
  let skipGit = false;
  let verifyPath = '';
  let verifyContains = '';
  const files = [];

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--message' || a === '-m') {
      message = argv[i + 1] || '';
      i += 1;
    } else if (a === '--skip-git') {
      skipGit = true;
    } else if (a === '--verify-path') {
      verifyPath = argv[i + 1] || '';
      i += 1;
    } else if (a === '--verify-contains') {
      verifyContains = argv[i + 1] || '';
      i += 1;
    } else if (a === '--files' || a === '-f') {
      while (i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        files.push(argv[i + 1]);
        i += 1;
      }
    } else if (!a.startsWith('-')) {
      files.push(a);
    }
  }

  return { message: message.trim(), skipGit, verifyPath, verifyContains, files };
}

function runProcess(cmd, args, { cwd = REPO_ROOT, env = {} } = {}) {
  const isWinBatch = process.platform === 'win32' && (cmd.endsWith('.cmd') || cmd.endsWith('.bat'));
  if (isWinBatch) {
    return spawnSync('cmd.exe', ['/d', '/s', '/c', cmd, ...args], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, ...env },
    });
  }
  return spawnSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
}

function extractDistAssets(html) {
  const assets = [];
  const regex = /(?:src|href)="(\/assets\/[^"]+)"/g;
  let m;
  while ((m = regex.exec(html)) !== null) {
    assets.push(m[1]);
  }
  return Array.from(new Set(assets));
}

async function fetchCheck(url) {
  const res = await fetch(url, { headers: { 'Cache-Control': 'no-cache' } });
  const contentType = res.headers.get('content-type') || '';
  const text = contentType.includes('image/') ? '' : await res.text();
  let json = null;
  if (contentType.includes('application/json')) {
    try {
      json = JSON.parse(text);
    } catch {
      // ignore
    }
  }
  return { status: res.status, ok: res.ok, contentType, text, json };
}

async function verifyLiveDeployment({ expectedCommit, expectedAssets, verifyPath, verifyContains }) {
  const checks = [];
  const deadline = Date.now() + 45_000;
  let liveBuildInfo = null;

  // 1. Poll build-info.json until Cloudflare Pages edge reflects our exact deployed commit
  while (Date.now() < deadline) {
    try {
      const r = await fetchCheck(`${LIVE_URL}/build-info.json?t=${Date.now()}`);
      if (r.ok && r.json && r.json.commitHash === expectedCommit) {
        liveBuildInfo = r.json;
        break;
      }
    } catch {
      // retry
    }
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }

  if (!liveBuildInfo) {
    throw new Error(
      `Live edge did not serve expected commit ${expectedCommit.slice(0, 7)} at ${LIVE_URL}/build-info.json within 45s`
    );
  }
  checks.push({ check: 'build_version_match', passed: true, commit: liveBuildInfo.shortHash });

  // 2. Verify homepage HTML and freshly built JS/CSS assets
  const home = await fetchCheck(`${LIVE_URL}/?t=${Date.now()}`);
  if (!home.ok || !home.text.toLowerCase().includes('<!doctype html>')) {
    throw new Error(`Homepage check failed: HTTP ${home.status}`);
  }
  for (const assetPath of expectedAssets) {
    if (!home.text.includes(assetPath)) {
      throw new Error(`Live homepage HTML does not reference newly built asset ${assetPath}`);
    }
    const assetRes = await fetchCheck(`${LIVE_URL}${assetPath}`);
    if (!assetRes.ok) {
      throw new Error(`Built asset ${assetPath} returned HTTP ${assetRes.status}`);
    }
  }
  checks.push({ check: 'homepage_and_built_assets', passed: true, assetsVerified: expectedAssets.length });

  // 3. Verify key SPA routes (direct navigation / refresh)
  const spaRoutes = ['/rooms', '/about', '/contact', '/booking', '/admin-portal', '/staff-portal'];
  for (const route of spaRoutes) {
    const r = await fetchCheck(`${LIVE_URL}${route}`);
    if (!r.ok || !r.text.toLowerCase().includes('<!doctype html>')) {
      throw new Error(`SPA route ${route} failed with HTTP ${r.status}`);
    }
  }
  checks.push({ check: 'spa_routes', passed: true, count: spaRoutes.length });

  // 4. Verify static image asset
  const heroImg = await fetchCheck(`${LIVE_URL}/images/hotel-hero.jpg`);
  if (!heroImg.ok || !heroImg.contentType.includes('image/jpeg')) {
    throw new Error(`Hero image check failed: HTTP ${heroImg.status}`);
  }
  checks.push({ check: 'static_images', passed: true });

  // 5. Verify Pages Functions APIs + D1 connectivity
  const health = await fetchCheck(`${LIVE_URL}/api/health`);
  if (!health.ok || health.json?.status !== 'ok' || health.json?.database !== 'connected') {
    throw new Error(`API health failed: HTTP ${health.status} ${health.text}`);
  }

  const settings = await fetchCheck(`${LIVE_URL}/api/settings`);
  if (!settings.ok || !settings.json?.hotel_name) {
    throw new Error(`API /api/settings failed: HTTP ${settings.status}`);
  }

  const rooms = await fetchCheck(`${LIVE_URL}/api/rooms`);
  if (!rooms.ok || !Array.isArray(rooms.json) || rooms.json.length === 0) {
    throw new Error(`API /api/rooms failed: HTTP ${rooms.status}`);
  }
  checks.push({
    check: 'api_and_d1_database',
    passed: true,
    hotelName: settings.json.hotel_name,
    roomsCount: rooms.json.length,
    storage: health.json.storage,
  });

  // 6. Optional custom content verification
  if (verifyPath) {
    const custom = await fetchCheck(`${LIVE_URL}${verifyPath.startsWith('/') ? verifyPath : `/${verifyPath}`}`);
    if (!custom.ok) {
      throw new Error(`Custom verify path ${verifyPath} returned HTTP ${custom.status}`);
    }
    if (verifyContains && !custom.text.includes(verifyContains)) {
      throw new Error(`Custom verify path ${verifyPath} did not contain expected text: "${verifyContains}"`);
    }
    checks.push({ check: 'custom_content_verify', passed: true, path: verifyPath });
  }

  return checks;
}

async function main() {
  const { message, skipGit, verifyPath, verifyContains, files } = parseArgs(process.argv.slice(2));
  const report = {
    project: PAGES_PROJECT,
    liveUrl: LIVE_URL,
    branch: PRODUCTION_BRANCH,
    buildStatus: 'pending',
    githubSync: null,
    cloudflareDeploy: null,
    liveVerification: null,
    error: null,
  };

  try {
    // 1. Pre-flight check & secret scan on task files (if committing)
    if (!skipGit) {
      if (files.length === 0) {
        throw new Error('Pass task files with --files <file1> <file2> ... (or --skip-git for deploy-only verification).');
      }
      if (!message) {
        throw new Error('A meaningful commit message is required with --message "...".');
      }
      const checkRes = runProcess(process.execPath, [
        path.join(__dirname, 'agy-git-sync.mjs'),
        '--check-only',
        '--files',
        ...files,
      ]);
      if (checkRes.status !== 0) {
        throw new Error(`Pre-commit safety/secret check failed:\n${(checkRes.stderr || checkRes.stdout).trim()}`);
      }
    }

    // 2. Production Frontend Build (Fail-Fast Gate before touching Git or Production)
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const buildRes = runProcess(npmCmd, ['run', 'build'], { cwd: FRONTEND_DIR });
    if (buildRes.status !== 0) {
      report.buildStatus = 'failed';
      throw new Error(`Frontend production build failed — deployment aborted:\n${(buildRes.stderr || buildRes.stdout).trim()}`);
    }

    // 3. Validate Cloudflare Pages Functions bundle compiles cleanly
    const fnTempOut = path.join(WORKER_DIR, '.pages-fn-check');
    const fnCheckRes = runProcess(
      WRANGLER_BIN,
      [
        'pages',
        'functions',
        'build',
        './functions',
        '--outdir',
        fnTempOut,
        '--compatibility-date=2026-12-11',
        '--compatibility-flags=nodejs_compat',
      ],
      {
        cwd: REPO_ROOT,
        env: { XDG_CONFIG_HOME: path.join(REPO_ROOT, '.wrangler', 'xdg'), WRANGLER_LOG: 'none' },
      }
    );
    fs.rmSync(fnTempOut, { recursive: true, force: true });
    if (fnCheckRes.status !== 0) {
      report.buildStatus = 'failed';
      throw new Error(
        `Cloudflare Pages Functions validation failed — deployment aborted:\n${(fnCheckRes.stderr || fnCheckRes.stdout).trim()}`
      );
    }

    const indexHtml = fs.readFileSync(path.join(FRONTEND_DIST, 'index.html'), 'utf8');
    const builtAssets = extractDistAssets(indexHtml);
    report.buildStatus = 'passed';

    // 4. Commit & Push ONLY task files to GitHub
    let commitHash = '';
    let shortHash = '';
    let commitMsg = message || 'manual deploy';

    if (!skipGit) {
      const syncRes = runProcess(process.execPath, [
        path.join(__dirname, 'agy-git-sync.mjs'),
        '--message',
        message,
        '--files',
        ...files,
      ]);
      if (syncRes.status !== 0) {
        throw new Error(`GitHub sync failed — deployment aborted:\n${(syncRes.stderr || syncRes.stdout).trim()}`);
      }
      const syncJson = JSON.parse(syncRes.stdout.trim());
      report.githubSync = syncJson;
      if (syncJson.status === 'no_changes') {
        commitHash = runProcess('git', ['rev-parse', 'HEAD']).stdout.trim();
        shortHash = runProcess('git', ['rev-parse', '--short', 'HEAD']).stdout.trim();
      } else {
        commitHash = syncJson.commitHash;
        shortHash = syncJson.shortHash;
      }
    } else {
      commitHash = runProcess('git', ['rev-parse', 'HEAD']).stdout.trim();
      shortHash = runProcess('git', ['rev-parse', '--short', 'HEAD']).stdout.trim();
      report.githubSync = { status: 'skipped', commitHash, shortHash };
    }

    // 5. Stamp gitignored build-info.json inside frontend/dist for deterministic live verification
    const buildInfo = {
      project: PAGES_PROJECT,
      branch: PRODUCTION_BRANCH,
      commitHash,
      shortHash,
      commitMessage: commitMsg,
      deployedAt: new Date().toISOString(),
    };
    fs.writeFileSync(path.join(FRONTEND_DIST, 'build-info.json'), `${JSON.stringify(buildInfo, null, 2)}\n`, 'utf8');

    // 6. Deploy to Cloudflare Pages (preserves D1 bindings, env vars, secrets, and DB data)
    const deployRes = runProcess(
      WRANGLER_BIN,
      [
        'pages',
        'deploy',
        './frontend/dist',
        '--project-name',
        PAGES_PROJECT,
        '--branch',
        PRODUCTION_BRANCH,
        '--commit-hash',
        commitHash,
        '--commit-message',
        commitMsg,
        '--commit-dirty=true',
      ],
      { cwd: REPO_ROOT }
    );
    if (deployRes.status !== 0) {
      report.cloudflareDeploy = { status: 'failed' };
      throw new Error(`Cloudflare Pages deploy failed:\n${(deployRes.stderr || deployRes.stdout).trim()}`);
    }

    const deployOut = `${deployRes.stdout || ''}\n${deployRes.stderr || ''}`;
    const urlMatch = deployOut.match(/https:\/\/[a-z0-9-]+\.grand-horizon-hotel\.pages\.dev/i);
    report.cloudflareDeploy = {
      status: 'deployed',
      deploymentUrl: urlMatch ? urlMatch[0] : LIVE_URL,
      productionUrl: LIVE_URL,
      commitHash,
      shortHash,
    };

    // 7. Verify Live Production Website reflects this exact deployment
    const checks = await verifyLiveDeployment({
      expectedCommit: commitHash,
      expectedAssets: builtAssets,
      verifyPath,
      verifyContains,
    });
    report.liveVerification = { status: 'verified', checks };

    console.log(JSON.stringify(report, null, 2));
  } catch (err) {
    report.error = err.message;
    console.error(JSON.stringify(report, null, 2));
    process.exit(1);
  }
}

main();
