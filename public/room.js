// befreeall.com: one live voice room for the whole world. Black, the heart, no words. The heart is the mic.
// Everyone here hears everyone speaking, live (WebRTC through Cloudflare Realtime). Press the heart to speak (finger, mouse,
// pen or keyboard), for as long as you like; press it again to stop. It breathes while anyone is speaking. Browsers stay silent until the first tap, so the first tap anywhere opens
// your ears. Who is speaking comes from a Durable Object over a WebSocket (src/worker.js, class Room).
const $ = (s) => document.querySelector(s);
const cfg = window.BEFREE || {};
const ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }];
const MAX_HEAR = 16;                   // the newest 16 speakers at once: beyond that it's noise, and data
const heart = $('#room-heart'), mic = heart, status = $('#room-status');
const post = (path, body) => fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) })
  .then((r) => r.json()).catch(() => ({}));
const tell = (t) => { status.textContent = t; };   // for screen readers only

// ---------- who's speaking ----------
let ws = null, speakers = [], me = null;
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/room/ws`);
  ws.onopen = () => { if (me) ws.send(JSON.stringify({ t: 'me', id: me.id, key: me.key })); };
  ws.onmessage = (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.t === 'speakers') { speakers = m.list || []; heart.classList.toggle('live', speakers.length > 0); sync(); }
    if (m.t === 'kicked' && me && m.id === me.id) stopMic();
  };
  ws.onclose = () => setTimeout(connect, 2000 + Math.random() * 3000);
}
connect();

// ---------- listening: one connection, a track per speaker ----------
let ears = false, listen = null, queue = Promise.resolve();
const audios = new Map(), midTrack = new Map();
function unlock() {
  if (ears) return;
  ears = true;
  for (const a of audios.values()) a.play().catch(() => {});
  sync();
}
addEventListener('pointerdown', unlock, { capture: true });
addEventListener('keydown', unlock, { capture: true });

function sync() {
  if (!ears) return;
  const want = speakers.filter((s) => s.trackName !== me?.trackName).slice(-MAX_HEAR);
  const keep = new Set(want.map((s) => s.trackName));
  for (const [name, a] of audios) if (!keep.has(name)) { a.pause(); a.srcObject = null; audios.delete(name); }
  const fresh = want.filter((s) => !audios.has(s.trackName) && ![...midTrack.values()].includes(s.trackName));
  if (fresh.length) queue = queue.then(() => pull(fresh)).catch(() => {});
}
async function ensureListen() {
  if (listen) return listen;
  const r = await post('api/room/listen');
  if (!r.sessionId || !r.cap) return null;
  const pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' });
  pc.ontrack = (e) => {
    const name = midTrack.get(e.transceiver.mid);
    if (!name || !speakers.some((s) => s.trackName === name)) return;
    const a = new Audio();
    a.autoplay = true;
    a.srcObject = new MediaStream([e.track]);
    a.play().catch(() => {});
    audios.set(name, a);
  };
  listen = { pc, sessionId: r.sessionId, cap: r.cap };
  return listen;
}
async function pull(list) {
  const l = await ensureListen();
  if (!l) return;
  const r = await post('api/room/pull', { sessionId: l.sessionId, cap: l.cap, tracks: list.map((s) => ({ sessionId: s.sessionId, trackName: s.trackName })) });
  for (const t of r.tracks || []) if (t.mid && !t.error) midTrack.set(t.mid, t.trackName);
  if (r.requiresImmediateRenegotiation && r.sessionDescription) {
    await l.pc.setRemoteDescription(r.sessionDescription);
    const answer = await l.pc.createAnswer();
    await l.pc.setLocalDescription(answer);
    await post('api/room/renegotiate', { sessionId: l.sessionId, cap: l.cap, sdp: answer.sdp });
  }
}

// ---------- speaking: press the heart, the world hears you. press it again to stop ----------
let speak = null, session = null, busy = false;
const newSession = () => (session = fetch('api/session', { cache: 'no-store' }).then((r) => r.json()).then((j) => j.session || null).catch(() => null));
newSession();
function nope() { mic.classList.remove('no'); void mic.offsetWidth; mic.classList.add('no'); }
async function startMic() {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch { nope(); tell('the microphone is off. allow it to speak'); return; }
  const pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' });
  const tr = pc.addTransceiver(stream.getAudioTracks()[0], { direction: 'sendonly' });
  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    let s = await session;
    const wait = 5200 - (Date.now() - Number(String(s).split('.')[0])); // a session is good from 5s on
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const token = await human(String(s).split('.')[1]);
    const r = await post('api/room/speak', { session: s, token, sdp: offer.sdp, mid: tr.mid });
    newSession();
    if (!r.sdp) throw new Error(r.error || 'not ready');
    await pc.setRemoteDescription({ type: 'answer', sdp: r.sdp });
    speak = { pc, stream };
    me = { id: r.id, key: r.key, trackName: r.trackName };
    if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'me', id: me.id, key: me.key }));
    mic.classList.add('on'); mic.setAttribute('aria-pressed', 'true'); mic.setAttribute('aria-label', 'your microphone is on and the world hears you. press the heart to stop');
    tell('you’re live');
    sync();
  } catch {
    stream.getTracks().forEach((t) => t.stop()); pc.close(); nope();
  }
}
function stopMic() {
  if (me) { const body = JSON.stringify({ id: me.id, key: me.key }); navigator.sendBeacon?.('api/room/stop', new Blob([body], { type: 'application/json' })) || post('api/room/stop', JSON.parse(body)); }
  speak?.stream.getTracks().forEach((t) => t.stop());
  speak?.pc.close();
  speak = null; me = null;
  mic.classList.remove('on'); mic.setAttribute('aria-pressed', 'false'); mic.setAttribute('aria-label', 'speak to the world: press the heart to turn your microphone on');
  tell('');
}
// one click event covers finger, mouse, pen, and Enter/Space on the keyboard, and never fires twice
mic.addEventListener('click', async () => {
  unlock();
  if (busy) return;
  busy = true;
  try { if (speak) stopMic(); else await startMic(); } finally { busy = false; }
});
addEventListener('pagehide', () => { if (speak) stopMic(); });

// ---------- the invisible person check (Cloudflare Turnstile), once each time you open the mic ----------
let tsLoad = null;
function human(nonce) {
  tsLoad ??= window.turnstile ? Promise.resolve() : new Promise((ok, fail) => {
    const s = Object.assign(document.createElement('script'), { src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', async: true });
    s.onload = ok; s.onerror = () => { tsLoad = null; fail(new Error('no check')); };
    document.head.append(s);
  });
  return tsLoad.then(() => new Promise((ok, fail) => {
    let id;
    const done = (fn, v) => { clearTimeout(t); try { window.turnstile.remove(id); } catch { /* gone */ } fn(v); };
    const t = setTimeout(() => done(fail, new Error('slow')), 20000);
    try {
      id = window.turnstile.render($('#ts'), { sitekey: cfg.turnstile, action: 'speak', cData: nonce, callback: (k) => done(ok, k), 'error-callback': () => { done(fail, new Error('no')); return true; } });
    } catch (e) { done(fail, e); }
  }));
}
