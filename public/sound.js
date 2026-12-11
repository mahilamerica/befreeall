// Soft piano notes for the opening, made here with Web Audio (no sound files), and people's voices (voices.js).
// On from the start; browsers keep a page quiet until its first tap or key, so it begins then. ♪ turns it off;
// the choice stays in this browser. Each typed letter is a note on C major pentatonic over two octaves (a–z low to
// high), a word's first letter a little louder, so every word is its own small melody; the heart's fade, a low chord.
// "ambient" audio: it mixes with other sound and stays quiet when the phone's mute switch is on.
const PENTA = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0]; // C4 D4 E4 G4 A4 C5 D5 E5 G5 A5
const CHORD = [130.81, 196.0, 261.63, 329.63];                                                // C3 G3 C4 E4
const KEY = 'befree.sound', VOLUME = 0.05, AHEAD = 0.45;                                      // s of notes queued ahead

const pitch = (ch) => {
  const c = ch.toLowerCase();
  return PENTA[c >= 'a' && c <= 'z' ? Math.floor(((c.charCodeAt(0) - 97) * PENTA.length) / 26) : (c.codePointAt(0) || 0) % PENTA.length];
};

export function createSound(button) {
  const save = (v) => { try { localStorage.setItem(KEY, v); } catch { /* private mode */ } };
  let on = (() => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } })();
  let ctx = null, master = null, bus = null, voiceBus = null, score = [], next = 0, timer = 0;
  const changed = new Set();          // voices.js listens: sound came on (and is running), or went off
  const tell = () => { for (const f of changed) f(on && ctx?.state === 'running'); };

  function ensure() { // only ever inside a tap or a key press: browsers start audio then
    if (ctx) return ctx.state === 'running' ? Promise.resolve() : ctx.resume().catch(() => {});
    if ('audioSession' in navigator) navigator.audioSession.type = 'ambient';
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return Promise.resolve();
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = VOLUME;
    master.connect(ctx.destination);
    voiceBus = ctx.createDynamicsCompressor();          // voices: louder than the notes, gently evened out together
    voiceBus.threshold.value = -18; voiceBus.ratio.value = 3;
    voiceBus.connect(ctx.destination);
    return ctx.resume().catch(() => {});
  }
  function piano(t, f, vel, out) { // a soft struck string: a quick attack, a long fall, the brightness fading first
    const g = ctx.createGain(), lp = ctx.createBiquadFilter();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(f * 6, t);
    lp.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.6);
    for (const [m, a, type] of [[1, 1, 'triangle'], [2, 0.22, 'sine'], [3, 0.06, 'sine']]) {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = type; o.frequency.value = f * m; og.gain.value = a;
      o.connect(og).connect(lp);
      o.start(t); o.stop(t + 1.25);
    }
    lp.connect(g).connect(out);
  }
  function chord(t, out) { // gentle and low: it swells in with the heart and dies away
    for (const f of CHORD) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.4);
      o.connect(g).connect(out);
      o.start(t); o.stop(t + 3.5);
    }
  }
  function pump() { // queue the notes due in the next moment; the rest wait their turn
    clearTimeout(timer);
    if (!on || !ctx || ctx.state !== 'running') return;
    const now = performance.now();
    while (next < score.length && score[next].at <= now + AHEAD * 1000) {
      const n = score[next++];
      if (n.at < now - 40) continue;                       // already gone by: never a late pile of notes
      const t = ctx.currentTime + Math.max(0, (n.at - now) / 1000);
      if (n.chord) chord(t, bus); else if (n.ch.trim()) piano(t, pitch(n.ch), n.first ? 0.75 : 0.5, bus);
    }
    if (next < score.length) timer = setTimeout(pump, 150);
  }
  function restart() { // a new score (the opening, or a replay in another language): the old notes fall silent
    if (!ctx) return;
    if (bus) { bus.gain.setTargetAtTime(0, ctx.currentTime, 0.03); const old = bus; setTimeout(() => old.disconnect(), 400); }
    bus = ctx.createGain();
    bus.connect(master);
    const now = performance.now();
    next = score.findIndex((n) => n.at >= now - 40);
    if (next < 0) next = score.length;
    pump();
  }
  function show() { button.setAttribute('aria-pressed', String(on)); button.classList.toggle('on', on); }

  button.addEventListener('click', () => {
    on = !on;
    save(on ? '1' : '0');
    show();
    if (!on) { clearTimeout(timer); ctx?.suspend(); tell(); return; }
    ensure().then(() => {
      if (!ctx) return;
      restart();
      tell();
      piano(ctx.currentTime + 0.02, PENTA[5], 0.45, bus);      // a single soft note: sound is on
    });
  });
  // sound was left on: it starts with the visitor's first tap or key (browsers keep pages quiet until then)
  if (on) {
    const first = () => { removeEventListener('pointerdown', first, true); removeEventListener('keydown', first, true); ensure().then(() => { restart(); tell(); }); };
    addEventListener('pointerdown', first, true);
    addEventListener('keydown', first, true);
  }
  document.addEventListener('visibilitychange', () => {
    if (!ctx || !on) return;
    if (document.hidden) { clearTimeout(timer); ctx.suspend(); tell(); } else ctx.resume().then(() => { restart(); tell(); }).catch(() => {});
  });
  show();
  return {
    play(notes) { score = [...notes].sort((a, b) => a.at - b.at); restart(); },
    // for voices.js: the audio context and where voices go, only while sound is on and running
    voices() { return on && ctx?.state === 'running' ? { ctx, out: voiceBus } : null; },
    onChange(f) { changed.add(f); },
  };
}
