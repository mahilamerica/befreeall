// One easing curve and one timing scale for every transition on the site.
// The same values live in style.css as --ease and --t1…--t4: change both together.
export const T = { t1: 120, t2: 240, t3: 480, t4: 960 };
const [X1, Y1, X2, Y2] = [0.32, 0.72, 0, 1];
const bez = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
// progress 0–1 → eased 0–1 (cubic-bezier(.32, .72, 0, 1), solved by bisection)
export function ease(x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let lo = 0, hi = 1, t = x;
  for (let i = 0; i < 24; i++) { t = (lo + hi) / 2; if (bez(X1, X2, t) < x) lo = t; else hi = t; }
  return bez(Y1, Y2, t);
}
