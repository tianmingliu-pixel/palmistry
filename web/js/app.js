import { POSES, landmarks as synth, mix, handSVG } from "./hands.js";
import { classify, features, summarise, nearestExisting, Stabilizer, Sequencer, safeUrl, headPose, Kalman1D, DEFAULT_CONFIG } from "./core.js";
import { LANGS, detectLang, setLang, lang, t } from "./i18n.js";
import { openCamHelp } from "./camhelp.js";

const MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0";
const MODELS = {
  hand: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
  face: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
};
const LINKS = { youtube: "https://www.youtube.com/", playlist: "https://www.youtube.com/feed/playlists" };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem("palmistry." + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("palmistry." + k, JSON.stringify(v)); } catch {} },
};

/* ---------------- gesture catalogue ---------------- */
const COMBO = [["L", "combo_browser"], ["O", "combo_youtube"], ["V", "combo_playlist"]];
const SINGLE = [["open", "play_pause", "play"], ["fist", "confirm", "op"], ["up", "like", "op"], ["point", "pointer", "ptr"], ["rock", "theme", "ui"], ["shaka", "mute", "play"]];
const CUSTOM_ACTIONS = ["url", "text", "like", "play_pause", "mute", "theme", "confirm"];
let library = store.get("library", []);
const gname = (k) => (POSES[k] ? t("g_" + k) : k);

/* ---------------- state ---------------- */
const S = {
  mode: null, playing: true, muted: false, likes: store.get("likes", 0),
  browser: 0, stab: new Stabilizer(200, 250), seq: new Sequencer(DEFAULT_CONFIG),
  pose: { pitch: new Kalman1D(), yaw: new Kalman1D(), roll: new Kalman1D() },
  live: null, lastLm: null, lastHanded: "Right", pointer: false, dwellEl: null, dwellT: 0,
  rec: null, fps: 0, mirror: true,
};
// Front cameras are shown like a mirror; rear cameras are not.
const mx = (x) => (S.mirror ? 1 - x : x);

/* ---------------- i18n + theme ---------------- */
function applyLang(code) {
  setLang(code);
  document.querySelectorAll("[data-t]").forEach((el) => { el.textContent = t(el.dataset.t); });
  const L = LANGS.find((l) => l.code === lang());
  $("langBtn").textContent = `🌐 ${L.flag} ${L.name} ▾`;
  $("langList").innerHTML = LANGS.map((l) => `<li role="option" data-l="${l.code}" aria-selected="${l.code === lang()}">${l.flag} ${l.name}</li>`).join("");
  renderGuide(); renderCombo(); renderBrowser(); renderPlayer();
  if (!S.mode) $("startMsg").textContent = "";
}
$("langBtn").onclick = () => { const h = $("langList").hidden; $("langList").hidden = !h; $("langBtn").setAttribute("aria-expanded", h); };
$("langList").onclick = (e) => { const li = e.target.closest("li"); if (li) { applyLang(li.dataset.l); $("langList").hidden = true; } };
document.addEventListener("click", (e) => { if (!e.target.closest(".langpick")) $("langList").hidden = true; });
function setTheme(th) { document.documentElement.dataset.theme = th; store.set("theme", th); }
$("themeBtn").onclick = () => setTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
setTheme(store.get("theme", "dark"));

/* ---------------- guide (the "manual") ---------------- */
function card(k, act, cls, badge, opts = {}) {
  const art = opts.svg || handSVG(k, { size: 74, label: gname(k) });
  return `<div class="gc" data-g="${esc(k)}" tabindex="0">${opts.del ? `<button class="del" data-del="${esc(k)}" aria-label="${t("del")}">✕</button>` : ""}${art}
    <div class="gn">${esc(gname(k))}</div><div class="gf">${esc(act)}</div>
    <div class="bar"><i></i></div><span class="bd ${cls}">${esc(badge)}</span></div>`;
}
function lmSVG(pts) { // draw a recorded gesture from its own landmarks
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const sc = 80 / Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 1e-6);
  const P = pts.map(([x, y]) => [60 + (x - cx) * sc, 60 + (y - cy) * sc]);
  const poly = (ix) => ix.map((i) => P[i][0].toFixed(1) + "," + P[i][1].toFixed(1)).join(" ");
  const fingers = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
  const palm = poly([0, 1, 5, 9, 13, 17]);
  let s = `<svg class="hand" viewBox="6 4 108 112" width="74" height="86" role="img">`;
  s += `<polygon points="${palm}" fill="var(--hand-line)" stroke="var(--hand-line)" stroke-width="13" stroke-linejoin="round"/>`;
  for (const f of fingers) s += `<polyline points="${poly(f)}" fill="none" stroke="var(--hand-line)" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`;
  s += `<polygon points="${palm}" fill="var(--hand-fill)" stroke="var(--hand-fill)" stroke-width="10" stroke-linejoin="round"/>`;
  for (const f of fingers) s += `<polyline points="${poly(f)}" fill="none" stroke="var(--hand-fill)" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`;
  for (const [x, y] of P) s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.8" fill="var(--hand-dot)"/>`;
  return s + "</svg>";
}
const actLabel = (a) => a.type === "url" ? `${t("a_url")} · ${a.param.replace(/^https?:\/\//, "").slice(0, 22)}` : a.type === "text" ? `${t("a_text")}` : t("a_" + a.type);
function renderGuide() {
  $("comboCards").innerHTML = COMBO.map(([k, a], i) => card(k, t("a_" + a), "combo", t("c_combo")) + (i < 2 ? `<span class="sep">›</span>` : "")).join("");
  $("singleCards").innerHTML = SINGLE.map(([k, a, c]) => card(k, t("a_" + a), c, t("c_" + c))).join("");
  $("mineCards").innerHTML = library.length
    ? library.map((g) => card(g.name, actLabel(g.action), "mine", t("c_mine"), { svg: lmSVG(g.preview), del: true })).join("")
    : `<div class="empty">${t("mineEmpty")}</div>`;
}
// Hover: the hand eases from an open palm into the gesture.
document.addEventListener("mouseover", (e) => {
  const c = e.target.closest(".gc"); if (!c || c._anim || !POSES[c.dataset.g]) return;
  const svgHost = c.querySelector("svg.hand"); if (!svgHost) return;
  c._anim = true; const k = c.dataset.g, t0 = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - t0) / 650), ease = p < .5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
    const tmp = document.createElement("div"); tmp.innerHTML = handSVG(mix("open", k, ease), { size: 74, label: gname(k) });
    c.replaceChild(tmp.firstChild, c.querySelector("svg.hand"));
    if (p < 1) requestAnimationFrame(step); else setTimeout(() => (c._anim = false), 400);
  };
  requestAnimationFrame(step);
});
$("mineCards").addEventListener("click", (e) => {
  const d = e.target.closest("[data-del]"); if (!d) return;
  library = library.filter((g) => g.name !== d.dataset.del); store.set("library", library); renderGuide();
});
function updateBars(scores, liveLabel) {
  document.querySelectorAll(".gc").forEach((c) => {
    const v = scores?.[c.dataset.g] ?? 0;
    c.querySelector(".bar i").style.width = (v * 100).toFixed(0) + "%";
    c.classList.toggle("live", c.dataset.g === liveLabel);
  });
}
function flashCard(k) { document.querySelectorAll(`.gc[data-g="${CSS.escape(k)}"]`).forEach((c) => { c.classList.remove("fire"); void c.offsetWidth; c.classList.add("fire"); }); }

/* ---------------- action stage ---------------- */
function renderCombo() {
  const done = S.seq.path.length;
  $("comboBar").innerHTML = COMBO.map(([k], i) => `<span class="step ${i < done ? "done" : i === done ? "next" : ""}">${k}${i < done ? " ✓" : ""}</span>${i < 2 ? '<span class="arrow">›</span>' : ""}`).join("");
}
function renderBrowser() {
  const v = $("view"), a = $("addr");
  if (S.browser === 0) { a.textContent = "—"; v.innerHTML = `<div class="idle">${t("browserIdle")}</div>`; return; }
  if (S.browser === 1) { a.textContent = t("newTab"); v.innerHTML = `<div class="idle" style="font:600 22px var(--f-disp);color:var(--ink)">Palmistry</div><div class="idle">${t("comboHint")} · O → YouTube</div>`; return; }
  if (S.browser === 2) {
    a.textContent = "youtube.com";
    const hues = [12, 200, 280, 40, 160, 330];
    v.innerHTML = `<div class="muted small">${t("ytHome")}</div><div class="tiles">${hues.map((h) => `<div class="tile"><div class="thumb" style="background:hsl(${h} 45% 40%)"></div><div class="ln"></div><div class="ln" style="width:60%"></div></div>`).join("")}</div>
      <button class="ghost small openReal" data-open="youtube" data-dwell>↗ ${t("openReal")}</button>`;
    return;
  }
  a.textContent = "youtube.com/feed/playlists";
  const songs = ["Moonlight Sonata — L. v. Beethoven", "Clair de Lune — C. Debussy", "Gymnopédie No.1 — E. Satie", "Canon in D — J. Pachelbel"];
  v.innerHTML = `<div class="muted small">${t("playlist")}</div><div class="pl">${songs.map((s, i) => `<div class="it ${i === 0 ? "on" : ""}"><span class="no">${i === 0 ? "▶" : i + 1}</span>${s}</div>`).join("")}</div>
    <button class="ghost small openReal" data-open="playlist" data-dwell>↗ ${t("openReal")}</button>`;
}
$("view").addEventListener("click", (e) => { const b = e.target.closest("[data-open]"); if (b) window.open(LINKS[b.dataset.open], "_blank", "noopener"); });
function renderPlayer() {
  $("playState").textContent = S.playing ? (S.muted ? t("muted") : t("playing")) : t("paused");
  document.querySelector(".player").classList.toggle("paused", !S.playing);
  $("muteBtn").textContent = S.muted ? "🔇" : "🔊";
  $("likeN").textContent = S.likes;
}
$("eq").innerHTML = "<i></i>".repeat(28);
setInterval(() => { if (!S.playing) return; $("eq").querySelectorAll("i").forEach((b, i) => { b.style.height = (S.muted ? 10 : 18 + 70 * Math.abs(Math.sin(performance.now() / 260 + i * 0.7)) * Math.random()) + "%"; }); }, 140);
$("ppBtn").onclick = () => run({ type: "play_pause" }, "click");
$("muteBtn").onclick = () => run({ type: "mute" }, "click");
$("likeBtn").onclick = () => run({ type: "like" }, "click");

function toast(html, ms = 2400) { const el = $("toast"); el.innerHTML = html; el.classList.add("on"); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove("on"), ms); }
function log(g, what) {
  const li = document.createElement("li"); const tm = new Date().toLocaleTimeString([], { hour12: false });
  li.innerHTML = `${tm} <b>${esc(g)}</b> → ${esc(what)}`; $("log").prepend(li);
  while ($("log").children.length > 30) $("log").lastChild.remove();
}

// Run an action. Combo steps drive the simulated browser.
function run(a, g) {
  switch (a.type) {
    case "combo_browser": S.browser = 1; break;
    case "combo_youtube": S.browser = 2; break;
    case "combo_playlist": S.browser = 3; S.playing = true; toast("🎵 " + t("playlist")); break;
    case "play_pause": S.playing = !S.playing; toast(S.playing ? "▶ " + t("playing") : "⏸ " + t("paused")); break;
    case "mute": S.muted = !S.muted; toast(S.muted ? "🔇 " + t("muted") : "🔊 " + t("unmuted")); break;
    case "like": S.likes++; store.set("likes", S.likes); toast("♥ " + t("liked")); heart(); break;
    case "confirm": toast("✓ " + t("confirmed")); if (S.dwellEl) S.dwellEl.click(); break;
    case "theme": { const d = document.documentElement.dataset.theme !== "light"; setTheme(d ? "light" : "dark"); toast(d ? t("themeLight") : t("themeDark")); break; }
    case "pointer": toast(t("pointerOn")); break;
    case "url": {
      const u = safeUrl(a.param); if (!u) break;
      toast(`${t("open_hint")} <button class="primary" id="openNow">${t("allow")}</button>`, 6000);
      $("openNow").onclick = () => { window.open(u, "_blank", "noopener"); $("toast").classList.remove("on"); };
      break;
    }
    case "text": toast(esc(a.param || ""), 3500); break;
  }
  renderBrowser(); renderPlayer(); renderCombo();
  log(gname(g), a.type.startsWith("combo_") ? t("a_" + a.type) : a.type === "url" || a.type === "text" ? actLabel(a) : t("a_" + a.type));
}
function heart() {
  const h = document.createElement("div"); h.textContent = "♥";
  Object.assign(h.style, { position: "fixed", left: "50%", top: "45%", fontSize: "80px", color: "#E08A7A", transition: "all .9s", zIndex: 70, pointerEvents: "none" });
  document.body.appendChild(h); requestAnimationFrame(() => { h.style.transform = "translateY(-120px) scale(1.4)"; h.style.opacity = "0"; });
  setTimeout(() => h.remove(), 1000);
}

/* ---------------- per-frame pipeline ---------------- */
function onHand(lm, handed, now, aspect = 4 / 3) {
  const lmA = lm.map((p) => ({ x: p.x * aspect, y: p.y, z: (p.z || 0) * aspect }));
  S.lastLm = lmA; S.lastHanded = handed;
  const c = classify(lmA, handed, library);
  updateBars(c.scores, c.label);
  const st = S.stab.update(c.label, now);
  $("nowLabel").textContent = st.label ? gname(st.label) : "—";
  $("nowScore").textContent = c.label ? `${t("detected")} · ${c.score.toFixed(2)}` : `${c.score.toFixed(2)}`;
  $("holdRing").style.strokeDashoffset = (94.2 * (1 - (st.label ? st.progress : 0))).toFixed(1);
  S.pointer = st.label === "point" && st.progress >= 1;
  if (S.pointer) movePointer(lm[8], now); else hidePointer();
  if (S.rec?.capturing) captureFrame(lmA, handed);
  if (!st.fire || S.rec) return;
  flashCard(st.fire);
  const custom = library.find((g) => g.name === st.fire);
  if (custom) { S.seq.reset(); run(custom.action, st.fire); return; }
  const r = S.seq.feed(st.fire, now);
  if (r) run({ type: r.action }, st.fire);
  if (r?.done) setTimeout(() => toast("✨ " + t("comboDone")), 600);
}
function noHand(now) {
  S.lastLm = null; updateBars(null, null); S.stab.update(null, now); hidePointer();
  $("nowLabel").textContent = "—"; $("nowScore").textContent = t("noHand"); $("holdRing").style.strokeDashoffset = 94.2;
}

/* air pointer with dwell-to-click */
function movePointer(tip, now) {
  const p = $("pointer"); p.hidden = false;
  const x = mx(tip.x) * innerWidth, y = tip.y * innerHeight;
  p.style.left = x + "px"; p.style.top = y + "px";
  const el = document.elementFromPoint(x, y)?.closest("[data-dwell],.gc,button");
  if (el !== S.dwellEl) { S.dwellEl?.classList.remove("dwell"); S.dwellEl = el; S.dwellT = now; el?.classList.add("dwell"); }
  const prog = el ? Math.min(1, (now - S.dwellT) / 1000) : 0;
  p.style.setProperty("--dw", (prog * 100).toFixed(0) + "%");
  if (el && prog >= 1) { el.click(); S.dwellT = now + 800; }
}
function hidePointer() { $("pointer").hidden = true; S.dwellEl?.classList.remove("dwell"); S.dwellEl = null; }

/* drawing: holographic HUD */
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
const CY = "79,216,255", GR = "57,255,176";
function backdrop(g, W, H, video) {
  g.fillStyle = "#020409"; g.fillRect(0, 0, W, H);
  if (video) {
    g.save(); if (S.mirror) { g.translate(W, 0); g.scale(-1, 1); } g.filter = "saturate(.55) contrast(1.08) brightness(.8)";
    g.drawImage(video, 0, 0, W, H); g.restore();
    g.fillStyle = `rgba(${CY},.07)`; g.fillRect(0, 0, W, H);
  } else {
    g.strokeStyle = `rgba(${CY},.06)`; g.lineWidth = 1;
    for (let x = 0; x <= W; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y <= H; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  }
  // edge ticks like an instrument frame
  g.strokeStyle = `rgba(${CY},.55)`; g.lineWidth = 1;
  for (let x = 20; x < W; x += 20) { const l = x % 100 === 0 ? 10 : 5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, l); g.moveTo(x, H); g.lineTo(x, H - l); g.stroke(); }
  for (let y = 20; y < H; y += 20) { const l = y % 100 === 0 ? 10 : 5; g.beginPath(); g.moveTo(0, y); g.lineTo(l, y); g.moveTo(W, y); g.lineTo(W - l, y); g.stroke(); }
}
function bracket(g, x, y, w, h, c, len = 16) {
  g.strokeStyle = c; g.lineWidth = 2;
  for (const [px, py, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
    g.beginPath(); g.moveTo(px + dx * len, py); g.lineTo(px, py); g.lineTo(px, py + dy * len); g.stroke();
  }
}
function drawHand(cv, video, lm, label) {
  const g = cv.getContext("2d"), W = cv.width, H = cv.height;
  g.save(); backdrop(g, W, H, video);
  if (lm) {
    const P = lm.map((p) => [mx(p.x) * W, p.y * H]);
    const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]);
    const x0 = Math.min(...xs) - 18, y0 = Math.min(...ys) - 18, x1 = Math.max(...xs) + 18, y1 = Math.max(...ys) + 18;
    bracket(g, x0, y0, x1 - x0, y1 - y0, `rgba(${CY},.8)`);
    g.lineCap = "round"; g.lineJoin = "round";
    g.shadowColor = `rgba(${CY},.9)`; g.shadowBlur = 14;
    g.strokeStyle = `rgba(${CY},.95)`; g.lineWidth = 3;
    for (const [a, b] of BONES) { g.beginPath(); g.moveTo(...P[a]); g.lineTo(...P[b]); g.stroke(); }
    g.shadowColor = `rgba(${GR},.9)`;
    for (const [i, [x, y]] of P.entries()) {
      const tip = [4, 8, 12, 16, 20].includes(i);
      g.beginPath(); g.arc(x, y, tip ? 6 : 3.5, 0, 7); g.fillStyle = tip ? `rgb(${GR})` : "#E8FBFF"; g.fill();
      if (tip) { g.beginPath(); g.arc(x, y, 11, 0, 7); g.strokeStyle = `rgba(${GR},.45)`; g.lineWidth = 1; g.stroke(); }
    }
    g.shadowBlur = 0;
    // reticle on the palm centre
    const cx = (P[0][0] + P[5][0] + P[17][0]) / 3, cy = (P[0][1] + P[5][1] + P[17][1]) / 3, t = performance.now() / 600;
    g.strokeStyle = `rgba(${CY},.7)`; g.lineWidth = 1.2;
    g.beginPath(); g.arc(cx, cy, 22, t, t + 1.4); g.stroke(); g.beginPath(); g.arc(cx, cy, 22, t + Math.PI, t + Math.PI + 1.4); g.stroke();
    g.beginPath(); g.moveTo(cx - 6, cy); g.lineTo(cx + 6, cy); g.moveTo(cx, cy - 6); g.lineTo(cx, cy + 6); g.stroke();
    g.font = "12px 'Share Tech Mono', monospace"; g.fillStyle = `rgba(${CY},.9)`;
    g.fillText(`X ${mx(lm[0].x).toFixed(3)}  Y ${lm[0].y.toFixed(3)}`, x0, y1 + 18);
    if (label) { g.font = "700 18px Orbitron, Inter, sans-serif"; g.fillStyle = "#E8FBFF"; g.shadowColor = `rgba(${CY},.9)`; g.shadowBlur = 10; g.fillText(gname(label).toUpperCase(), x0, y0 - 10); g.shadowBlur = 0; }
  }
  g.restore();
}
function drawFace(cv, video, face) {
  const g = cv.getContext("2d"), W = cv.width, H = cv.height;
  backdrop(g, W, H, video);
  if (!face) return;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  g.fillStyle = `rgba(${CY},.85)`; g.shadowColor = `rgba(${CY},.8)`; g.shadowBlur = 4;
  for (let i = 0; i < face.length; i += 2) {
    const x = mx(face[i].x) * W, y = face[i].y * H;
    g.fillRect(x - 1, y - 1, 2, 2);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  g.shadowBlur = 0;
  bracket(g, x0 - 14, y0 - 14, x1 - x0 + 28, y1 - y0 + 28, `rgba(${GR},.85)`, 20);
  g.font = "12px 'Share Tech Mono', monospace"; g.fillStyle = `rgba(${GR},.9)`;
  g.fillText(`TARGET LOCK · ${face.length} PTS`, x0 - 14, y0 - 22);
}
function drawDemoFace(cv, tt) {
  const g = cv.getContext("2d"), W = cv.width, H = cv.height;
  backdrop(g, W, H, null);
  const yaw = Math.sin(tt / 1400) * 18, pitch = Math.sin(tt / 1900) * 9;
  g.fillStyle = `rgba(${CY},.85)`; g.shadowColor = `rgba(${CY},.8)`; g.shadowBlur = 4;
  for (let a = 0; a < 360; a += 6) for (let r = .2; r <= 1; r += .16) {
    const x = Math.cos(a * Math.PI / 180) * r, y = Math.sin(a * Math.PI / 180) * r * 1.25;
    const z = Math.sqrt(Math.max(0, 1 - x * x - (y / 1.25) ** 2));
    const sx = W / 2 + (x * Math.cos(yaw * Math.PI / 180) + z * Math.sin(yaw * Math.PI / 180)) * 120;
    const sy = H / 2 + (y + z * Math.sin(pitch * Math.PI / 180) * .4) * 120;
    g.fillRect(sx, sy, 2, 2);
  }
  g.shadowBlur = 0;
  bracket(g, W / 2 - 150, H / 2 - 175, 300, 350, `rgba(${GR},.8)`, 20);
  g.fillStyle = `rgba(${CY},.75)`; g.font = "13px 'Share Tech Mono', monospace"; g.textAlign = "center"; g.fillText(t("demoRunning"), W / 2, 30); g.textAlign = "start";
  setPose({ pitch, yaw, roll: Math.sin(tt / 2500) * 4 });
}
/* starfield + status light */
function stars() {
  const c = $("stars"), g = c.getContext("2d"); c.width = innerWidth; c.height = innerHeight;
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(200,235,255,${(.15 + r() * .6).toFixed(2)})`; const z = r() < .08 ? 1.6 : .9; g.fillRect(r() * c.width, r() * c.height, z, z); }
}
addEventListener("resize", stars); stars();
let fpsN = 0, fpsT = performance.now();
function tickSys() {
  fpsN++; const now = performance.now();
  if (now - fpsT > 1000) { $("sysTxt").textContent = `SYS · ${S.mode === "camera" ? "ONLINE" : S.mode === "demo" ? "DEMO" : "STANDBY"} · ${fpsN} FPS`; fpsN = 0; fpsT = now; }
}
function setPose(p) {
  $("pPitch").textContent = S.pose.pitch.update(p.pitch).toFixed(0) + "°";
  $("pYaw").textContent = S.pose.yaw.update(p.yaw).toFixed(0) + "°";
  $("pRoll").textContent = S.pose.roll.update(p.roll).toFixed(0) + "°";
}

/* ---------------- camera mode ---------------- */
let hands = null, faces = null, stream = null;
/* Works with whatever camera the visitor has: built-in, USB, phone front/back,
   virtual cameras. Asks for HD first, then steps down until any camera works. */
const UA = navigator.userAgent;
const EMBEDDED = /Electron|; wv\)|MicroMessenger|WeChat|FBAN|FBAV|Instagram|Line\/|DingTalk|QQ\//i.test(UA);
async function openStream(deviceId) {
  const md = navigator.mediaDevices;
  if (!md?.getUserMedia) { const e = new Error("no mediaDevices"); e.name = "NoMedia"; throw e; }
  const tries = deviceId
    ? [{ deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }, { deviceId: { exact: deviceId } }]
    : [{ facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, { width: { ideal: 640 } }, true];
  let last;
  for (const video of tries) {
    try { return await md.getUserMedia({ video, audio: false }); }
    catch (e) { last = e; if (e.name === "NotAllowedError" || e.name === "SecurityError") break; }
  }
  throw last;
}
async function useStream(st) {
  stream?.getTracks().forEach((tr) => tr.stop());
  stream = st;
  const track = st.getVideoTracks()[0], set = track.getSettings?.() || {};
  S.mirror = set.facingMode !== "environment";
  S.camId = set.deviceId || null; store.set("camId", S.camId);
  track.addEventListener("ended", () => { if (S.mode === "camera") { toast(t("camLost")); refreshCams(); } });
  const v = $("video"); v.srcObject = st; await v.play();
  refreshCams();
}
async function refreshCams() {
  const sel = $("camSel");
  try {
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
    sel.innerHTML = cams.map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === S.camId ? "selected" : ""}>📷 ${esc(d.label || t("camera") + " " + (i + 1))}</option>`).join("");
    sel.hidden = cams.length < 2;
  } catch { sel.hidden = true; }
}
$("camSel").onchange = async (e) => {
  try { await useStream(await openStream(e.target.value)); toast("📷 " + e.target.selectedOptions[0].textContent.replace("📷 ", "")); }
  catch (err) { toast(t(camReason(err))); }
};
navigator.mediaDevices?.addEventListener?.("devicechange", () => { if (S.mode === "camera") refreshCams(); });
const camReason = (err) => {
  const n = err?.name || "";
  return n === "NotFoundError" || n === "OverconstrainedError" || n === "NoMedia" ? "camNone"
    : n === "NotAllowedError" || n === "SecurityError" ? "camBlocked"
    : n === "NotReadableError" || n === "AbortError" ? "camBusy" : "camDenied";
};
function showStartError(key) {
  const box = $("startMsg");
  box.textContent = t(key);
  if (key === "camNone" || key === "camDenied" || EMBEDDED) {
    if (EMBEDDED) box.textContent += " " + t("openInBrowser");
    const b = document.createElement("button"); b.className = "ghost small"; b.textContent = "🔗 " + t("copyLink");
    b.style.marginLeft = "8px";
    b.onclick = async () => { try { await navigator.clipboard.writeText(location.href.split("?")[0]); b.textContent = "✓ " + t("copied"); } catch { prompt(t("copyLink"), location.href); } };
    box.appendChild(b);
  }
}
// Try to start: returns null on success, otherwise the reason.
async function tryStart() {
  let st;
  try { st = await openStream(store.get("camId", null)).catch(() => openStream(null)); }
  catch (err) { console.warn(err); return err?.name || "Error"; }
  try {
    if (!hands) {
      $("startMsg").textContent = t("loading");
      const vision = await import(`${MP}/vision_bundle.mjs`);
      const fs = await vision.FilesetResolver.forVisionTasks(`${MP}/wasm`);
      const make = async (Cls, extra, model) => {
        try { return await Cls.createFromOptions(fs, { baseOptions: { modelAssetPath: model, delegate: "GPU" }, runningMode: "VIDEO", ...extra }); }
        catch { return await Cls.createFromOptions(fs, { baseOptions: { modelAssetPath: model, delegate: "CPU" }, runningMode: "VIDEO", ...extra }); }
      };
      const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("model timeout")), 60000));
      [hands, faces] = await Promise.race([Promise.all([
        make(vision.HandLandmarker, { numHands: 1 }, MODELS.hand),
        make(vision.FaceLandmarker, { numFaces: 1, outputFacialTransformationMatrixes: true }, MODELS.face),
      ]), timeout]);
    }
  } catch (err) { console.warn(err); hands = faces = null; st.getTracks().forEach((tr) => tr.stop()); return "modelFail"; }
  await useStream(st);
  S.mode = "camera"; $("startBox").hidden = true; maybeOnboard(); loopCamera();
  return null;
}
async function startCamera() {
  $("startMsg").textContent = t("ch_checking");
  const err = await tryStart();
  if (!err) return;
  if (err === "modelFail") { showStartError("modelFail"); return; }
  showStartError(camReason({ name: err }));
  openHelper(err);
}
function openHelper(err) {
  openCamHelp({ dlg: $("camHelp"), lastError: err, tryStart: async () => {
    const e = await tryStart();
    if (e === "modelFail") { $("camHelp").close(); showStartError("modelFail"); return null; }
    return e;
  } });
}
$("helpBtn").onclick = () => openHelper(null);
let frame = 0, lastT = 0;
function loopCamera() {
  if (S.mode !== "camera") return;
  const v = $("video"), now = performance.now();
  if (v.readyState >= 2 && v.currentTime !== lastT) {
    lastT = v.currentTime;
    const hr = hands.detectForVideo(v, now);
    const lm = hr.landmarks?.[0];
    const handed = hr.handedness?.[0]?.[0]?.categoryName || "Right";
    if (lm) onHand(lm, handed, now, (v.videoWidth || 4) / (v.videoHeight || 3)); else noHand(now);
    drawHand($("handCv"), v, lm, lm ? S.stab.cur : null);
    if (S.rec) drawHand($("recCv"), v, lm, null);
    if (frame++ % 2 === 0) {
      const fr = faces.detectForVideo(v, now);
      const face = fr.faceLandmarks?.[0];
      drawFace($("faceCv"), v, face);
      $("faceStat").textContent = face ? `${face.length} ${t("points")}` : t("noFace");
      if (fr.facialTransformationMatrixes?.[0]) setPose(headPose(fr.facialTransformationMatrixes[0].data));
    }
    $("handStat").textContent = lm ? `21 ${t("points")} · ${handed}` : "";
    tickSys();
  }
  requestAnimationFrame(loopCamera);
}

/* ---------------- demo mode: a virtual hand walks through the gestures ---------------- */
const SCRIPT = ["rest", "L", "O", "V", "rest", "up", "rest", "rock", "rest", "shaka", "rest", "open", "rest", "rock", "rest"];
function startDemo() {
  S.mode = "demo"; $("startBox").hidden = true; maybeOnboard();
  const t0 = performance.now();
  const step = (now) => {
    if (S.mode !== "demo") return;
    const e = Math.max(0, now - t0) / 1400, i = Math.floor(e) % SCRIPT.length, f = e - Math.floor(e);
    const a = SCRIPT[i], b = SCRIPT[(i + 1) % SCRIPT.length];
    const k = f < .62 ? 0 : (f - .62) / .38, ease = k * k * (3 - 2 * k);
    const lm = synth(mix(a, b, ease), { jitter: .002, seed: (now | 0) % 997 + 1, scale: 1.9, rot: Math.sin(now / 1700) * 6, aspect: 4 / 3 });
    onHand(lm, "Right", now);
    drawHand($("handCv"), null, lm, S.stab.cur);
    if (S.rec) drawHand($("recCv"), null, lm, null);
    drawDemoFace($("faceCv"), now);
    $("faceStat").textContent = "demo"; $("handStat").textContent = `21 ${t("points")} · demo`; tickSys();
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
$("startBtn").onclick = startCamera;
$("demoBtn").onclick = startDemo;

/* ---------------- recorder ---------------- */
const dlg = $("recDlg");
$("recBtn").onclick = () => {
  if (!S.mode) { toast(t("rec_need_hand")); return; }
  $("recAction").innerHTML = CUSTOM_ACTIONS.map((a) => `<option value="${a}">${t("a_" + a)}</option>`).join("");
  $("recName").value = ""; $("recName").placeholder = t("rec_name_ph"); $("recErr").textContent = ""; $("recWarn").textContent = "";
  $("recMsg").textContent = ""; $("recSave").disabled = true; $("recGo").textContent = t("rec_go");
  S.rec = { frames: [], previews: [], capturing: false }; syncParam(); dlg.showModal();
};
dlg.addEventListener("close", () => { S.rec = null; });
$("recAction").onchange = syncParam;
function syncParam() {
  const a = $("recAction").value, p = $("recParam");
  p.hidden = !(a === "url" || a === "text"); p.value = ""; p.placeholder = a === "url" ? t("rec_url_ph") : t("rec_text_ph");
}
$("recGo").onclick = () => {
  if (!S.lastLm) { $("recMsg").textContent = t("rec_need_hand"); return; }
  S.rec.frames = []; S.rec.previews = []; $("recSave").disabled = true; $("recWarn").textContent = "";
  let n = 3; $("recMsg").textContent = `${n}…`;
  const iv = setInterval(() => {
    n--; if (n > 0) { $("recMsg").textContent = `${n}…`; return; }
    clearInterval(iv); $("recMsg").textContent = t("rec_count"); S.rec.capturing = true;
    setTimeout(() => { if (!S.rec) return; S.rec.capturing = false; finishCapture(); }, 2000);
  }, 700);
};
function captureFrame(lm, handed) {
  S.rec.frames.push(features(lm, handed));
  const f = features(lm, handed); S.rec.previews.push(Array.from({ length: 21 }, (_, i) => [f[i * 3], f[i * 3 + 1]]));
  S.rec.lastLm = lm;
}
function finishCapture() {
  const n = S.rec.frames.length;
  $("recMsg").textContent = t("rec_got", { n }) + (n >= 15 ? " ✓" : "");
  if (n < 15) { $("recMsg").textContent += " · " + t("rec_need_hand"); return; }
  const near = nearestExisting(S.rec.frames, library, S.rec.lastLm);
  $("recWarn").textContent = near.score > 0.75 ? t("rec_clash", { g: gname(near.name), p: Math.round(near.score * 100) }) : t("rec_tip");
  $("recSave").disabled = false; $("recGo").textContent = t("rec_again");
}
$("recSave").onclick = () => {
  const name = $("recName").value.trim(), type = $("recAction").value, param = $("recParam").value.trim();
  if (!name) { $("recErr").textContent = t("rec_err_name"); return; }
  if (POSES[name] || library.some((g) => g.name === name)) { $("recErr").textContent = t("rec_err_dup"); return; }
  if (type === "url" && !safeUrl(param)) { $("recErr").textContent = t("rec_err_url"); return; }
  const pv = S.rec.previews, mid = pv[Math.floor(pv.length / 2)];
  library.push({ name, action: { type, param: type === "url" ? safeUrl(param) : param }, samples: summarise(S.rec.frames, 16), preview: mid });
  store.set("library", library); renderGuide(); dlg.close(); toast("✓ " + name);
};
$("recName").oninput = () => ($("recErr").textContent = "");
$("recParam").oninput = () => ($("recErr").textContent = "");

/* export / import gesture packs (same format as the desktop edition) */
$("expBtn").onclick = () => {
  const blob = new Blob([JSON.stringify({ format: "palmistry-gestures", version: 1, gestures: library }, null, 1)], { type: "application/json" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "gestures.json"; a.click(); URL.revokeObjectURL(a.href);
};
$("impFile").onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    const ok = (g) => g && typeof g.name === "string" && g.name.length <= 24 && Array.isArray(g.samples) && g.samples.every((s) => Array.isArray(s) && s.length === 68 && s.every(Number.isFinite))
      && Array.isArray(g.preview) && g.preview.length === 21 && CUSTOM_ACTIONS.includes(g.action?.type) && (g.action.type !== "url" || safeUrl(g.action.param));
    const incoming = (data.gestures || []).filter(ok).filter((g) => !POSES[g.name] && !library.some((x) => x.name === g.name));
    library.push(...incoming.map((g) => ({ name: g.name, action: { type: g.action.type, param: String(g.action.param || "").slice(0, 300) }, samples: g.samples.slice(0, 32), preview: g.preview })));
    store.set("library", library); renderGuide(); toast(`✓ ${incoming.length}`);
  } catch { toast("✕ gestures.json"); }
  e.target.value = "";
};
$("resetBtn").onclick = () => { library = []; store.set("library", library); renderGuide(); };

/* ---------------- onboarding ---------------- */
const OB = [["ob1_t", "ob1_b", "open"], ["ob2_t", "ob2_b", "L"], ["ob3_t", "ob3_b", "V"]];
let obI = 0;
function showOb() {
  const [tt, b, pose] = OB[obI];
  $("obHand").innerHTML = handSVG(pose, { size: 96 }); $("obT").textContent = t(tt); $("obB").textContent = t(b);
  $("obDots").textContent = OB.map((_, i) => (i === obI ? "●" : "○")).join("");
  $("obNext").textContent = obI < OB.length - 1 ? t("ob_next") : t("ob_done");
}
$("obNext").onclick = () => { if (obI < OB.length - 1) { obI++; showOb(); } else { $("obDlg").close(); store.set("onboarded", true); } };
function maybeOnboard() { if (store.get("onboarded", false)) return; obI = 0; showOb(); $("obDlg").showModal(); }
$("guideBtn").onclick = () => { obI = 0; showOb(); $("obDlg").showModal(); };

/* ---------------- boot ---------------- */
applyLang(detectLang());
drawHand($("handCv"), null, synth("open", { scale: 1.9, aspect: 4 / 3 }), null);
drawDemoFace($("faceCv"), 0);
if (new URLSearchParams(location.search).has("demo")) startDemo();
window.__palmistry = { S, run, onHand, library: () => library };
