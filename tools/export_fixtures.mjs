// Regenerate tests/fixtures/poses.json from the shared pose descriptions.
// Run: node tools/export_fixtures.mjs
import { writeFileSync } from "node:fs";
import { POSES, landmarks } from "../web/js/hands.js";
import { scoreBuiltin, features } from "../web/js/core.js";

const cases = [];
for (const name of Object.keys(POSES)) {
  for (const [i, opt] of [{}, { scale: 0.7, rot: 25 }, { scale: 1.3, rot: -20, mirror: true, jitter: 0.006, seed: 7 }].entries()) {
    const lm = landmarks(name, opt);
    const handed = opt.mirror ? "Left" : "Right";
    cases.push({ name, variant: i, handedness: handed, landmarks: lm.map((p) => [p.x, p.y, p.z]), scores: scoreBuiltin(lm), features: features(lm, handed) });
  }
}
writeFileSync(new URL("../tests/fixtures/poses.json", import.meta.url), JSON.stringify({ generatedBy: "tools/export_fixtures.mjs", cases }));
console.log(`wrote ${cases.length} cases`);
