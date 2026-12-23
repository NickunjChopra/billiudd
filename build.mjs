// Bundles everything into ONE self-contained file: dist/index.html
// (opens by double-click, or upload dist/ to any static host).
import * as esbuild from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import http from 'node:http';

const entry = process.argv.find((a) => a.startsWith('--entry='))?.slice(8) ?? 'src/main.js';
const out = process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? 'dist/index.html';
const outDir = out.includes('/') ? out.slice(0, out.lastIndexOf('/')) : '.';

export async function build() {
  const r = await esbuild.build({
    entryPoints: [entry], bundle: true, minify: true, write: false, outdir: 'x',
    format: 'iife', target: 'es2020', loader: { '.woff2': 'dataurl' }, legalComments: 'none',
  });
  const js = (r.outputFiles.find((f) => f.path.endsWith('.js'))?.text ?? '').replace(/<\/script/gi, '<\\/script');
  const css = r.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '';
  const html = (await readFile('src/index.html', 'utf8'))
    .replace('/*__CSS__*/', () => css)
    .replace('/*__JS__*/', () => js);
  await mkdir(outDir, { recursive: true });
  await writeFile(out, html);
  console.log(`built ${out} ${(html.length / 1024).toFixed(0)} KB`);
}
await build();

if (process.argv.includes('--serve')) {
  http.createServer(async (_q, res) => {
    try { await build(); res.setHeader('content-type', 'text/html'); res.end(await readFile(out)); }
    catch (e) { res.statusCode = 500; res.end(String(e)); }
  }).listen(5173, '0.0.0.0', () => console.log('http://localhost:5173 (rebuilds on refresh)'));
}
