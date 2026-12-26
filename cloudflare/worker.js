// Runs the site on Cloudflare. Files go straight to the visitor; everything else is answered
// by one Durable Object, which holds the database and runs the same code as server.js.
import { DurableObject } from 'cloudflare:workers';
import http from 'node:http';
import { handleAsNodeRequest } from 'cloudflare:node';
import { connect } from './platform.js';
import { headers } from '../lib/headers.js';
import { Halt } from '../lib/halt.js';
import { MEDIA, mediaName, LIMITS, tooBig, judge, range } from '../lib/media.js';

let server; // one per running copy, shared if the site wakes up again in it
const PORT = 8080, PIECE = 20 * 2 ** 20;
export class Site extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); connect(ctx.storage);
    ctx.blockConcurrencyWhile(async () => {
      const { listener } = await import('../lib/app.js'); if (!server) server = http.createServer(listener).listen(PORT);
      (await import('../lib/stats.js')).tidy();
      if (!env.SITE_URL.endsWith('.workers.dev')) (await import('../lib/seo.js')).launch();
    });
  }
  fetch(request) { return handleAsNodeRequest(PORT, request); }
  // Content from the computer. Only before a password is chosen, and only with the setup code.
  async load(code, content) { return (await import('./load.js')).load(code, content); }
}

const site = env => env.SITE.get(env.SITE.idFromName('djesfilms'));
const json = (status, o) => Response.json(o, { status, headers: { 'Cache-Control': 'no-store' } });
const protect = (r, env) => {
  const h = new Headers(r.headers); for (const [k, v] of Object.entries(headers(env.SITE_URL.startsWith('https:')))) if (!h.has(k)) h.set(k, v);
  if (env.SITE_URL.endsWith('.workers.dev')) h.set('X-Robots-Tag', 'noindex, nofollow'); // the test address stays out of search
  return new Response(r.body, { status: r.status, headers: h });
};

async function media(request, env, name) {
  const m = name.match(mediaName); if (!m || !['GET', 'HEAD'].includes(request.method)) throw new Halt(404, 'Not found.');
  const h = { 'Content-Type': MEDIA[m[1]], 'Cache-Control': 'public, max-age=31536000, immutable', 'Accept-Ranges': 'bytes' };
  if (m[1] === 'pdf') h['Content-Disposition'] = 'attachment';
  const asked = request.headers.get('range');
  if (request.method === 'GET' && !asked) {
    const o = await env.MEDIA.get(name); if (!o) throw new Halt(404, 'Not found.');
    return new Response(o.body, { headers: { ...h, 'Content-Length': o.size } });
  }
  const info = await env.MEDIA.head(name); if (!info) throw new Halt(404, 'Not found.');
  const r = range(asked, info.size); if (r === false) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${info.size}` } });
  const { start, end } = r || { start: 0, end: info.size - 1 }, length = end - start + 1;
  if (r) h['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
  const o = request.method === 'HEAD' ? null : await env.MEDIA.get(name, { range: { offset: start, length } });
  return new Response(o?.body ?? null, { status: r ? 206 : 200, headers: { ...h, 'Content-Length': length } });
}

// The site first says whether this person may upload. Only then is the file read.
async function upload(request, env, visitor, url) {
  const kind = url.pathname.split('/')[4], q = url.searchParams, part = Number(q.get('part') || 0), key = q.get('key') || '', id = q.get('id') || '';
  if (!Object.hasOwn(LIMITS, kind) || !['PUT', 'POST'].includes(request.method)) throw new Halt(404, 'Not found.');
  const gate = async done => { const h = new Headers(visitor); h.set('Content-Type', 'application/json'); h.delete('Content-Length'); return site(env).fetch(new Request(`${url.origin}/api/admin/may-upload/${kind}`, { method: 'POST', headers: h, body: JSON.stringify({ done }) })); };
  const ok = await gate(''); if (!ok.ok) return ok;
  if (q.has('key') && !(mediaName.test(key) && id.length < 2000 && Number.isSafeInteger(part) && part >= 1 && part <= Math.ceil(LIMITS[kind] / PIECE))) throw new Halt(400, 'The upload stopped. Try again.');
  if (request.method === 'POST') { // the last step: join the pieces
    const { parts } = await request.json().catch(() => ({})); if (!Array.isArray(parts) || parts.length !== part || !parts.every(e => typeof e === 'string' && e.length < 200)) throw new Halt(400, 'The upload stopped. Try again.');
    await env.MEDIA.resumeMultipartUpload(key, id).complete(parts.map((etag, i) => ({ partNumber: i + 1, etag }))); await gate(key); return json(200, { name: key });
  }
  if (Number(request.headers.get('content-length') || 0) > PIECE) throw new Halt(413, tooBig(kind));
  const body = Buffer.from(await request.arrayBuffer()); if (body.length > PIECE || (!q.has('start') && !key && body.length > LIMITS[kind])) throw new Halt(413, tooBig(kind));
  if (key) return json(200, { etag: (await env.MEDIA.resumeMultipartUpload(key, id).uploadPart(part, body)).etag });
  const ext = judge(body.subarray(0, 64), kind), name = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('hex') + '.' + ext, httpMetadata = { contentType: MEDIA[ext] };
  if (q.has('start')) { const m = await env.MEDIA.createMultipartUpload(name, { httpMetadata }); return json(200, { key: name, id: m.uploadId, etag: (await m.uploadPart(1, body)).etag }); }
  await env.MEDIA.put(name, body, { httpMetadata }); await gate(name); return json(200, { name });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      // One public address: www, plain http and the old test address all lead to it.
      const main = new URL(env.SITE_URL), host = request.headers.get('host') || '';
      const other = host === 'www.' + main.host || host.endsWith('.workers.dev') || (host === main.host && url.protocol === 'http:');
      if (main.protocol === 'https:' && (host !== main.host || url.protocol === 'http:') && other && ['GET', 'HEAD'].includes(request.method)) return protect(new Response(null, { status: 301, headers: { Location: main.origin + url.pathname + url.search } }), env);
      if (host !== main.host) throw new Halt(421, 'Unknown address.');
      if (url.pathname.startsWith('/media/')) return protect(await media(request, env, url.pathname.slice(7)), env);
      const door = env.ADMIN_PATH || '/admin';
      if ([door, door + '/'].includes(url.pathname) && ['GET', 'HEAD'].includes(request.method)) {
        const page = await env.ASSETS.fetch(new URL('/admin/', url));
        return protect(new Response(page.body, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' } }), env);
      }
      if (url.pathname === '/api/load' && request.method === 'POST') { const { code, content } = await request.json(); return protect(json(200, await site(env).load(code, content)), env); }
      // The visitor's address comes from Cloudflare, never from the visitor.
      const h = new Headers(request.headers); h.set('x-forwarded-for', request.headers.get('cf-connecting-ip') || '?'); h.set('cf-ipcountry', request.cf?.country || '');
      const cf = request.cf || {}; h.set('x-visitor-place', request.method === 'POST' ? encodeURIComponent(JSON.stringify({ city: cf.city, region: cf.region, country: cf.country, timezone: cf.timezone, provider: cf.asOrganization })) : '');
      if (url.pathname.startsWith('/api/admin/upload/')) return protect(await upload(request, env, h, url), env);
      const ask = new Request(request, { headers: h, redirect: 'manual' });
      return protect(await site(env).fetch(ask), env);
    } catch (e) {
      if (!e.status) console.error(request.method, url.pathname, e);
      const status = e.status || 500, msg = e.status ? e.message : 'Something went wrong. Try again.';
      return protect(url.pathname.startsWith('/api/') ? json(status, { error: msg }) : new Response(msg, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }), env);
    }
  },
};
