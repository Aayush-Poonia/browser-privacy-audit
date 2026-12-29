// Serves the production build, drives it in a real Chromium, verifies the
// Browser Privacy Audit end to end, then takes viewport-only screenshots
// (desktop 1280x800, mobile 390x844).
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');

const CHROME = '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome';
const PORT = 4181, URL = `http://127.0.0.1:${PORT}/`;
const wait = () => new Promise((res, rej) => { const t = Date.now(); const tick = () => require('http').get(URL, r => { r.resume(); res(); }).on('error', () => Date.now() - t > 20000 ? rej(new Error('no server')) : setTimeout(tick, 300)); tick(); });

// The sandbox reaches the internet through an egress proxy (env vars).
// Chromium cannot authenticate to it directly, so screenshot.cjs starts
// relay-proxy.cjs (a local unauthenticated relay that adds the auth header)
// and points Chromium at it. The egress proxy intercepts TLS with its own
// CA, which Chromium does not trust, so certificate errors are ignored for
// this test run only.
const RELAY_PORT = 18082;
const CHROME_ARGS = ['--no-sandbox', `--proxy-server=http://127.0.0.1:${RELAY_PORT}`, '--proxy-bypass-list=localhost;127.0.0.1', '--ignore-certificate-errors'];

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  PASS ${name}`); }
  else { failed++; console.log(`  FAIL ${name} ${extra}`); }
}

(async () => {
  const server = spawn('python3', ['-m', 'http.server', String(PORT), '--directory', path.join(__dirname, 'dist')], { cwd: __dirname, stdio: 'ignore' });
  await wait();
  const relay = spawn('node', ['relay-proxy.cjs', String(RELAY_PORT)], { cwd: __dirname, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch({ executablePath: CHROME, args: CHROME_ARGS });
  const external = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage();
    page.on('pageerror', e => console.log('page error:', e.message));
    page.on('request', r => { const u = r.url(); if (!u.startsWith(URL)) external.push(u); });
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Browser Privacy Audit');

    // 1. Zero external requests on load
    check('zero external requests on load', external.length === 0, `got ${external.length}: ${external.join(', ')}`);

    // 2. Start state: run button present, no results yet
    check('run button is present', (await page.getByRole('button', { name: 'Run the audit' }).count()) === 1);
    check('no score before running', (await page.locator('.score-number').count()) === 0);
    check('honesty note shown before running',
      (await page.locator('text=does not check: your IP address').count()) >= 1);

    // 3. Run the audit
    await page.getByRole('button', { name: 'Run the audit' }).click();
    await page.waitForSelector('.score-number', { timeout: 10000 });
    const scoreText = await page.locator('.score-number').innerText();
    const score = parseInt(scoreText, 10);
    check('audit shows a numeric score out of 100', !Number.isNaN(score) && score >= 0 && score <= 100, scoreText);
    const band = await page.locator('.score-label').innerText();
    check('audit shows a score band', /exposure/i.test(band), band);

    // 4. All 10 checks render
    check('all 10 check cards render', (await page.locator('.check-card').count()) === 10);

    // 5. Real values from this machine
    const bodyText = await page.locator('body').innerText();
    check('screen value matches the real viewport (1280 x 800)', bodyText.includes('1280 x 800'), bodyText.slice(0, 400));
    check('browser value names a real browser', /Chrome|Firefox|Safari|Edge/.test(bodyText));
    check('timezone value is a real zone, not Unavailable',
      /Timezone and language/.test(bodyText) && !/Timezone and language[\s\S]{0,200}Unavailable/.test(bodyText));
    check('canvas fingerprint shows a 12-char hash prefix',
      /Fingerprint hash [0-9a-f]{12}/.test(bodyText));
    check('canvas card says the hash never leaves the device',
      bodyText.includes('never leaves this device'));
    check('WebGL renderer shows a real GPU string',
      /WebGL renderer[\s\S]{0,300}(ANGLE|SwiftShader|Mesa|NVIDIA|AMD|Intel|Apple)/.test(bodyText),
      bodyText.slice(bodyText.indexOf('WebGL renderer'), bodyText.indexOf('WebGL renderer') + 300));
    check('hardware details show real core count', /processor cores/.test(bodyText));
    check('cookies value is Enabled or Disabled', /Cookies enabled[\s\S]{0,120}(Enabled|Disabled)/.test(bodyText));

    // 6. Each check card explains itself and gives a fix
    check('every card has a "What this means" line', (await page.locator('.check-meaning').count()) === 10);
    check('every card has a "What to do" fix', (await page.locator('.check-fix').count()) === 10);

    // 7. Honesty section
    check('"What this audit does not check" section is present',
      (await page.locator('text=What this audit does not check').count()) === 1);
    check('section says IP needs an external request',
      bodyText.includes('needs a request to an outside server'));
    check('section says tracking cannot be detected here',
      bodyText.includes('cannot see trackers on other sites'));

    // 8. Score breakdown
    await page.getByRole('button', { name: 'Show the full breakdown' }).click();
    await page.waitForSelector('.breakdown');
    check('breakdown table lists 10 signals', (await page.locator('.breakdown tbody tr').count()) === 10);

    // 9. Copy results to clipboard
    await page.getByRole('button', { name: 'Copy results as text' }).click();
    await page.waitForTimeout(400);
    const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
    check('copy button copies a text report with the score',
      clip.includes('Browser Privacy Audit') && clip.includes('/100'), clip.slice(0, 120));
    check('copied report says nothing was sent', clip.includes('Nothing was sent anywhere'), clip.slice(0, 200));

    // 10. Run again works
    await page.getByRole('button', { name: 'Run again' }).click();
    await page.waitForTimeout(500);
    check('run again re-renders the score', (await page.locator('.score-number').count()) === 1);

    // 11. Zero external requests after the whole run
    check('zero external requests after the full run', external.length === 0, `got ${external.length}: ${external.join(', ')}`);

    // 12. Desktop screenshot with real results on screen
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(__dirname, 'screenshot-desktop.png') });
    console.log('  INFO desktop screenshot saved');

    await ctx.close();

    // 13. Mobile viewport
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const mpage = await mctx.newPage();
    mpage.on('pageerror', e => console.log('mobile page error:', e.message));
    await mpage.goto(URL, { waitUntil: 'networkidle' });
    await mpage.waitForSelector('text=Browser Privacy Audit');
    const overflow = await mpage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check('mobile renders without horizontal overflow', overflow <= 0, `overflow ${overflow}px`);
    await mpage.getByRole('button', { name: 'Run the audit' }).click();
    await mpage.waitForSelector('.score-number', { timeout: 10000 });
    const mBody = await mpage.locator('body').innerText();
    check('mobile audit shows the real mobile screen (390 x 844)', mBody.includes('390 x 844'), mBody.slice(0, 300));
    check('mobile shows 10 check cards', (await mpage.locator('.check-card').count()) === 10);
    await mpage.screenshot({ path: path.join(__dirname, 'screenshot-mobile.png') });
    console.log('  INFO mobile screenshot saved');
    await mctx.close();
  } finally {
    await browser.close();
    relay.kill();
    server.kill();
  }
  console.log(`\n${passed} browser checks passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
