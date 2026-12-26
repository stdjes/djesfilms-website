// Gathers the design files for Cloudflare, with the same protective headers as the pages.
import fs from 'node:fs';
import path from 'node:path';
import { headers } from '../lib/headers.js';
const root = path.resolve(import.meta.dirname, '..'), out = path.join(import.meta.dirname, 'dist');
fs.rmSync(out, { recursive: true, force: true });
const skip = s => path.basename(s) !== '.DS_Store';
fs.cpSync(path.join(root, 'public'), out, { recursive: true, filter: skip }); fs.cpSync(path.join(root, 'admin'), path.join(out, 'admin'), { recursive: true, filter: skip });
const h = Object.entries(headers(true)).map(([k, v]) => `  ${k}: ${v}`).join('\n');
fs.writeFileSync(path.join(out, '_headers'), `/*\n${h}\n  Cache-Control: no-cache\n\n/img/logo.png\n  ! Cross-Origin-Resource-Policy\n  Cross-Origin-Resource-Policy: cross-origin\n\n/fonts/*\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000\n`);
