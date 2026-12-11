// The globe: crisp vector countries from Natural Earth (110m far, 50m, then 10m close, with state and province
// lines up close), bone white with black borders, on deep pixel water. The land is drawn into a cached layer and
// only redrawn when the globe turns or zooms; the water (a tiny tiled texture, stepped a few times a second), pins,
// darts and highlights go round it every frame.
// Drag to turn, pinch or scroll to zoom (both glide), tap to fly there. Loaded only when someone opens "add your place".
import { ease, T } from './motion.js';

const loadScript = (src) =>
  new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => { s.remove(); fail(new Error('script ' + src)); };
    document.head.append(s);
  });
const getJson = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); });

let libs;
async function loadLibs() {
  libs ??= (async () => {
    if (!window.d3?.geoOrthographic) {
      await loadScript('vendor/d3-array.min.js');
      await loadScript('vendor/d3-geo.min.js');
    }
    if (!window.topojson) await loadScript('vendor/topojson-client.min.js');
    const [lo, mid] = await Promise.all(['data/countries-110m.json', 'data/countries-50m.json'].map(getJson));
    return { lo: countries(lo), mid: countries(mid) };
  })().catch((e) => { libs = null; throw e; });
  return libs;
}

// The map is cut into pieces that each know where they sit on the sphere (a direction and a radius), so only the
// ones in view are drawn. Each piece keeps its points as 3D unit vectors, ready for the fast renderer below.
const D = Math.PI / 180;
const unit = ([lon, lat]) => { const c = Math.cos(lat * D); return [c * Math.cos(lon * D), c * Math.sin(lon * D), Math.sin(lat * D)]; };
function xyz(coords) {
  const a = new Float32Array(coords.length * 3);
  for (let i = 0; i < coords.length; i++) { const v = unit(coords[i]); a[i * 3] = v[0]; a[i * 3 + 1] = v[1]; a[i * 3 + 2] = v[2]; }
  return a;
}
function piece(g, rings) {
  const pts = rings.map(xyz);
  let sx = 0, sy = 0, sz = 0;
  for (const a of pts) for (let i = 0; i < a.length; i += 3) { sx += a[i]; sy += a[i + 1]; sz += a[i + 2]; }
  const n = Math.hypot(sx, sy, sz);
  if (n < 1e-9) return { g, pts, v: [1, 0, 0], r: Math.PI };
  const v = [sx / n, sy / n, sz / n];
  let lo = 1;
  for (const a of pts) for (let i = 0; i < a.length; i += 3) lo = Math.min(lo, a[i] * v[0] + a[i + 1] * v[1] + a[i + 2] * v[2]);
  return { g, pts, v, r: Math.acos(Math.max(-1, Math.min(1, lo))) };
}
function split(g) {
  if (!g) return [];
  if (g.type === 'FeatureCollection') return g.features.flatMap((f) => split(f.geometry));
  if (g.type === 'MultiPolygon') return g.coordinates.map((c) => ({ type: 'Polygon', coordinates: c }));
  if (g.type === 'MultiLineString') return g.coordinates.map((c) => ({ type: 'LineString', coordinates: c }));
  return [g];
}
const polys = (g) => split(g).map((p) => piece(p, p.coordinates));
// lines are cut into short runs so a long border is only drawn where it's on screen
const lineBits = (g) => split(g).flatMap((l) => {
  const out = [], c = l.coordinates;
  for (let i = 0; i < c.length - 1; i += 48) { const run = c.slice(i, i + 49); out.push(piece({ type: 'LineString', coordinates: run }, [run])); }
  return out;
});
function countries(w) {
  const o = w.objects.countries;
  return {
    land: polys(topojson.feature(w, o)),
    borders: lineBits(topojson.mesh(w, o, (a, b) => a !== b)),
    coast: lineBits(topojson.mesh(w, o, (a, b) => a === b)),
  };
}
const lines = (w) => lineBits(topojson.mesh(w, w.objects[Object.keys(w.objects)[0]]));
let hiLoad = null, statesLoad = null; // the detailed maps load only when someone zooms in close

// Polygons -> lines, so the green border draws the same whatever the ring direction.
function toLines(g) {
  if (!g) return null;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return { type: 'MultiLineString', coordinates: polys.flat() };
}

// colors: bone white land, crisp black borders
const LAND = '#f9f6ee', COAST = '#000', BORDER = '#000', STATE = 'rgba(0,0,0,.75)';
// the water: an original pixel texture made here. six deep, natural ocean blues from soft tiling noise,
// nearest-neighbour; a slow, subtle shimmer: texels near a shade's edge drift one shade and back, frame by frame
const WATER = ['#061d36', '#08233f', '#0b2a49', '#0f3153', '#13385d', '#184068'];
const WATER_A = 0.92, TEX = 128, FRAMES = 12, STEP = 420; // texels per tile (big: no visible repeat), ms per frame
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smooth = (t) => t * t * (3 - 2 * t);
function noise(x, y, cell, seed) { // value noise that wraps at the tile's edge, so the tiles meet without a seam
  const g = TEX / cell, x0 = Math.floor(x / cell), y0 = Math.floor(y / cell), fx = smooth(x / cell - x0), fy = smooth(y / cell - y0);
  const v = (i, j) => hash(((x0 + i) % g) + seed, ((y0 + j) % g) + seed * 7);
  return (v(0, 0) * (1 - fx) + v(1, 0) * fx) * (1 - fy) + (v(0, 1) * (1 - fx) + v(1, 1) * fx) * fy;
}
function waterTiles(px) { // px: device pixels per texel, so every texel is a whole, sharp square
  const base = [], phase = [];
  for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
    base.push(0.42 * noise(x, y, 32, 11) + 0.3 * noise(x, y, 16, 23) + 0.18 * noise(x, y, 8, 5) + 0.1 * hash(x + 5, y + 9));
    phase.push(noise(x, y, 16, 37) * 2 + hash(x, y + 3) * 0.5); // nearby texels move together: a swell, not static
  }
  const rgb = WATER.map((h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)));
  return Array.from({ length: FRAMES }, (_, f) => {
    const small = document.createElement('canvas');
    small.width = small.height = TEX;
    const img = small.getContext('2d').createImageData(TEX, TEX);
    for (let i = 0; i < TEX * TEX; i++) {
      const s = 0.03 * Math.sin(Math.PI * 2 * (f / FRAMES + phase[i])); // one full loop over the frames
      const c = rgb[Math.max(0, Math.min(WATER.length - 1, Math.floor(((base[i] + s - 0.25) / 0.5) * WATER.length)))];
      img.data.set([c[0], c[1], c[2], 255], i * 4);
    }
    small.getContext('2d').putImageData(img, 0, 0);
    const big = document.createElement('canvas'); // each texel a whole px × px square, nearest-neighbour
    big.width = big.height = TEX * px;
    const g = big.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(small, 0, 0, big.width, big.height);
    return big;
  });
}

export async function createGlobe(canvas, { onTap, onPlace, onPin }) {
  const { lo, mid } = await loadLibs();
  let hi = null, states = null;
  const d3 = window.d3;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ctx = canvas.getContext('2d');
  const base = document.createElement('canvas');           // the map itself, cached between frames
  const bx = base.getContext('2d');
  const proj = d3.geoOrthographic().clipAngle(90).precision(0).rotate([97.74, -30.27]); // austin facing you
  const bpath = d3.geoPath(proj, bx);

  const MIN_Z = 0.8, MAX_Z = 12, SPIN = 4; // degrees per second when idle
  let W = 0, H = 0, dpr = 1, zoom = 1, dirty = true, raf = 0, last = 0, lastTouch = 0, calm = false;
  let spinning = !reduce, flight = null, dragging = false;
  let rotV = [0, 0], zoomV = 0;                 // inertia: degrees/s and log-zoom/s
  let places = [], lines2 = new Map(), areas = new Map(), pin = null;
  let hover = null, hoverPlace = null, hoverA = 0, hoverXY = null; // soft highlight under the pointer
  let pins = [], marks = [], darts = [];         // heart pins, where they were drawn last frame, darts in the air
  let sprite = null;                             // the logo heart, small, with its black backing taken away
  let baseKey = '', baseVer = 0;                 // when the cached map needs drawing again
  let tiles = null, tilesPx = 0, waterF = 0;     // the water's frames (as patterns) and the one showing
  heartSprite().then((c) => { sprite = c; dirty = true; }).catch(() => {});
  const label = canvas.getAttribute('aria-label') || '';
  const SPREAD_Z = 3.5, CELL = 34;               // zoomed in past 3.5×: every pin on its own; before that, clusters

  function resize() {
    const box = canvas.parentElement.getBoundingClientRect();
    W = Math.max(200, Math.floor(box.width)); H = Math.max(200, Math.floor(box.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [canvas, base]) { c.width = W * dpr; c.height = H * dpr; }
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    baseKey = ''; dirty = true;
  }
  const radius = () => (Math.min(W, H) / 2 - 6) * 0.94 * zoom;
  const visible = (lonlat) => d3.geoDistance(lonlat, proj.invert([W / 2, H / 2])) < Math.PI / 2;

  // which detail to draw: by how big the globe is on screen
  function detail(R) {
    if (R > 700 && !hiLoad) hiLoad = getJson('data/countries-10m.json').then((w) => { hi = countries(w); baseVer++; dirty = true; }).catch(() => { hiLoad = null; });
    if (R > 900 && !statesLoad) statesLoad = getJson('data/states-10m.json').then((w) => { states = lines(w); baseVer++; dirty = true; }).catch(() => { statesLoad = null; });
    return R < 420 ? lo : R < 1500 || !hi ? mid : hi;
  }
  function drawBase() {
    const R = radius(), cx = W / 2, cy = H / 2;
    bx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bx.clearRect(0, 0, W, H);
    // the air: a soft blue glow round the edge (outside it only: the water shows through inside)
    const air = bx.createRadialGradient(cx, cy, R, cx, cy, R * 1.13);
    air.addColorStop(0, 'rgba(110,170,255,.42)'); air.addColorStop(0.35, 'rgba(70,130,230,.16)'); air.addColorStop(1, 'rgba(40,90,200,0)');
    bx.fillStyle = air; bx.beginPath(); bx.arc(cx, cy, R * 1.13, 0, Math.PI * 2); bx.arc(cx, cy, R, 0, Math.PI * 2, true); bx.fill();
    // over the water: a soft light sheen up and to the left, and the ocean deepening toward the world's edge
    const sheen = bx.createRadialGradient(cx - R * 0.38, cy - R * 0.42, 0, cx - R * 0.38, cy - R * 0.42, R * 0.75);
    sheen.addColorStop(0, 'rgba(200,225,240,.10)'); sheen.addColorStop(0.5, 'rgba(160,200,225,.04)'); sheen.addColorStop(1, 'rgba(160,200,225,0)');
    const limb = bx.createRadialGradient(cx, cy, R * 0.82, cx, cy, R);
    limb.addColorStop(0, 'rgba(0,8,20,0)'); limb.addColorStop(1, 'rgba(0,8,20,.4)');
    for (const f of [sheen, limb]) { bx.fillStyle = f; bx.beginPath(); bx.arc(cx, cy, R, 0, Math.PI * 2); bx.fill(); }
    // the land, only the pieces in view
    const geo = detail(R);
    const c = unit(proj.invert([cx, cy]).map((v) => v)), half = Math.hypot(W, H) / 2;
    const view = half >= R ? Math.PI / 2 : Math.asin(half / R);
    const inView = (p) => { const a = view + p.r + 0.01; return a >= Math.PI || c[0] * p.v[0] + c[1] * p.v[1] + c[2] * p.v[2] > Math.cos(a); };
    // far out, d3 draws (exact edge of the world); closer in, the fast renderer: one rotation per point, and
    // runs of points off the same side of the screen collapse to their ends (what's on screen stays exact)
    const fast = geo !== lo;
    const rot = proj.rotate(), cl = Math.cos(rot[0] * D), sl = Math.sin(rot[0] * D), cp = Math.cos(rot[1] * D), sp = Math.sin(rot[1] * D);
    const M = 3, x0 = -M, x1 = W + M, y0 = -M, y1 = H + M;
    let px = 0, py = 0, back = false;
    const at = (a, i) => {
      const x = a[i], y = a[i + 1], z = a[i + 2];
      const xa = x * cl - y * sl, ya = x * sl + y * cl;
      const X = xa * cp - z * sp, Z = z * cp + xa * sp;
      let Y = ya, Zz = Z;
      back = X < 0;
      if (back) { const n = Math.hypot(Y, Zz) || 1; Y /= n; Zz /= n; } // behind the world: onto its edge
      px = cx + R * Y; py = cy - R * Zz;
      return (px < x0 ? 1 : px > x1 ? 2 : 0) | (py < y0 ? 4 : py > y1 ? 8 : 0);
    };
    const ring = (a) => {
      let prev = -1, hx = 0, hy = 0, held = false, first = true;
      for (let i = 0; i < a.length; i += 3) {
        const code = at(a, i);
        if (code && code === prev) { hx = px; hy = py; held = true; continue; }
        if (held) { bx.lineTo(hx, hy); held = false; }
        if (first) { bx.moveTo(px, py); first = false; } else bx.lineTo(px, py);
        prev = code;
      }
      if (held) bx.lineTo(hx, hy);
      bx.closePath();
    };
    const line = (a) => {
      let prev = -1, lx = 0, ly = 0, down = false, lastBack = true;
      for (let i = 0; i < a.length; i += 3) {
        const code = at(a, i);
        const skip = back || lastBack || (code & prev);
        if (skip) down = false;
        else { if (!down) { bx.moveTo(lx, ly); down = true; } bx.lineTo(px, py); }
        prev = code; lx = px; ly = py; lastBack = back;
      }
    };
    const draw = (list, closed) => {
      bx.beginPath();
      for (const p of list) {
        if (!inView(p)) continue;
        if (!fast) { bpath(p.g); continue; }
        for (const a of p.pts) (closed ? ring : line)(a);
      }
    };
    draw(geo.land, true);
    // shallow water along the coasts, lighter; the open ocean away from them stays deep and dark (land covers the inner half)
    bx.save(); bx.lineJoin = 'round';
    for (const [w, a] of [[Math.min(26, R * 0.05), 0.06], [Math.min(12, R * 0.024), 0.08], [Math.min(5, R * 0.01), 0.1]]) {
      bx.strokeStyle = `rgba(70,150,175,${a})`; bx.lineWidth = w; bx.stroke();
    }
    bx.restore();
    bx.fillStyle = LAND; bx.fill();
    const hair = Math.max(0.5, 1 / dpr);
    if (states && R > 1100) { draw(states, false); bx.strokeStyle = STATE; bx.lineWidth = hair; bx.stroke(); }
    draw(geo.borders, false); bx.strokeStyle = BORDER; bx.lineWidth = R > 1500 ? 0.9 : 0.7; bx.stroke();
    draw(geo.coast, false); bx.strokeStyle = COAST; bx.lineWidth = Math.max(0.7, 1 / dpr); bx.stroke();
    bx.strokeStyle = 'rgba(140,185,215,.25)'; bx.lineWidth = 1; bx.beginPath(); bx.arc(cx, cy, R, 0, Math.PI * 2); bx.stroke();

    // places people added glow green: their border, or a glowing dot
    bx.save();
    bx.shadowColor = 'rgba(90,220,110,.95)'; bx.shadowBlur = 10;
    for (const p of places) {
      const strong = p === hoverPlace ? hoverA : 0;
      const l = lines2.get(p.id);
      bx.strokeStyle = `rgba(70,215,90,${0.9 + 0.1 * strong})`; bx.lineWidth = 1.6 + 1.2 * strong;
      if (l) { bx.beginPath(); bpath(l); bx.stroke(); continue; }
      if (!visible([p.lon, p.lat])) continue;
      const [x, y] = proj([p.lon, p.lat]);
      bx.fillStyle = 'rgba(70,215,90,.95)';
      bx.beginPath(); bx.arc(x, y, 3.2 + 2 * strong, 0, Math.PI * 2); bx.fill();
    }
    bx.restore();
  }

  function draw(now) {
    proj.translate([W / 2, H / 2]).scale(radius());
    const r = proj.rotate();
    const key = `${W}x${H}@${dpr}|${r[0].toFixed(3)},${r[1].toFixed(3)}|${zoom.toFixed(4)}|${baseVer}|${hoverPlace?.id}:${hoverA.toFixed(2)}`;
    if (key !== baseKey) { drawBase(); baseKey = key; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // the water, in device pixels: each texel a whole square, sharp at every zoom
    const px = Math.max(2, Math.round(2 * dpr));
    if (!tiles || tilesPx !== px) { tiles = waterTiles(px).map((c) => ctx.createPattern(c, 'repeat')); tilesPx = px; }
    ctx.save();
    ctx.globalAlpha = WATER_A; ctx.fillStyle = tiles[waterF];
    ctx.beginPath(); ctx.arc(canvas.width / 2, canvas.height / 2, radius() * dpr, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.drawImage(base, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (hover && hoverA > 0.01 && !hoverPlace && !(hoverXY && markAt(...hoverXY)) && visible(hover)) {
      const [x, y] = proj(hover);
      const g = ctx.createRadialGradient(x, y, 0, x, y, 22);
      g.addColorStop(0, `rgba(255,255,255,${0.3 * hoverA})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill();
    }
    drawPins(now);
    drawDarts(now);
    if (pin && visible(pin)) {
      const [x, y] = proj(pin);
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fillStyle = '#ff0000'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    }
    return false;
  }

  function loop(t) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (t - (last || t)) / 1000);
    last = t;
    const r = proj.rotate();
    if (flight) {
      const k = Math.min(1, (t - flight.t0) / flight.ms);
      const e = ease(k); // the site's one easing curve
      proj.rotate(flight.rot(e)); zoom = flight.zoomAt(e);
      if (k === 1) flight = null;
      dirty = true;
    } else if (!dragging) {
      if (Math.hypot(rotV[0], rotV[1]) > 0.5) {
        proj.rotate([r[0] + rotV[0] * dt, clampLat(r[1] + rotV[1] * dt), 0]);
        const f = Math.exp(-dt * 3.2); rotV = [rotV[0] * f, rotV[1] * f]; dirty = true;
      } else rotV = [0, 0];
      if (Math.abs(zoomV) > 0.01) { setZoom(zoom * Math.exp(zoomV * dt)); zoomV *= Math.exp(-dt * 6); } else zoomV = 0;
      if (!spinning && !reduce && !calm && !pin && t - lastTouch > 8000 && zoom < 2) spinning = true; // drift again when left alone
      if (spinning) { const q = proj.rotate(); proj.rotate([q[0] + SPIN * dt, q[1], 0]); dirty = true; }
    }
    const target = hover ? 1 : 0;
    if (Math.abs(hoverA - target) > 0.01) { hoverA += (target - hoverA) * Math.min(1, dt * 10); dirty = true; }
    if ((marks.length && !reduce) || darts.length || aim) dirty = true; // hearts beat, darts fly
    const wf = reduce ? 0 : Math.floor(t / STEP) % FRAMES;               // the water steps on, a few times a second
    if (wf !== waterF) { waterF = wf; dirty = true; }
    if (dirty) { dirty = !!draw(t); }
  }
  const clampLat = (v) => Math.max(-85, Math.min(85, v));
  const setZoom = (z) => { zoom = Math.max(MIN_Z, Math.min(MAX_Z, z)); dirty = true; };
  const touch = () => { spinning = false; flight = null; lastTouch = performance.now(); };

  // ---- pointer: drag with inertia, pinch and scroll zoom with inertia, hover highlight, tap ----
  const ptrs = new Map();
  let start = null, pinch = null;
  const local = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const onGlobe = ([x, y]) => Math.hypot(x - W / 2, y - H / 2) <= radius();
  function setHover(e) {
    const pt = local(e);
    const ll = onGlobe(pt) ? proj.invert(pt) : null;
    hover = ll; hoverXY = ll ? pt : null;
    hoverPlace = ll ? placeAt(ll, pt[0], pt[1]) : null;
    canvas.style.cursor = hoverPlace || (ll && markAt(...pt)) ? 'pointer' : '';
    dirty = true;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (aim) { e.preventDefault(); aimDown(e); return; }
    try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
    touch(); rotV = [0, 0]; zoomV = 0;
    if (e.pointerType !== 'mouse') setHover(e);
    if (ptrs.size === 1) { start = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 }; dragging = true; }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom, t: performance.now() }; start = null; }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (aim) { aimMove(e); return; }
    const prev = ptrs.get(e.pointerId);
    if (!prev) { if (e.pointerType === 'mouse') setHover(e); return; }
    const now = performance.now(), dt = Math.max(1, now - prev.t) / 1000;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, t: now });
    if (pinch && ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const z0 = zoom;
      setZoom(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d);
      zoomV = reduce ? 0 : 0.7 * zoomV + 0.3 * (Math.log(zoom / z0) / dt);
      return;
    }
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    if (start) start.moved += Math.abs(dx) + Math.abs(dy);
    if (start && start.moved > 8) { hover = null; hoverXY = null; }
    const k = 75 / radius();
    const r = proj.rotate();
    proj.rotate([r[0] + dx * k, clampLat(r[1] - dy * k), 0]);
    if (!reduce) rotV = [0.6 * rotV[0] + 0.4 * (dx * k / dt), 0.6 * rotV[1] + 0.4 * (-dy * k / dt)];
    dirty = true;
  });
  const end = (e) => {
    if (aim) { if (e.type === 'pointerup') aimUp(e); else if (aim) aim.hold = null; return; }
    if (!ptrs.has(e.pointerId)) return;
    const p = ptrs.get(e.pointerId);
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (ptrs.size === 0) {
      dragging = false; dirty = true; lastTouch = performance.now();
      if (performance.now() - p.t > 80) rotV = [0, 0];               // held still before letting go: no fling
      if (start && start.moved < 8 && performance.now() - start.t < 600 && e.type === 'pointerup') { rotV = [0, 0]; tap(e); }
      if (e.pointerType !== 'mouse') { hover = null; hoverXY = null; }
      start = null;
    }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !ptrs.size) { hover = null; hoverXY = null; hoverPlace = null; dirty = true; } });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (aim) return;
    touch();
    const step = -e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0022);
    if (reduce) setZoom(zoom * Math.exp(step)); else zoomV = Math.max(-6, Math.min(6, zoomV + step * 9));
  }, { passive: false });

  // keyboard: arrows turn, +/- zoom
  canvas.tabIndex = 0;
  canvas.addEventListener('keydown', (e) => {
    if (aim) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); launch({ kind: 'key', ms: 0, dist: 0 }, hand(), null); } return; }
    const r = proj.rotate(), s = 10 / zoom;
    const m = { ArrowLeft: [s, 0], ArrowRight: [-s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
    if (m) { touch(); proj.rotate([r[0] + m[0], clampLat(r[1] + m[1]), 0]); dirty = true; e.preventDefault(); }
    if (e.key === '+' || e.key === '=') { touch(); setZoom(zoom * 1.4); }
    if (e.key === '-') { touch(); setZoom(zoom / 1.4); }
  });

  function tap(e) {
    const [x, y] = local(e);
    if (!onGlobe([x, y])) return;
    const ll = proj.invert([x, y]);
    if (!ll) return;
    const m = markAt(x, y);
    if (m?.cluster) { const c = proj.invert([m.x, m.y]); fly(c[1], c[0], Math.max(SPREAD_Z * 1.3, zoom * 2.5)); return; } // open up a cluster
    if (m) { onPin?.(m.pin); return; }
    const hit = placeAt(ll, x, y);
    const at = { lon: ll[0], lat: ll[1] };
    if (hit && onPlace) { fly(hit.lat, hit.lon, Math.max(zoom, 4)); onPlace(hit, at); return; }
    pin = ll; dirty = true;
    fly(ll[1], ll[0], Math.max(zoom, 6)); // glide to where you tapped and zoom toward town level
    onTap(at);
  }

  // ---- heart pins: a tiny copy of the logo heart for everyone, beating lub-dub with a dark red glow.
  //      the name (if they gave one) sits under it in bone white. spread round a busy place; clustered when zoomed out ----
  const PIN_H = 15, PIN_W = PIN_H * 581 / 805;
  function layoutPins() {
    const groups = new Map();
    for (const p of pins) {
      let g = groups.get(p.placeId);
      if (!g) groups.set(p.placeId, (g = { lat: p.lat, lon: p.lon, list: [] }));
      g.list.push(p);
    }
    const out = [];
    const add = (m) => {
      m.k = out.length;
      m.h = m.cluster ? Math.min(34, 20 + Math.log2(m.cluster.length) * 3) : PIN_H;
      m.hx = m.x; m.hy = m.y - m.h / 2; m.hr = Math.max(14, m.h * 0.7);
      out.push(m);
    };
    if (zoom >= SPREAD_Z) {
      for (const g of groups.values()) {
        if (!visible([g.lon, g.lat])) continue;
        const [x, y] = proj([g.lon, g.lat]);
        g.list.forEach((p, i) => { const r = i ? 21 * Math.sqrt(i) : 0, a = i * 2.39996; add({ x: x + r * Math.cos(a), y: y + r * Math.sin(a), pin: p }); });
      }
      return out;
    }
    const cells = new Map();                     // zoomed out: pins near each other on screen become one
    for (const g of groups.values()) {
      if (!visible([g.lon, g.lat])) continue;
      const [x, y] = proj([g.lon, g.lat]);
      const key = `${Math.round(x / CELL)},${Math.round(y / CELL)}`;
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { sx: 0, sy: 0, list: [] }));
      c.sx += x * g.list.length; c.sy += y * g.list.length; c.list.push(...g.list);
    }
    for (const c of cells.values()) {
      const x = c.sx / c.list.length, y = c.sy / c.list.length;
      add(c.list.length === 1 ? { x, y, pin: c.list[0] } : { x, y, cluster: c.list });
    }
    return out;
  }
  function markAt(x, y) {
    let best = null, d = Infinity;
    for (const m of marks) {
      const dd = Math.min(Math.hypot(x - m.hx, y - m.hy), Math.hypot(x - m.x, y - m.y));
      if (dd <= m.hr && dd < d) { best = m; d = dd; }
    }
    return best;
  }
  // the beat, same shape as the big heart's: lub (1.1×) then dub (1.065×), once a second
  const BEAT = [[0, 1], [0.12, 1.1], [0.22, 1.01], [0.32, 1.065], [0.5, 1], [1, 1]];
  function lubdub(x) {
    x -= Math.floor(x);
    for (let i = 1; i < BEAT.length; i++) if (x <= BEAT[i][0]) { const [a, va] = BEAT[i - 1], [b, vb] = BEAT[i]; return va + (vb - va) * (x - a) / (b - a); }
    return 1;
  }
  function heartAt(x, y, h, s, glow) { // bottom tip of the heart at (x, y)
    if (!sprite) { ctx.fillStyle = '#fb0102'; ctx.beginPath(); ctx.arc(x, y - h / 2, h / 3, 0, Math.PI * 2); ctx.fill(); return; }
    const hh = h * s, ww = hh * 581 / 805;
    ctx.shadowColor = '#8b0000'; ctx.shadowBlur = glow;
    ctx.drawImage(sprite, x - ww / 2, y - hh, ww, hh);
    ctx.shadowBlur = 0;
  }
  function drawPins(now) {
    marks = pins.length ? layoutPins() : [];
    if (!marks.length) return;
    const t = now / 1000, over = hoverXY && markAt(...hoverXY);
    ctx.save();
    ctx.textAlign = 'center';
    for (const m of marks) {
      const phase = m.k * 0.37;
      const beat = reduce ? 1 : lubdub(t + phase);
      const pop = m.pin?.born && !reduce ? ease(Math.min(1, (now - m.pin.born) / T.t3)) : 1;
      const s = beat * pop * (m === over ? 1.2 : 1);
      const glow = reduce ? 7 : 5 + 7 * (beat - 1) * 10;
      heartAt(m.x, m.y, m.h, s, glow);
      if (m.cluster) {
        ctx.fillStyle = '#f9f6ee'; ctx.textBaseline = 'middle';
        ctx.font = `${Math.round(m.h * 0.36)}px "Times New Roman", Times, serif`;
        ctx.fillText(m.cluster.length > 999 ? '999+' : String(m.cluster.length), m.x, m.y - m.h * s * 0.6);
      } else if (m.pin.name && zoom >= SPREAD_Z * 0.6) {
        ctx.fillStyle = '#f9f6ee'; ctx.textBaseline = 'top';
        ctx.shadowColor = '#000'; ctx.shadowBlur = 3;
        ctx.font = '9px "Times New Roman", Times, serif';
        ctx.fillText(lowerName(m.pin.name), m.x, m.y + 2);
        ctx.shadowBlur = 0;
      }
    }
    ctx.restore();
  }
  const lowerName = (n) => String(n).toLocaleLowerCase();

  // ---- the throw: a dart waits in your hand; flick it, drag and let go, click, or press space/enter.
  //      whatever the throw, it arcs onto your place exactly, lands with a thunk and a ripple, then becomes your heart ----
  let aim = null, sound = null;
  const hand = () => [W / 2, H - Math.max(56, Math.min(110, H * 0.15))];
  function aimDown(e) {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    const p = local(e);
    aim.hold = p; aim.t0 = e.timeStamp; aim.moved = 0; aim.trail = [{ x: p[0], y: p[1], t: e.timeStamp }];
    canvas.style.cursor = 'grabbing';
  }
  function aimMove(e) {
    if (!aim?.hold) return;
    for (const ev of e.getCoalescedEvents?.() || [e]) {
      const p = local(ev);
      aim.moved += Math.hypot(p[0] - aim.hold[0], p[1] - aim.hold[1]);
      aim.hold = p;
      aim.trail.push({ x: p[0], y: p[1], t: ev.timeStamp });
    }
    while (aim.trail.length > 2 && aim.trail[aim.trail.length - 1].t - aim.trail[0].t > 90) aim.trail.shift();
    dirty = true;
  }
  function aimUp(e) {
    if (!aim?.hold) return;
    const a = aim.trail[0], b = aim.trail[aim.trail.length - 1], dt = Math.max(1, b.t - a.t);
    const v = [(b.x - a.x) / dt, (b.y - a.y) / dt], speed = Math.hypot(v[0], v[1]);
    const kind = aim.moved < 8 ? 'click' : speed > 0.5 ? 'flick' : 'drag';
    launch({ kind, ms: Math.round(e.timeStamp - aim.t0), dist: Math.round(aim.moved) }, kind === 'click' ? hand() : aim.hold, kind === 'click' ? null : v);
  }
  function launch(gesture, from, dir) {
    const { p, onThrow } = aim;
    aim = null;
    canvas.style.cursor = '';
    canvas.setAttribute('aria-label', label);
    try { sound ||= new (window.AudioContext || window.webkitAudioContext)(); sound.resume?.(); } catch { sound = null; } // unlocked by this gesture
    let land;
    const landed = new Promise((ok) => { land = ok; });
    const d = { lat: p.lat, lon: p.lon, from, dir, t0: performance.now(), land };
    if (reduce) { d.stuckAt = d.t0; land(); } // no flight: straight onto the spot
    darts.push(d);
    dirty = true;
    onThrow(gesture, landed);
  }
  function thunk() {
    navigator.vibrate?.(14);
    if (!sound) return;
    const t = sound.currentTime;
    const o = sound.createOscillator(), g = sound.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.13);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.45, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(sound.destination); o.start(t); o.stop(t + 0.22);
    const len = Math.round(sound.sampleRate * 0.035), buf = sound.createBuffer(1, len, sound.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3; // the knock of the tip going in
    const n = sound.createBufferSource(), f = sound.createBiquadFilter(), g2 = sound.createGain();
    f.type = 'bandpass'; f.frequency.value = 1700; g2.gain.value = 0.3;
    n.buffer = buf; n.connect(f).connect(g2).connect(sound.destination); n.start(t);
  }
  const bez = (a, c, b, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b;
  function drawDarts(now) {
    if (aim) { // waiting in your hand, pointing at your place, with a soft ring on the spot
      const [tx, ty] = proj([aim.p.lon, aim.p.lat]);
      const k = reduce ? 0.5 : (now / 1400) % 1;
      ctx.save();
      ctx.strokeStyle = `rgba(251,1,2,${0.7 * (1 - k)})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(tx, ty, 6 + 16 * k, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      const [hx, hy] = aim.hold || hand();
      const sway = aim.hold || reduce ? 0 : Math.sin(now / 420) * 3;
      dartShape(hx, hy + sway, Math.atan2(ty - hy, tx - hx), 1.7);
    }
    for (const d of darts) {
      const [tx, ty] = proj([d.lon, d.lat]);
      if (!d.stuckAt) {
        const [sx, sy] = d.from, dist = Math.hypot(tx - sx, ty - sy) || 1;
        // the arc: your throw's direction pulls the curve, and it always lifts a little before dropping in
        const dn = d.dir && Math.hypot(...d.dir) > 0.05 ? [d.dir[0] / Math.hypot(...d.dir), d.dir[1] / Math.hypot(...d.dir)] : [0, -1];
        const cx = (sx + tx) / 2 + dn[0] * dist * 0.35, cy = (sy + ty) / 2 + dn[1] * dist * 0.35 - dist * 0.25;
        const ms = 520 + Math.min(380, dist * 0.6);
        const k = Math.min(1, (now - d.t0) / ms), e = 0.55 * k + 0.45 * k * k;
        const x = bez(sx, cx, tx, e), y = bez(sy, cy, ty, e);
        const e2 = Math.min(1, e + 0.01), ang = Math.atan2(bez(sy, cy, ty, e2) - y, bez(sx, cx, tx, e2) - x);
        d.ang = ang;
        dartShape(x, y, ang, 1.7 - 0.7 * e);
        if (k < 1) continue;
        d.stuckAt = now; thunk(); d.land();
      }
      const since = now - d.stuckAt;
      if (!reduce) for (const delay of [0, 140]) { // a small ripple where it went in
        const r = Math.max(0, Math.min(1, (since - delay) / 520));
        if (r <= 0 || r >= 1) continue;
        ctx.save();
        ctx.strokeStyle = `rgba(249,246,238,${0.55 * (1 - r)})`; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.ellipse(tx, ty, 5 + 20 * r, (5 + 20 * r) * 0.45, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      if (d.planted != null) { // the dart gives way to the heart
        const f = reduce ? 1 : Math.min(1, (now - d.planted) / 260);
        ctx.save(); ctx.globalAlpha = 1 - f; dartShape(tx, ty, d.ang ?? -Math.PI / 4, 1 - 0.5 * f); ctx.restore();
        if (f >= 1 && since > 700) d.gone = true;
      } else {
        const wob = reduce ? 0 : Math.sin(since / 30) * Math.max(0, 1 - since / 300) * 0.12; // a little quiver
        dartShape(tx, ty, (d.ang ?? -Math.PI / 4) + wob, 1);
      }
    }
    darts = darts.filter((d) => !d.gone);
  }
  function dartShape(x, y, ang, s) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang); ctx.scale(s, s);
    ctx.fillStyle = '#e8eee8';                             // steel tip
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-9, -1.6); ctx.lineTo(-9, 1.6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#9aa39a'; ctx.fillRect(-20, -2.4, 11, 4.8); // barrel
    ctx.strokeStyle = '#cfd6cf'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(-20, 0); ctx.lineTo(-32, 0); ctx.stroke();
    ctx.fillStyle = '#32cd32'; ctx.shadowColor = 'rgba(50,205,50,.8)'; ctx.shadowBlur = 8; // lime flights
    ctx.beginPath(); ctx.moveTo(-27, 0); ctx.lineTo(-37, -7); ctx.lineTo(-34, 0); ctx.lineTo(-37, 7); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // a green place under your finger: the smallest border that contains the tap, or a dot within 14px
  function placeAt(ll, x, y) {
    let best = null, bestArea = Infinity;
    for (const p of places) {
      const a = areas.get(p.id);
      if (a) {
        const inside = a.flipped ? !d3.geoContains(a.g, ll) : d3.geoContains(a.g, ll);
        if (inside && a.area < bestArea) { best = p; bestArea = a.area; }
      } else if (visible([p.lon, p.lat])) {
        const [px, py] = proj([p.lon, p.lat]);
        if (Math.hypot(px - x, py - y) <= 14 && bestArea > 0) { best = p; bestArea = 0; }
      }
    }
    return best;
  }
  // borders can come with either ring direction; remember which way round each one is
  function remember(id, g) {
    const area = d3.geoArea(g);
    areas.set(id, area > 2 * Math.PI ? { g, area: 4 * Math.PI - area, flipped: true } : { g, area, flipped: false });
  }
  function fly(lat, lon, z) {
    touch();
    const from = proj.rotate(), to = [-lon, -lat];
    const z1 = Math.max(MIN_Z, Math.min(MAX_Z, z));
    if (reduce) { proj.rotate([to[0], clampLat(to[1]), 0]); setZoom(z1); return; }
    const dl = ((to[0] - from[0] + 540) % 360) - 180;
    const dist = Math.hypot(dl, to[1] - from[1]);
    // spin there, pulling back toward the whole globe on long trips, then zoom in on the spot
    const l0 = Math.log(zoom), l1 = Math.log(z1);
    const dip = Math.min(1, dist / 90) * Math.max(0, (l0 + l1) / 2 - Math.log(1.05));
    flight = { t0: performance.now(), ms: 800 + Math.min(900, dist * 5),
      zoomAt: (t) => Math.exp(l0 + (l1 - l0) * t - dip * 4 * t * (1 - t)),
      rot: (t) => [from[0] + dl * t, from[1] + (clampLat(to[1]) - from[1]) * t, 0] };
  }

  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas.parentElement);
  raf = requestAnimationFrame(loop);

  return {
    setPlaces(list, shapes = {}) {
      places = list;
      for (const [id, g] of Object.entries(shapes)) { lines2.set(id, toLines(g)); remember(id, g); }
      dirty = true;
    },
    addPlace(p, shape) {
      if (!places.some((x) => x.id === p.id)) places = [...places, p];
      if (shape) { lines2.set(p.id, toLines(shape)); remember(p.id, shape); }
      dirty = true;
    },
    pin(lat, lon) { pin = lat == null ? null : [lon, lat]; dirty = true; },
    setPins(list) { pins = Array.isArray(list) ? list : []; dirty = true; },
    addPin(p) { pins = [p, ...pins]; dirty = true; },
    // hold a dart ready; onThrow(gesture, landed) runs the moment it's thrown
    readyThrow(p, onThrow) {
      aim = { p, onThrow, hold: null };
      calm = true; spinning = false; rotV = [0, 0]; zoomV = 0; // a flight to the place still finishes
      canvas.style.cursor = 'grab';
      canvas.setAttribute('aria-label', 'your dart. flick it, or drag and let go, or click, or press space or enter to throw it at your place');
      canvas.focus({ preventScroll: true });
      dirty = true;
    },
    // the server said yes: the dart's tip becomes their little heart
    plant(pin) {
      const d = darts.find((x) => x.planted == null);
      if (d) d.planted = performance.now();
      pins = [{ ...pin, born: performance.now() }, ...pins];
      dirty = true;
    },
    drop() { darts = darts.filter((x) => x.planted != null); dirty = true; }, // the server said no: the dart goes
    throwing: () => !!aim,
    cancelThrow() { aim = null; canvas.style.cursor = ''; canvas.setAttribute('aria-label', label); dirty = true; },
    flyTo(lat, lon, z) { fly(lat, lon, z); },
    calm(on) { calm = on; if (on) spinning = false; },   // a card or step is open: stay still
    stop() { cancelAnimationFrame(raf); ro.disconnect(); },
    start() { cancelAnimationFrame(raf); last = 0; ro.observe(canvas.parentElement); resize(); raf = requestAnimationFrame(loop); },
  };
}

// The logo heart, small, for pins. heart.png is red on solid black: each pixel's redness becomes its opacity,
// in the logo's exact red, so the edge stays smooth and the black falls away.
async function heartSprite() {
  const img = new Image();
  img.src = 'heart.png';
  await img.decode();
  const w = 96, h = Math.round(96 * 805 / 581);
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h), px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    const a = Math.max(0, Math.min(1, (px[i] - px[i + 1]) / 249));
    px[i] = 251; px[i + 1] = 1; px[i + 2] = 2; px[i + 3] = Math.round(a * 255);
  }
  g.putImageData(d, 0, 0);
  return c;
}
