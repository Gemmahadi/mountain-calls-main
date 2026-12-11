// Browser verification for When the Mountain Calls. Serves game/ on a local port,
// opens each ?shot= scene plus the plain title in the cached headless Chromium, and
// reports console errors, failed requests and any network request that is not a local
// file. Also drives the real game with keypresses: title -> Enter -> move -> F.
// Run: node tests/verify-browser.mjs  (starts and stops its own server)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/hatch/workspace/makefun-bounties/shottools/node_modules/playwright-core');

const PORT = 8321;
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = [{ shot: 'start', seed: 1 }, { shot: 'play', seed: 6 }, { shot: 'return', seed: 1 }, { shot: 'end', seed: 1 }];

function findChromium() {
  const base = join(homedir(), '.cache', 'ms-playwright');
  const candidates = [
    join(base, 'chromium-1255', 'chrome-linux64', 'chrome'),
    join(base, 'chromium_headless_shell-1255', 'chrome-linux64', 'headless_shell'),
  ];
  for (const c of candidates) if (existsSync(c)) return c;
  throw new Error('no cached chromium found under ' + base);
}

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], {
  cwd: new URL('../game', import.meta.url).pathname,
  stdio: 'ignore',
});
await new Promise((r) => setTimeout(r, 800));

let failures = 0;
const browser = await chromium.launch({ executablePath: findChromium(), args: ['--no-sandbox'] });
try {
  for (const { shot, seed } of SHOTS) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    const badRequests = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith(BASE) && !url.startsWith('data:')) badRequests.push(url);
    });
    page.on('requestfailed', (req) => badRequests.push('FAILED ' + req.url()));
    await page.goto(`${BASE}/index.html?shot=${shot}&seed=${seed}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__shotReady === true, null, { timeout: 30000 });
    const info = await page.evaluate(() => {
      const c = document.getElementById('game');
      return { title: document.title, canvas: c ? `${c.width}x${c.height}` : 'missing', status: document.getElementById('status')?.textContent || '' };
    });
    console.log(`shot ${shot}: ready title="${info.title}" canvas=${info.canvas} status="${info.status}" errors=${errors.length} badRequests=${badRequests.length}`);
    if (errors.length > 0) { failures += 1; console.log('  ERRORS:', errors.join(' | ')); }
    if (badRequests.length > 0) { failures += 1; console.log('  BAD REQUESTS:', badRequests.join(' | ')); }
    await page.screenshot({ path: `verify-${shot}.png` });
    await page.close();
  }

  // The real game: title screen, Enter to climb, arrows to move, F to interact.
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}/index.html?seed=1`, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  const before = await page.evaluate(() => document.getElementById('status').textContent);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => ({ status: document.getElementById('status').textContent }));
  console.log(`live: status before="${before}" after keys="${after.status}" errors=${errors.length}`);
  if (errors.length > 0) { failures += 1; console.log('  ERRORS:', errors.join(' | ')); }
  await page.screenshot({ path: 'verify-live.png' });
  await page.close();
} finally {
  await browser.close();
  server.kill();
}

console.log(failures === 0 ? 'BROWSER PASS' : `BROWSER FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
