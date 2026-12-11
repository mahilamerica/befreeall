// Flags, the same on every device: self-hosted SVGs from flag-icons (MIT, public/vendor/flags), each loaded only when shown.
// Antarctica and the North Pole get a small neutral globe. Never an emoji.
const HAVE = new Set('ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bl bm bn bo bq br bs bt bv bw by bz ca cc cd cf cg ch ci ck cl cm cn co cp cr cu cv cw cx cy cz de dg dj dk dm do dz ec ee eg eh er es et eu fi fj fk fm fo fr ga gb gd ge gf gg gh gi gl gm gn gp gq gr gs gt gu gw gy hk hm hn hr ht hu ic id ie il im in io iq ir is it je jm jo jp ke kg kh ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mf mg mh mk ml mm mn mo mp mq mr ms mt mu mv mw mx my mz na nc ne nf ng ni nl no np nr nu nz om pa pc pe pf pg ph pk pl pm pn pr ps pt pw py qa re ro rs ru rw sa sb sc sd se sg sh si sj sk sl sm sn so sr ss st sv sx sy sz tc td tf tg th tj tk tl tm tn to tr tt tv tw tz ua ug um un us uy uz va vc ve vg vi vn vu wf ws xk xx ye yt za zm zw'.split(' '));

export function flagSrc(p) {
  if (!p) return null;
  if (String(p.id || '').startsWith('special:')) return 'globe-mark.svg';
  const cc = String(p.cc || '').toLowerCase();
  return HAVE.has(cc) ? `vendor/flags/${cc}.svg` : null;
}
export function flagImg(p) {
  const src = flagSrc(p);
  if (!src) return null;
  return Object.assign(document.createElement('img'), { className: 'flag', src, alt: '', width: 4, height: 3, decoding: 'async', loading: 'lazy' });
}
// flag, then the name: everywhere a place is shown
export function placeLabel(p, text) {
  const s = Object.assign(document.createElement('span'), { className: 'pl' });
  const f = flagImg(p);
  if (f) s.append(f);
  s.append(Object.assign(document.createElement('span'), { textContent: text }));
  return s;
}
const warm = new Set();
export function preloadFlag(p) { const src = flagSrc(p); if (src && !warm.has(src)) { warm.add(src); new Image().src = src; } }
