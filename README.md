# djesfilms website

**Start it:** open Terminal in this folder and run `npm start`.

- Site: http://localhost:4321
- Dashboard: http://localhost:4321/admin

**First visit to the dashboard:** open `data/setup-code.txt`, copy the code, and choose your own password. The code works once.

**Other commands**

- `npm test` runs the security checks (on a temporary copy, never your real data).
- `npm run backup` saves a copy of the database now. The site also does this by itself while it runs. Uploaded videos are not in these copies, so keep your originals.
- `npm run reset-login` lets you choose a new password if you forget it. It also turns two-step login off, for when the phone and the backup codes are both lost.

**Your content lives in `data/`.** Keep it private and never upload it to GitHub.

**Videos:** upload MP4 (H.264). `.mov` files are refused.

**Two copies, two jobs**

- **GitHub** gets this folder's code only. `.gitignore` keeps out `data/` (videos, logins, messages) and the sample videos.
- **Your web host** gets the folder made by `npm run host-copy`: `../upload-to-host`. It has the code, your content and only the videos and pictures the site uses. Your password, messages and bookings are left out. Run it again after big changes on this computer.

**Going online**

1. Choose a host that runs Node 24 or newer, keeps files on its disk, and has room for `upload-to-host` plus future videos. Plain PHP or WordPress hosting will not run this site.
2. Upload everything in `upload-to-host`. The start command is `npm start`. There is nothing to install.
3. Set `SITE_URL=https://yourdomain.com`. If the host asks for it, also set `HOST=0.0.0.0` and `PORT`. Set `TRUST_PROXY=1` only when the host puts its own proxy in front, which most do. The site refuses to run on a public address without https.
4. Open `data/setup-code.txt` on the server and use it at `/admin` to choose your password straight away.
5. Once it is live, the dashboard on the server is the real one. Do not upload `data/` again, or you will replace new messages and changes.

## Job pages

Short pages to send in job applications, for example `/for/short-form`. Make and change them in the dashboard under **Job pages**; the facts and buttons they share are under **Job page details**. They are not in the menu, and search engines are asked not to list them, but anyone with the link can open one.

## Being found by Google and AI assistants

The site already gives them what they need: `/sitemap.xml`, `/robots.txt`, `/llms.txt` and facts about you and your videos inside each page. All of it is made from your dashboard. Once the site is online on its real address:

1. **Cloudflare:** open your domain's security settings and make sure "Block AI bots" is **off**. It can be on for new domains, and it would hide you from ChatGPT, Claude and Perplexity.
2. **Google Search Console:** add your domain and submit `/sitemap.xml`.
3. **Bing Webmaster Tools:** do the same. Copilot and other assistants use Bing.
4. Put your website address on LinkedIn, YouTube, Instagram, TikTok and Facebook, with the same name and job title everywhere.
5. **Countries in the statistics** need Cloudflare in front of the site and `TRUST_PROXY=1`.

## Running on Cloudflare

The same site also runs on Cloudflare: pages and database in a Durable Object, videos and photos in R2, design files served by Cloudflare. The code that differs is in `cloudflare/`.

- `npm run dev:cloudflare` runs it on this computer, `npm run test:cloudflare` runs the security checks on it.
- **First time online:** turn on R2 in the Cloudflare dashboard, run `npx wrangler login` and create the bucket `djesfilms-media`. Set the secret `SETUP_CODE`, put the public address in `wrangler.jsonc` as `SITE_URL`, and run `npm run deploy:cloudflare`. After adding or changing public pages, `npm run tell-search` alerts Bing and other IndexNow search engines.
- **Email alerts:** the owner gets an email when someone books a call or sends the form. Turn on Email Routing for the domain, confirm the address there, and set it as the secret `ALERT_TO`.
- **WhatsApp alerts:** booked calls can also go to the owner's WhatsApp through Meta's WhatsApp Cloud API. It needs an approved template named `call_booked` with the first name in its title, three values in its message (name, time, contact) and the secrets `WHATSAPP_TOKEN`, `WHATSAPP_FROM_ID` and `WHATSAPP_TO`. Set `WHATSAPP_LANG` if the template is not in `en`. Without them, nothing is sent.
- **Call links:** each booked call can get a Google Calendar event with a Google Meet link, and Google emails the invite to the client. In script.google.com, make a project, paste `scripts/google-call-links.gs`, put a long random key in `KEY`, add the Google Calendar API under Services, run `check` once, then deploy it as a web app that runs as you and is open to anyone. Set its address as `CALENDAR_URL` and the key as `CALENDAR_KEY`. Without them, bookings work as before. The same script sends the automatic email to people who send a request; its words are in the dashboard under Automatic email.
- **Dashboard address:** set the secret `ADMIN_PATH`, for example `/a-long-private-address`, and the dashboard opens only there.
- **Content:** `npm run copy:cloudflare -- files` copies the videos and photos. `npm run copy:cloudflare -- content https://address` copies the text, and only works before a password is chosen. After that the dashboard online is the real one.
- **Going back:** Cloudflare keeps 30 days of database history.
