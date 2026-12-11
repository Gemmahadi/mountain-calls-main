// Final screenshot capture for When the Mountain Calls (main-session step).
// Serves game/ locally, opens each staged ?shot= scene in headless Chromium,
// and saves the four submission screenshots as JPEG into screenshots/.
// Run: node tests/capture-shots.mjs  (starts and stops its own server)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/hatch/workspace/makefun-bounties/shottools/node_modules/playwright-core');

const PORT = 8322;
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = [
  { name: '1-start.jpg', shot: 'start', seed: 1 },
  { name: '2-play.jpg', shot: 'play', seed: 6 },
  { name: '3-return.jpg', shot: 'return', seed: 1 },
  { name: '4-end.jpg', shot: 'end', seed: 1 },
];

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
  for (const { name, shot, seed } of SHOTS) {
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
    await page.screenshot({ path: `screenshots/${name}`, type: 'jpeg', quality: 85 });
    console.log(`shot ${shot}: errors=${errors.length} badRequests=${badRequests.length}`);
    if (errors.length > 0) { failures += 1; console.log('  ERRORS:', errors.join(' | ')); }
    if (badRequests.length > 0) { failures += 1; console.log('  BAD REQUESTS:', badRequests.join(' | ')); }
    await page.close();
  }
} finally {
  await browser.close();
  server.kill();
}

console.log(failures === 0 ? 'CAPTURE PASS' : `CAPTURE FAIL (${failures})`);
process.exit(failures === 0 ? 0 : 1);
