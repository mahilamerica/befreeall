// "add your Language!" · "add YOUR Voice": anyone can record a short clip (up to 9s) in their language, from their
// country. When a place in that country comes up, its voices play; several people in the same country and language
// play together, all starting at once, every 9s. Sound is on from the start (sound.js; browsers wait for the first
// tap), ♪ turns it off. Recorded here as a plain WAV (16-bit mono, 22,050 Hz), so every browser can play every clip.
import { flagImg } from './flags.js';
import { langFlag } from './lang.js';

const $ = (s) => document.querySelector(s);
const MAX_MS = 9000, RATE = 22050, TOGETHER = 12;   // at most twelve voices at once
const TOP = ['en', 'zh', 'hi', 'es', 'ar'];          // the most spoken, first
const ISO = ('aa ab af ak am an ar as av ay az ba be bg bi bm bn bo br bs ca ce ch co cr cs cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu '
  + 'yue fil haw ceb hmn nan wuu bho mai mag awa chr nv smo tpi pap gsw nds sco').split(' ');
const NOT_A_COUNTRY = /^(Q[M-Z]|X[A-JL-Z]|ZZ|EU|EZ|UN|AA)$/;
const fold = (t) => String(t).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
const dn = (type, loc = 'en') => { try { return new Intl.DisplayNames([loc], { type, fallback: 'none' }); } catch { return null; } };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(Boolean)); return e; };

let LANGS = null, COUNTRIES = null;
function languages() {
  if (LANGS) return LANGS;
  const en = dn('language');
  const rows = [];
  for (const code of ISO) {
    const english = code === 'zh' ? 'Mandarin Chinese' : en?.of(code);
    if (!english) continue;
    let name = dn('language', code)?.of(code) || english;
    if (code === 'zh') name = '普通话';
    rows.push({ code, name, english, flag: langFlag(code), key: fold(`${name} ${english} ${code}`) });
  }
  const top = TOP.map((c) => rows.find((r) => r.code === c)).filter(Boolean);
  const rest = rows.filter((r) => !TOP.includes(r.code)).sort((a, b) => a.english.localeCompare(b.english, 'en'));
  return (LANGS = [...top, ...rest]);
}
function countries(first) {
  if (!COUNTRIES) {
    const en = dn('region');
    COUNTRIES = [];
    for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      const name = !NOT_A_COUNTRY.test(code) && en?.of(code);
      if (name) COUNTRIES.push({ code: code.toLowerCase(), name, key: fold(`${name} ${code}`) });
    }
    COUNTRIES.sort((x, y) => x.name.localeCompare(y.name, 'en'));
  }
  const top = first.map((c) => COUNTRIES.find((r) => r.code === c)).filter(Boolean);
  return [...new Set([...top, ...COUNTRIES])];
}

// a combobox: type to filter (names that start with it first), arrows to move, enter or tap to choose
function combo(input, ul, rowsOf, render, pick) {
  let rows = [], act = -1;
  const mark = () => {
    [...ul.children].forEach((li, i) => li.setAttribute('aria-selected', i === act));
    if (act >= 0) { input.setAttribute('aria-activedescendant', `${ul.id}-${act}`); ul.children[act].scrollIntoView({ block: 'nearest' }); }
    else input.removeAttribute('aria-activedescendant');
  };
  const list = () => {
    const q = fold(input.value.trim());
    rows = rowsOf().filter((r) => !q || r.key.includes(q));
    if (q) rows = rows.map((r, i) => [` ${r.key}`.includes(` ${q}`) ? 0 : 1, i, r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
    act = rows.length ? 0 : -1;
    ul.replaceChildren(...rows.map((r, i) => {
      const li = el('li', { id: `${ul.id}-${i}` }, ...render(r));
      li.setAttribute('role', 'option'); li.dataset.i = i;
      return li;
    }));
    ul.scrollTop = 0;
    mark();
  };
  input.addEventListener('input', list);
  input.addEventListener('keydown', (e) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length) { e.preventDefault(); act = (act + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length; mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (rows[act]) pick(rows[act]); }
  });
  ul.addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) pick(rows[+li.dataset.i]); });
  return { list };
}

// "be kind be true be silly be you": when speech-to-text hears it, only that part is kept
const SLOGAN = ['be', 'kind', 'be', 'true', 'be', 'silly', 'be', 'you'];
export function findSlogan(words) {
  const w = (words || []).map((x) => ({ ...x, n: fold(x.word).replace(/[^a-z]/g, '') })).filter((x) => x.n);
  let best = null;
  for (let i = 0; i < w.length; i++) {
    if (w[i].n !== 'be') continue;
    let hits = 0, last = i;
    for (let k = 0; k < SLOGAN.length && i + k < w.length; k++) if (w[i + k].n === SLOGAN[k]) { hits++; last = i + k; }
    if (hits >= 6 && (!best || hits > best.hits)) best = { hits, start: w[i].start, end: w[last].end };
  }
  return best;
}
// 16-bit mono WAV at RATE, loudest point at 90%; from s0 to s1 seconds when given
function wav(chunks, from, s0 = 0, s1 = Infinity) {
  const whole = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0; for (const c of chunks) { whole.set(c, o); o += c.length; }
  const all = whole.subarray(Math.max(0, Math.floor(s0 * from)), Math.min(whole.length, Math.ceil(s1 * from)));
  const n = Math.min(Math.floor((all.length * RATE) / from), Math.floor((RATE * MAX_MS) / 1000));
  let peak = 0; for (const v of all) peak = Math.max(peak, Math.abs(v));
  const gain = peak > 0.001 ? 0.9 / peak : 1;
  const buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf);
  const str = (at, s) => { for (let i = 0; i < 4; i++) d.setUint8(at + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, RATE, true);
  d.setUint32(28, RATE * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); str(36, 'data'); d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const x = (i * from) / RATE, j = Math.floor(x), f = x - j;
    const v = ((all[j] || 0) * (1 - f) + (all[j + 1] || 0) * f) * gain;
    d.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true);
  }
  return { blob: new Blob([buf], { type: 'audio/wav' }), ms: Math.round((n / RATE) * 1000) };
}

export function createVoices({ sound, every = 9000, deviceToken, humanToken, place, hasCountry }) {
  // ---------- playing: the shown place's country, everyone in one language together ----------
  let list = [], cur = null, timer = 0, run = 0, playing = [];
  const cache = new Map();
  fetch('api/voices').then((r) => (r.ok ? r.json() : [])).then((v) => { list = v; play(); }).catch(() => {});
  function group() {
    const mine = cur ? list.filter((v) => v.cc === cur.cc) : [];
    if (!mine.length) return [];
    const by = new Map();
    for (const v of mine) by.set(v.lang, [...(by.get(v.lang) || []), v]);
    return (by.get(cur.lang) || [...by.values()].sort((a, b) => b.length - a.length)[0]).slice(0, TOGETHER);
  }
  function decode(ctx, id) {
    if (!cache.has(id)) {
      cache.set(id, fetch(`api/voices/${id}`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('gone'))))
        .then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)))
        .catch(() => { cache.delete(id); return null; }));
    }
    return cache.get(id);
  }
  function hush() {
    for (const { src, g } of playing) {
      try { g.gain.setTargetAtTime(0, g.context.currentTime, 0.08); src.stop(g.context.currentTime + 0.5); } catch { /* done */ }
    }
    playing = [];
  }
  async function play() {
    const a = sound.voices(), g = group();
    if (!a || !g.length || recording) return;
    const mine = ++run;
    const bufs = (await Promise.all(g.map((v) => decode(a.ctx, v.id)))).filter(Boolean);
    if (mine !== run || !bufs.length || !sound.voices()) return;
    hush();
    const t = a.ctx.currentTime + 0.06, level = 0.9 / Math.sqrt(bufs.length); // all at the same moment: they harmonize
    for (const b of bufs) {
      const src = a.ctx.createBufferSource(), gn = a.ctx.createGain();
      src.buffer = b; gn.gain.value = level;
      src.connect(gn).connect(a.out);
      src.start(t);
      playing.push({ src, g: gn });
    }
  }
  function at(p, lang) { // a place is showing: its voices now, and again every 9s while it stays
    cur = p?.cc ? { cc: String(p.cc).toLowerCase(), lang } : null;
    run++; hush(); clearInterval(timer);
    if (!cur) return;
    play();
    timer = setInterval(play, every);
  }
  sound.onChange((on) => { if (on) play(); else { run++; hush(); } });

  // ---------- adding: language, country, record, paint the heart, add my voice ----------
  const dlg = $('#voice'), h2 = $('#voice-title');
  const steps = ['#v-lang', '#v-country', '#v-rec', '#v-prove', '#v-done'];
  let lang = null, cc = null, clip = null, recording = false, session = null, sessionAt = 0, painter = null, proof = null;
  const say = (sel, t, bad = false) => { const m = $(sel); m.textContent = t; m.classList.toggle('bad', bad && !!t); };
  function step(sel, focus) {
    for (const s of steps) $(s).hidden = s !== sel;
    h2.textContent = sel === '#v-lang' ? 'add your Language!' : 'add YOUR Voice';
    if (focus) $(focus).focus();
  }
  const langCombo = combo($('#vl'), $('#vl-list'), languages, (r) => [flagImg({ cc: r.flag }), el('span', { className: 'nat', textContent: r.name, lang: r.code, dir: 'auto' }),
    r.english !== r.name ? el('small', { textContent: r.english, lang: 'en' }) : null], (r) => { lang = r; $('#vc').value = ''; countryCombo.list(); step('#v-country', '#vc'); });
  const guess = () => {
    const shown = String(place()?.cc || '').toLowerCase();
    const mine = (navigator.languages || []).map((l) => (l.split('-')[1] || '').toLowerCase()).filter((x) => /^[a-z]{2}$/.test(x));
    return [...new Set([...mine, shown].filter(Boolean))];
  };
  const countryCombo = combo($('#vc'), $('#vc-list'), () => countries(guess()), (r) => [flagImg({ cc: r.code }), el('span', { className: 'nat', textContent: r.name })],
    (r) => { cc = r; showRec(); });

  function open(fromMic) {
    if (dlg.open) return;
    if (store.get('befree.voice')) { dlg.showModal(); step('#v-done'); doneText(JSON.parse(store.get('befree.voice'))); return; }
    session = null; newSession();
    dlg.showModal();
    if (fromMic && lang && cc) { showRec(); return; }
    $('#vl').value = '';
    langCombo.list();
    step('#v-lang', '#vl');
  }
  function newSession() {
    if (session && Date.now() - sessionAt < 10 * 60 * 1000) return session;
    sessionAt = Date.now();
    return (session = fetch('api/session', { cache: 'no-store' }).then((r) => r.json()).then((j) => j.session || null).catch(() => null));
  }
  function showRec() {
    $('#v-chosen').replaceChildren(...[flagImg({ cc: cc.code }), el('span', { textContent: `${cc.name} · ${lang.name}` })].filter(Boolean));
    $('#v-next').disabled = !clip; $('#v-play').hidden = !clip;
    if (!clip) $('#v-heard').textContent = '';
    say('#v-msg', clip ? 'listen back, or record again' : 'tap the microphone and say or sing anything, up to 9 seconds');
    step('#v-rec', '#v-mic');
  }

  // record: the microphone only while the button is lit, never otherwise
  let stream = null, rctx = null, proc = null, chunks = [], started = 0, tick = 0;
  async function startRec() {
    if (!navigator.mediaDevices?.getUserMedia) { say('#v-msg', 'this browser can’t record. try another one', true); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch { say('#v-msg', 'we need your microphone for this. allow it and tap again', true); return; }
    run++; hush(); recording = true;
    if ('audioSession' in navigator) navigator.audioSession.type = 'play-and-record';
    rctx = new (window.AudioContext || window.webkitAudioContext)();
    await rctx.resume().catch(() => {});
    const src = rctx.createMediaStreamSource(stream);
    proc = rctx.createScriptProcessor(4096, 1, 1);
    chunks = [];
    proc.onaudioprocess = (e) => { chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
    src.connect(proc); proc.connect(rctx.destination); // (outputs silence; needed for it to run)
    started = performance.now();
    const mic = $('#v-mic');
    mic.classList.add('rec'); mic.setAttribute('aria-pressed', 'true'); mic.setAttribute('aria-label', 'stop recording');
    const left = () => { const s = Math.max(0, Math.ceil((MAX_MS - (performance.now() - started)) / 1000)); $('#v-left').textContent = s; if (s <= 0) stopRec(); };
    left(); tick = setInterval(left, 200);
    say('#v-msg', 'recording… tap to stop');
  }
  function stopRec() {
    if (!recording) return;
    clearInterval(tick);
    recording = false;
    const from = rctx.sampleRate;
    try { proc.disconnect(); } catch { /* gone */ }
    stream.getTracks().forEach((t) => t.stop());
    rctx.close().catch(() => {});
    if ('audioSession' in navigator) navigator.audioSession.type = 'ambient';
    const mic = $('#v-mic');
    mic.classList.remove('rec'); mic.setAttribute('aria-pressed', 'false'); mic.setAttribute('aria-label', 'record');
    $('#v-left').textContent = '';
    const w = wav(chunks, from);
    if (w.ms < 1000) { clip = null; showRec(); say('#v-msg', 'a little longer, please. tap to record again', true); return; }
    clip = w;
    showRec();
    hearIt(chunks, from);
  }
  // speech to text: show what it heard; if it's "be kind be true be silly be you", keep just that part
  async function hearIt(raw, from) {
    const next = $('#v-next'), heard = $('#v-heard');
    next.disabled = true;
    heard.textContent = 'listening…';
    const mine = clip;
    try {
      const s = await newSession();
      const r = await fetch('api/voices/hear', { method: 'POST', headers: { 'content-type': 'audio/wav', 'x-session': s || '' }, body: clip.blob, signal: AbortSignal.timeout(12000) });
      const h = await r.json();
      if (clip !== mine) return;           // recorded again meanwhile
      if (!r.ok || !h.text) { heard.textContent = ''; return; }
      const line = findSlogan(h.words);
      if (line) {
        clip = wav(raw, from, Math.max(0, line.start - 0.15), line.end + 0.3);
        heard.textContent = 'we heard “be kind be true be silly be you” ♥ we kept just that';
      } else heard.textContent = `we heard “${h.text}”`;
    } catch { if (clip === mine) heard.textContent = ''; }
    finally { if (clip) next.disabled = false; }
  }
  $('#v-mic').addEventListener('click', () => (recording ? stopRec() : startRec()));
  let preview = null;
  $('#v-play').addEventListener('click', () => {
    if (!clip) return;
    preview?.pause();
    preview = new Audio(URL.createObjectURL(clip.blob));
    preview.play().catch(() => {});
  });
  $('#v-next').addEventListener('click', async () => {
    if (!clip) return;
    step('#v-prove', '#v-prove-q');
    lock();
    try {
      if (!painter) {
        const { createPaint } = await import('./paint.js');
        painter = await createPaint($('#v-paint'), { onDone: painted });
      } else { painter.reset(); painter.start(); }
    } catch { say('#v-pmsg', 'the heart didn’t load. go back and try again', true); }
  });
  function lock() { $('#v-send').disabled = true; $('#v-paint').hidden = false; $('#v-heart').hidden = true; say('#v-pmsg', ''); }
  function painted() {
    proof = painter?.stats() || null;
    $('#v-paint').hidden = true; $('#v-heart').hidden = false;
    $('#v-send').disabled = false;
    say('#v-pmsg', 'there it is ♥');
    $('#v-send').focus({ preventScroll: true });
  }
  $('#v-back').addEventListener('click', () => step('#v-country', '#vc'));
  $('#v-prove-back').addEventListener('click', () => { painter?.stop(); showRec(); });
  $('#v-send').addEventListener('click', async () => {
    const send = $('#v-send');
    if (send.disabled) return;
    send.disabled = true; send.textContent = 'adding…';
    try {
      const s = await newSession();
      if (!s) throw new Error('couldn’t reach be free. try again');
      const token = await humanToken(s.split('.')[1], 'voice', '#v-ts');
      const fd = new FormData();
      fd.append('meta', JSON.stringify({ cc: cc.code, lang: lang.code, device: deviceToken(), session: s, token, proof }));
      fd.append('audio', clip.blob, 'voice.wav');
      const r = await fetch('api/voices', { method: 'POST', body: fd });
      const data = await r.json().catch(() => ({}));
      session = null; // used, or refused: either way a fresh one next time
      if (!r.ok) throw Object.assign(new Error(data.error || 'that didn’t work. try again'), { again: data.again });
      if (data.status === 'ok') list.unshift({ id: data.id, cc: data.cc, lang: data.lang });
      const mine = { cc: cc.code, country: cc.name, lang: lang.name };
      store.set('befree.voice', JSON.stringify(mine));
      painter?.stop();
      step('#v-done');
      doneText(mine);
      if (cur?.cc === cc.code) play();
    } catch (e) {
      say('#v-pmsg', e.message, true);
      newSession();
      if (e.again === 'record') { clip = null; showRec(); say('#v-msg', e.message, true); }
      else if (e.again === 'prove') { lock(); painter?.reset(); say('#v-pmsg', e.message, true); }
    } finally { send.textContent = 'add my voice'; if (!$('#v-paint').hidden) send.disabled = true; else send.disabled = false; }
  });
  function doneText(m) {
    $('#v-done-flag').replaceChildren(...[flagImg({ cc: m.cc })].filter(Boolean));
    $('#v-done-text').textContent = hasCountry(m.cc)
      ? `your voice is on be free ♥ it plays in ${m.lang} whenever ${m.country} comes up`
      : `your voice is on be free ♥ add your Home too, so ${m.country} comes up and your voice plays`;
    $('#v-done-text').focus();
  }
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };
  dlg.addEventListener('close', () => { if (recording) stopRec(); painter?.stop(); preview?.pause(); });
  $('#voice-close').addEventListener('click', () => dlg.close());
  $('#add-lang').addEventListener('click', () => open(false));
  $('#add-voice').addEventListener('click', () => open(true));
  return { at };
}
