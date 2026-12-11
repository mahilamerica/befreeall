// The mic: press it and you have 9 seconds to say anything, in any language. No picking, no instructions, no
// second chances: after 9 seconds it's on the site. Tapping the mic while it records mutes you, but the 9 seconds
// keep running. The server hears the language (speech to text) and writes the words in their own script; the
// country is the connection's. Then it plays once, live, for everyone on the site right then, its words softly
// under the row, and never again: pressing the mic is stepping onto a stage. Sound is on from the start (sound.js; browsers wait for the first tap).
// Recorded here as a plain WAV (16-bit mono, 22,050 Hz), so every browser can play every clip.
const $ = (s) => document.querySelector(s);
const MAX_MS = 9000, RATE = 22050;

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

export function createVoices({ sound, every = 9000, deviceToken, humanToken }) {
  // ---------- playing: the shown place's country, everyone in one language together ----------
  let run = 0, playing = [];
  const cache = new Map();
  // the welcome (Mahil's intro, set in /admin): plays once when sound starts, at the phone's own volume.
  // its own little toggle beside ♪, remembered here
  let welcome = null, welcomed = false;
  const wBtn = $('#welcome');
  let welcomeOn = (() => { try { return localStorage.getItem('befree.welcome') !== '0'; } catch { return true; } })();
  const showW = () => { wBtn.setAttribute('aria-pressed', String(welcomeOn)); wBtn.classList.toggle('on', welcomeOn); };
  wBtn.addEventListener('click', () => {
    welcomeOn = !welcomeOn;
    try { localStorage.setItem('befree.welcome', welcomeOn ? '1' : '0'); } catch { /* private mode */ }
    showW();
    if (!welcomeOn) { welcomeSrc?.stop(); welcomeSrc = null; said.classList.remove('on'); } else { welcomed = false; greet(); }
  });
  showW();
  let welcomeSrc = null;
  async function greet() {
    const a = sound.voices();
    if (!a || !welcome || welcomed || !welcomeOn || recording) return;
    welcomed = true;
    const b = await decode(a.ctx, welcome.id);
    if (!b || !welcomeOn || !sound.voices()) return;
    run++; hush(); // the welcome first, alone
    const src = a.ctx.createBufferSource();
    src.buffer = b; src.connect(a.ctx.destination); // full volume: the phone's own
    src.start(a.ctx.currentTime + 0.1);
    welcomeSrc = src;
    caption([welcome], b.duration * 1000);
    src.onended = () => { if (welcomeSrc === src) welcomeSrc = null; };
  }
  let off = false; // no voice storage on this site (x-voices: off): no mic, no stage
  fetch('api/voices').then((r) => {
    if (r.headers.get('x-voices') === 'off') { off = true; clearTimeout(poll); mic.hidden = true; return []; }
    return r.ok ? r.json() : [];
  }).then((v) => {
    welcome = v.find((x) => x.f) || null;
    wBtn.hidden = !welcome;
    greet();
  }).catch(() => {});
  // ---------- the stage: a new voice plays once, live, for everyone here right now. never again ----------
  // (several at once play together, starting at the same moment, so they harmonize)
  const POLL = 4000;
  let last = null, poll = 0;
  async function listen() {
    clearTimeout(poll);
    if (off || document.hidden) return;
    try {
      const r = await fetch(`api/voices/live${last == null ? '' : `?after=${last}`}`, { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json();
        const fresh = last == null ? [] : j.voices;   // you arrived just now: the stage starts from here
        if (r.headers.get('x-voices') === 'off') { off = true; mic.hidden = true; return; }
        last = j.last;
        if (fresh.length) play(fresh);                // missed it (sound off, away)? it's gone: that's live
      }
    } catch { /* offline a moment */ }
    poll = setTimeout(listen, POLL);
  }
  listen();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) listen(); });
  function decode(ctx, id) {
    if (!cache.has(id)) {
      cache.set(id, fetch(`api/voices/${id}`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('gone'))))
        .then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)))
        .catch(() => { cache.delete(id); return null; }));
    }
    return cache.get(id);
  }
  // their words, softly under the row, while they play (each in its own language and direction)
  const said = $('#said');
  let saidT = 0;
  function caption(vs, ms) {
    clearTimeout(saidT);
    const lines = vs.filter((v) => v.text).slice(0, 3).map((v) => Object.assign(document.createElement('span'), { textContent: v.text, lang: v.lang === 'und' ? '' : v.lang, dir: 'auto' }));
    said.replaceChildren(...lines);
    said.classList.toggle('on', lines.length > 0);
    saidT = setTimeout(() => said.classList.remove('on'), ms + 600);
  }
  function hush() {
    said.classList.remove('on');
    for (const { src, g } of playing) {
      try { g.gain.setTargetAtTime(0, g.context.currentTime, 0.08); src.stop(g.context.currentTime + 0.5); } catch { /* done */ }
    }
    playing = [];
  }
  async function play(g) {
    const a = sound.voices();
    if (!a || !g?.length || recording || welcomeSrc) return; // never over the welcome or your own recording
    const mine = ++run;
    const bufs = (await Promise.all(g.map((v) => decode(a.ctx, v.id)))).filter(Boolean);
    if (mine !== run || !bufs.length || !sound.voices()) return;
    hush();
    caption(g, Math.max(...bufs.map((b) => b.duration)) * 1000);
    const t = a.ctx.currentTime + 0.06, level = 0.9 / Math.sqrt(bufs.length); // all at the same moment: they harmonize
    for (const b of bufs) {
      const src = a.ctx.createBufferSource(), gn = a.ctx.createGain();
      src.buffer = b; gn.gain.value = level;
      src.connect(gn).connect(a.out);
      src.start(t);
      playing.push({ src, g: gn });
    }
    for (const v of g) cache.delete(v.id);           // played: never again
  }
  function at() { /* voices are live now, not tied to the place showing */ }
  sound.onChange((on) => { if (on) greet(); else { run++; hush(); welcomeSrc?.stop(); welcomeSrc = null; } });

  // ---------- the mic: 9 seconds, always. tap again to mute (the clock keeps going). then it's on the site ----------
  const mic = $('#mic'), ring = $('#mic-ring');
  let recording = false, muted = false, stream = null, rctx = null, proc = null, chunks = [], started = 0, raf = 0, session = null;
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) return refuse();
    session = fetch('api/session', { cache: 'no-store' }).then((r) => r.json()).then((j) => j.session || null).catch(() => null);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch { return refuse(); }
    run++; hush(); welcomeSrc?.stop(); welcomeSrc = null;
    recording = true; muted = false;
    if ('audioSession' in navigator) navigator.audioSession.type = 'play-and-record';
    rctx = new (window.AudioContext || window.webkitAudioContext)();
    await rctx.resume().catch(() => {});
    const src = rctx.createMediaStreamSource(stream);
    proc = rctx.createScriptProcessor(4096, 1, 1);
    chunks = [];
    proc.onaudioprocess = (e) => { const d = e.inputBuffer.getChannelData(0); chunks.push(muted ? new Float32Array(d.length) : new Float32Array(d)); };
    src.connect(proc); proc.connect(rctx.destination); // (outputs silence; needed for it to run)
    started = performance.now();
    mic.classList.add('rec'); mic.setAttribute('aria-pressed', 'true'); mic.setAttribute('aria-label', 'recording. tap to mute');
    const tick = () => {
      const left = MAX_MS - (performance.now() - started);
      ring.style.setProperty('--p', String(Math.min(1, 1 - left / MAX_MS)));
      if (left <= 0) finish(); else raf = requestAnimationFrame(tick);
    };
    tick();
  }
  function refuse() { mic.classList.remove('no'); void mic.offsetWidth; mic.classList.add('no'); }
  async function finish() {
    cancelAnimationFrame(raf);
    recording = false;
    const from = rctx.sampleRate;
    try { proc.disconnect(); } catch { /* gone */ }
    stream.getTracks().forEach((t) => t.stop());
    rctx.close().catch(() => {});
    if ('audioSession' in navigator) navigator.audioSession.type = 'ambient';
    mic.classList.remove('rec', 'muted'); mic.classList.add('sending');
    mic.setAttribute('aria-pressed', 'false'); mic.setAttribute('aria-label', 'use your voice');
    ring.style.setProperty('--p', '0');
    const clip = wav(chunks, from);
    try {
      const s = await session;
      const wait = 5200 - (Date.now() - Number(String(s).split('.')[0])); // a session is good from 5s on
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      const token = await humanToken(String(s).split('.')[1], 'voice', '#v-ts');
      const fd = new FormData();
      fd.append('meta', JSON.stringify({ device: deviceToken(), session: s, token }));
      fd.append('audio', clip.blob, 'voice.wav');
      const r = await fetch('api/voices', { method: 'POST', body: fd });
      const v = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(v.error);
      listen();                                       // you're on stage: everyone here hears it now, you too
      mic.classList.add('sent'); setTimeout(() => mic.classList.remove('sent'), 1600);
    } catch { refuse(); }
    finally { mic.classList.remove('sending'); }
  }
  mic.addEventListener('click', () => {
    if (mic.classList.contains('sending')) return;
    if (!recording) { start(); return; }
    muted = !muted;                                   // mute or unmute; the 9 seconds keep going
    mic.classList.toggle('muted', muted);
    mic.setAttribute('aria-label', muted ? 'muted. tap to unmute' : 'recording. tap to mute');
  });
  return { at };
}
