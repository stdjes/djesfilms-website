import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = process.env;
export const PORT = Number(env.PORT || 4321);
// Only this computer can reach the site unless HOST is changed on purpose.
export const HOST = env.HOST || '127.0.0.1';
export const SITE_URL = (env.SITE_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const site = new URL(SITE_URL);
export const HTTPS = site.protocol === 'https:';
// Set to 1 only when a trusted proxy sits in front and sets X-Forwarded-For.
export const TRUST_PROXY = env.TRUST_PROXY === '1';
export const DATA_DIR = path.resolve(env.DATA_DIR || path.join(ROOT, 'data'));
export const UPLOADS = path.join(DATA_DIR, 'uploads');
export const ALLOWED_HOSTS = new Set([site.host, ...(HTTPS ? [] : [`127.0.0.1:${PORT}`])]);
export const ALLOWED_ORIGINS = new Set([site.origin, ...(HTTPS ? [] : [`http://127.0.0.1:${PORT}`])]);
if (HOST !== '127.0.0.1' && !HTTPS && env.ALLOW_INSECURE !== '1') {
  throw new Error('Refusing to start: a public HOST needs SITE_URL to begin with https://');
}
