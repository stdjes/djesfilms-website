// What search engines and AI assistants read: plain facts that match the words on the pages.
import { all, setting, db } from './db.js';
import { parseEmbed } from './embed.js';
import { HTTPS } from './config.js';

const lines = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean), one = t => lines(t).join(' '), clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null && !(Array.isArray(v) && !v.length)));
const playable = p => p.video || (p.embed && parseEmbed(p.embed));
export const openJobs = () => all('jobs', 'WHERE visible=1 AND search=1');
// The day the site first ran on its real address. Before that, no video claims a publish date.
export function launch() { if (HTTPS && !setting().launched) db.prepare("INSERT INTO settings(key,value) VALUES('launched',?) ON CONFLICT(key) DO NOTHING").run(JSON.stringify(new Date().toISOString())); }

const same = s => ['linkedin', 'youtube', 'instagram', 'tiktok', 'facebook'].map(k => s[k]).filter(Boolean);
function person(site, s) {
  const tools = all('tools', 'WHERE visible=1').map(t => t.name), cats = all('categories', 'WHERE visible=1');
  return clean({ '@type': 'Person', '@id': site + '/#person', name: s.job_name, alternateName: ['Djes', 'djesfilms'], jobTitle: 'Video editor', description: one(s.seo_text || s.hero_text), url: site + '/', image: s.intro_poster ? site + '/media/' + s.intro_poster : '', email: s.email, sameAs: same(s),
    knowsAbout: [...cats.map(c => c.name), 'Video editing', 'Motion graphics', 'Colour grading', 'Sound design', ...tools], worksFor: { '@id': site + '/#business' },
    hasOccupation: { '@type': 'Occupation', name: 'Video editor', skills: tools.join(', ') }, seeks: { '@type': 'Demand', name: 'Remote video editing roles and freelance projects' } });
}
const areas = s => ['Worldwide', ...lines(s.areas).map(name => ({ '@type': 'Place', name }))];
const business = (site, s) => clean({ '@type': 'Organization', '@id': site + '/#business', name: 'djesfilms', url: site + '/', logo: site + '/img/logo.png', description: one(s.seo_text || s.hero_text), founder: { '@id': site + '/#person' }, email: s.email, telephone: s.whatsapp, sameAs: same(s), areaServed: areas(s),
  contactPoint: clean({ '@type': 'ContactPoint', contactType: 'Bookings and hiring', email: s.email, telephone: s.whatsapp, availableLanguage: 'English' }),
  makesOffer: all('categories', 'WHERE visible=1').map(c => ({ '@type': 'Offer', itemOffered: clean({ '@type': 'Service', name: c.name + ' video editing', description: c.description, provider: { '@id': site + '/#person' }, areaServed: areas(s) }) })) });
function clip(site, p, cat, s) {
  const day = [p.added, s.launched].filter(Boolean).sort().pop();
  return clean({ '@type': 'VideoObject', '@id': `${site}/portfolio#video-${p.id}`, name: p.name || p.title, description: one([p.brand && (p.spec ? `${p.title} for ${p.brand}. This is a spec video, not client work.` : `${p.title} for ${p.brand}.`), p.story, p.edit, p.impact].filter(Boolean).join(' ')) || p.title, thumbnailUrl: p.poster ? site + '/media/' + p.poster : '',
    ...(p.video ? { contentUrl: site + '/media/' + p.video } : { embedUrl: parseEmbed(p.embed).split('?')[0] }), uploadDate: s.launched ? day : '', dateCreated: p.year, genre: cat, creator: { '@id': site + '/#person' } });
}
// Written into the page as data. A browser never runs it, and "<" is coded so it can never end the block.
export function facts(site, at, { projects = [], name, desc } = {}) {
  const s = setting(), cats = new Map(all('categories').map(c => [c.id, c.name])), url = site + at, g = [person(site, s), business(site, s)];
  if (at === '/') {
    g.push({ '@type': 'WebSite', '@id': site + '/#site', url: site + '/', name: 'djesfilms', alternateName: `${s.job_name}, video editor`, publisher: { '@id': site + '/#business' }, inLanguage: 'en' }, { '@type': 'ProfilePage', '@id': site + '/#page', url, name, isPartOf: { '@id': site + '/#site' }, mainEntity: { '@id': site + '/#person' } });
    const faqs = s.show_faqs ? all('faqs', 'WHERE visible=1') : [];
    if (faqs.length) g.push({ '@type': 'FAQPage', '@id': site + '/#faqs', mainEntity: faqs.map(f => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer } })) });
  } else g.push(clean({ '@type': 'CollectionPage', '@id': url + '#page', url, name, description: one(desc), about: { '@id': site + '/#person' }, mainEntity: { '@type': 'ItemList', numberOfItems: projects.length, itemListElement: projects.map((p, i) => ({ '@type': 'ListItem', position: i + 1, item: clip(site, p, cats.get(p.category_id), s) })) } }));
  return `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': g }).replace(/</g, '\\u003c')}</script>`;
}
const xml = t => t.replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
export const sitemap = site => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['/', ...(setting().show_portfolio ? ['/portfolio'] : []), ...openJobs().map(j => '/for/' + j.slug)].map(u => `<url><loc>${xml(site + u)}</loc></url>`).join('\n')}\n</urlset>\n`;
// Everyone may read the public pages, AI assistants included. The private pages stay out through their own header.
export const robots = site => `# Search engines and AI assistants are welcome here.\nUser-agent: *\nDisallow: /admin\nDisallow: /api\n\nSitemap: ${site}/sitemap.xml\n`;
// A plain-text summary for AI assistants, made from the same content as the pages.
export function llms(site) {
  const s = setting(), cats = all('categories', 'WHERE visible=1'), ps = all('projects', 'WHERE visible=1').filter(playable), jobs = openJobs();
  const quotes = s.show_testimonials ? all('testimonials', 'WHERE visible=1').filter(q => q.quote && q.name !== 'Client name') : [], faqs = s.show_faqs ? all('faqs', 'WHERE visible=1') : [];
  const work = p => `- [${one(p.name || p.title)}](${site}/portfolio#video-${p.id}): ${[one(p.title), p.brand && 'for ' + one(p.brand) + (p.spec ? ' (spec video, not client work)' : ''), p.year].filter(Boolean).join(', ')}. ${[p.role && `Role: ${one(p.role)}.`, one(p.edit), one(p.impact)].filter(Boolean).join(' ')}`.trim();
  return [`# ${s.job_name} (Djes), video editor at djesfilms`, `> ${one(s.seo_text || s.hero_text)}`, one(s.intro_text), '## Key facts', [...new Set([...lines(s.job_facts), ...lines(s.intro_facts), ...(lines(s.areas).length ? [`Available remotely to clients worldwide, including: ${lines(s.areas).join('; ')}`] : [])])].map(x => '- ' + x).join('\n'),
    '## Kinds of video', cats.map(c => `- ${c.name}: ${one(c.description)} ${ps.filter(p => p.category_id === c.id).length} in the portfolio.`).join('\n'),
    '## Hire or contact', [s.email && `- Email: ${s.email}`, s.whatsapp && `- WhatsApp: ${s.whatsapp}`, s.show_calls && `- Book a free call: ${site}/#call`, s.linkedin && `- LinkedIn: ${s.linkedin}`, s.youtube && `- YouTube: ${s.youtube}`].filter(Boolean).join('\n'),
    '## Pages', [`- [Main page](${site}/)`, s.show_portfolio && `- [Portfolio](${site}/portfolio)`, ...jobs.map(j => `- [${one(j.title)}](${site}/for/${j.slug}): ${one(j.text)}`)].filter(Boolean).join('\n'),
    s.show_portfolio && '## Work\n\n' + cats.map(c => [c, ps.filter(p => p.category_id === c.id)]).filter(x => x[1].length).map(([c, l]) => `### ${c.name}\n\n${l.map(work).join('\n')}`).join('\n\n'),
    quotes.length && '## Testimonials\n\n' + quotes.map(q => `- “${one(q.quote)}” ${[q.name, q.company].filter(Boolean).join(', ')}`).join('\n'), faqs.length && '## Questions\n\n' + faqs.map(f => `**${one(f.question)}** ${one(f.answer)}`).join('\n\n')].filter(Boolean).join('\n\n') + '\n';
}
