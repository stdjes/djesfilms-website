// Tells Bing and the other IndexNow search engines that the public pages are new or changed.
// The key is public on purpose: it only proves that the sender controls the website.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const site = fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8').match(/"SITE_URL": "([^"]+)"/)[1];
const key = fs.readdirSync(path.join(root, 'public')).find(f => /^[a-f0-9]{32}\.txt$/.test(f)).slice(0, -4);
const urlList = [...(await (await fetch(site + '/sitemap.xml')).text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
if (!urlList.length) throw new Error('The sitemap is empty.');
const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host: new URL(site).host, key, keyLocation: `${site}/${key}.txt`, urlList }) });
console.log(r.status, r.ok ? 'Search engines were told about:' : 'Not accepted: ' + await r.text()); if (r.ok) console.log(urlList.join('\n')); else process.exitCode = 1;
