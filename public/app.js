// be free — the one screen. The place name + "add your home" globe.
import { flagImg, placeLabel } from './flags.js';
import { T } from './motion.js';
import { langOf, langFlag } from './lang.js';
import { createSound } from './sound.js';
import { createVoices } from './voices.js';
const cfg = Object.assign({ start: 'austin', flipEvery: 3000, meetup: null, type: [1000, 1500, 1600, 1600, [800, 1200]], soak: 600, beFree: 1000, heart: 1000 }, window.BEFREE);
// the opening's clock (config.js): each line types, then a soak pause; "be free" types, a pause, the heart fades in, the place
const SUM = (t) => [].concat(t).reduce((a, b) => a + b, 0);
const LINE_AT = cfg.type.reduce((a, t, i) => [...a, i ? a[i - 1] + SUM(cfg.type[i - 1]) + cfg.soak : 0], []);
const BE_MS = cfg.beFree, BE_AT = LINE_AT.at(-1) + SUM(cfg.type.at(-1)) + cfg.soak;
const HEART_AT = BE_AT + BE_MS + cfg.soak, PLACE_AT = HEART_AT + cfg.heart;
document.documentElement.style.setProperty('--heart-at', `${HEART_AT}ms`);
document.documentElement.style.setProperty('--heart-ms', `${cfg.heart}ms`);
document.documentElement.style.setProperty('--place-at', `${PLACE_AT}ms`);
const $ = (s) => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lower = (s) => s.toLocaleLowerCase();
// place names: a capital at the start of every word (Austin, Saint Petersburg, Rio De Janeiro)
const title = (s) => String(s).replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase());

// ---------- language: the six lines speak the place's language (or the one you chose) ----------
const saysBox = $('.says'), says = [...document.querySelectorAll('.says .say')], be = $('.be');
let introAt = performance.now();          // when the typing began: the page's intro, or a replay after choosing a language
let MSG = null, HAVE = new Set(['en']);   // i18n/messages.json, once it arrives
let spoken = 'en';                        // the language on screen
let pinned = (() => { try { return localStorage.getItem('befree.lang') || ''; } catch { return ''; } })();
// scripts whose letters join or stack: they type on a word at a time, so each word keeps its shape
const JOIN = /^(Arab|Deva|Beng|Guru|Gujr|Orya|Taml|Telu|Knda|Mlym|Sinh|Thai|Laoo|Khmr|Mymr)$/;
const face = (m) => (m && !/^(Latn|Cyrl|Grek)$/.test(m.script) ? `BF ${m.script.toLowerCase()}` : null);
const typing = () => !reduce && performance.now() - introAt < BE_AT + BE_MS; // the lines, then "be free"
function fontFor(code) { // fetch the script's font before its lines are needed
  const m = MSG?.[code], f = face(m);
  return f && document.fonts?.load ? document.fonts.load(`16px "${f}"`, m.lines.join('')).catch(() => {}) : Promise.resolve();
}
const segs = (t, unit) => (window.Intl?.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: unit }).segment(t)] : t.split(/( +)/).filter(Boolean).map((x) => ({ segment: x, isWordLike: x.trim() !== '' })));
const span = (cls, text) => Object.assign(document.createElement('span'), cls ? { className: cls } : {}, text != null ? { textContent: text } : {});
// a line as words (each one catches the gold), "<3" kept whole and left-to-right; when typing, one key at a time
function words(el, text, script, keys, starts = [], all = []) { // starts: the key each word begins at; all: every key
  let i = 0;
  const key = (t) => { const c = span(null, t); i++; all.push(c); return c; };
  for (const part of text.split(/(<3)/)) {
    if (part === '<3') { starts.push(i); const w = span('w lt3'); w.dir = 'ltr'; keys ? w.append(key('<'), key('3')) : (w.textContent = '<3'); el.append(w); continue; }
    for (const s of segs(part, 'word')) {
      if (!s.isWordLike) { el.append(keys ? key(s.segment) : document.createTextNode(s.segment)); continue; }
      const w = span('w');
      starts.push(i);
      if (!keys) w.textContent = s.segment;
      else if (JOIN.test(script)) w.append(key(s.segment));
      else for (const g of segs(s.segment, 'grapheme')) w.append(key(g.segment));
      el.append(w);
    }
  }
  return i;
}
// typing, picked up where the intro's clock is. dur: ms, or a list of ms for the line's words cut into that many parts
function typeOn(el, text, d, dur, script) {
  const vis = span(null), starts = [], keys = [];
  vis.setAttribute('aria-hidden', 'true');
  words(vis, text, script, true, starts, keys);
  time(el, keys, starts, d, dur);
  el.classList.add('tw');
  el.replaceChildren(span('sr', text), vis);
}
// the notes the opening plays (when sound is on): one per typed letter, and the heart's chord
const music = createSound($('#sound'));
let score = reduce ? [] : [{ at: introAt + HEART_AT, chord: true }];
function time(el, keys, starts, d, dur) { // each key's moment: the parts one after another, keys evenly spaced in each
  const n = keys.length, parts = [].concat(dur);
  const cuts = [0, ...parts.slice(1).map((_, j) => starts[Math.floor(((j + 1) * starts.length) / parts.length)] ?? n), n];
  let t = 0;
  parts.forEach((ms, j) => {
    const a = cuts[j], b = Math.max(a, cuts[j + 1]);
    for (let k = a; k < b; k++) {
      const at = t + ((k - a + 1) * ms) / (b - a);
      keys[k].style.setProperty('--k', `${at.toFixed(1)}ms`);
      keys[k].dataset.c = keys[k].textContent;               // the gold guide light's copy of the letter
      score.push({ at: introAt + d + at, ch: keys[k].textContent, first: starts.includes(k) });
    }
    t += ms;
  });
  el.style.setProperty('--d', `${Math.round(d - (performance.now() - introAt))}ms`);
}
// the page arrives already typing in English (index.html): set its clock from config.js
if (typing()) [...says, be].forEach((el, i) => {
  const keys = [...el.querySelectorAll('[aria-hidden] span:not(.w)')];
  const starts = [...el.querySelectorAll('[aria-hidden] .w')].map((w) => keys.indexOf(w.querySelector('span')));
  time(el, keys, starts, i < 5 ? LINE_AT[i] : BE_AT, i < 5 ? cfg.type[i] : BE_MS);
});
music.play(score);
function setText(el, text, script) { el.classList.remove('tw'); el.removeAttribute('style'); el.replaceChildren(); words(el, text, script, false); }
function speak(code) {
  const m = MSG?.[code];
  if (!m) return;
  spoken = code;
  const now = typing();
  for (const el of [saysBox, be]) { el.lang = m.tag; el.dir = m.dir; }
  if (now) score = score.filter((x) => x.chord);              // the letters' notes are typed again, below
  m.lines.slice(0, 5).forEach((l, i) => (now ? typeOn(says[i], l, LINE_AT[i], cfg.type[i], m.script) : setText(says[i], l, m.script)));
  now ? typeOn(be, m.lines[5], BE_AT, BE_MS, m.script) : setText(be, m.lines[5], m.script);
  if (now) music.play(score);
  fit();
}
// every line one size; only a single word too wide for the screen shrinks them all (or "be free" on its own)
function fit() {
  saysBox.style.fontSize = '';
  be.style.fontSize = '';
  const wide = Math.max(...says.map((e) => e.getBoundingClientRect().width));
  if (wide > saysBox.clientWidth + 0.5) saysBox.style.fontSize = `calc(var(--fs) * ${(saysBox.clientWidth / wide).toFixed(3)})`;
  const fs = parseFloat(getComputedStyle(be.parentElement).fontSize);
  const col = (document.documentElement.clientWidth - 32 - fs * HEART_EM) / 2 - 2;
  const bw = be.getBoundingClientRect().width;
  if (bw > col) be.style.fontSize = `${(col / bw).toFixed(3)}em`;
}
const want = () => (pinned && MSG?.[pinned] ? pinned : langOf(info.get(shown), HAVE));
function retalk() { // fade the lines out, change the words, fade back in: one soft fade, with the place
  const code = want();
  if (!MSG || code === spoken) return;
  const ready = fontFor(code);
  clearTimeout(retalk.t);
  if (reduce || typing()) { speak(code); ready.then(fit); return; }
  saysBox.classList.add('swap'); be.classList.add('swap');
  retalk.t = setTimeout(() => { speak(code); ready.then(fit); saysBox.classList.remove('swap'); be.classList.remove('swap'); }, T.t3);
}
function replay() { // a language was chosen: the typewriter intro again, in it
  const code = want();
  clearTimeout(retalk.t);
  saysBox.classList.remove('swap'); be.classList.remove('swap');
  fontFor(code).then(fit);
  introAt = performance.now();
  spoken = null;
  speak(code);
}
const msgReady = fetch('i18n/messages.json').then((r) => (r.ok ? r.json() : null)).then((m) => {
  if (!m) return;
  MSG = m;
  HAVE = new Set(Object.keys(m).filter((k) => k[0] !== '_'));
  if (!HAVE.has(pinned)) pinned = '';
  retalk();
}).catch(() => { /* offline: english stays */ });

// gold touch: hover or press a word and a golden shimmer runs through its letters (still gold with reduced motion)
function gild(e) {
  const w = e.target.closest?.('.w');
  if (!w || w.classList.contains('lt3')) return;
  if (e.type === 'pointerover' && (e.pointerType !== 'mouse' || w.contains(e.relatedTarget))) return; // one shimmer per visit
  w.classList.remove('gold'); void w.offsetWidth; w.classList.add('gold');
  clearTimeout(w.t);
  w.t = setTimeout(() => w.classList.remove('gold'), reduce ? T.t4 : 1000);
}
for (const el of [saysBox, be]) { el.addEventListener('pointerover', gild); el.addEventListener('pointerdown', gild); }

// ---------- the language picker: tap any line. a combobox: type to filter, arrows to move, enter to choose ----------
const langs = $('#langs'), lq = $('#lq'), lList = $('#lang-list');
const TOP = ['en', 'zh', 'hi', 'es', 'ar'];   // the most spoken, first
const fold = (t) => String(t).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
let rows = [], act = -1;
function langRows() {
  const rest = [...HAVE].filter((k) => !TOP.includes(k)).sort((a, b) => MSG[a].english.localeCompare(MSG[b].english, 'en'));
  return [...TOP, '', ...rest].map((code) => {
    const m = MSG[code];
    const name = code ? m.name : 'auto', english = code ? m.english : 'follows the place';
    return { code, name, english, flag: code ? langFlag(code) : null, key: fold(`${name} ${english} ${code || 'auto'}`), tag: m?.tag, dir: m?.dir };
  });
}
function listLangs() {
  const q = fold(lq.value.trim());
  // every letter filters; names that start with what you typed come first ("hin": Hindi before Chinese)
  const starts = (r) => (` ${r.key}`.includes(` ${q}`) ? 0 : 1);
  rows = langRows().filter((r) => !q || r.key.includes(q));
  if (q) rows = rows.map((r, i) => [starts(r), i, r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
  act = rows.length ? 0 : -1;
  lList.replaceChildren(...rows.map((r, i) => {
    const el = document.createElement('li');
    el.id = `lg-${i}`; el.setAttribute('role', 'option'); el.dataset.i = i;
    el.className = (r.code ? '' : 'auto') + (r.code === pinned ? ' on' : '');
    const f = r.code ? flagImg({ cc: r.flag }) : flagImg({ id: 'special:auto' });
    const nat = span('nat', r.code ? r.name : 'auto (follows the place)');
    if (r.tag) { nat.lang = r.tag; nat.dir = r.dir; }
    el.append(...(f ? [f] : []), nat);
    if (r.code && r.english !== r.name) el.append(Object.assign(document.createElement('small'), { textContent: r.english, lang: 'en' }));
    return el;
  }));
  mark();
}
function mark() {
  [...lList.children].forEach((li, i) => li.setAttribute('aria-selected', i === act));
  if (act >= 0) { lq.setAttribute('aria-activedescendant', `lg-${act}`); lList.children[act].scrollIntoView({ block: 'nearest' }); }
  else lq.removeAttribute('aria-activedescendant');
}
function openLangs() {
  if (!MSG) { msgReady.then(() => MSG && openLangs()); return; } // tapped before the languages arrived: open once they do
  if (langs.open) return;
  lq.value = '';
  listLangs();
  langs.showModal();
  lList.scrollTop = 0;
  lq.focus();
}
function chooseLang(r) {
  if (!r) return;
  pinned = r.code;
  try { pinned ? localStorage.setItem('befree.lang', pinned) : localStorage.removeItem('befree.lang'); } catch { /* private mode */ }
  langs.close();
  replay();
}
lq.addEventListener('input', listLangs);
lq.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (rows.length) { act = (act + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length; mark(); }
  } else if (e.key === 'Home' || e.key === 'End') {
    if (!rows.length || lq.value) return;
    e.preventDefault(); act = e.key === 'Home' ? 0 : rows.length - 1; mark();
  } else if (e.key === 'Enter') { e.preventDefault(); chooseLang(rows[act]); }
});
lList.addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) chooseLang(rows[+li.dataset.i]); });
lList.addEventListener('pointermove', (e) => { const li = e.target.closest('li'); if (li && +li.dataset.i !== act) { act = +li.dataset.i; [...lList.children].forEach((x, i) => x.setAttribute('aria-selected', i === act)); lq.setAttribute('aria-activedescendant', li.id); } });
$('#langs-close').addEventListener('click', () => langs.close());
// tap outside a floating panel closes it (only a tap that starts outside too: a drag off the globe never does)
function tapOutsideCloses(d) {
  const out = (e) => { const r = d.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
  let down = false;
  d.addEventListener('pointerdown', (e) => { down = e.target === d && out(e); });
  d.addEventListener('click', (e) => { if (down && e.target === d && out(e)) d.close(); down = false; });
}
tapOutsideCloses(langs);
for (const el of [saysBox, be]) el.addEventListener('click', openLangs);
$('#lang-open').addEventListener('click', openLangs);

// ---------- the place: plain text, a soft fade between places ----------
const flap = $('#flap'), placeBtn = $('#place');
const INTRO = PLACE_AT;                   // the lines type, "be free" types, the heart fades in, then the place
const HEART_EM = 2.45;                    // heart (2.56em × 581/805) + two .3em gaps, in row-em
const PLACE_EM = 1;                       // the place is the size of every other line
const names = new Map();                  // lowercase key → the name as written on the map
const info = new Map([['austin', { id: 'seed:austin', cc: 'us' }]]); // lowercase key → the place (its language, its own name)
const nice = (k) => title(names.get(k) || k);
const pen = document.createElement('canvas').getContext('2d');
pen.font = '100px "Times New Roman", Times, "Liberation Serif", serif';
const em = (t) => pen.measureText(t).width / 100;
let shown = lower(cfg.start);

const LATIN_EM = 0.5;                     // the Latin name under a name in another script (.ln.latin)
const otherScript = (s) => /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(s);
// Fit the name in the right half of the row. Long names wrap onto two lines at a space before they'd go under 20px.
function layout(text, latin) {
  const fs = parseFloat(getComputedStyle(placeBtn.parentElement).fontSize);
  const col = (document.documentElement.clientWidth - 32 - fs * HEART_EM) / 2;
  const px = (w) => Math.min(fs * PLACE_EM, col / (Math.max(w, latin ? em(latin) * LATIN_EM : 0) + 0.3));
  const one = px(em(text));
  const spaces = [...text.matchAll(/ /g)].map((m) => m.index).filter((i) => i > 0);
  if (one >= Math.min(20, fs * PLACE_EM) - 0.5 || !spaces.length || latin) return { lines: [text], px: one };
  const at = spaces.reduce((a, b) => (Math.abs(b - text.length / 2) < Math.abs(a - text.length / 2) ? b : a));
  const lines = [text.slice(0, at), text.slice(at + 1)];
  return { lines, px: px(Math.max(...lines.map(em))) };
}
// the place in its own form (Montréal, کراچی), with its Latin name under it when the script differs
function paint(key) {
  const p = info.get(key);
  const name = p?.local ? title(p.local) : nice(key);
  const latin = name !== nice(key) && otherScript(name) ? nice(key) : null;
  const { lines, px } = layout(name, latin);
  const tag = MSG?.[langOf(p, HAVE)]?.tag || 'en';
  const lns = (cls) => Object.assign(document.createElement('span'), { className: cls });
  const box = lns('lns'), glow = lns('glow');
  const ln = (t, cls = 'ln', lang = tag) => Object.assign(document.createElement('span'), { className: cls, textContent: t, lang, dir: 'auto' });
  for (const l of lines) { box.append(ln(l)); glow.append(ln(l)); }
  if (latin) { box.append(ln(latin, 'ln latin', 'en')); glow.append(ln(latin, 'ln latin', 'en')); }
  box.append(glow);
  flap.replaceChildren(box); // the main row shows no flag
  placeBtn.style.fontSize = `${px.toFixed(1)}px`;
}
function flipTo(name) {
  const next = lower(name);
  shown = next;
  retalk();                                                   // the lines change language with the place
  voices.at(info.get(next), langOf(info.get(next), HAVE));    // and its people's voices play
  clearTimeout(flipTo.t);
  if (reduce) { paint(next); return; }
  flap.classList.add('out');                                  // fade out, swap, fade in
  flipTo.t = setTimeout(() => { paint(next); flap.classList.remove('out'); }, T.t3);
}
let resizeT = 0;
addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { paint(shown); fit(); }, 150); });
flap.setAttribute('aria-hidden', 'true');
placeBtn.setAttribute('aria-label', 'be free, everywhere. add your place');
paint(shown);
// voices: when a place in your country comes up, the voices people added there play (voices.js)
const voices = createVoices({
  sound: music, every: cfg.flipEvery, deviceToken: () => deviceToken(), humanToken: (...a) => humanToken(...a),
  place: () => info.get(shown), hasCountry: (cc) => cc === 'us' || places.some((p) => String(p.cc || '').toLowerCase() === cc),
});
setTimeout(() => { if (shown === lower(cfg.start)) voices.at(info.get(shown), langOf(info.get(shown), HAVE)); }, reduce ? 0 : INTRO);

// ---------- the heart: still until you hover or tap it. one lub-dub, then instagram in a new tab ----------
const heart = $('#heart');
heart.addEventListener('click', (e) => {
  if (reduce || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // plain link, no animation
  e.preventDefault();
  heart.classList.remove('beat'); void heart.offsetWidth; heart.classList.add('beat');
  clearTimeout(heart.t);
  heart.t = setTimeout(() => {
    heart.classList.remove('beat');
    const w = window.open(heart.href, '_blank');
    if (w) w.opener = null; else location.href = heart.href; // popup blocked: go in this tab
  }, T.t3);
});

// ---------- the list of places ----------
let places = [];         // from the server, in the order people added them
let order = [lower(cfg.start)];
let idx = 0, timer = 0, paused = false;
let jumpTo = null;       // a place someone just added shows next

function rebuildOrder() {
  const seen = new Set([lower(cfg.start)]);
  order = [lower(cfg.start)];
  for (const p of places) {
    const n = lower(p.name);
    if (!names.has(n)) names.set(n, p.name);
    if (!info.has(n) || n === lower(cfg.start)) info.set(n, p);
    if (!seen.has(n)) { seen.add(n); order.push(n); }
  }
  $('#pause').hidden = order.length < 2;
}
function tick() {
  clearTimeout(timer);
  if (paused || document.hidden || order.length < 2) return;
  timer = setTimeout(() => {
    if (jumpTo != null) { idx = Math.max(0, order.indexOf(jumpTo)); jumpTo = null; }
    else idx = (idx + 1) % order.length;
    flipTo(order[idx]);
    if (!pinned) fontFor(langOf(info.get(order[(idx + 1) % order.length]), HAVE)); // and the next language's letters
    tick();
  }, cfg.flipEvery + (reduce ? 1000 : 0));
}
async function loadPlaces() {
  try {
    const r = await fetch('api/places');
    if (!r.ok) return;
    places = await r.json();
    rebuildOrder();
    paint(shown); // the first place in its own name
    tick();
  } catch { /* offline: austin stays */ }
}
document.addEventListener('visibilitychange', tick);
$('#pause').addEventListener('click', (e) => {
  paused = !paused;
  e.currentTarget.textContent = paused ? 'play' : 'pause';
  e.currentTarget.setAttribute('aria-pressed', paused);
  tick();
});
if (cfg.meetup?.text) {
  const m = $('#meetup');
  m.textContent = cfg.meetup.text;
  if (cfg.meetup.map) { const a = document.createElement('a'); a.href = cfg.meetup.map; a.rel = 'noopener'; a.textContent = cfg.meetup.text; m.replaceChildren(a); }
  m.hidden = false;
}
// the place appears after the intro; the first change comes 3s later
setTimeout(loadPlaces, reduce ? 0 : INTRO);

// ---------- add your home ----------
// 1. pick your place (globe or search) → 2. your name, optional → 3. are you human? paint the heart → add me
const dlg = $('#add'), q = $('#q'), results = $('#results'), hint = $('#hint');
const addMe = $('#add-me'), prove = $('#prove');
const SHEETS = ['#pick', '#card'];
let globe = null, candidate = null, lastTap = null, myName = null;

// you, on this browser: a random token (the server keeps only a keyed hash of it) and the place you added
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } },
};
function deviceToken() {
  let d = store.get('befree.device');
  if (!d) { d = crypto.randomUUID(); store.set('befree.device', d); }
  return d;
}
// the place you added from this browser: { id, name, cc } (older visits kept just the name)
function readMe() {
  const v = store.get('befree.me');
  if (!v) return null;
  try { const o = JSON.parse(v); return o?.name ? o : null; } catch { return { name: v }; }
}
let me = readMe();
const setMe = (m) => { me = m?.name ? { id: m.id, name: m.name, cc: m.cc } : null; store.set('befree.me', me && JSON.stringify(me)); };
const already = () => ['you’re already on the map in ', placeLabel(me, title(me.name)), ' ♥'];
const say = (...parts) => hint.replaceChildren(...parts.flat());
async function checkMe() {
  if (!store.get('befree.device')) return; // never added from here
  try {
    const r = await fetch('api/me', { headers: { 'x-device': deviceToken() } }).then((r) => r.json());
    setMe(r.me);
  } catch { /* offline: keep what we had */ }
}

function show(sel, focus) {
  for (const s of SHEETS) $(s).hidden = s !== sel;
  hint.hidden = !!sel;
  globe?.calm(!!sel);
  if (focus) $(focus).focus();
}
function msg(sel, text, bad = false) { const el = $(sel); el.textContent = text; el.classList.toggle('bad', bad && !!text); }
// how close to fly for each kind of place
const ZOOM = { state: 3.2, province: 3.2, island: 5, 'city-state': 9, continent: 1.6, pole: 1.6, city: 7, town: 8, village: 9 };
const zoomFor = (p) => ZOOM[p.kind] ?? 7;

placeBtn.addEventListener('click', () => {
  placeBtn.classList.add('glow');
  setTimeout(openAdd, reduce ? 0 : T.t3);
});
let building = null, tries = 0;
async function openAdd() {
  dlg.showModal();
  placeBtn.classList.remove('glow');
  leaveProve();
  say(me ? already() : '');
  checkMe().then(() => { if (dlg.open && !candidate && !globe?.throwing?.()) say(me ? already() : ''); });
  loadTurnstile().catch(() => {}); // warm up the person check for "add me"
  newSession(false);
  if (globe) { globe.start(); return; }
  building ??= (async () => {
    const { createGlobe } = await import(tries++ ? `./globe.js?retry=${tries}` : './globe.js'); // a failed import isn't retried by the browser
    const g = (globe = await createGlobe($('#globe'), { onTap: fromTap, onPlace: (p, at) => { lastTap = at; openCard(p); }, onPin: openPin }));
    g.setPlaces(places, {});
    const [shapes, pins] = await Promise.all([
      fetch('api/shapes').then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch('api/pins').then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]);
    g.setPlaces(places, shapes);
    g.setPins(pins);
    if (!dlg.open) g.stop();
  })().catch(() => {
    building = null;
    hint.textContent = 'the globe didn’t load. you can still type your place above';
  });
}
$('#close').addEventListener('click', () => dlg.close());
tapOutsideCloses(dlg);
dlg.addEventListener('close', () => {
  leaveProve();
  globe?.cancelThrow(); globe?.drop();
  globe?.stop(); show(null); candidate = null; results.innerHTML = ''; q.value = '';
  if (jumpTo) { clearTimeout(timer); timer = setTimeout(() => { idx = order.indexOf(jumpTo); jumpTo = null; flipTo(order[idx]); tick(); }, reduce ? 0 : T.t3); }
});

// ---- 1. pick your place: the globe spins, flies and zooms to exactly where it is ----
function goTo(p) {
  globe?.flyTo(p.lat, p.lon, zoomFor(p));
  globe?.pin(p.lat, p.lon);
}
async function fromTap({ lat, lon }) {
  show(null); candidate = null;
  hint.textContent = '';
  try {
    const r = await fetch(`api/reverse?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`).then((r) => r.json());
    if (!r?.id) { hint.textContent = 'no town right here'; globe.pin(null); return; }
    goTo(r);
    showPick(r);
  } catch { hint.textContent = 'couldn’t reach the map. try again'; }
}

// letters in any language, spaces, hyphens and apostrophes (Saint-Denis, N'Djamena). numbers and symbols never get in,
// typed or pasted (the server checks the same)
const NOT_SEARCH = /[^\p{L}\p{M} '’-]/gu;
function lettersOnly() {
  const v = q.value, c = v.replace(/\s/g, ' ').replace(NOT_SEARCH, '');
  if (c === v) return;
  const at = (q.selectionStart ?? v.length) - (v.slice(0, q.selectionStart ?? v.length).length - v.slice(0, q.selectionStart ?? v.length).replace(/\s/g, ' ').replace(NOT_SEARCH, '').length);
  q.value = c;
  try { q.setSelectionRange(at, at); } catch { /* not focused */ }
}
let searchT = 0, sel = -1, found = [];
// the map services are resting: say so quietly, the globe still works
const RESTING = 'search is resting, tap the globe instead';
function resting(on) {
  if (on) say(RESTING);
  else if (hint.textContent === RESTING) say('');
}
function listResults() {
  results.replaceChildren(...found.map((p, i) => {
    const li = Object.assign(document.createElement('li'), { id: `r${i}` });
    li.setAttribute('role', 'option'); li.dataset.i = i;
    li.append(placeLabel(p, title(p.name)), Object.assign(document.createElement('small'), { textContent: p.label || p.kind }));
    return li;
  }));
}
function searchNow() {
  clearTimeout(searchT);
  const v = q.value.trim();
  if (v.length < 2) { results.replaceChildren(); found = []; return; }
  searchT = setTimeout(async () => {
    try {
      const res = await fetch(`api/search?q=${encodeURIComponent(v)}`);
      const r = await res.json();
      if (q.value.trim() !== v) return;
      found = Array.isArray(r) ? r : [];
      sel = -1;
      listResults();
      resting(!res.ok || res.headers.get('x-search') === 'resting');
    } catch { if (q.value.trim() === v) { results.replaceChildren(); found = []; resting(true); } }
  }, 220);
}
q.addEventListener('input', (e) => { if (e.isComposing) return; lettersOnly(); searchNow(); });
q.addEventListener('compositionend', () => { lettersOnly(); searchNow(); });
q.addEventListener('keydown', (e) => {
  if (!found.length || !results.children.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length;
    [...results.children].forEach((li, i) => li.setAttribute('aria-selected', i === sel));
    q.setAttribute('aria-activedescendant', `r${sel}`);
  }
  if (e.key === 'Enter') { e.preventDefault(); choose(found[Math.max(sel, 0)]); }
});
results.addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) choose(found[+li.dataset.i]); });
function choose(p) {
  results.innerHTML = ''; q.blur();
  goTo(p);
  showPick(p);
}

// ---- 2. your place, and a name if you like ----
const seg = window.Intl?.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const tidy = (v) => v.normalize('NFC').replace(/\s+/g, ' ').trim();
function nameProblem(v) {
  const s = tidy(v);
  if (!s) return '';
  if ((seg ? [...seg.segment(s)] : [...s]).length > 20) return 'names can be up to 20 characters';
  if (!/^[\p{L}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}‍️ '’-]+$/u.test(s)) return 'letters, spaces, emoji, ’ and - only';
  return '';
}
function showPick(p) {
  candidate = p;
  $('#pick-name').replaceChildren(placeLabel(p, title(p.name)));
  $('#pick-label').replaceChildren(...(me ? already() : [[p.kind, p.label].filter(Boolean).join(' · ')]));
  $('#pick-form').hidden = !!me;
  $('#next').hidden = !!me;
  msg('#nm-msg', '');
  show('#pick', '#pick-name');
}
$('#pick-no').addEventListener('click', () => { show(null); candidate = null; globe?.pin(null); say(me ? already() : ''); });
$('#nm').addEventListener('input', () => msg('#nm-msg', nameProblem($('#nm').value), true));
$('#nm').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#next').click(); } });
$('#next').addEventListener('click', () => {
  if (!candidate || me) return;
  const problem = nameProblem($('#nm').value);
  if (problem) { msg('#nm-msg', problem, true); $('#nm').focus(); return; }
  myName = tidy($('#nm').value) || null;
  startProve();
});

// ---- a place on the globe, or a heart pin: the flag and the place, then the names ----
async function openCard(p, picked) {
  candidate = p;
  globe?.pin(null);
  $('#card-name').replaceChildren(placeLabel(p, title(p.name)));
  $('#card-count').textContent = '';
  $('#card-names').replaceChildren();
  $('#card-add').hidden = !!me;
  show('#card', '#card-name');
  try {
    const r = await fetch(`api/places/${encodeURIComponent(p.id)}/people`).then((r) => r.json());
    if (candidate !== p || r.error) return;
    const list = picked ? [picked, ...r.names.filter((n, i) => n !== picked || r.names.indexOf(picked) !== i)] : r.names;
    $('#card-names').replaceChildren(...list.map((n) => Object.assign(document.createElement('li'), { textContent: lower(n), className: n === picked ? 'picked' : '' })));
    const more = r.count - r.names.length;
    $('#card-count').textContent = !r.names.length ? 'no names here yet ♥' : more > 0 ? `and ${more} more ♥` : '';
  } catch { /* the place is enough */ }
}
$('#card-add').addEventListener('click', () => candidate && (goTo(candidate), showPick(candidate)));
$('#card-near').addEventListener('click', () => (lastTap ? fromTap(lastTap) : show(null)));
$('#card-close').addEventListener('click', () => { show(null); candidate = null; say(me ? already() : ''); });

function openPin(pin) {
  const p = places.find((x) => x.id === pin.placeId) || { id: pin.placeId, name: pin.place, cc: pin.cc, lat: pin.lat, lon: pin.lon, kind: 'city' };
  openCard(p, pin.name || null);
}

// a signed, short-lived session from the server, asked for when the add flow opens (it must be 5s–15min old on submit)
let session = null, sessionAt = 0;
function newSession(force) {
  if (!force && session && Date.now() - sessionAt < 10 * 60 * 1000) return session;
  sessionAt = Date.now();
  session = fetch('api/session', { cache: 'no-store' }).then((r) => r.json()).then((j) => j.session || null).catch(() => null);
  return session;
}

// ---- 3. are you human? prove it ♥ ----
let painter = null, proof = null;
async function startProve() {
  show(null);
  dlg.classList.add('proving');
  prove.hidden = false;
  globe?.stop();
  locked();
  msg('#prove-msg', '');
  $('#prove-title').focus();
  try {
    if (!painter) {
      const { createPaint } = await import('./paint.js');
      painter = await createPaint($('#paint'), { onDone: heartDone });
    } else { painter.reset(); painter.start(); }
  } catch { msg('#prove-msg', 'the heart didn’t load. tap start over to try again', true); }
}
function locked() {
  addMe.disabled = true; addMe.textContent = 'add me';
  $('#paint').hidden = false; $('#paint-done').hidden = true;
}
function heartDone() { // the heart snaps to the real logo, beats once, glows, and "add me" opens
  proof = painter?.stats() || null;
  $('#paint').hidden = true;
  const done = $('#paint-done');
  done.hidden = true; void done.offsetWidth; done.hidden = false; // restart the beat
  addMe.disabled = false;
  msg('#prove-msg', 'there it is ♥');
  addMe.focus({ preventScroll: true });
}
function leaveProve() {
  painter?.stop();
  dlg.classList.remove('proving');
  prove.hidden = true;
}
$('#paint-reset').addEventListener('click', async () => {
  msg('#prove-msg', '');
  locked();
  if (painter) { painter.reset(); $('#paint').focus(); return; }
  startProve(); // the heart didn't load the first time: try again
});
$('#prove-back').addEventListener('click', () => { leaveProve(); globe?.start(); if (candidate) showPick(candidate); });

// ---- add me (with an invisible Cloudflare Turnstile check), then a dart lands on your place ----
let tsLoad = null;
function loadTurnstile() {
  return (tsLoad ??= new Promise((ok, fail) => {
    const s = Object.assign(document.createElement('script'), { src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', async: true });
    s.onload = ok;
    s.onerror = () => { tsLoad = null; s.remove(); fail(new Error('the person check didn’t load. try again')); };
    document.head.append(s);
  }));
}
async function humanToken(nonce, action = 'add', box = '#ts') {
  await loadTurnstile();
  return new Promise((ok, fail) => {
    let id;
    const done = (fn, v) => { clearTimeout(t); try { window.turnstile.remove(id); } catch { /* gone */ } fn(v); };
    const t = setTimeout(() => done(fail, new Error('the person check took too long. try again')), 20000);
    try {
      id = window.turnstile.render($(box), {
        sitekey: cfg.turnstile,
        action,
        cData: nonce,      // ties this check to this add flow; the server compares them
        callback: (token) => done(ok, token),
        'error-callback': () => { done(fail, new Error('we couldn’t check you’re a person. try again')); return true; },
      });
    } catch { done(fail, new Error('the person check isn’t set up yet')); }
  });
}
// "add me": back to the globe with a dart in your hand. throw it any way you like: it lands on your place
addMe.addEventListener('click', () => {
  if (!candidate || me || addMe.disabled) return;
  const p = candidate;
  leaveProve();
  globe?.start();
  globe?.pin(null);
  globe?.flyTo(p.lat, p.lon, zoomFor(p));
  show(null);
  say('throw it ♥');
  const ready = () => globe?.readyThrow(p, (gesture, landed) => submit(p, gesture, landed));
  if (globe) ready(); else hint.textContent = 'the globe didn’t load. try again';
});
async function submit(p, gesture, landed) {
  hint.textContent = '';
  const name = myName;
  try {
    const s = await newSession(false);
    if (!s) throw Object.assign(new Error('couldn’t reach be free. throw again'), { again: 'session' });
    const token = await humanToken(s.split('.')[1]);
    const r = await fetch('api/places', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: p.id, name, device: deviceToken(), token, session: s, proof: { ...proof, throw: gesture } }),
    });
    const data = await r.json();
    if (data.me) setMe(data.me);
    if (!r.ok) throw Object.assign(new Error(data.error), { again: data.again });
    await landed;
    session = null; // used
    const place = data.place;
    const known = places.find((x) => x.id === place.id);
    if (known) known.count = place.count; else places.push(place);
    rebuildOrder();
    jumpTo = lower(place.name);
    globe.addPlace(place, data.shape);
    globe.plant({ name, placeId: place.id, place: place.name, cc: place.cc, lat: place.lat, lon: place.lon });
    candidate = null; myName = null; $('#nm').value = ''; q.value = ''; results.replaceChildren();
    say('you’re on the map in ', placeLabel(place, title(place.name)), '. be free ♥');
  } catch (e) {
    await landed;
    globe?.drop();
    if (me) { say(already()); return; }
    hint.textContent = e.message || 'that didn’t work. throw again';
    if (e.again === 'prove') { candidate = p; startProve(); msg('#prove-msg', e.message, true); return; }
    if (e.again === 'session') newSession(true);
    globe?.readyThrow(p, (g, l) => submit(p, g, l));
  }
}
