// Real taps: Fly goes full screen on phones, the button toggles, and leaving is respected on the next flight.
import { chromium } from 'playwright-core'; import { homedir } from 'node:os';
const b = await chromium.launch({ executablePath: homedir() + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const run = async (touch) => {
  const c = await b.newContext({ viewport: touch ? { width: 412, height: 915 } : { width: 1280, height: 720 }, isMobile: touch, hasTouch: touch }), p = await c.newPage();
  p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto('file://' + process.cwd() + '/dist/index.html?q=low&seed=5'); await p.waitForTimeout(1500);
  const full = async (what) => { await p.waitForTimeout(500); console.log(touch ? 'phone' : 'desktop', what, await p.evaluate(() => [!!document.fullscreenElement, __billi.state, document.querySelector('.full')?.getAttribute('aria-label')])); };
  const tap = (s) => (touch ? p.locator(s).tap() : p.locator(s).click());
  await full('menu'); await tap('button.fly'); await full('after Fly'); await tap('.full'); await full('button'); await tap('.full'); await full('button again'); await tap('.full'); await full('left');
  await tap('.topright [data-act=pause]'); await tap('[data-act=land]'); await p.waitForTimeout(400); await tap('[data-act=again]'); await full('fly again after leaving');
  if (touch) { await p.setViewportSize({ width: 740, height: 360 }); await p.waitForTimeout(700); await p.screenshot({ path: '.tmp/land.png' }); }
};
await Promise.all([run(true), run(false)]); await b.close();
