// Usage: node test/shot.mjs <htmlfile> <outPrefix> [--desktop] [--query=a=b] [--steps='[{"wait":1500},{"eval":"js"},{"shot":"name"}]']
// Headless Chromium with software WebGL (slow: judge visuals/errors, not fps). Prints console errors.
import { chromium } from 'playwright-core';
import { readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
const [file, prefix, ...rest] = process.argv.slice(2);
const opt = (k) => rest.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const desktop = rest.includes('--desktop');
const base = path.join(homedir(), '.cache/ms-playwright');
const dir = readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort().pop();
const sub = readdirSync(path.join(base, dir)).find((d) => d.startsWith('chrome-linux'));
const browser = await chromium.launch({
  executablePath: path.join(base, dir, sub, 'chrome'), headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
const ctx = await browser.newContext(desktop ? { viewport: { width: 1280, height: 720 } }
  : { viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
let errors = 0;
page.on('pageerror', (e) => { errors++; console.log('PAGEERROR', e.stack ?? e.message); });
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) { if (m.type() === 'error') errors++; console.log(m.type().toUpperCase(), m.text().slice(0, 600)); } else if (m.type() === 'log') console.log('LOG', m.text()); });
await page.goto('file://' + path.resolve(file) + (opt('query') ? '?' + opt('query') : ''));
for (const s of JSON.parse(opt('steps') ?? '[{"wait":3000},{"shot":"0"}]')) {
  if (s.wait) await page.waitForTimeout(s.wait);
  if (s.eval) console.log('EVAL', JSON.stringify(await page.evaluate(s.eval)));
  if (s.click) await page.click(s.click);
  if (s.shot) { const p = `${prefix}-${s.shot}.png`; await page.screenshot({ path: p, timeout: 90000 }); console.log('SHOT', p); }
}
await browser.close();
console.log(errors ? `ERRORS: ${errors}` : 'NO ERRORS');
