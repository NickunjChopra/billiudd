// Builds and publishes dist/ to Cloudflare Pages (https://billiudd.nickunjchopra.com). Reads .env; safe to rerun.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const PROJECT = 'billiudd', ZONE = 'nickunjchopra.com', HOST = `${PROJECT}.${ZONE}`;
for (const l of readFileSync(new URL('.env', import.meta.url), 'utf8').split(/\r?\n/)) {
  const m = l.match(/^\s*(?:export\s+)?(\w+)\s*=\s*["']?(.*?)["']?\s*$/);
  if (m) process.env[m[1]] = m[2];
}
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
async function api(path, method = 'GET', body) {
  const r = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method, body: body && JSON.stringify(body),
    headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, 'content-type': 'application/json' },
  });
  return r.json();
}
const must = (j, what) => { if (!j.success) throw new Error(`${what}: ${JSON.stringify(j.errors)}`); return j.result; };
const run = (cmd, args) => { if (spawnSync(cmd, args, { stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } }).status) process.exit(1); };

run('node', ['build.mjs']);
const base = `/accounts/${account}/pages/projects`;
let project = await api(`${base}/${PROJECT}`);
if (!project.success) project = await api(base, 'POST', { name: PROJECT, production_branch: 'main' });
const { subdomain } = must(project, 'project');

run('npx', ['--yes', 'wrangler@4', 'pages', 'deploy', 'dist', `--project-name=${PROJECT}`, '--branch=main', '--commit-dirty=true']);

if (!must(await api(`${base}/${PROJECT}/domains`), 'domains').some((d) => d.name === HOST)) {
  must(await api(`${base}/${PROJECT}/domains`, 'POST', { name: HOST }), 'add domain');
}
const zone = must(await api(`/zones?name=${ZONE}`), 'zone')[0].id;
const records = must(await api(`/zones/${zone}/dns_records?name=${HOST}`), 'dns');
if (!records.length) must(await api(`/zones/${zone}/dns_records`, 'POST', { type: 'CNAME', name: HOST, content: subdomain, proxied: true }), 'create dns');
else if (records[0].content !== subdomain) throw new Error(`${HOST} already points to ${records[0].content}; not changing it`);
console.log(`Published: https://${HOST} (also https://${subdomain})`);
