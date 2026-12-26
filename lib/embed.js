// Links are never placed on the page as typed. We read the video id out of them
// and build the player address ourselves, so only these three hosts can load.
export function parseEmbed(v) {
  let u; try { u = new URL(v); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const h = u.hostname.replace(/^www\.|^m\./, ''); let m;
  if (h === 'youtu.be' && (m = u.pathname.match(/^\/([\w-]{11})$/))) return yt(m[1]);
  if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
    if (u.pathname === '/watch' && /^[\w-]{11}$/.test(u.searchParams.get('v') || '')) return yt(u.searchParams.get('v'));
    if ((m = u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})\/?$/))) return yt(m[1]);
  }
  if ((h === 'vimeo.com' && (m = u.pathname.match(/^\/(\d{5,12})\/?$/))) || (h === 'player.vimeo.com' && (m = u.pathname.match(/^\/video\/(\d{5,12})\/?$/)))) return `https://player.vimeo.com/video/${m[1]}?autoplay=1&dnt=1`;
  if ((h === 'iframe.mediadelivery.net' || h === 'player.mediadelivery.net') && (m = u.pathname.match(/^\/(?:embed|play)\/(\d{1,12})\/([a-f0-9-]{36})\/?$/))) return `https://iframe.mediadelivery.net/embed/${m[1]}/${m[2]}?autoplay=true`;
  return null;
}
const yt = id => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
export const FRAME_HOSTS = 'https://www.youtube-nocookie.com https://player.vimeo.com https://iframe.mediadelivery.net';
