// "prove it ♥": paint the logo heart. A faint outline of the exact heart (found from heart.png's red pixels:
// the file has no transparency) and a soft brush in the logo's exact red. Paint outside the outline fades away.
// When about 70% of the heart is covered, onDone() runs. Mouse, finger, stylus, trackpad, or the keyboard.
export const RED = '#fb0102'; // the logo's red, sampled from heart.png (its most common red pixel)
const RGB = '251,1,2';
const W = 581, H = 805;       // heart.png
const DONE_AT = 0.7;

export async function createPaint(canvas, { onDone, onProgress, src = 'heart.png' } = {}) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ctx = canvas.getContext('2d');
  const layer = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  let cw = 0, ch = 0, dpr = 1, mask, outline, paint, fade, raf = 0, done = false, live = true;
  let small, smallMask, maskCells = 0, lastCheck = 0;
  let cursor = null, keyCursor = false;
  // a short summary of how it was painted, for the server's person check (no picture of it is ever sent)
  let st, lastCoverage = 0;
  const fresh = () => ({ strokes: 0, points: 0, keys: 0, shown: performance.now(), first: 0, doneAt: 0, dts: [], vs: [], lastT: 0, lastP: null });
  st = fresh();
  function note(t, p) {
    st.points++;
    st.first ||= t;
    if (st.lastT && t > st.lastT && st.dts.length < 5000) {
      const dt = t - st.lastT;
      st.dts.push(dt);
      if (st.lastP) st.vs.push(Math.hypot(p[0] - st.lastP[0], p[1] - st.lastP[1]) / dt);
    }
    st.lastT = t; st.lastP = p;
  }
  const cv = (a) => { if (a.length < 2) return 0; const m = a.reduce((x, y) => x + y, 0) / a.length; return m ? Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length) / m : 0; };

  function build() {
    const box = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = Math.max(1, Math.round(box.width * dpr)); ch = Math.max(1, Math.round(box.height * dpr));
    canvas.width = cw; canvas.height = ch;
    // the heart's shape: its red pixels, scaled to this canvas
    mask = layer(cw, ch);
    const m = mask.getContext('2d', { willReadFrequently: true });
    m.drawImage(img, 0, 0, cw, ch);
    const d = m.getImageData(0, 0, cw, ch), px = d.data, inside = new Uint8Array(cw * ch);
    for (let i = 0; i < inside.length; i++) {
      const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
      inside[i] = r > 110 && r > g * 2 && r > b * 2 ? 1 : 0;
    }
    for (let i = 0; i < inside.length; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 255; px[i * 4 + 3] = inside[i] ? 255 : 0; }
    m.putImageData(d, 0, 0);
    // a faint thin outline: heart pixels next to a non-heart pixel
    outline = layer(cw, ch);
    const o = outline.getContext('2d'), od = o.createImageData(cw, ch), op = od.data;
    const t = Math.max(1, Math.round(dpr));
    for (let y = t; y < ch - t; y++) for (let x = t; x < cw - t; x++) {
      const i = y * cw + x;
      if (!inside[i]) continue;
      if (inside[i - t] && inside[i + t] && inside[i - t * cw] && inside[i + t * cw]) continue;
      op[i * 4] = 255; op[i * 4 + 1] = 120; op[i * 4 + 2] = 120; op[i * 4 + 3] = 120;
    }
    o.putImageData(od, 0, 0);
    paint = layer(cw, ch); fade = layer(cw, ch);
    // a small grid to measure coverage cheaply
    const gw = 58, gh = Math.round(58 * H / W);
    small = layer(gw, gh);
    const s = small.getContext('2d', { willReadFrequently: true });
    s.drawImage(mask, 0, 0, gw, gh);
    const sd = s.getImageData(0, 0, gw, gh).data;
    smallMask = new Uint8Array(gw * gh); maskCells = 0;
    for (let i = 0; i < smallMask.length; i++) if (sd[i * 4 + 3] > 200) { smallMask[i] = 1; maskCells++; }
  }

  const brush = () => cw * 0.075;
  function stamp(x, y, r) {
    for (const c of [paint, fade]) {
      const g = c.getContext('2d');
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(${RGB},.9)`); grad.addColorStop(0.55, `rgba(${RGB},.6)`); grad.addColorStop(1, `rgba(${RGB},0)`);
      g.fillStyle = grad; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  }
  function stroke(a, b, r) { // stamps along the line, close enough to look like one soft stroke
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (r * 0.25)));
    for (let i = 1; i <= n; i++) stamp(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, r);
    keepInside();
    check();
  }
  function keepInside() { // paint only stays inside the heart
    const g = paint.getContext('2d');
    g.globalCompositeOperation = 'destination-in'; g.drawImage(mask, 0, 0); g.globalCompositeOperation = 'source-over';
  }
  function coverage() {
    const s = small.getContext('2d', { willReadFrequently: true });
    s.clearRect(0, 0, small.width, small.height);
    s.drawImage(paint, 0, 0, small.width, small.height);
    const d = s.getImageData(0, 0, small.width, small.height).data;
    let n = 0;
    for (let i = 0; i < smallMask.length; i++) if (smallMask[i] && d[i * 4 + 3] > 150) n++;
    return maskCells ? n / maskCells : 0;
  }
  function check(force) {
    const now = performance.now();
    if (done || (!force && now - lastCheck < 120)) return;
    lastCheck = now;
    const c = coverage();
    lastCoverage = c;
    onProgress?.(c);
    if (c >= DONE_AT) finish();
  }
  function finish() { if (done) return; done = true; st.doneAt = performance.now(); onDone?.(); }

  function frame() {
    raf = live ? requestAnimationFrame(frame) : 0;
    const f = fade.getContext('2d');
    f.globalCompositeOperation = 'destination-out';
    f.fillStyle = `rgba(0,0,0,${reduce ? 0.2 : 0.06})`; f.fillRect(0, 0, cw, ch); // paint outside the line fades away
    f.drawImage(mask, 0, 0);                                                      // (inside, `paint` keeps it)
    f.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(outline, 0, 0);
    ctx.drawImage(fade, 0, 0);
    ctx.drawImage(paint, 0, 0);
    if (cursor && keyCursor) {
      ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = dpr;
      ctx.beginPath(); ctx.arc(cursor[0], cursor[1], brush(), 0, Math.PI * 2); ctx.stroke();
    }
  }

  // ---- pointer: mouse, finger, stylus (pressure makes it bolder), trackpad ----
  let last = null, activeId = null;
  const at = (e) => { const b = canvas.getBoundingClientRect(); return [(e.clientX - b.left) * dpr, (e.clientY - b.top) * dpr]; };
  const radius = (e) => brush() * (e.pointerType === 'pen' && e.pressure > 0 ? 0.55 + e.pressure * 0.9 : 1);
  canvas.addEventListener('pointerdown', (e) => {
    if (done || activeId != null) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    activeId = e.pointerId; keyCursor = false;
    last = at(e);
    st.strokes++; note(e.timeStamp, last);
    stamp(last[0], last[1], radius(e)); keepInside(); check();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== activeId || done) return;
    e.preventDefault();
    for (const ev of e.getCoalescedEvents?.() || [e]) { const p = at(ev); note(ev.timeStamp, p); stroke(last, p, radius(ev)); last = p; }
  });
  const up = (e) => { if (e.pointerId !== activeId) return; activeId = null; last = null; check(true); };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  // ---- keyboard: arrows move the brush and paint as it goes, space dabs, f fills the heart ----
  canvas.addEventListener('keydown', (e) => {
    if (done) return;
    const k = e.key, step = cw * 0.05;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[k];
    cursor ||= [cw / 2, ch * 0.4];
    keyCursor = true;
    if (move || k === ' ' || k === 'f' || k === 'F') { st.keys++; st.first ||= performance.now(); }
    if (move) {
      e.preventDefault();
      const next = [Math.max(0, Math.min(cw, cursor[0] + move[0])), Math.max(0, Math.min(ch, cursor[1] + move[1]))];
      stroke(cursor, next, brush()); cursor = next;
    } else if (k === ' ') { e.preventDefault(); stamp(cursor[0], cursor[1], brush()); keepInside(); check(true); }
    else if (k === 'f' || k === 'F') { e.preventDefault(); fill(); }
  });
  canvas.addEventListener('blur', () => { keyCursor = false; });

  function fill() {
    const g = paint.getContext('2d');
    g.fillStyle = RED; g.fillRect(0, 0, cw, ch); keepInside();
    check(true);
  }
  function reset() {
    done = false; cursor = null; st = fresh(); lastCoverage = 0;
    paint.getContext('2d').clearRect(0, 0, cw, ch);
    fade.getContext('2d').clearRect(0, 0, cw, ch);
    onProgress?.(0);
  }

  build();
  frame();
  let rt = 0;
  const ro = new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => { const keep = done; build(); if (keep) fill(); }, 120); });
  ro.observe(canvas);
  return {
    reset,
    fill,
    stats() {
      const painted = st.strokes > 0 && st.points >= 12;
      return {
        mode: painted || !st.keys ? 'paint' : 'keys',
        strokes: st.strokes, points: st.points, keys: st.keys,
        ms: Math.round((st.doneAt || performance.now()) - (painted ? st.first : st.shown)),
        tCv: +cv(st.dts).toFixed(3), vCv: +cv(st.vs).toFixed(3), coverage: +Math.max(lastCoverage, done ? 0.7 : 0).toFixed(3),
      };
    },
    get done() { return done; },
    stop() { live = false; cancelAnimationFrame(raf); ro.disconnect(); },
    start() { if (!live) { live = true; frame(); ro.observe(canvas); } },
  };
}
