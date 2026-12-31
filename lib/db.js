// The site's content. The same code runs on a computer and on Cloudflare; #platform is the part that differs.
import { db, tx, version, setVersion, snapshot, sample as media } from '#platform';
import { COLLECTIONS, SETTINGS, DEFAULTS } from './schema.js';
export { db, tx };

const sqlType = f => ['bool', 'int', 'ref'].includes(f.type) ? 'INTEGER' : 'TEXT';
for (const [name, c] of Object.entries(COLLECTIONS)) {
  db.exec(`CREATE TABLE IF NOT EXISTS ${name} (id INTEGER PRIMARY KEY, position INTEGER NOT NULL DEFAULT 0, ${Object.entries(c.fields).map(([k, f]) => `${k} ${sqlType(f)}`).join(', ')})`);
  const have = new Set(db.prepare(`PRAGMA table_info(${name})`).all().map(r => r.name));
  for (const [k, f] of Object.entries(c.fields)) if (!have.has(k)) db.exec(`ALTER TABLE ${name} ADD COLUMN ${k} ${sqlType(f)}`);
}
db.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS enquiries (id INTEGER PRIMARY KEY, created TEXT NOT NULL, name TEXT, contact TEXT, need TEXT, budget TEXT, due TEXT, link TEXT, message TEXT, channel TEXT, status TEXT NOT NULL DEFAULT 'new');
CREATE TABLE IF NOT EXISTS bookings (id INTEGER PRIMARY KEY, created TEXT NOT NULL, starts TEXT NOT NULL, minutes INTEGER NOT NULL, name TEXT, contact TEXT, visitor_zone TEXT, status TEXT NOT NULL DEFAULT 'booked');
CREATE UNIQUE INDEX IF NOT EXISTS one_call_per_slot ON bookings(starts) WHERE status='booked';
CREATE TABLE IF NOT EXISTS admin (id INTEGER PRIMARY KEY CHECK (id=1), salt BLOB NOT NULL, hash BLOB NOT NULL, totp TEXT, totp_last INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, created INTEGER NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, at TEXT NOT NULL, ip TEXT, action TEXT NOT NULL, detail TEXT);
`);
if (!db.prepare('PRAGMA table_info(admin)').all().some(c => c.name === 'backup')) db.exec("ALTER TABLE admin ADD COLUMN backup TEXT NOT NULL DEFAULT '[]'");

if (!db.prepare('PRAGMA table_info(projects)').all().some(c => c.name === 'added')) db.exec('ALTER TABLE projects ADD COLUMN added TEXT');
if (!db.prepare('PRAGMA table_info(bookings)').all().some(c => c.name === 'link')) db.exec('ALTER TABLE bookings ADD COLUMN link TEXT');
export const all = (t, where = '') => db.prepare(`SELECT * FROM ${t} ${where} ORDER BY position, id`).all();
export const exists = (t, id) => Object.hasOwn(COLLECTIONS, t) && !!db.prepare(`SELECT 1 FROM ${t} WHERE id=?`).get(id);
export function insert(t, row) {
  const k = Object.keys(row);
  return Number(db.prepare(`INSERT INTO ${t} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...Object.values(row)).lastInsertRowid);
}
export function update(t, id, row) {
  const k = Object.keys(row); if (!k.length) return;
  db.prepare(`UPDATE ${t} SET ${k.map(x => x + '=?').join(',')} WHERE id=?`).run(...Object.values(row), id);
}
export const setting = () => ({ ...DEFAULTS, ...Object.fromEntries(db.prepare('SELECT key,value FROM settings').all().map(r => [r.key, JSON.parse(r.value)])) });
export const saveSettings = o => { const q = db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value'); for (const [k, v] of Object.entries(o)) q.run(k, JSON.stringify(v)); };
export const audit = (ip, action, detail = '') => db.prepare('INSERT INTO audit(at,ip,action,detail) VALUES(?,?,?,?)').run(new Date().toISOString(), ip, action, String(detail).slice(0, 200));


// ---------------------------------------------------------------- first run
const fresh = !db.prepare('SELECT 1 FROM settings LIMIT 1').get();
if (fresh) tx(() => {
  const cats = [
    ['Talking head', 'Tight cuts, clean sound, captions and visuals that keep people listening.'],
    ['Social media', 'Reels, Shorts and TikToks shaped for the first three seconds.'],
    ['SaaS animation', 'Product demos, feature launches and explainers in motion.'],
    ['UGC', 'Send your creator clips, or ask me to film one on camera.'],
    ['AI-powered', 'Your real footage, with captions, cue cards and graphics made faster.'],
    ['Storytelling', 'Weddings, events and impact films with room to breathe.'],
    ['Long form', 'Podcasts, interviews and documentaries, paced from start to end.'],
  ];
  const C = {}; cats.forEach(([name, description], i) => { C[name] = insert('categories', { position: i, name, description, visible: 1 }); });
  const P = {};
  [['borderpal', 'Borderpal explainer', 'Talking head', 1], ['uyp', 'UYP Collection', 'Social media', 1], ['va-ad', 'Virtual assistant ad', 'UGC', 1], ['afrikits', 'Afrikits Chef Network', 'AI-powered', 1],
   ['saas', 'SaaS product launch', 'SaaS animation', 1, 'landscape'], ['penty-jerry', 'Penty and Jerry', 'Storytelling', 1, 'landscape'],
   ['baaraku-podcast', 'Baaraku podcast ad', 'Talking head', 0], ['baaraku-cs', 'Baaraku customer service', 'Social media', 0], ['gym', 'Gym owner ad', 'UGC', 0], ['visibility', 'Fix your visibility', 'Talking head', 0],
   ['not-the-end', 'This is not the end', 'Long form', 0, 'landscape'], ['fashion', 'Delta Fashion Week', 'Storytelling', 0, 'landscape'], ['de-leonard', 'De Leonard apartments', 'Social media', 0],
  ].forEach(([f, title, cat, featured, shape = 'portrait'], position) => {
    P[f] = insert('projects', { position, title, category_id: C[cat], video: media(f + '.mp4'), embed: '', poster: media(f + '.jpg'), shape, story: '', spec: 0, featured, visible: 1 });
  });
  const lead = { 'Talking head': 'baaraku-podcast', 'Social media': 'baaraku-cs', 'SaaS animation': 'saas', 'UGC': 'gym', 'AI-powered': 'afrikits', 'Storytelling': 'penty-jerry', 'Long form': 'not-the-end' };
  for (const [c, p] of Object.entries(lead)) update('categories', C[c], { lead_project_id: P[p], lead_image: c === 'Storytelling' ? media('penty-lead.jpg') : c === 'Long form' ? media('end-lead.jpg') : '' });
  [['Single video', 'From $00', 1, 'For one talking head or short', 'One finished video\nCaptions and sound clean-up\nPortrait or landscape', 0],
   ['Monthly content', 'From $000 a month', 1, 'For creators and brands who post often', 'A set number of videos each month\nOne consistent style\nPriority turnaround', 1],
   ['Story film', '', 0, 'For weddings, events and documentaries', 'A full film with colour and sound\nShort cuts for social media\nA planning call', 0],
   ['SaaS animation', '', 0, 'For launches, demos and explainers', 'Script and storyboard help\nMotion in your brand style\nVersions for web and social', 0],
  ].forEach(([name, price, show_price, summary, features, highlight], position) => insert('packages', { position, name, price, show_price, summary, features, highlight, visible: 1 }));
  insert('testimonials', { quote: '', name: 'Client name', company: 'Company, country', visible: 1 });
  [['Send your footage', 'Share a Drive, Dropbox or WeTransfer link.'], ['Agree the brief', 'We settle the goal, style and deadline.'], ['Watch the first cut', 'You see the edit and leave comments.'], ['Refine it', 'I make your changes until it feels right.'], ['Get the final files', 'Ready to post, in every size you need.']]
    .forEach(([title, text], position) => insert('steps', { position, title, text, visible: 1 }));
  [['How do I send you my footage?', 'Upload it to Google Drive, Dropbox or WeTransfer and paste the link in the form or on WhatsApp.'],
   ['How long does an edit take?', 'It depends on the length and style. You get a delivery date before I start.'],
   ['How many changes can I ask for?', 'We agree the number of rounds in the brief, so there are no surprises.'],
   ['How do I pay from my country?', 'I’ll send you the payment options for your country with your quote.'],
   ['Do you use AI on my footage?', 'I use AI to speed up things like captions and graphics. Your footage stays real, and I’ll always tell you what I used.'],
  ].forEach(([question, answer], position) => insert('faqs', { position, question, answer, visible: 1 }));
  const s = {};
  for (const g of Object.values(SETTINGS)) for (const [k, f] of Object.entries(g.fields)) s[k] = f.def ?? '';
  Object.assign(s, {
    headline: 'Talking head videos people', headline_framed: 'watch to the end',
    hero_text: 'I edit talking heads, social content and SaaS animations for creators, founders and brands around the world.',
    brands: 'Baaraku\nBorderpal\nAfrikits\nUYP\nDe Leonard\nDelta Fashion Week',
    intro_heading: 'Hi, I’m Stephen.', intro_text: 'I’m the editor behind djesfilms. I look for the story in your footage first, then cut everything else around it.\nYou work with me directly, from the first message to the final file.',
    intro_tools: 'Premiere Pro, DaVinci Resolve, CapCut', footer_line: 'Videos people watch to the end.',
    accent: '#c58a5e',
    budgets: 'Not sure yet\nUnder $200\n$200 to $500\n$500 to $1,500\nOver $1,500',
    timezone: 'Africa/Lagos', days: [1, 2, 3, 4, 5], start_hour: 10, end_hour: 18, minutes: 30, notice_hours: 12,
  });
  saveSettings(s);
});

// ----------------------------------------------------------------- upgrades
// Each one runs once, keeps what is already there, and saves a copy first.
function upgrade(to, fn) {
  if (version() >= to) return;
  if (!fresh) snapshot(`before-upgrade-${to}`);
  tx(() => { fn(); setVersion(to); });
}
upgrade(2, () => {
    const s = setting(), samples = [], sample = f => { const n = media(f); if (n) samples.push(n); return n; };
    String(s.brands || '').split('\n').map(x => x.trim()).filter(Boolean).forEach((name, position) => insert('brands', { position, name, logo: sample(`logo-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`), visible: 1 }));
    const icon = { 'premiere pro': 'premiere', 'after effects': 'aftereffects', 'davinci resolve': 'resolve', capcut: 'capcut', 'claude code': 'claude' };
    const tools = String(s.intro_tools || '').split(',').map(x => x.trim()).filter(Boolean);
    for (const x of ['After Effects', 'Claude Code']) if (!tools.some(y => y.toLowerCase() === x.toLowerCase())) tools.push(x);
    tools.forEach((name, position) => insert('tools', { position, name, logo: icon[name.toLowerCase()] ? media(`tool-${icon[name.toLowerCase()]}.png`) : '', visible: 1 }));
    if (s.compare_checked && s.before_image && s.after_image) insert('compares', { position: 0, title: 'My first pair', before_video: '', after_video: '', shape: 'landscape', before_image: s.before_image, after_image: s.after_image, visible: 1 });
    const old = db.prepare("SELECT id FROM testimonials WHERE name='Client name'").get();
    if (old) {
      update('testimonials', old.id, { quote: 'Your client’s comment goes here. Two or three sentences is plenty.', company: 'Brand name' });
      for (const position of [1, 2]) insert('testimonials', { position, quote: 'Your client’s comment goes here. Two or three sentences is plenty.', name: 'Client name', company: 'Brand name', avatar: '', visible: 1 });
    }
    all('steps').forEach((x, i) => update('steps', x.id, { icon: ['send', 'brief', 'watch', 'refine', 'deliver'][i] || 'none' }));
    saveSettings({ show_services: 0, samples });
    db.exec("DELETE FROM settings WHERE key IN ('brands','intro_tools','before_image','after_image','compare_checked')");
});
upgrade(3, () => {
  const cats = all('categories'), after = cats.find(c => c.name === 'AI-powered');
  if (!cats.some(c => /^ai.generated/i.test(c.name))) {
    const position = after ? after.position + 1 : cats.length;
    for (const c of cats) if (c.position >= position) update('categories', c.id, { position: c.position + 1 });
    const category_id = insert('categories', { position, name: 'AI-generated', description: 'Scenes and visuals made from scratch with AI, then cut like a real film.', lead_image: '', visible: 1 });
    insert('projects', { position: all('projects').length, title: 'AI-generated clip', category_id, video: '', embed: '', poster: media('ai-generated.jpg'), shape: 'portrait', story: '', spec: 0, featured: 0, visible: 1 });
  }
  saveSettings({ show_work: 0, show_packages: 0 });
});
upgrade(4, () => {
  const s = setting(), samples = s.samples || [];
  // Two vertical talking heads take the place of the earlier sample pairs. Your own pairs stay.
  for (const c of all('compares')) if (samples.includes(c.before_video)) db.prepare('DELETE FROM compares WHERE id=?').run(c.id);
  const own = all('compares').length;
  [['vert-studio', 'Studio talking head'], ['vert-beach', 'Outdoor talking head']].forEach(([f, title], i) => {
    const before_video = media(f + '-before.mp4'); if (before_video) samples.push(before_video);
    insert('compares', { position: own + i, title, before_video, after_video: media(f + '-after.mp4'), shape: 'portrait', before_image: media(f + '-before.jpg'), after_image: media(f + '-after.jpg'), visible: 1 });
  });
  // Purpose and brand for the first clips, only where the title was never changed.
  for (const [was, title, brand] of [['Borderpal explainer', 'Explainer video', 'Borderpal'], ['UYP Collection', 'Collection launch', 'UYP'], ['Virtual assistant ad', 'Virtual assistant ad', 'Baaraku'], ['Afrikits Chef Network', 'Chef network ad', 'Afrikits'], ['Penty and Jerry', 'Wedding highlight', 'Penty and Jerry'], ['Baaraku podcast ad', 'Podcast-style ad', 'Baaraku'], ['Baaraku customer service', 'Customer service promo', 'Baaraku'], ['Gym owner ad', 'Gym owner ad', 'Baaraku'], ['Delta Fashion Week', 'Event highlight', 'Delta Fashion Week'], ['De Leonard apartments', 'Apartment promo', 'De Leonard']])
    db.prepare("UPDATE projects SET title=?, brand=? WHERE title=? AND COALESCE(brand,'')=''").run(title, brand, was);
  const sample = all('testimonials').filter(t => t.name === 'Client name');
  if (sample.length) for (let i = sample.length; i < 6; i++) insert('testimonials', { position: 50 + i, quote: sample[0].quote, name: 'Client name', company: 'Brand name', avatar: '', visible: 1 });
  saveSettings({ samples, tiktok: s.tiktok || '', ...(s.start_hour === 10 && s.end_hour === 18 ? { start_hour: 8, end_hour: 23 } : {}) });
});
upgrade(5, () => {
  // Three categories: everything in the earlier ones moves across, nothing is lost.
  const cats = all('categories'), id = n => cats.find(c => c.name === n)?.id;
  const talk = id('Talking head'), story = id('Long form'), events = id('Storytelling');
  if (talk && story && events) {
    const name = db.prepare('UPDATE categories SET name=?, description=?, position=? WHERE id=?');
    name.run('Talking heads and shorts', 'Tight cuts, clean sound and captions that keep people watching.', 0, talk);
    name.run('Non-profit storytelling', 'Impact films that show the people behind the cause.', 1, story);
    name.run('Events', 'Weddings, fashion shows and launches, cut to feel like being there.', 2, events);
    for (const n of ['Social media', 'SaaS animation', 'UGC', 'AI-powered', 'AI-generated']) {
      const old = id(n); if (!old) continue;
      db.prepare('UPDATE projects SET category_id=? WHERE category_id=?').run(talk, old);
      db.prepare('DELETE FROM categories WHERE id=?').run(old);
    }
  }
  db.prepare("UPDATE projects SET title='AI-generated ad' WHERE title='Chef network ad' AND brand='Afrikits'").run();
  // The two stand-in pictures have no clip, so they wait in the dashboard.
  db.prepare("UPDATE projects SET visible=0 WHERE title IN ('SaaS product launch','AI-generated clip') AND COALESCE(video,'')='' AND COALESCE(embed,'')=''").run();
  if (setting().hero_text === 'I edit talking heads, social content and SaaS animations for creators, founders and brands around the world.')
    saveSettings({ hero_text: 'I edit talking heads, shorts, non-profit stories and events for clients around the world.' });
});
upgrade(6, () => {
  // Four categories with short names.
  const cats = all('categories'), id = n => cats.find(c => c.name === n)?.id;
  const talk = id('Talking heads and shorts'), non = id('Non-profit storytelling'), events = id('Events');
  if (talk && non && events) {
    const set = db.prepare('UPDATE categories SET name=?, position=? WHERE id=?');
    set.run('Talking heads', 0, talk); set.run('Non-profits', 2, non); set.run('Events', 3, events);
    if (!cats.some(c => /youtube/i.test(c.name))) {
      const category_id = insert('categories', { position: 1, name: 'YouTube videos', description: 'Long videos paced to hold viewers from the hook to the last minute.', visible: 1 });
      insert('projects', { position: all('projects').length, title: 'Your YouTube edit', category_id, video: '', embed: '', poster: media('youtube.jpg'), shape: 'landscape', story: '', spec: 0, featured: 0, visible: 1 });
    }
  }
  if (setting().hero_text === 'I edit talking heads, shorts, non-profit stories and events for clients around the world.')
    saveSettings({ hero_text: 'I edit talking heads, YouTube videos, non-profit stories and events for clients around the world.' });
});
upgrade(7, () => {
  // Story and retention lead the wording. Anything edited by hand is left alone.
  const cat = db.prepare('UPDATE categories SET name=?, description=? WHERE name=?');
  cat.run('Talking heads / Short form', 'A strong hook in the first seconds, then tight cuts that keep your point clear.', 'Talking heads');
  cat.run('YouTube long form', 'Long videos paced around the story, so viewers stay to the last minute.', 'YouTube videos');
  cat.run('Non-profits / Impact documentary', 'Real people and real change, told in a way supporters remember.', 'Non-profits');
  cat.run('Event storytelling', 'Weddings, fashion shows and launches, told as a story from start to finish.', 'Events');
  const s = setting(), next = {};
  const swap = (k, was, now) => { if (s[k] === was) next[k] = now; };
  if (s.headline === 'Talking head videos people' && s.headline_framed === 'watch to the end') { next.headline = 'Videos that hook people and'; next.headline_framed = 'stay with them'; }
  swap('hero_text', 'I edit talking heads, YouTube videos, non-profit stories and events for clients around the world.', 'I’m a video editor who puts story before flashy effects. Strong hooks, clear pacing and clean sound, so your message sticks.');
  swap('intro_text', 'I’m the editor behind djesfilms. I look for the story in your footage first, then cut everything else around it.\nYou work with me directly, from the first message to the final file.', 'I’m the editor behind djesfilms. I look for the story in your footage first, then cut everything else around it.\nI open with a hook and pace every scene to keep people watching. Effects only go in when they help the story.\nYou work with me directly, from the first message to the final file.');
  saveSettings(next);
  db.prepare("UPDATE steps SET text='We settle the hook, the story and the deadline.' WHERE text='We settle the goal, style and deadline.'").run();
  if (!all('faqs').some(f => /editing style/i.test(f.question))) {
    db.prepare('UPDATE faqs SET position=position+1').run();
    insert('faqs', { position: 0, question: 'What is your editing style?', answer: 'Story first. I open with a strong hook, keep the pace moving and cut anything that doesn’t help your message. I still use captions, motion graphics and sound design where they make a point clearer.', visible: 1 });
  }
});
upgrade(8, () => {
  // The portfolio page arrives. Everything already on the main page stays there.
  db.prepare('UPDATE projects SET home=1 WHERE home IS NULL').run();
});
upgrade(9, () => {
  // SaaS animation comes back as a category, opening with the Raenest spec film.
  const cats = all('categories'); let id = cats.find(c => /saas/i.test(c.name))?.id;
  if (!id) {
    db.prepare('UPDATE categories SET position=position+1 WHERE position>0').run();
    id = insert('categories', { position: 1, name: 'SaaS animation', description: 'Product stories in motion: launches, feature demos and app promos that make the value clear.', visible: 1 });
  }
  db.prepare("UPDATE projects SET category_id=? WHERE title='SaaS product launch' AND COALESCE(video,'')=''").run(id);
  if (!all('projects').some(p => p.brand === 'Raenest')) {
    const pid = insert('projects', {
      position: db.prepare('SELECT COALESCE(MIN(position),0)-1 p FROM projects').get().p, title: 'SaaS app promo', name: 'Before Your Coffee Cools', brand: 'Raenest', year: '2026', role: 'Concept, motion design and edit', tools: 'After Effects, Premiere Pro, Google Flow',
      category_id: id, video: media('raenest.mp4'), embed: '', poster: media('raenest.jpg'), shape: 'portrait',
      story: 'A freelancer finishes a job and waits days to be paid while the coffee goes cold. With Raenest, the money lands while the cup is still hot.',
      edit: 'The coffee is the clock. Steam turns into the payment line that carries you from the desk into the app and back, with animated app screens and sound effects timed to every move.',
      spec: 1, featured: 0, home: 1, visible: 1,
    });
    db.prepare('UPDATE categories SET lead_project_id=? WHERE id=?').run(pid, id);
  }
});
upgrade(10, () => {
  // The Penty and Jerry wedding film was taken off the site at the owner's request.
  for (const p of all('projects').filter(p => p.brand === 'Penty and Jerry' || p.name === 'Penty and Jerry')) {
    db.prepare('UPDATE categories SET lead_project_id=NULL, lead_image=NULL WHERE lead_project_id=?').run(p.id);
    db.prepare('DELETE FROM projects WHERE id=?').run(p.id);
  }
});
upgrade(11, () => {
  // The kinds of video become picture cards. The two lines they came from leave the experience text.
  if (all('experience').length) return;
  const posters = all('projects'), cover = (title, brand) => posters.find(p => p.title === title && (!brand || p.brand === brand))?.poster || '';
  const from = { 'Short videos: Talking heads, ads, AI-generated ads and SaaS animation': 1, 'Story films: Impact documentaries, YouTube, weddings and events': 1 };
  const s = setting(), keep = String(s.intro_facts || '').split('\n').map(x => x.trim()).filter(x => x && !from[x]);
  [['Talking heads', 'Short videos', 'Client story ad'], ['Ads', 'Short videos', 'Apartment tour'], ['AI-generated ads', 'Short videos', 'Chef recruitment ad'], ['SaaS animation', 'Short videos', 'SaaS app promo'],
   ['Impact documentaries', 'Story films', 'Documentary opening'], ['YouTube', 'Story films', 'Business documentary'], ['Weddings', 'Story films', 'Wedding highlight'], ['Events', 'Story films', 'Event highlight'],
  ].forEach(([name, heading, title], position) => insert('experience', { position, name, heading, image: cover(title), shape: position < 4 ? 'portrait' : 'landscape', visible: 1 }));
  saveSettings({ intro_facts: keep.join('\n') });
});
upgrade(12, () => {
  // The places the owner wants clients from. Anything they have reworded themselves is left alone.
  const s = setting(), save = {}, zone = all('faqs').find(f => f.question === 'Which time zone do you work in?');
  if (!zone) return;
  if (!s.areas) save.areas = 'Tallinn, Estonia\nUnited Kingdom\nEurope\nUnited States\nCanada';
  if (s.seo_title === 'Stephen Eze, remote video editor for brands and non-profits | djesfilms') save.seo_title = 'Remote video editor for Europe, the UK, US and Canada | Stephen Eze';
  if (String(s.seo_text).startsWith('Stephen Eze (Djes) is a freelance and remote video editor with 7 years')) save.seo_text = 'Remote video editor for brands in Tallinn, Estonia, the UK, Europe, the US and Canada. Talking heads, short form, ads, SaaS animation and documentaries. 7 years of experience, 30+ brands.';
  if (s.folio_title === 'Video editing portfolio: ads, talking heads and documentaries | Stephen Eze') save.folio_title = 'Remote video editor portfolio: talking heads, ads, films | Stephen Eze';
  const open = 'I’m open to freelance projects and remote roles.';
  if (String(s.intro_text).includes(open)) save.intro_text = s.intro_text.replace(open, 'I’m open to freelance projects and remote roles, from Tallinn, Estonia to the UK, the rest of Europe, the US and Canada.');
  saveSettings(save);
  if (zone.answer.startsWith('West Africa Time (GMT+1). My day overlaps')) update('faqs', zone.id, { answer: 'West Africa Time (GMT+1). I’m one or two hours behind Tallinn, depending on the season, and within an hour of the UK. My day overlaps with the rest of Europe, and with mornings in the US and Canada.' });
  db.prepare('UPDATE faqs SET position=position+1 WHERE position>=?').run(zone.position);
  insert('faqs', { position: zone.position, question: 'Can you work with clients in Tallinn, the UK, Europe, the US or Canada?', answer: 'Yes. I work remotely, so you can hire me from Tallinn or anywhere else in Estonia, from the UK and the rest of Europe, and from the US, Canada and beyond. You send your footage online, we agree the plan on WhatsApp, email or a call, and I send each version as a link for you to review.', visible: 1 });
});
upgrade(13, () => {
  // The owner wants the places in search details only, so the words on the page go back to what they were.
  const s = setting(), save = {};
  if (s.intro_text) save.intro_text = s.intro_text.replace('remote roles, from Tallinn, Estonia to the UK, the rest of Europe, the US and Canada.', 'remote roles.');
  if (s.seo_title === 'Remote video editor for Europe, the UK, US and Canada | Stephen Eze') save.seo_title = 'Remote video editor for Tallinn, Europe, the UK and US | Stephen Eze';
  saveSettings(save);
  db.prepare("DELETE FROM faqs WHERE question='Can you work with clients in Tallinn, the UK, Europe, the US or Canada?'").run();
  for (const f of all('faqs')) if (f.answer.startsWith('West Africa Time (GMT+1). I’m one or two hours behind Tallinn')) update('faqs', f.id, { answer: 'West Africa Time (GMT+1). My day overlaps with the UK and Europe, and with mornings in the US.' });
});
upgrade(14, () => {
  // Each job page gets a CV made for it, and the main CV now carries the website address. A CV the owner has changed stays.
  for (const [slug, cv] of [['short-form', 'ea419fef409b607b2260e3174c3b0159.pdf'], ['saas-animation', '78cce219b663468a96844116c71356ed.pdf'], ['non-profit', '70c0c86f4822037336eecef26d294567.pdf']]) db.prepare("UPDATE jobs SET cv=? WHERE slug=? AND COALESCE(cv,'')=''").run(cv, slug);
  if (setting().cv === '9122358630421b4211d10d25ccc43b20.pdf') saveSettings({ cv: 'a6931532c172833bedb2e451facc4e65.pdf' });
});
upgrade(15, () => {
  // The alerts now show the general location of a visitor's connection, so the line under the forms says so.
  if (setting().f_privacy === 'I only use your details to reply to you.') saveSettings({ f_privacy: DEFAULTS.f_privacy });
});
upgrade(16, () => {
  // The form is now a video edit request. Words the owner has changed stay.
  const old = { f_message: 'Send a message', f_email: 'Send without WhatsApp', f_note: 'WhatsApp opens with your details already written. Don’t use it?', wa_text: 'WhatsApp will open with your details already written, ready for you to send.' }, s = setting();
  saveSettings(Object.fromEntries(Object.entries(old).filter(([k, v]) => s[k] === v).map(([k]) => [k, DEFAULTS[k]])));
});
upgrade(17, () => {
  // Calls now end at 8 pm. Hours the owner has set differently stay.
  if (setting().start_hour === 8 && setting().end_hour === 23) saveSettings({ end_hour: 20 });
});
upgrade(18, () => {
  // Job pages gain testimonials and a work history, two clients get their full names, and the page title no longer names a city. Anything the owner has changed stays.
  const people = all('testimonials'), films = all('projects'), who = company => people.find(q => q.company === company)?.id, film = name => films.find(p => p.name === name)?.id;
  for (const [company, was, name] of [['Founder, Johnny Football Academy', 'PA', 'Isaac Johnny'], ['Founder, Tesori Creations', 'Eze', 'Eze Chiejini']]) { const q = people.find(x => x.company === company && x.name === was); if (q) update('testimonials', q.id, { name }); }
  const john = 'CEO, Digitalmarketingplug.com', tesori = 'Founder, Tesori Creations', camp = 'GenAlpha Educational Consults', omiwa = 'Facilitator, Omiwa Foundation', abc = 'Founder, Asaba Business Community';
  for (const [company, work] of [[john, 'Baaraku, Borderpal and Afrikits'], [camp, 'the Okwe-Oduke Summer Bootcamp films'], [omiwa, 'Restoring Hope in Oleh'], [abc, 'A Review of the Past 5 Years']]) if (who(company)) update('testimonials', who(company), { work });
  for (const [slug, old, cv, quotes, add] of [['short-form', 'ea419fef409b607b2260e3174c3b0159.pdf', '0498365998e9fe2a0ebee710d7768e80.pdf', [john, tesori], []], ['saas-animation', '78cce219b663468a96844116c71356ed.pdf', 'b6b7296e7dc15812f61faf5222897d85.pdf', [john, tesori], []], ['non-profit', '70c0c86f4822037336eecef26d294567.pdf', '37ce551db7754aebdf4642ecc0d3af4e.pdf', [camp, omiwa, abc], ['Restoring Hope in Oleh', 'A Review of the Past 5 Years']]]) {
    const j = all('jobs').find(x => x.slug === slug); if (!j) continue;
    update('jobs', j.id, { quotes: JSON.stringify(quotes.map(who).filter(Boolean)), picks: JSON.stringify([...new Set([...JSON.parse(j.picks || '[]'), ...add.map(film).filter(Boolean)])]), ...(j.cv === old ? { cv } : {}) });
  }
  const s = setting(), save = {};
  if (s.cv === 'a6931532c172833bedb2e451facc4e65.pdf') save.cv = '967dc252cdfe3409095cafca62a9fb10.pdf';
  if (s.clip_seconds === 10) save.clip_seconds = 5;
  if (s.job_first === 'Start with this one') save.job_first = 'About the video above';
  if (s.seo_title === 'Remote video editor for Tallinn, Europe, the UK and US | Stephen Eze') save.seo_title = 'Remote video editor for Europe, the UK and US | Stephen Eze';
  saveSettings(save);
});
upgrade(19, () => {
  // The SaaS and motion design CV now ties the 7 years to video editing only. A CV the owner has changed stays.
  const j = all('jobs').find(x => x.slug === 'saas-animation');
  if (j?.cv === 'b6b7296e7dc15812f61faf5222897d85.pdf') update('jobs', j.id, { cv: '66fc2badca09f3e2bc681b0c0e84e465.pdf' });
});
