// Palmistry · hand poses
// One description of each gesture drives three things:
//   1. the hand illustrations in the gesture guide,
//   2. the "demo mode" animation when no camera is available,
//   3. the synthetic landmarks used by the automated tests.
// Landmark order follows MediaPipe Hands: 0 wrist, 1-4 thumb, 5-8 index,
// 9-12 middle, 13-16 ring, 17-20 pinky. Coordinates are SVG units (y down).

const R = Math.PI / 180;

export const BASE = {
  t: { m: [44, 96], d: -55, L: [18, 16, 14], w: 12 },
  i: { m: [47, 60], d: -8, L: [26, 16, 13], w: 11 },
  m: { m: [60, 56], d: 0, L: [29, 18, 14], w: 11 },
  r: { m: [72, 59], d: 7, L: [27, 17, 13], w: 10.5 },
  p: { m: [82, 66], d: 15, L: [21, 13, 11], w: 9 },
};
export const WRIST = [59, 106];
const ORDER = ["t", "i", "m", "r", "p"];
const CURL = { c: [80, 95, 60] };
const TUCK = { d: -20, b: [55, 45, 0] };

function pose(o) {
  const P = {};
  for (const k of ORDER) {
    const f = o[k] || {};
    P[k] = { d: f.d ?? BASE[k].d, b: f.b ?? [0, 0, 0], c: f.c ?? [0, 0, 0] };
  }
  return P;
}

export const POSES = {
  open: pose({ i: { d: -14 }, r: { d: 12 }, p: { d: 24 }, t: { d: -62 } }),
  fist: pose({ t: { d: -25, b: [60, 50, 0] }, i: CURL, m: CURL, r: CURL, p: CURL }),
  L: pose({ t: { d: -92 }, m: CURL, r: CURL, p: CURL }),
  O: pose({
    t: { d: -50, b: [0, 20, 0] },
    i: { d: -20, b: [-20, -60, -60] },
    m: { b: [-28, -55, -50], c: [10, 15, 0] },
    r: { b: [-26, -50, -45], c: [40, 30, 0] },
    p: { b: [-22, -45, -40], c: [45, 35, 0] },
  }),
  V: pose({ t: TUCK, i: { d: -20 }, m: { d: 10 }, r: CURL, p: CURL }),
  up: pose({ t: { d: -12 }, i: CURL, m: CURL, r: CURL, p: CURL }),
  point: pose({ t: TUCK, m: CURL, r: CURL, p: CURL }),
  rock: pose({ t: { d: -15, b: [65, 45, 0] }, i: { d: -14 }, m: CURL, r: CURL, p: { d: 22 } }),
  // A relaxed, half-closed hand: recognised as "no gesture".
  rest: pose({ t: { d: -35, b: [25, 25, 0] }, i: { c: [40, 50, 25] }, m: { c: [45, 50, 30] }, r: { c: [50, 50, 30] }, p: { c: [50, 50, 30] } }),
  shaka: pose({ t: { d: -95 }, i: CURL, m: CURL, r: CURL, p: { d: 48 } }),
};

// Forward kinematics. A "curl" folds the finger toward the camera, which a
// front view sees as foreshortening; a "bend" rotates it within the image.
// Curl also adds depth (z) so the 3D landmarks stay realistic.
function chain(f, o) {
  let x = f.m[0], y = f.m[1], z = 0, a = o.d, cu = 0;
  const pts = [[x, y, z]];
  for (let j = 0; j < 3; j++) {
    a += o.b[j]; cu += o.c[j];
    const len = f.L[j];
    x += len * Math.cos(cu * R) * Math.sin(a * R);
    y -= len * Math.cos(cu * R) * Math.cos(a * R);
    z -= len * Math.sin(cu * R);
    pts.push([x, y, z]);
  }
  return { pts, curled: o.c.some((v) => v > 45) };
}

export function solve(P) {
  const F = {};
  for (const k of ORDER) F[k] = chain(BASE[k], P[k]);
  return F;
}

// 21 landmarks, in image-normalised units (0..1) like MediaPipe returns.
export function landmarks(name, { jitter = 0, seed = 1, scale = 1, rot = 0, mirror = false, aspect = 1 } = {}) {
  const F = solve(typeof name === "string" ? POSES[name] : name);
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
  const pts = [[WRIST[0], WRIST[1], 0], ...F.t.pts, ...F.i.pts, ...F.m.pts, ...F.r.pts, ...F.p.pts];
  const c = Math.cos(rot * R), sn = Math.sin(rot * R);
  return pts.map(([x, y, z]) => {
    let dx = (x - 60) * scale, dy = (y - 70) * scale;
    if (mirror) dx = -dx;
    const rx = dx * c - dy * sn, ry = dx * sn + dy * c;
    return {
      x: 0.5 + rx / (300 * aspect) + jitter * rnd(),
      y: 0.5 + ry / 300 + jitter * rnd(),
      z: (z * scale) / 300,
    };
  });
}

// Blend two poses (for the hover animation and the demo mode).
export function mix(a, b, t) {
  const A = typeof a === "string" ? POSES[a] : a, B = typeof b === "string" ? POSES[b] : b;
  const P = {};
  for (const k of ORDER) {
    P[k] = {
      d: A[k].d + (B[k].d - A[k].d) * t,
      b: A[k].b.map((v, j) => v + (B[k].b[j] - v) * t),
      c: A[k].c.map((v, j) => v + (B[k].c[j] - v) * t),
    };
  }
  return P;
}

const PALM = "M46 110 L39 93 L45 60 L60 55 L73 58 L83 66 L82 99 L72 112 Z";

// Draw a hand as an SVG string. Fingers are thick round-capped strokes drawn
// twice (outline, then fill) so they merge into one silhouette; curled
// fingers and the thumb are drawn over the palm so their edges stay visible.
export function handSVG(p, { size = 92, dots = true, label = "" } = {}) {
  const F = solve(typeof p === "string" ? POSES[p] : p);
  const pl = (pts) => pts.map(([x, y]) => x.toFixed(1) + "," + y.toFixed(1)).join(" ");
  const seg = (k, col, ex) =>
    `<polyline points="${pl(F[k].pts)}" fill="none" stroke="${col}" stroke-width="${BASE[k].w + ex}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const front = (k) => F[k].curled || k === "t";
  let s = `<svg class="hand" viewBox="12 2 100 116" width="${size}" height="${Math.round(size * 1.16)}" role="img" aria-label="${label}">`;
  s += `<path d="${PALM}" fill="var(--hand-line)" stroke="var(--hand-line)" stroke-width="3" stroke-linejoin="round"/>`;
  for (const k of ORDER) if (!front(k)) s += seg(k, "var(--hand-line)", 3);
  for (const k of ORDER) if (!front(k)) s += seg(k, "var(--hand-fill)", 0);
  s += `<path d="${PALM}" fill="var(--hand-fill)"/>`;
  for (const k of ORDER) if (front(k)) s += seg(k, "var(--hand-line)", 3) + seg(k, "var(--hand-fill)", 0);
  if (dots) {
    s += `<circle cx="${WRIST[0]}" cy="${WRIST[1]}" r="2" fill="var(--hand-dot)"/>`;
    for (const k of ORDER) for (const [x, y] of F[k].pts) s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.7" fill="var(--hand-dot)"/>`;
  }
  return s + "</svg>";
}
