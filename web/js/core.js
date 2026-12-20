// Palmistry · recognition core (pure functions, no DOM).
// The desktop edition (palmistry/core.py) implements the same maths, and
// both are tested against the same synthetic poses.

export const BUILTIN = ["open", "fist", "L", "O", "V", "up", "point", "rock", "shaka"];
const TIPS = [4, 8, 12, 16, 20], PIPS = [2, 6, 10, 14, 18];

const sub = (a, b) => [a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0)];
const norm = (v) => Math.hypot(v[0], v[1], v[2]);
const dist = (a, b) => norm(sub(a, b));
const sig = (x) => 1 / (1 + Math.exp(-x));
function angle(a, b, c) { // angle at b, degrees
  const u = sub(a, b), v = sub(c, b);
  const d = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (norm(u) * norm(v) || 1);
  return Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI;
}

export const palmSize = (lm) => dist(lm[0], lm[9]) || 1e-6;

// How extended each finger is, 0 (folded) .. 1 (straight), thumb first.
export function extension(lm) {
  const palm = palmSize(lm);
  const out = [];
  // Thumb: far from the wrist and fairly straight.
  const tr = dist(lm[0], lm[4]) / palm;
  const ts = (angle(lm[1], lm[2], lm[3]) + angle(lm[2], lm[3], lm[4])) / 2;
  out.push(sig((tr - 1.05) * 12) * sig((ts - 135) / 8));
  for (let f = 1; f < 5; f++) {
    const r = dist(lm[0], lm[TIPS[f]]) / (dist(lm[0], lm[PIPS[f]]) || 1e-6);
    out.push(sig((r - 1.1) * 14));
  }
  return out;
}

// Built-in gestures: which fingers must be up (1), down (0) or either (null).
const PATTERN = {
  open: [1, 1, 1, 1, 1],
  fist: [0, 0, 0, 0, 0],
  L: [1, 1, 0, 0, 0],
  V: [0, 1, 1, 0, 0],
  up: [1, 0, 0, 0, 0],
  point: [0, 1, 0, 0, 0],
  rock: [null, 1, 0, 0, 1],
  shaka: [1, 0, 0, 0, 1],
};

function patternScore(e, pat) {
  let logp = 0, n = 0;
  pat.forEach((want, i) => {
    if (want === null) return;
    const p = want ? e[i] : 1 - e[i];
    logp += Math.log(Math.max(p, 1e-4)); n++;
  });
  return Math.exp(logp / n); // geometric mean
}

// Score every built-in gesture, 0..1.
export function scoreBuiltin(lm) {
  const e = extension(lm), palm = palmSize(lm);
  const s = {};
  for (const [k, pat] of Object.entries(PATTERN)) s[k] = patternScore(e, pat);
  // L needs the thumb out sideways, not alongside the index finger.
  const th = angleBetween(sub(lm[4], lm[2]), sub(lm[8], lm[5]));
  s.L *= sig((th - 45) / 6);
  // O: thumb tip meets the index tip while the fingers stay rounded open.
  const touch = dist(lm[4], lm[8]) / palm;
  const open = dist(lm[0], lm[8]) / palm;
  const curve = (angle(lm[5], lm[6], lm[7]) + angle(lm[6], lm[7], lm[8])) / 2;
  s.O = sig((0.45 - touch) * 14) * sig((open - 0.95) * 10) * sig((165 - curve) / 8);
  // A ring of fingers is not a fist.
  s.fist *= 1 - s.O;
  return s;
}

function angleBetween(u, v) {
  const d = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (norm(u) * norm(v) || 1);
  return Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI;
}

// Pose-normalised feature vector for custom gestures: wrist at the origin,
// palm size 1, wrist→middle-knuckle pointing up, left hands mirrored.
export function features(lm, handedness = "Right") {
  const o = lm[0], palm = palmSize(lm);
  const ax = (lm[9].x - o.x), ay = (lm[9].y - o.y);
  const t = Math.atan2(ax, -ay); // rotate so the palm axis points to -y
  const c = Math.cos(-t), s = Math.sin(-t), mx = handedness === "Left" ? -1 : 1;
  const v = [];
  for (const p of lm) {
    const x = (p.x - o.x) / palm, y = (p.y - o.y) / palm, z = ((p.z || 0) - (o.z || 0)) / palm;
    v.push(mx * (x * c - y * s), x * s + y * c, z * 0.5);
  }
  for (const e of extension(lm)) v.push(e * 2);
  return v;
}

const sq = (a, b) => a.reduce((acc, v, i) => acc + (v - b[i]) ** 2, 0);

// Custom gestures: nearest samples, turned into a 0..1 score.
export function scoreCustom(feat, library, sigma = 0.55) {
  const s = {};
  for (const g of library) {
    let best = Infinity;
    for (const smp of g.samples) best = Math.min(best, sq(feat, smp));
    s[g.name] = Math.exp(-best / (feat.length * sigma * sigma) * 8);
  }
  return s;
}

// Pick the winning label, or null when nothing is confident enough.
export function classify(lm, handedness, library = [], thr = 0.75) {
  const scores = { ...scoreBuiltin(lm), ...(library.length ? scoreCustom(features(lm, handedness), library) : {}) };
  let label = null, best = 0;
  for (const [k, v] of Object.entries(scores)) if (v > best) { best = v; label = k; }
  return { label: best >= thr ? label : null, score: best, scores };
}

// Average a recording into a few representative samples.
export function summarise(frames, keep = 12) {
  if (frames.length <= keep) return frames;
  const step = frames.length / keep, out = [];
  for (let i = 0; i < keep; i++) out.push(frames[Math.floor(i * step)]);
  return out;
}

// How similar a new recording is to the existing gestures (warn on clashes).
export function nearestExisting(samples, library, lmSample) {
  let worst = { name: null, score: 0 };
  if (lmSample) {
    const b = scoreBuiltin(lmSample);
    for (const [k, v] of Object.entries(b)) if (v > worst.score) worst = { name: k, score: v };
  }
  for (const smp of samples.slice(0, 3)) {
    const c = scoreCustom(smp, library);
    for (const [k, v] of Object.entries(c)) if (v > worst.score) worst = { name: k, score: v };
  }
  return worst;
}

// A gesture counts only after it is held; it fires once until released.
export class Stabilizer {
  constructor(holdMs = 200, releaseMs = 250) { this.hold = holdMs; this.release = releaseMs; this.reset(); }
  reset() { this.cur = null; this.since = 0; this.fired = null; this.lostAt = 0; }
  update(label, t) {
    if (label !== this.cur) {
      if (label === null && this.cur !== null && !this.lostAt) { this.lostAt = t; }
      if (label === null && this.lostAt && t - this.lostAt < this.release) return { label: this.cur, progress: 1, fire: null };
      this.cur = label; this.since = t; this.lostAt = 0;
      if (label !== this.fired) this.fired = null;
    } else this.lostAt = 0;
    if (label === null) { this.fired = null; return { label: null, progress: 0, fire: null }; }
    const progress = Math.min(1, (t - this.since) / this.hold);
    if (progress >= 1 && this.fired !== label) { this.fired = label; return { label, progress, fire: label }; }
    return { label, progress, fire: null };
  }
}

// Combo state machine: walks a gesture tree such as L → O → V.
export class Sequencer {
  constructor(config) { this.cfg = config; this.reset(); }
  reset() { this.path = []; this.node = this.cfg.combo; this.t = 0; }
  // Returns the action id to run (or null) and whether it belongs to a combo.
  feed(g, t) {
    if (this.path.length && t - this.t > this.cfg.comboTimeoutMs) this.reset();
    const next = this.node?.next?.[g];
    if (next) {
      this.path.push(g); this.node = next; this.t = t;
      const done = !next.next || !Object.keys(next.next).length;
      const act = { action: next.action, combo: true, step: this.path.length, done };
      if (done) this.reset();
      return act;
    }
    // Not the next combo step: fall back to the single-gesture binding.
    if (this.path.length && this.cfg.combo.next[g]) { this.reset(); return this.feed(g, t); }
    const single = this.cfg.bindings[g];
    if (single) { if (this.path.length) this.reset(); return { action: single, combo: false }; }
    return null;
  }
  expected() { return this.node?.next ? Object.keys(this.node.next) : []; }
}

// Only web addresses may be opened; never file:, javascript:, data: …
export function safeUrl(u) {
  try {
    const url = new URL(String(u).trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch { return null; }
}

// Pitch / yaw / roll (degrees) from MediaPipe's 4×4 facial transformation
// matrix (column-major).
export function headPose(m) {
  const r = (row, col) => m[col * 4 + row];
  const sy = Math.hypot(r(0, 0), r(1, 0));
  const pitch = Math.atan2(r(2, 1), r(2, 2)), yaw = Math.atan2(-r(2, 0), sy), roll = Math.atan2(r(1, 0), r(0, 0));
  const d = 180 / Math.PI;
  return { pitch: pitch * d, yaw: yaw * d, roll: roll * d };
}

// 1-D Kalman filter (constant value + noise) to steady the head-pose readout.
export class Kalman1D {
  constructor(q = 0.02, r = 0.6) { this.q = q; this.r = r; this.x = null; this.p = 1; }
  update(z) {
    if (this.x === null) { this.x = z; return z; }
    this.p += this.q;
    const k = this.p / (this.p + this.r);
    this.x += k * (z - this.x); this.p *= 1 - k;
    return this.x;
  }
}

export const DEFAULT_CONFIG = {
  comboTimeoutMs: 4000,
  combo: { next: { L: { action: "combo_browser", next: { O: { action: "combo_youtube", next: { V: { action: "combo_playlist" } } } } } } },
  bindings: { open: "play_pause", fist: "confirm", up: "like", point: "pointer", rock: "theme", shaka: "mute" },
};
