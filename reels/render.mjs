// Renders ready-to-post Instagram Reels of the game, frame by frame. `npm run reels -- --help`
import { chromium } from 'playwright-core';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdirSync, readFileSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = path.join(root, '.tmp/reel.html');
const OUT = path.join(root, 'reels/out');
const TIMES = { sunrise: 0.035, day: 0.3, sunset: 0.6, night: 0.75 };
const DEFAULT_JOBS = 2;

const HELP = `npm run reels [-- names... flags]
  --list          show the reels
  --preview       half size, 15 fps, for checking text quickly (<name>-preview.mp4)
  --fps=60        frame rate
  --jobs=N        reels rendered in parallel (default ${DEFAULT_JOBS})
  --seed=N        use this world seed
  --fresh         scout random seeds and render the best (<name>-<seed>.mp4)
  --scout=N       no rendering: try N seeds (from --seed, default 1) and report the best
  --hook="text"   replace the first caption
  --silent        no sound`;

const flags = {}, names = [];
for (const a of process.argv.slice(2)) {
  if (!a.startsWith('--')) { names.push(a); continue; }
  const [k, ...v] = a.slice(2).split('=');
  if (!['list', 'preview', 'fps', 'jobs', 'seed', 'fresh', 'scout', 'hook', 'silent', 'help'].includes(k)) fail(`unknown flag --${k}\n${HELP}`);
  flags[k] = v.length ? v.join('=') : true;
}
function fail(msg) { console.error(msg); process.exit(1); }

const { defaults, reels } = JSON.parse(readFileSync(path.join(root, 'reels/reels.json'), 'utf8'));
if (flags.help) { console.log(HELP); process.exit(0); }
if (flags.list) {
  for (const [n, r] of Object.entries(reels)) console.log(`${n.padEnd(8)} ${r.cat}, ${r.time}, seed ${r.seed}: ${r.captions.map((c) => c.text).join(' / ')}`);
  process.exit(0);
}
for (const n of names) if (!reels[n]) fail(`no reel called "${n}" (have: ${Object.keys(reels).join(', ')})`);

const warned = new Set();
function config(name) {
  const c = { ...defaults, ...reels[name] };
  c.time = TIMES[c.time] ?? c.time;
  c.seed = Number(flags.seed) || c.seed;
  c.fps = flags.preview ? 15 : Number(flags.fps) || c.fps;
  if (60 % c.fps) fail('--fps must divide 60 (15, 30 or 60)');
  c.ratio = flags.preview ? 1.25 : 2.5;
  if (flags.hook) c.captions = [{ ...c.captions[0], text: flags.hook }, ...c.captions.slice(1)];
  for (const text of [...c.captions.map((x) => x.text), c.cta, c.bio, c.url]) {
    if (/[^\u0000-\u00ff\u2000-\u206f\u0900-\u097f]/.test(text) && !warned.has(text) && warned.add(text)) console.warn(`warning: [${name}] "${text}" has characters the game font lacks (emoji?); they will not show properly`);
  }
  return c;
}

function launch() {
  const base = path.join(homedir(), '.cache/ms-playwright');
  const dir = readdirSync(base).filter((d) => /^chromium-\d+$/.test(d)).sort().pop();
  const sub = readdirSync(path.join(base, dir)).find((d) => d.startsWith('chrome-linux'));
  return chromium.launch({
    executablePath: path.join(base, dir, sub, 'chrome'), headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
}

async function withPage(browser, cfg, work) {
  const context = await browser.newContext({ viewport: { width: 432, height: 768 }, deviceScaleFactor: cfg.ratio });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
    page.on('console', (m) => { if (m.type() === 'error') console.error('page:', m.text()); });
    const check = () => { if (errors.length) throw new Error(`page error: ${errors[0]}`); };
    await page.addInitScript((c) => { window.__cfg = c; }, cfg);
    await page.addInitScript({ path: path.join(root, 'reels/stage.js') });
    await page.goto(`${pathToFileURL(HTML)}?q=high&seed=${cfg.seed}`, { timeout: 120000 });
    check();
    await page.evaluate(() => window.__stage.setup());
    const result = await work(page, check, context);
    check();
    return result;
  } finally {
    await context.close();
  }
}

// Higher is better. Any bump rules a seed out; a golden ring should fall under the golden caption.
function rate(s, cfg) {
  const cap = cfg.captions.find((c) => /golden/i.test(c.text));
  const onCue = !cap || s.goldenTimes.some((t) => t >= cap.at + 0.3 && t <= cap.at + cap.for - 0.5);
  return (s.bumps ? -1e6 * s.bumps : 0) + (onCue ? 2000 : 0) + s.rings * 300 + s.fish * 15 + (cfg.biome ? (s.biomes.length > 1 ? -5000 : 0) : s.biomes.length * 200) + s.topKmh;
}

async function scout(browser, name, seeds) {
  let best = null;
  for (const seed of seeds) {
    const cfg = { ...config(name), seed };
    let s;
    try {
      s = await withPage(browser, cfg, (page) => page.evaluate(() => window.__stage.scout()));
    } catch (e) {
      console.log(`[${name}] seed ${seed}: skipped, ${e.message.split('\n')[0]}`);
      continue;
    }
    const value = rate(s, cfg);
    console.log(`[${name}] seed ${seed}: rings ${s.rings} at ${s.ringTimes.join(' ')}s, golden ${s.goldenTimes.join(' ') || '-'}, fish ${s.fish}, bumps ${s.bumps}, top ${s.topKmh} km/h, score ${s.score}, ${s.biomes.join(' + ')}`);
    if (!best || value > best.value) best = { seed, value, bumps: s.bumps };
  }
  if (!best) throw new Error('no usable seed; try more');
  console.log(`[${name}] best seed: ${best.seed}${best.bumps ? ' (every seed bumped; try more)' : ''}`);
  return best;
}

function ffmpeg(args, stdin = 'ignore') {
  const p = spawn('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: [stdin, 'inherit', 'inherit'] });
  p.done = new Promise((resolve, reject) => {
    p.on('error', reject);
    p.on('close', (code) => (code ? reject(new Error(`ffmpeg exited with ${code}`)) : resolve()));
  });
  p.done.catch(() => {});
  return p;
}

// Two-pass loudness to Instagram's -14 LUFS.
function loudness(wav) {
  const target = 'loudnorm=I=-14:TP=-1.5:LRA=11';
  const log = execFileSync('sh', ['-c', 'ffmpeg -hide_banner -nostats -i "$1" -af "$2:print_format=json" -f null - 2>&1', 'sh', wav, target]).toString();
  const m = JSON.parse(log.slice(log.lastIndexOf('{'), log.lastIndexOf('}') + 1));
  return `${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}`;
}

function wavFile(pcm) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24);
  h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

async function render(browser, name, cfg, stem) {
  const t0 = Date.now();
  const total = Math.round(cfg.duration * cfg.fps);
  const hook = cfg.captions[0];
  const coverAt = Math.round((hook.at + Math.min(1, hook.for / 2)) * cfg.fps);
  const tmp = (ext) => path.join(root, '.tmp', `${stem}.${ext}`);
  const out = path.join(OUT, `${stem}.mp4`);
  let video;
  try {
    const stats = await withPage(browser, cfg, async (page, check, context) => {
      const cdp = await context.newCDPSession(page);
      video = ffmpeg(['-f', 'image2pipe', '-framerate', String(cfg.fps), '-i', '-',
        '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '17',
        '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv', tmp('video.mp4')], 'pipe');
      video.stdin.on('error', () => {});
      for (let i = 0; i < total; i++) {
        await page.evaluate((sound) => window.__stage.frame(sound), !flags.silent);
        check();
        // without the clip scale, CDP returns a 432x768 picture whatever the device scale factor
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: { x: 0, y: 0, width: 432, height: 768, scale: cfg.ratio } });
        const png = Buffer.from(data, 'base64');
        const size = `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
        if (size !== `${432 * cfg.ratio}x${768 * cfg.ratio}`) throw new Error(`captured ${size} instead of ${432 * cfg.ratio}x${768 * cfg.ratio}`);
        if (i === coverAt) writeFileSync(tmp('cover.png'), png);
        if (!video.stdin.write(png)) await Promise.race([once(video.stdin, 'drain'), video.done]);
        if ((i + 1) % Math.ceil(total / 10) === 0 || i + 1 === total) console.log(`[${name}] ${Math.round(((i + 1) / total) * 100)}% (${i + 1}/${total} frames, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
      }
      video.stdin.end();
      await video.done;
      if (!flags.silent) writeFileSync(tmp('wav'), wavFile(Buffer.from(await page.evaluate(() => window.__stage.audio()), 'base64')));
      return page.evaluate(() => window.__stage.stats());
    });
    const audio = flags.silent ? [] : ['-i', tmp('wav'),
      '-af', `${loudness(tmp('wav'))},aresample=48000,aformat=channel_layouts=stereo,apad,afade=t=out:st=${cfg.duration - 0.6}:d=0.6`,
      '-c:a', 'aac', '-b:a', '256k', '-ar', '48000'];
    await ffmpeg(['-i', tmp('video.mp4'), ...audio, '-c:v', 'copy', '-t', String(cfg.duration), '-movflags', '+faststart', out]).done;
    await ffmpeg(['-i', tmp('cover.png'), '-q:v', '2', '-frames:v', '1', '-update', '1', path.join(OUT, `${stem}-cover.jpg`)]).done;
    console.log(`[${name}] done in ${((Date.now() - t0) / 1000).toFixed(0)} s: score ${stats.score}, rings ${stats.rings}, golden at ${stats.goldenTimes.join(' ') || '-'} s, fish ${stats.fish}, bumps ${stats.bumps} -> ${path.relative(root, out)}`);
  } finally {
    video?.kill();
    for (const ext of ['video.mp4', 'wav', 'cover.png']) rmSync(tmp(ext), { force: true });
  }
}

const queue = names.length ? names : Object.keys(reels);
for (const n of queue) config(n);
execFileSync('node', ['build.mjs', '--out=.tmp/reel.html'], { cwd: root, stdio: 'inherit' });
mkdirSync(OUT, { recursive: true });

const jobs = Math.max(1, Number(flags.jobs) || DEFAULT_JOBS);
let failed = 0, at = 0;
const todo = [...queue];
await Promise.all(Array.from({ length: Math.min(jobs, todo.length) }, async () => {
  // one browser per job, so parallel reels do not share a software rasteriser
  const browser = await launch();
  try {
    while (at < todo.length) {
      const name = todo[at++];
      try {
        if (flags.scout && !flags.fresh) {
          const from = Number(flags.seed) || 1;
          await scout(browser, name, Array.from({ length: Number(flags.scout) || 8 }, (_, i) => from + i));
          continue;
        }
        const cfg = config(name);
        let stem = name;
        if (flags.fresh) {
          const seeds = Array.from({ length: Number(flags.scout) || 8 }, () => 1000 + Math.floor(Math.random() * 1e6));
          cfg.seed = (await scout(browser, name, seeds)).seed;
          stem += `-${cfg.seed}`;
        }
        await render(browser, name, cfg, flags.preview ? `${stem}-preview` : stem);
      } catch (e) {
        failed++;
        console.error(`[${name}] FAILED: ${e.stack ?? e.message}`);
      }
    }
  } finally {
    await browser.close();
  }
}));
process.exit(failed ? 1 : 0);
