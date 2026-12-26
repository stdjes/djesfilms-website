const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)];
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const press = (list, on) => list.forEach(b => b.setAttribute('aria-pressed', b === on));

// Counts visits and plays for the dashboard. No cookies, and nothing that says who you are.
const tell = (kind, item) => { if (navigator.webdriver) return; try { navigator.sendBeacon('/api/seen', new Blob([JSON.stringify({ kind, item: Number(item) || undefined, page: location.pathname, ...(kind === 'view' ? { ref: document.referrer.slice(0, 500), tag: new URLSearchParams(location.search).get('utm_source') || undefined } : {}) })], { type: 'application/json' })); } catch {} };
tell('view');
addEventListener('click', e => { const a = e.target.closest?.('a[href]'); if (a) { if (a.hasAttribute('download')) tell('cv'); else if (a.href.startsWith('https://wa.me/')) tell('whatsapp'); else if (a.protocol === 'mailto:') tell('email'); } });

// Hand-drawn marks draw themselves as they come into view.
if (!still) {
  document.documentElement.classList.add('draw');
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
  $$('.dd').forEach(d => io.observe(d));
}

// Light and dark. Choosing the same as the device goes back to following it.
const themeBtn = $('.theme'), light = matchMedia('(prefers-color-scheme: light)');
const isLight = () => { const t = document.documentElement.dataset.theme; return t ? t === 'light' : light.matches; };
function paintTheme() { themeBtn.setAttribute('aria-label', `Switch to ${isLight() ? 'dark' : 'light'} theme`); themeBtn.title = themeBtn.getAttribute('aria-label'); $('meta[name=theme-color]').content = isLight() ? '#fbf9f7' : '#070504'; }
themeBtn.onclick = () => {
  const next = isLight() ? 'dark' : 'light', same = (next === 'light') === light.matches;
  if (same) delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = next;
  try { same ? localStorage.removeItem('theme') : localStorage.setItem('theme', next); } catch {}
  paintTheme();
};
light.onchange = paintTheme; paintTheme();

// Phone menu
const menu = $('.menu'), nav = $('#nav');
const setMenu = on => { nav.classList.toggle('on', on); menu.setAttribute('aria-expanded', on); menu.textContent = on ? 'Close' : 'Menu'; };
menu.onclick = () => setMenu(!nav.classList.contains('on'));
nav.onclick = e => e.target.closest('a') && setMenu(false);
addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('on')) { setMenu(false); menu.focus(); } });

// Player
const dlg = $('#player'), screen = $('.screen', dlg);
function openVideo(d) {
  if (!d.video && !d.embed) return;
  hold(); intro?.pause();
  dlg.className = d.shape === 'portrait' ? 'portrait' : '';
  $('#ptitle').textContent = d.title || ''; $('.pcat', dlg).textContent = [d.brand, d.year, d.cat, d.spec && 'Spec video'].filter(Boolean).join(', '); $('.pstory', dlg).textContent = [d.story, d.edit, d.impact].filter(Boolean).join('\n\n');
  screen.replaceChildren(d.video
    ? el('video', { src: d.video, controls: true, autoplay: true, playsInline: true, volume })
    : el('iframe', { src: d.embed, allow: 'autoplay; fullscreen; picture-in-picture', allowFullscreen: true, title: d.title || 'Video' }));
  dlg.showModal(); if (d.id) tell('play', d.id);
}
dlg.addEventListener('close', () => { screen.replaceChildren(); playLead(); });
$('.close', dlg).onclick = () => dlg.close();
dlg.onclick = e => { if (e.target === dlg) dlg.close(); };
// A vertical intro video is sized so it stands exactly as tall as the words beside it, at any width and for any text.
const tall = $('.intro.tall'), beside = matchMedia('(min-width:981px)');
if (tall) {
  const words = $('.frame+div', tall); let seen = 0;
  const fit = () => {
    if (!beside.matches) return tall.style.removeProperty('--iw');
    let lo = 250, hi = 460;
    for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; tall.style.setProperty('--iw', mid + 'px'); if (mid * 16 / 9 < words.offsetHeight) lo = mid; else hi = mid; }
  };
  new ResizeObserver(() => { if (tall.clientWidth !== seen) { seen = tall.clientWidth; fit(); } }).observe(tall);
  fit(); document.fonts?.ready.then(fit);
}

// The intro video plays where it sits, with the same controls and running line as the clips at the top. A mouse over it starts it without sound,
// and so does a tap. The cover comes back at the end, or when the mouse leaves while it is still silent.
let intro = null, ready = null, reached = 0;
function playHere(b, hover) {
  const frame = b.parentElement, model = $('.sounds'), full = () => document.fullscreenElement === v;
  const v = intro = ready || el('video', { src: b.dataset.video, playsInline: true }); ready = null; v.volume = volume; v.controls = !model; if (hover && reached) v.currentTime = reached; v.setAttribute('aria-label', 'Intro video');
  const sight = new IntersectionObserver(([e]) => { if (!e.isIntersecting && !full()) v.pause(); });
  const ui = model?.cloneNode(true); let on = !model, paint = () => {}, sync = () => {}; v.muted = !on;
  const play = () => v.play().catch(e => { if (e.name === 'AbortError' || v.muted) return; on = false; sync(); v.play().catch(() => {}); });
  const toggle = () => v.paused ? play() : v.pause();
  const back = () => { const had = frame.contains(document.activeElement); reached = v.ended ? 0 : v.currentTime; v.onpause = null; v.pause(); frame.onmouseleave = null; sight.disconnect(); v.remove(); ui?.remove(); frame.classList.remove('stage'); b.hidden = false; intro = null; if (had) b.focus({ preventScroll: true }); playLead(); };
  b.hidden = true; b.after(v);
  if (ui) {
    const pauseBtn = $('.pause', ui), sBtn = $('.sound', ui), sVol = $('.vol', ui), big = $('.big', ui);
    ui.hidden = false; ui.classList.remove('seeking'); frame.classList.add('stage'); v.after(ui); ring(frame, v); paint = seekbar(ui, () => v, play);
    sync = () => {
      v.muted = !on; v.volume = volume; sBtn.setAttribute('aria-pressed', on); sVol.value = on ? volume * 100 : 0; sVol.style.setProperty('--v', on ? volume : 0); $('.mix', ui).classList.remove('loud');
      const off = v.paused && !ui.classList.contains('seeking'); pauseBtn.classList.toggle('on', off); pauseBtn.setAttribute('aria-label', off ? 'Play the intro video' : 'Pause the intro video');
    };
    // The first click on a silent video is a wish to hear it, so it turns the sound on. After that a click pauses and plays.
    let asked = !hover; pauseBtn.onclick = toggle; v.onclick = () => { if (asked || on) return toggle(); asked = true; on = true; if (!volume) volume = .7; sync(); play(); };
    if (hover) frame.onmouseleave = () => { if (!on && !full() && !ui.classList.contains('seeking')) back(); };
    sBtn.onclick = () => { on = !on; if (on && !volume) volume = .7; sync(); };
    sVol.oninput = () => { volume = sVol.value / 100; on = volume > 0; sync(); };
    big.setAttribute('aria-label', 'Full screen');
    big.onclick = () => { if (v.requestFullscreen) v.requestFullscreen().then(() => { v.controls = true; }, () => {}); else v.webkitEnterFullscreen?.(); };
    v.onfullscreenchange = () => { if (!full()) v.controls = false; };
    (function tick() { if (intro !== v) return; paint(); requestAnimationFrame(tick); })();
  }
  v.onplay = () => { hold(); sync(); }; v.onpause = () => { sync(); if (!v.ended && !ui?.classList.contains('seeking')) playLead(); };
  v.onended = () => { if (full()) document.exitFullscreen().then(back, back); else back(); };
  sight.observe(v); sync(); if (!hover) (ui ? $('.pause', ui) : v).focus({ preventScroll: true, focusVisible: false }); play();
}
const cover = $('.intro .frame .open');
if (cover && !still) {
  // Loaded as it comes near, so it starts at once.
  new IntersectionObserver((es, o) => es.forEach(e => { if (e.isIntersecting) { o.disconnect(); if (!intro) ready = el('video', { src: cover.dataset.video, preload: 'auto', muted: true, playsInline: true }); } }), { rootMargin: '400px' }).observe(cover);
  if (matchMedia('(hover:hover)').matches) cover.addEventListener('mouseenter', () => { if (!intro && $('.sounds')) playHere(cover, true); });
}
$$('.open').forEach(b => b.addEventListener('click', () => b.closest('.rows') ? reel(b) : b.closest('.intro .frame') ? playHere(b) : openVideo(b.dataset)));

// A line that runs round the edge of a clip, from its first frame to its last.
const SVG = 'http://www.w3.org/2000/svg';
function ring(host, video, at = () => video.duration ? video.currentTime / video.duration : 0) {
  const w = host.offsetWidth, h = host.offsetHeight, i = 2, r = parseFloat(getComputedStyle(host).borderTopLeftRadius) - i, svg = document.createElementNS(SVG, 'svg');
  const d = `M${w / 2} ${i}H${w - i - r}A${r} ${r} 0 0 1 ${w - i} ${i + r}V${h - i - r}A${r} ${r} 0 0 1 ${w - i - r} ${h - i}H${i + r}A${r} ${r} 0 0 1 ${i} ${h - i - r}V${i + r}A${r} ${r} 0 0 1 ${i + r} ${i}Z`;
  svg.setAttribute('class', 'ring'); svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('aria-hidden', 'true');
  const [, line] = [0, 1].map(() => { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); svg.append(p); return p; });
  const len = line.getTotalLength(); line.style.strokeDasharray = len; line.style.strokeDashoffset = len; line.style.visibility = 'hidden'; host.append(svg);
  (function step() {
    if (!svg.isConnected) return; if (!video.isConnected) return svg.remove();
    const done = at(); line.style.strokeDashoffset = len * (1 - done); line.style.visibility = done ? 'visible' : 'hidden'; requestAnimationFrame(step);
  })();
}

// The bar that moves through a clip. Dragging holds the clip still, then it carries on.
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function seekbar(ui, get, resume) {
  const bar = $('.seek', ui), time = $('.time', ui); let drag = false, was = false;
  const to = t => { const v = get(); if (v?.duration) v.currentTime = Math.max(0, Math.min(t, v.duration - .15)); };
  const end = () => { if (!drag) return; drag = false; ui.classList.remove('seeking'); if (was) resume(); };
  bar.onpointerdown = () => { const v = get(); if (!v) return; was = !v.paused; drag = true; ui.classList.add('seeking'); v.pause(); };
  bar.oninput = () => to(bar.value / 1000 * (get()?.duration || 0));
  bar.onpointerup = bar.onpointercancel = bar.onchange = end;
  bar.onkeydown = e => { const d = { ArrowLeft: -5, ArrowRight: 5 }[e.key], v = get(); if (d && v) { e.preventDefault(); to(v.currentTime + d); } };
  return () => {
    const v = get(), all = v?.duration || 0, now = v?.currentTime || 0, text = `${clock(now)} / ${clock(all)}`;
    if (!drag) bar.value = all ? now / all * 1000 : 0; bar.style.setProperty('--v', bar.value / 1000);
    if (time.textContent !== text) { time.textContent = text; bar.setAttribute('aria-valuetext', text); }
  };
}

// Hero: the clips turn like a carousel and the playhead follows the video.
const cards = $$('.card'), clips = $$('.track button'), head = $('.head'); let lead = 0, loop = null, sound = false, volume = .7, paused = false, inView = true, wait;
// Each clip gets a short turn. A mouse over it (or sound on, on a phone) keeps it playing, and a full turn starts again after.
const turnFor = (+$('.fan')?.dataset.turn || 10) * 1000, canHover = matchMedia('(hover:hover)'); let used = 0, stayed = false, last = 0;
const held = () => canHover.matches ? cards[lead].matches(':hover') || $('.sounds').matches(':hover') || !!$('.sounds :focus-visible') : sound;
// The line shows the real place in the video, so a short turn fills only its share of the way round.
const progress = () => loop?.duration ? loop.currentTime / loop.duration : 0;
function count(now) {
  const dt = Math.min(now - last, 250); last = now;
  if (!loop || loop.hidden || loop.paused || dlg.open) return;
  if (held()) { used = 0; stayed = true; } else if ((used += dt) >= turnFor) step(1);
}
const clip = () => clips.find(b => b.dataset.cat === cards[lead].dataset.cat);
const start = v => v.play().catch(e => { if (v.muted || e.name === 'AbortError') return; setSound(false); v.play().catch(() => {}); });
function playLead() {
  clearTimeout(wait);
  if (still || !cards.length || paused || !inView || dlg.open || document.hidden || (intro && !intro.paused)) return;
  const c = cards[lead];
  if (loop && loop.parentElement === c) return void start(loop);
  loop?.remove(); loop = null;
  // A cover with no clip yet stays for a moment, then the reel moves on.
  if (!c.dataset.video) { wait = setTimeout(() => step(1), 5000); return; }
  loop = el('video', { className: 'loop', muted: !sound, volume, playsInline: true, src: c.dataset.video }); loop.setAttribute('aria-hidden', 'true');
  const mine = loop; mine.hidden = true; mine.onplaying = () => { mine.hidden = false; };
  mine.onended = () => { if (loop !== mine) return; if (held() || (stayed && used < turnFor)) { mine.currentTime = 0; start(mine); } else step(1); }; mine.onerror = () => { wait = setTimeout(() => step(1), 3000); };
  $('img', c).after(mine); ring(c, mine, progress); start(mine);
}
const step = (d, focus) => show((lead + d + cards.length) % cards.length, focus ?? true);
function hold() { clearTimeout(wait); loop?.pause(); }
// Sound starts off, because browsers only allow it once the visitor asks for it.
const soundBtn = $('.sound'), vol = $('.vol');
function setSound(on, keep) {
  sound = on; if (on && !volume) volume = .7;
  if (loop) { loop.muted = !on; loop.volume = volume; }
  soundBtn.setAttribute('aria-pressed', on); vol.value = on ? volume * 100 : 0; vol.style.setProperty('--v', on ? volume : 0); $('.mix').classList.toggle('loud', on || !!keep);
}
function setPaused(on) {
  paused = on; const b = $('.pause'); b.classList.toggle('on', on); b.setAttribute('aria-label', on ? 'Play the clips' : 'Pause the clips'); on ? hold() : playLead();
}
function track() {
  const b = clip(), done = progress();
  head.style.transform = `translate(${b.offsetLeft + 3 + (b.offsetWidth - 8) * done}px,${b.offsetTop}px)`; head.style.height = b.offsetHeight + 12 + 'px';
}
function show(i, focus) {
  lead = i; used = 0; stayed = false; const n = cards.length, d0 = cards[i].dataset, wide = d0.shape === 'landscape';
  cards.forEach((c, k) => {
    let d = (k - i + n) % n; if (d > n / 2) d -= n; const far = Math.abs(d) > 2, big = !d && wide;
    c.className = 'card p' + (far ? 'x' : d) + (big ? ' wide' : ''); c.tabIndex = d ? -1 : 0;
    const img = $('img', c), src = big ? c.dataset.poster : c.dataset.cover; if (img.getAttribute('src') !== src) img.src = src;
  });
  $('.fan').classList.toggle('open-wide', wide); $('.sounds').hidden = still || !d0.video;
  const b = clip(); press(clips, b);
  if (focus) { const s = $('.strip'); s.scrollTo({ left: b.offsetLeft - (s.clientWidth - b.offsetWidth) / 2, behavior: still ? 'auto' : 'smooth' }); }
  $('.now b').textContent = d0.title; $('.now span').textContent = d0.brand || (d0.video || d0.embed ? '' : 'Coming soon');
  $('.desc').textContent = b.dataset.desc; track(); playLead();
}
if (cards.length) {
  // A tap on the playing clip pauses it, and a tap on any other brings it forward.
  const pick = i => { if (paused) setPaused(false); show(i, true); };
  cards.forEach((c, i) => { c.onclick = () => { if (i !== lead) pick(i); else if (still || !c.dataset.video) openVideo(c.dataset); else setPaused(!paused); }; });
  $('.big').onclick = () => openVideo(cards[lead].dataset);
  clips.forEach(b => { b.onclick = () => pick(cards.findIndex(c => c.dataset.cat === b.dataset.cat)); });
  $$('[data-step]').forEach(b => { b.onclick = () => pick((lead + +b.dataset.step + cards.length) % cards.length); });
  const seek = seekbar($('.sounds'), () => loop, () => paused || playLead());
  // Never the same first video twice in a row.
  let first = 0; try { if (cards.length > 1 && localStorage.getItem('first') === cards[0].dataset.id) first = 1; localStorage.setItem('first', cards[first].dataset.id); } catch {}
  show(first);
  if (!still) (function tick(now = 0) { count(now); track(); seek(); requestAnimationFrame(tick); })(); else addEventListener('resize', track);
  new IntersectionObserver(([e]) => { inView = e.isIntersecting; inView ? playLead() : hold(); }, { threshold: .15 }).observe($('.fan'));
  document.addEventListener('visibilitychange', () => document.hidden ? hold() : playLead());
  soundBtn.onclick = () => { setSound(!sound); if (sound && paused) setPaused(false); };
  vol.oninput = () => { volume = vol.value / 100; setSound(volume > 0, true); };
  // iPhones keep volume on the side buttons and ignore any slider.
  const probe = el('video'); probe.volume = .5; if (probe.volume !== .5) vol.hidden = true;
  $('.pause').onclick = () => setPaused(!paused);
  let x0 = null; const fan = $('.fan');
  fan.addEventListener('touchstart', e => { x0 = e.target.closest('.mix,.seek') ? null : e.touches[0].clientX; }, { passive: true });
  fan.addEventListener('touchend', e => { if (x0 === null) return; const d = e.changedTouches[0].clientX - x0; if (Math.abs(d) > 45) pick((lead + (d < 0 ? 1 : -1) + cards.length) % cards.length); });
}

// Work: filters, and a silent preview on hover
const arts = $$('.grid article, .rows article'), cat = $$('[data-f]'), shape = $$('[data-s]'), more = $('#more'); let f = '', s = '', full = !more;
function filter() {
  let n = 0;
  arts.forEach(a => { const d = $('.open', a).dataset, ok = (!f || d.cat === f) && (!s || d.shape === s) && (full || f || s || !('more' in a.dataset)); a.hidden = !ok; n += ok; });
  if ($('.none')) $('.none').hidden = n > 0; if (more) more.parentElement.hidden = full || !!f || !!s;
}
cat.forEach(b => { b.onclick = () => { f = b.dataset.f; press(cat, b); filter(); }; });
shape.forEach(b => { b.onclick = () => { s = s === b.dataset.s ? '' : b.dataset.s; press(shape, s ? b : null); filter(); }; });
// Portfolio reel: one video fills the screen, and a scroll or swipe moves to the next.
function reel(btn) {
  const box = $('#reel'), feed = $('.feed', box), list = $$('.rows .open:not(:disabled)').filter(b => !b.closest('.folio').hidden && !b.closest('article').hidden), hops = $$('[data-hop]', box);
  const ui = $('#controls').content.firstElementChild.cloneNode(true), pauseBtn = $('.pause', ui), sBtn = $('.sound', ui), sVol = $('.vol', ui);
  let cur = -1, on = true, stopped = false, alive = true;
  const slides = list.map(b => {
    const d = b.dataset, img = $('img', b), stage = el('div', { className: 'stage' }, ...(img ? [el('img', { src: img.getAttribute('src'), alt: '' })] : []));
    const cap = el('div', { className: 'cap' }, el('h3', { textContent: d.title }), el('p', { textContent: [d.brand, d.year, d.role, d.spec && 'Spec video'].filter(Boolean).join(', ') }), ...(d.edit || d.story ? [el('p', { className: 'more', textContent: d.edit || d.story })] : []));
    return el('section', { className: `slide ${d.shape}`, ariaLabel: d.title }, el('div', { className: 'unit' }, stage, cap));
  });
  const vid = i => slides[i] && $('video', slides[i]), now = () => vid(cur);
  const showSound = () => { sBtn.setAttribute('aria-pressed', on); sVol.value = on ? volume * 100 : 0; sVol.style.setProperty('--v', on ? volume : 0); $('.mix', ui).classList.toggle('loud', on); const v = now(); if (v) { v.muted = !on; v.volume = volume; } };
  const showPause = () => { pauseBtn.classList.toggle('on', stopped); pauseBtn.setAttribute('aria-label', stopped ? 'Play' : 'Pause'); };
  const play = () => { const v = now(); if (!v || !alive) return; stopped = false; showPause(); v.play().catch(e => { if (v !== now() || e.name === 'AbortError') return; if (!v.muted) { on = false; showSound(); v.play().catch(() => { stopped = true; showPause(); }); } else { stopped = true; showPause(); } }); };
  const toggle = () => { if (stopped) return play(); stopped = true; showPause(); now()?.pause(); };
  const drop = s => { const v = $('video', s); if (v) { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); } $('iframe', s)?.remove(); };
  function go(i) {
    if (i === cur || !slides[i]) return; now()?.pause(); cur = i;
    setTimeout(() => { if (alive && cur === i) tell('play', list[i].dataset.id); }, 1500); // a quick scroll past is not a play
    // Only the video on screen and its neighbours are loaded.
    slides.forEach((s, k) => {
      const d = list[k].dataset, stage = $('.stage', s);
      if (Math.abs(k - i) > 1 || (!d.video && k !== i)) return drop(s);
      if (d.video && !$('video', s)) { const v = el('video', { src: d.video, preload: k === i ? 'auto' : 'metadata', loop: true, playsInline: true, muted: !on, onclick: toggle }); stage.append(v); }
      if (!d.video && k === i) stage.append(el('iframe', { src: d.embed, allow: 'autoplay; fullscreen; picture-in-picture', allowFullscreen: true, title: d.title || 'Video' }));
    });
    hops[0].disabled = !i; hops[1].disabled = i === slides.length - 1;
    const v = now(); if (!v) return ui.remove();
    v.currentTime = 0; $('.stage', slides[i]).append(ui); showSound(); play();
  }
  const hop = d => { const i = cur + d; if (slides[i]) feed.scrollTo({ top: i * feed.clientHeight, behavior: still ? 'instant' : 'smooth' }); };
  feed.replaceChildren(...slides); feed.onscroll = () => go(Math.round(feed.scrollTop / feed.clientHeight));
  hops.forEach(b => { b.onclick = () => hop(+b.dataset.hop); });
  pauseBtn.onclick = toggle; sBtn.onclick = () => { on = !on; if (on && !volume) volume = .7; showSound(); };
  sVol.oninput = () => { volume = sVol.value / 100; on = volume > 0; showSound(); };
  const probe = el('video'); probe.volume = .5; if (probe.volume !== .5) sVol.hidden = true;
  $('.big', ui).setAttribute('aria-label', 'Full screen');
  $('.big', ui).onclick = () => { const v = now(); if (v.requestFullscreen) { v.controls = true; v.requestFullscreen().catch(() => { v.controls = false; }); } else v.webkitEnterFullscreen?.(); };
  box.onfullscreenchange = () => { if (!document.fullscreenElement) $$('video', feed).forEach(v => { v.controls = false; }); };
  box.onkeydown = e => {
    if (e.target === sVol) return; const d = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[e.key];
    if (d) { e.preventDefault(); hop(d); } else if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); toggle(); }
  };
  $('.close', box).onclick = () => box.close();
  const resize = () => feed.scrollTo({ top: cur * feed.clientHeight, behavior: 'instant' }); addEventListener('resize', resize);
  box.onclose = () => {
    alive = false; removeEventListener('resize', resize); feed.onscroll = null; slides.forEach(drop); feed.replaceChildren(); document.documentElement.classList.remove('still');
    // Back on the page, land on the video that was playing last.
    const b = list[cur]; if (b !== btn) b.scrollIntoView({ block: 'center', behavior: 'instant' }); b.focus({ preventScroll: true });
  };
  document.documentElement.classList.add('still'); box.showModal(); feed.focus({ preventScroll: true });
  const paint = seekbar(ui, now, play), first = list.indexOf(btn); feed.scrollTo({ top: first * feed.clientHeight, behavior: 'instant' }); go(first);
  (function tick() { if (!alive) return; paint(); requestAnimationFrame(tick); })();
}

// Portfolio page: one category at a time. The choice goes in the address, so a filtered link can be shared.
const groups = $$('.folio'), jump = $$('[data-g]'), rest = $$('.rows article[data-more]'), moreBtn = $('.folio-more'); let wide = !moreBtn;
// “All” opens with the best work only. A category always shows everything it has.
function trim(id) {
  const cut = !id && !wide; rest.forEach(a => { a.hidden = cut; }); if (moreBtn) moreBtn.hidden = !cut;
  groups.forEach(g => { g.hidden = id ? g.id !== id : cut && !$('article:not([data-more])', g); });
}
if (moreBtn) $('button', moreBtn).onclick = () => {
  wide = true; trim(''); const a = rest[0]; a.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }); $('.open', a).focus({ preventScroll: true });
};
function pickGroup(id, move) {
  if (!jump.some(b => b.dataset.g === id)) id = '';
  trim(id); const b = jump.find(x => x.dataset.g === id); press(jump, b);
  const bar = b.parentElement; bar.scrollTo({ left: b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2, behavior: still || !move ? 'auto' : 'smooth' });
  if (move) { history.replaceState(null, '', location.pathname + (id ? '#' + id : '')); const top = $('.folio-top').getBoundingClientRect().bottom + scrollY - 40; if (scrollY > top) scrollTo({ top, behavior: 'instant' }); }
}
if (jump.length) {
  jump.forEach(b => { b.onclick = () => pickGroup(b.dataset.g, true); });
  const read = () => { const id = location.hash.slice(1); if (!id || jump.some(b => b.dataset.g === id)) { pickGroup(id); if (id) scrollTo({ top: 0, behavior: 'instant' }); } };
  addEventListener('hashchange', read); read();
}
if (more) more.onclick = () => { full = true; filter(); $('.open', arts.find(a => 'more' in a.dataset)).focus(); };
if (!still && matchMedia('(hover:hover)').matches) {
  const save = navigator.connection?.saveData;
  // Short previews load as they come near the screen, so they start at once.
  const near = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { near.unobserve(e.target); e.target.ready(); } }), { rootMargin: '300px' });
  arts.forEach(a => {
    const b = $('.open', a), d = b.dataset; let v, t, on = false;
    if (d.preview) {
      b.ready = () => { if (v) return; v = el('video', { muted: true, loop: true, playsInline: true, preload: 'auto', src: d.preview }); v.hidden = true; v.onplaying = () => { if (on) v.hidden = false; }; $('img', b).after(v); };
      if (!save) near.observe(b);
      b.onpointerenter = () => { on = true; t = setTimeout(() => { b.ready(); ring(b, v); v.play().catch(() => {}); }, 80); };
      b.onpointerleave = () => { on = false; clearTimeout(t); if (v) { v.hidden = true; v.pause(); v.currentTime = 0; } $('.ring', b)?.remove(); };
      return;
    }
    b.onpointerenter = () => { if (d.video) t = setTimeout(() => { v = el('video', { muted: true, loop: true, playsInline: true, src: d.video }); v.hidden = true; v.onplaying = () => { if (v) v.hidden = false; }; $('img', b).after(v); ring(b, v); v.play().catch(() => {}); }, 180); };
    b.onpointerleave = () => { clearTimeout(t); v?.remove(); v = null; };
  });
}

// Raw to finished: both clips play as one, and the slider chooses how much of each you see.
const pairs = $$('.ba');
pairs.forEach(box => {
  const range = $('input', box), [done, raw] = $$('video', box); let seen = false;
  range.oninput = () => box.style.setProperty('--x', range.value + '%');
  if (!done || still) return;
  const start = () => { done.currentTime = raw.currentTime = 0; done.play().catch(() => {}); raw.play().catch(() => {}); };
  done.onended = () => seen && start();
  done.ontimeupdate = () => { if (Math.abs(raw.currentTime - done.currentTime) > .07 && !raw.seeking && !raw.ended) raw.currentTime = done.currentTime; };
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting; if (!seen) { done.pause(); raw.pause(); return; }
    for (const v of [done, raw]) if (!v.src) v.src = v.dataset.src;
    done.ended ? start() : (done.play().catch(() => {}), raw.play().catch(() => {}));
  }, { threshold: .25 }).observe(box);
});
// Testimonials: three at a time, and round again from the start.
const rail = $('.quotes'), turn = $('.turn');
if (rail) {
  const fit = () => { turn.hidden = rail.scrollWidth <= rail.clientWidth + 4; }; fit(); addEventListener('resize', fit);
  // One column at a time, round and round: the column that has left goes to the other end.
  const move = d => {
    if (turn.hidden) return;
    const c = rail.children, w = c[1].offsetLeft - c[0].offsetLeft, x = rail.scrollLeft, end = rail.scrollWidth - rail.clientWidth;
    if (d > 0 && x > end - w / 2) { rail.append(c[0]); rail.scrollTo({ left: x - w, behavior: 'instant' }); }
    if (d < 0 && x < w / 2) { rail.prepend(c[c.length - 1]); rail.scrollTo({ left: x + w, behavior: 'instant' }); }
    rail.scrollBy({ left: d * w, behavior: still ? 'instant' : 'smooth' });
  };
  // By itself every few seconds, but never while someone is reading, swiping or using the arrows.
  const area = rail.closest('section'), wait = +rail.dataset.turn * 1000; let since = performance.now(), seen = false, over = false;
  const again = () => { since = performance.now(); };
  $$('[data-turn]', turn).forEach(b => { b.onclick = () => { move(+b.dataset.turn); again(); }; });
  // The card under the mouse rises. With no mouse, it is the one nearest the middle of the screen.
  const figs = $$('figure', rail), lift = f => figs.forEach(x => x.classList.toggle('up', x === f));
  figs.forEach(f => { f.onpointerenter = e => { if (e.pointerType === 'mouse') lift(f); }; f.onpointerleave = e => { if (e.pointerType === 'mouse') lift(null); }; });
  if (matchMedia('(hover:none)').matches) {
    let t; const off = (a, b, m) => Math.abs(a + b / 2 - m / 2);
    const pick = () => { const r = rail.getBoundingClientRect(); if (r.bottom < 80 || r.top > innerHeight - 80) return lift(null);
      const far = f => { const q = f.getBoundingClientRect(); return off(q.left, q.width, innerWidth) * 3 + off(q.top, q.height, innerHeight); };
      lift(figs.reduce((a, b) => far(b) < far(a) ? b : a)); };
    const soon = () => { clearTimeout(t); t = setTimeout(pick, 90); };
    addEventListener('scroll', soon, { passive: true }); rail.addEventListener('scroll', soon, { passive: true }); soon();
  }
  if (wait && !still) {
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; again(); }, { threshold: .4 }).observe(rail);
    area.onpointerenter = e => { over = e.pointerType === 'mouse'; }; area.onpointerleave = () => { over = false; again(); };
    ['touchstart', 'touchmove', 'touchend', 'wheel'].forEach(t => rail.addEventListener(t, again, { passive: true }));
    setInterval(() => { if (!seen || over || document.hidden || area.contains(document.activeElement) && document.activeElement.matches(':focus-visible')) return again(); if (performance.now() - since >= wait) { move(1); again(); } }, 250);
  }
}
const svc = $$('.svc'), pic = $('#svcimg');
svc.forEach(b => { const go = () => { press(svc, b); if (pic && b.dataset.img) pic.src = b.dataset.img; }; b.onclick = go; b.onpointerenter = go; b.onfocus = go; });

// Forms
async function post(url, data) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).catch(() => null);
  const o = r && await r.json().catch(() => null);
  if (!r?.ok) throw new Error(o?.error || 'That did not send. Check your connection and try again.');
  return o;
}
const say = (form, text, bad) => { const m = $('.msg', form); m.classList.toggle('bad', !!bad); m.replaceChildren(...[].concat(text)); };
function need(form, names) {
  let first; for (const n of names) { const i = form.elements[n], bad = !i.value.trim(); i.setAttribute('aria-invalid', bad); if (bad) first ??= i; }
  if (first) { first.focus(); say(form, 'Fill in your name and how I can reach you.', true); } return !first;
}
// "Enter my own budget" opens a box for it, and what they type is sent as the budget.
for (const pick of $$('select[name=budget]')) {
  const box = $('.own', pick.form), show = () => { box.hidden = !pick.selectedOptions[0]?.hasAttribute('data-own'); };
  pick.onchange = () => { show(); if (!box.hidden) $('input', box).focus(); }; pick.form.addEventListener('reset', () => setTimeout(show));
}
const answers = f => { const d = Object.fromEntries(new FormData(f)), own = f.elements.budget?.selectedOptions[0]?.hasAttribute('data-own'); if (own) d.budget = d.budget_own.trim(); delete d.budget_own; return d; };
const form = $('#enquiry');
$$('[data-pack]').forEach(a => a.addEventListener('click', () => { const t = form.elements.message; if (!t.value) t.value = `I’m interested in: ${a.dataset.pack}`; }));
// Small windows that close with the X, the button, Escape or a click outside.
for (const p of $$('.pop')) {
  $$('.close,[data-shut]', p).forEach(b => { b.onclick = () => p.close(); });
  p.addEventListener('click', e => { const r = p.getBoundingClientRect(); if (e.target === p && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) p.close(); });
}
// WhatsApp takes people away from the site, so it asks first. "No" sends the same details by email.
const ask = $('#towa');
if (form) form.onsubmit = e => {
  e.preventDefault(); if (!need(form, ['name', 'contact'])) return;
  const by = e.submitter?.value || 'email'; if (by !== 'whatsapp' || !ask) return sendForm(by);
  say(form, ''); $$('[data-go]', ask).forEach(b => { b.onclick = () => { ask.close(); sendForm(b.dataset.go); }; }); ask.showModal();
};
async function sendForm(channel) {
  const d = { ...answers(form), channel };
  if (d.link && !/^https?:\/\//i.test(d.link)) d.link = 'https://' + d.link; d.link = d.link.replace(/^http:/i, 'https:');
  const bs = $$('button', form); bs.forEach(b => { b.disabled = true; }); say(form, 'Sending…');
  // Browsers only allow a new tab at the moment of the click, so it opens now and gets its address when the details are saved. Phones go straight to the app.
  const tab = d.channel === 'whatsapp' && !matchMedia('(pointer:coarse)').matches ? window.open('', '_blank') : null;
  if (tab) { tab.opener = null; tab.document.title = 'Opening WhatsApp…'; tab.document.body.textContent = 'Opening WhatsApp…'; }
  try {
    const o = await post('/api/enquiries', d);
    if (o.whatsapp) { say(form, ['Saved. ', el('a', { href: o.whatsapp, target: '_blank', rel: 'noopener noreferrer', textContent: 'Open WhatsApp' }), ' if it did not open by itself.']); if (tab && !tab.closed) tab.location.replace(o.whatsapp); else location.assign(o.whatsapp); }
    else { tab?.close(); say(form, 'Thank you. Your request has been received and I’ll reply soon.'); }
    form.reset();
  } catch (x) { tab?.close(); say(form, x.message, true); } finally { bs.forEach(b => { b.disabled = false; }); }
}

// One place to get in touch, two ways to do it.
let morning = () => {};
const tabs = $$('[data-t]'), tab = id => { press(tabs, tabs.find(b => b.dataset.t === id)); for (const b of tabs) $('#' + b.dataset.t).hidden = b.dataset.t !== id; morning(); };
// The old form fades out, the new one slides in, and the panel grows or shrinks to fit.
let swaps = 0;
async function slide(id) {
  const box = $('.forms'), now = $$('form', box).find(f => !f.hidden); if (still || !box.animate || now?.id === id) return tab(id);
  const mine = ++swaps; press(tabs, tabs.find(b => b.dataset.t === id));
  await now.animate({ opacity: [1, 0] }, { duration: 130 }).finished.catch(() => {}); if (mine !== swaps) return;
  const from = box.offsetHeight; tab(id); const to = box.offsetHeight, ease = 'cubic-bezier(.2,.8,.2,1)';
  if (from !== to) box.animate({ height: [from + 'px', to + 'px'], overflow: ['clip', 'clip'] }, { duration: 450, easing: ease });
  $('#' + id).animate({ opacity: [0, 1], transform: [`translateX(${id === 'call' ? 36 : -36}px)`, 'none'] }, { duration: 450, easing: ease });
}
tabs.forEach(b => { b.onclick = () => slide(b.dataset.t); });
if (tabs.length) {
  document.addEventListener('click', e => { const a = e.target.closest('a[href="#call"],a[href="#contact"]'); if (!a) return; const c = a.hash === '#call'; tab(c ? 'call' : 'enquiry'); if (c) { e.preventDefault(); $('#contact').scrollIntoView(); } });
  if (location.hash === '#call') { tab('call'); $('#contact').scrollIntoView(); }
}

// Calls: times arrive in UTC and are shown in the visitor's own time zone.
const call = $('#call');
if (call) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, key = d => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  let byDay = new Map(), month, day, slot, minutes = 30; const go = $('.btn', call), [prev, next] = $$('[data-m]', call), who = $('.who', call);
  // My time zone by name, and every time in the visitor's own zone.
  let mine = zone, far = false, short = '';
  const part = (z, timeZoneName) => new Intl.DateTimeFormat('en', { timeZone: z, timeZoneName }).formatToParts(new Date()).find(p => p.type === 'timeZoneName').value;
  const gmt = z => part(z, 'shortOffset'), long = z => part(z, 'long').replace(' Standard', ''), theirs = d => `${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: mine })} ${short}`;
  function clocks(o) {
    mine = o.zone; far = gmt(mine) !== gmt(zone); const n = long(mine), b = t => el('b', { textContent: t });
    short = n.startsWith('GMT') ? n : n.split(' ').map(w => w[0]).join('');
    $('.zone', call).replaceChildren('My time zone is ', b(`${n} (${gmt(mine)})`), '. ', ...(far ? ['Times are shown in yours, ', b(gmt(zone)), ', with mine underneath.'] : []));
  }
  const time = d => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  // Open the list at the visitor's morning, not the middle of their night.
  morning = () => {
    const list = $('.times', call), i = (byDay.get(day) || []).findIndex(t => t.getHours() >= 8), b = list.children[Math.max(i, 0)];
    if (b && !slot) list.scrollTop = b.offsetTop - list.children[0].offsetTop;
  };
  function draw() {
    const y = month.getFullYear(), m = month.getMonth(), keys = [...byDay.values()].map(a => a[0]), box = $('.days', call);
    $('.month b', call).textContent = month.toLocaleDateString([], { month: 'long', year: 'numeric' });
    prev.disabled = !keys.some(d => d < month); next.disabled = !keys.some(d => d >= new Date(y, m + 1, 1));
    box.replaceChildren(...['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(t => el('span', { textContent: t })), ...Array.from({ length: (new Date(y, m, 1).getDay() + 6) % 7 }, () => el('span')),
      ...Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => {
        const d = new Date(y, m, i + 1), k = key(d); if (!byDay.has(k)) return el('span', { textContent: i + 1 });
        const b = el('button', { type: 'button', textContent: i + 1, onclick: () => { day = k; slot = null; draw(); } }); b.setAttribute('aria-label', d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })); b.setAttribute('aria-pressed', k === day); return b;
      }));
    $('.times', call).replaceChildren(...(byDay.get(day) || []).map(t => { const b = el('button', { type: 'button', textContent: time(t), onclick: () => { slot = t; draw(); } }); if (far) b.append(el('small', { textContent: theirs(t) })); b.setAttribute('aria-pressed', t === slot); return b; }));
    if (!slot) morning();
    who.hidden = !slot; go.disabled = !slot; go.textContent = slot ? `Book ${time(slot)}` : 'Choose a time';
  }
  async function load() {
    const o = await fetch('/api/calls').then(r => r.json()).catch(() => ({ slots: [] })); byDay = new Map(); if (o.zone) clocks(o); minutes = o.minutes || minutes;
    for (const t of o.slots) { const d = new Date(t), k = key(d); byDay.has(k) ? byDay.get(k).push(d) : byDay.set(k, [d]); }
    const first = [...byDay.values()][0]?.[0]; if (!first) return say(call, 'No free times right now. Send a video edit request instead.');
    if (!byDay.has(day)) day = key(first); const [y, m] = day.split('-'); month = new Date(y, m, 1); draw();
  }
  prev.onclick = () => { month = new Date(month.getFullYear(), month.getMonth() - 1, 1); draw(); }; next.onclick = () => { month = new Date(month.getFullYear(), month.getMonth() + 1, 1); draw(); };
  // The good news, with everything they need to turn up.
  function booked(at, link) {
    const box = $('#booked'), put = (q, t) => { $(q, box).textContent = t; }, a = $('.join a', box), copy = $('.join button', box);
    put('.leaf span', at.toLocaleDateString([], { month: 'short' })); put('.leaf b', at.getDate()); put('.day', at.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
    put('.hour', `${time(at)} to ${time(new Date(+at + minutes * 6e4))}, your time (${gmt(zone)})`); put('.theirs', far ? `${theirs(at)} for me` : '');
    a.hidden = copy.hidden = !link; $('.join p', box).hidden = !!link;
    if (link) { a.href = link; copy.textContent = 'Copy link'; copy.onclick = async () => { try { await navigator.clipboard.writeText(link); copy.textContent = 'Copied'; } catch { prompt('Your call link', link); } }; }
    box.showModal(); $('h2', box).focus({ preventScroll: true });
  }
  call.onsubmit = async e => {
    e.preventDefault(); if (!slot || !need(call, ['name', 'contact'])) return;
    const mail = call.elements.contact; if (!mail.validity.valid) { mail.setAttribute('aria-invalid', true); mail.focus(); return say(call, 'Check your email address, so I can send you the call link.', true); }
    go.disabled = true; go.textContent = 'Booking…';
    try {
      const done = await post('/api/calls', { ...Object.fromEntries(new FormData(call)), starts: slot.toISOString(), visitor_zone: zone });
      say(call, ''); booked(slot, done.link); call.reset(); slot = null; await load();
    } catch (x) { say(call, x.message, true); slot = null; await load(); }
  };
  load();
}

// Each experience card counts up once, when that card itself comes into view. The page already holds the final numbers.
if (!still) for (const card of $$('.xcard')) {
  const num = $('[data-to]', card), logos = $$('.xlogos li', card).slice(0, 20), dots = $$('.xdot', card), wipe = $('#xwipe rect', card);
  const set = k => { if (num) num.textContent = Math.round(num.dataset.to * k); logos.forEach((l, i) => l.classList.toggle('xoff', k < 1 && i >= logos.length * k)); };
  const draw = p => { wipe?.setAttribute('width', 24 + 376 * p); dots.forEach((d, i) => d.classList.toggle('xoff', p < i / (dots.length - 1) - .001)); };
  card.classList.add('xwait'); set(0); draw(0); dots[0]?.classList.add('xoff');
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return; io.disconnect(); card.classList.remove('xwait');
    const t0 = performance.now(), step = t => { const p = Math.min(1, Math.max(0, (t - t0) / 1400)); set(1 - (1 - p) ** 2.2); draw(1 - (1 - p) ** 1.5); if (p < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
  }, num ? { threshold: 1, rootMargin: '0px 0px -28% 0px' } : { threshold: .3 });
  io.observe(num?.parentNode || card);
}

// With more logos than fit, one line moves up at a time and goes round for ever.
const xwin = $('.xwin'), lineWait = Number(xwin?.dataset.turn) * 1000;
if (xwin && !still && lineWait && xwin.animate && $$('li', xwin).length > 20) {
  const list = $('ul', xwin); if (list.children.length < 25) list.append(...[...list.children].map(l => { const c = l.cloneNode(true); c.setAttribute('aria-hidden', 'true'); return c; }));
  let seen = false, over = false, moving = false, next = Infinity;
  new IntersectionObserver(([e]) => { if (e.isIntersecting && !seen) next = performance.now() + (next === Infinity ? Math.max(lineWait, 3200) : lineWait); seen = e.isIntersecting; }, { threshold: .3 }).observe(xwin);
  xwin.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') over = true; });
  xwin.addEventListener('pointerleave', () => { over = false; next = Math.max(next, performance.now() + 600); });
  setInterval(async () => {
    if (!seen || over || moving || document.hidden || performance.now() < next) return; moving = true;
    try { await list.animate({ transform: ['none', `translateY(-${list.children[0].offsetHeight}px)`] }, { duration: 750, easing: 'cubic-bezier(.65,0,.2,1)' }).finished; list.append(...[...list.children].slice(0, 5)); } catch {}
    moving = false; next = performance.now() + lineWait;
  }, 100);
}

// Tools: the one being pointed at opens to show its name, and the others lose their colour.
const kit = $('.kit ul');
if (kit) {
  const all = $$('button', kit), set = b => all.forEach(x => x.classList.toggle('up', x === b));
  for (const b of all) {
    b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') set(b); });
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) set(b); }); b.addEventListener('blur', () => set());
    b.addEventListener('click', e => { if (e.pointerType !== 'mouse') set(e.detail && b.classList.contains('up') ? null : b); });
  }
  kit.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') set(); });
}

// Questions open and close smoothly, one at a time. Without this script they still open.
const asks = $$('#faq details');
if (asks.length) {
  $('#faq').classList.add('smooth');
  const shut = d => { if (!d.classList.contains('up')) return; d.classList.remove('up'); setTimeout(() => { if (!d.classList.contains('up')) d.open = false; }, still ? 0 : 500); };
  const show = d => { d.open = true; void d.offsetHeight; d.classList.add('up'); asks.forEach(x => { if (x !== d) shut(x); }); };
  for (const d of asks) {
    $('summary', d).addEventListener('click', e => { e.preventDefault(); d.classList.contains('up') ? shut(d) : show(d); });
  }
}

// The phone bar steps aside once the forms themselves are on screen.
const dock = $('.dock');
new IntersectionObserver(([e]) => dock.classList.toggle('away', e.isIntersecting)).observe($('.two, .folio-end, .job-end'));

;(() => {
// Everything fades up as it comes into view, scrolling down or up. Leaving the screen resets it, so it plays again.
if (still || !$('#main').hasAttribute('data-motion') || !Element.prototype.animate) return;
const pick = ['.hero h1', '.hero .lead', '.hero .cta', '.intro>.frame', '.intro>.frame+div>*', '.xcard', '.kit h2', '.kit li',
  '.fan', '.now', '.strip', '.desc', '.all', '.compare h2', '.compare h2+p', '.pair', '#services>h2', '.svc', '#svcimg',
  '.sub .row', '.quotes', '#packages h2', '.packs li', '#process h2', '.steps li', '.desk', '#faq h2', '#faq details',
  '.folio-top h1', '.folio-top p', '.folio>h2', '.folio>p', '.rows .open', '.facts h3', '.facts dl div', '.facts h4', '.facts p', '.folio-end>*', '.job-end>*', '.job-facts div', '.foot', '.base'].join();
const all = [...document.querySelectorAll(pick)], runs = new WeakMap(), folio = $('.folio-top'), first = new Set(folio ? [] : all);
let queue = [], timer = 0;
const flush = () => {
  timer = 0; queue.sort((a, b) => a.compareDocumentPosition(b) & 4 ? -1 : 1); const turns = new Map();
  queue.forEach(el => {
    // Each project's lines follow one another on their own, beside its picture.
    const group = el.closest('.rows article') || 0, i = turns.get(group) || 0; turns.set(group, i + 1);
    el.classList.remove('rise');
    runs.set(el, el.animate([{ opacity: 0, translate: '0 44px', offset: 0 }], { duration: 800, delay: Math.min(i, 8) * 80, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' }));
  }); queue = [];
};
const enter = new IntersectionObserver(es => { for (const { target: el, isIntersecting: on } of es) {
  if (!on || !el.classList.contains('rise') || queue.includes(el)) continue;
  queue.push(el); timer ||= requestAnimationFrame(flush);
} }, { rootMargin: '-70px 0px -7% 0px' });
// Two separate edges, so an element can never flicker between shown and hidden.
const leave = new IntersectionObserver(es => { for (const { target: el, isIntersecting: on } of es) {
  if (first.delete(el) && on) continue;
  if (on || el.contains(document.activeElement)) continue;
  runs.get(el)?.cancel(); el.classList.add('rise'); enter.unobserve(el); enter.observe(el);
} }, { rootMargin: '60px 0px 60px 0px' });
for (const el of all) { if (folio) { el.classList.add('rise'); enter.observe(el); } leave.observe(el); }
// Keyboard users never land on something hidden.
addEventListener('focusin', e => { const el = e.target.closest?.('.rise'); if (el) el.classList.remove('rise'); });
})();
