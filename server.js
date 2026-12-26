// Runs the site on a computer or a normal server.
import http from 'node:http';
import { PORT, HOST, SITE_URL, ADMIN_PATH } from './lib/config.js';
import { backup } from '#platform';
import { listener } from './lib/app.js';
import { setupCode } from './lib/auth.js';
import { launch } from './lib/seo.js';
import { tidy } from './lib/stats.js';

const server = http.createServer({ maxHeaderSize: 16 * 1024 }, listener);
server.headersTimeout = 15e3; server.requestTimeout = 15 * 60e3; server.keepAliveTimeout = 5e3; server.maxConnections = 500;
launch();
const safeBackup = () => { try { backup(); } catch (e) { console.error('Backup failed:', e.message); } };
safeBackup(); setInterval(() => { safeBackup(); tidy(); }, 6 * 3600e3).unref();
server.listen(PORT, HOST, () => {
  console.log(`Site       ${SITE_URL}\nDashboard  ${SITE_URL}${ADMIN_PATH}`);
  if (setupCode()) console.log('First visit: choose your password there. The setup code is in data/setup-code.txt');
});
