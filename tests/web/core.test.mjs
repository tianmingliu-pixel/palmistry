// Run: node --test tests/web
import test from "node:test";
import assert from "node:assert/strict";
import { POSES, landmarks, mix } from "../../web/js/hands.js";
import { classify, features, Stabilizer, Sequencer, safeUrl, DEFAULT_CONFIG, BUILTIN } from "../../web/js/core.js";
import { ALL, KEYS } from "../../web/js/i18n.js";

test("every built-in gesture survives noise, scale, rotation and mirroring", () => {
  for (const name of BUILTIN) {
    for (let seed = 1; seed <= 30; seed++) {
      const lm = landmarks(name, { jitter: 0.01, seed, scale: 0.6 + (seed % 5) * 0.2, rot: ((seed * 37) % 60) - 30, mirror: seed % 2 === 0 });
      assert.equal(classify(lm, seed % 2 ? "Right" : "Left").label, name, `${name} seed ${seed}`);
    }
  }
});

test("a relaxed hand triggers nothing", () => {
  for (let seed = 1; seed <= 30; seed++) assert.equal(classify(landmarks("rest", { jitter: 0.01, seed })).label, null);
});

test("transitions between gestures do not fire stray gestures for long", () => {
  // Walk L → O → V slowly; the stabilizer must only ever fire the endpoints.
  const st = new Stabilizer(200, 250), fired = [];
  let t = 0;
  for (const [a, b] of [["rest", "L"], ["L", "O"], ["O", "V"], ["V", "rest"]]) {
    for (let i = 0; i <= 40; i++) {
      const k = Math.min(1, i / 12);
      const c = classify(landmarks(mix(a, b, k), { jitter: 0.004, seed: i + 1 }));
      const r = st.update(c.label, (t += 33));
      if (r.fire) fired.push(r.fire);
    }
  }
  assert.deepEqual(fired, ["L", "O", "V"]);
});

test("custom gestures are learned without stealing built-ins", () => {
  const three = { ...POSES.open, t: POSES.V.t, p: POSES.fist.p };
  const lib = [{ name: "three", samples: [features(landmarks(three)), features(landmarks(three, { rot: 15, scale: 0.8 }))] }];
  assert.equal(classify(landmarks(three, { jitter: 0.006, seed: 3, rot: 8 }), "Right", lib).label, "three");
  for (const name of BUILTIN) assert.equal(classify(landmarks(name), "Right", lib).label, name);
});

test("combo L → O → V and single bindings", () => {
  const q = new Sequencer(DEFAULT_CONFIG);
  assert.equal(q.feed("L", 0).action, "combo_browser");
  assert.equal(q.feed("O", 500).action, "combo_youtube");
  const v = q.feed("V", 900);
  assert.equal(v.action, "combo_playlist");
  assert.ok(v.done);
  assert.equal(q.feed("open", 1000).action, "play_pause");
  assert.equal(q.feed("V", 1100), null);
});

test("only http(s) addresses can be opened", () => {
  assert.ok(safeUrl("https://youtube.com"));
  for (const bad of ["javascript:alert(1)", "file:///etc/passwd", "data:text/html,x", "chrome://settings", "nonsense"]) assert.equal(safeUrl(bad), null);
});

test("all four languages define every string", () => {
  for (const [code, dict] of Object.entries(ALL)) for (const k of KEYS) assert.ok(dict[k], `${code} is missing ${k}`);
});
