// Palmistry · camera helper: diagnoses why the camera will not start and
// walks the visitor through turning it on, for their own OS and browser.
import { t } from "./i18n.js";
import { handSVG } from "./hands.js";

const UA = navigator.userAgent;
export const ENV = {
  os: /Windows/i.test(UA) ? "win" : /iPhone|iPad|iPod/i.test(UA) || (/Macintosh/i.test(UA) && navigator.maxTouchPoints > 1) ? "ios"
    : /Mac OS X|Macintosh/i.test(UA) ? "mac" : /Android/i.test(UA) ? "android" : "other",
  browser: /Edg\//.test(UA) ? "edge" : /Firefox\//.test(UA) ? "firefox" : /Chrome\//.test(UA) ? "chrome" : /Safari\//.test(UA) ? "safari" : "other",
  embedded: /Electron|; wv\)|MicroMessenger|WeChat|FBAN|FBAV|Instagram|Line\/|DingTalk|QQ\//i.test(UA),
};

// Run every check and report what is wrong.
export async function diagnose() {
  const d = { api: !!navigator.mediaDevices?.getUserMedia, secure: window.isSecureContext, perm: "unknown", cams: null, error: null };
  try { d.perm = (await navigator.permissions.query({ name: "camera" })).state; } catch {}
  try { d.cams = (await navigator.mediaDevices.enumerateDevices()).filter((x) => x.kind === "videoinput").length; } catch {}
  return d;
}

// Which problem to solve first.
export function problem(d) {
  if (ENV.embedded) return "embedded";
  if (!d.api || !d.secure) return "browser";
  if (d.perm === "denied" || d.error === "NotAllowedError" || d.error === "SecurityError") return "blocked";
  if (d.error === "NotReadableError" || d.error === "AbortError") return "busy";
  if (d.cams === 0 || d.error === "NotFoundError" || d.error === "OverconstrainedError") return "none";
  if (d.perm === "prompt") return "ask";
  return d.error ? "none" : "ok";
}

const SYS_LINKS = {
  win: [["ms-settings:privacy-webcam", "ch_link_winPrivacy"], ["microsoft.windows.camera:", "ch_link_winCamera"]],
  mac: [["x-apple.systempreferences:com.apple.preference.security?Privacy_Camera", "ch_link_macPrivacy"]],
};

function steps(p) {
  const os = ENV.os, br = ENV.browser;
  const siteStep = { chrome: "ch_site_chrome", edge: "ch_site_chrome", firefox: "ch_site_firefox", safari: "ch_site_safari" }[br] || "ch_site_chrome";
  switch (p) {
    case "embedded": return ["ch_emb1", "ch_emb2"];
    case "browser": return ["ch_br1", "ch_br2"];
    case "ask": return ["ch_ask1"];
    case "blocked": return [siteStep, ...(os === "win" ? ["ch_os_win"] : os === "mac" ? ["ch_os_mac"] : os === "ios" ? ["ch_os_ios"] : os === "android" ? ["ch_os_android"] : []), "ch_reload"];
    case "busy": return ["ch_busy1", "ch_busy2"];
    case "none": return [
      ...(os === "win" ? ["ch_none_win1", "ch_os_win"] : os === "mac" ? ["ch_os_mac"] : []),
      "ch_none_shutter", "ch_none_usb", ...(os === "win" ? ["ch_none_devmgr"] : []),
    ];
    default: return [];
  }
}

const ICON = {
  api: '<path d="M3 5h18v12H3zM8 21h8M12 17v4"/>',
  secure: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  perm: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  cam: '<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
};
const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;
const LINK_ICON = { ch_link_winPrivacy: "gear", ch_link_macPrivacy: "gear", ch_link_winCamera: "cam" };

export function render(el, d, p) {
  const permTxt = { granted: t("ch_perm_granted"), denied: t("ch_perm_denied"), prompt: t("ch_perm_prompt") }[d.perm] || t("ch_perm_unknown");
  const rows = [
    ["api", "VISION CORE", t("ch_chk_api"), d.api ? "OK" : "✕", d.api],
    ["secure", "SECURE LINK", t("ch_chk_secure"), d.secure ? "HTTPS" : "HTTP", d.secure],
    ["perm", "ACCESS KEY", t("ch_chk_perm"), permTxt, d.perm === "denied" ? false : d.perm === "granted" ? true : null],
    ["cam", "OPTIC SENSOR", t("ch_chk_cams"), d.cams ?? "?", d.cams === null ? null : d.cams > 0],
  ];
  const links = (p === "blocked" || p === "none") ? (SYS_LINKS[ENV.os] || []) : [];
  el.querySelector("#chChecks").innerHTML = rows.map(([ic, code, lab, val, ok]) =>
    `<li class="${ok === false ? "bad" : ok ? "good" : "wait"}"><div class="node">${svg(ic)}<b>${ok === false ? "✕" : ok ? "✓" : "?"}</b></div><div class="code">${code}</div><div class="lab">${lab}</div><div class="val">${val}</div></li>`).join("");
  const CODES = { embedded: "VISION CORE · SANDBOXED", browser: "VISION CORE · OFFLINE", blocked: "ACCESS KEY · DENIED", busy: "OPTIC SENSOR · OCCUPIED", none: `OPTIC SENSOR · ${d.cams ?? 0} · SIGNAL LOST`, ask: "ACCESS KEY · AWAITING", ok: "VISION LINK · READY" };
  el.querySelector("#chCode").textContent = CODES[p] || "";
  const palm = el.querySelector("#chPalm");
  if (!palm.querySelector("svg")) palm.insertAdjacentHTML("afterbegin", handSVG("open", { size: 54 }));
  const kind = p === "ok" ? "ok" : p === "ask" ? "info" : "bad";
  el.querySelector("#chAlert").className = "alert " + (kind === "bad" ? "" : kind);
  el.querySelector("#chIcon").textContent = kind === "ok" ? "✓" : kind === "info" ? "i" : "!";
  el.classList.toggle("ok", kind === "ok");
  el.querySelector("#chTitle").textContent = t("ch_p_" + p);
  el.querySelector("#chSteps").innerHTML = steps(p).map((k) => `<li>${t(k)}</li>`).join("");
  el.querySelector("#chLinks").innerHTML = links.map(([href, k]) => `<a href="${href}">${svg(LINK_ICON[k] || "gear")}<span>${t(k)}</span><em>↗</em></a>`).join("");
  el.querySelector("#chEnv").textContent = `${{ win: "Windows", mac: "macOS", ios: "iOS / iPadOS", android: "Android", other: "—" }[ENV.os]} · ${{ chrome: "Chrome", edge: "Edge", firefox: "Firefox", safari: "Safari", other: "—" }[ENV.browser]} · ${t("ch_scan")}`;
}

// Open the helper; calls onReady() once the camera can be used.
export function openCamHelp({ dlg, lastError, tryStart }) {
  let alive = true, permStatus = null, busy = false;
  const check = async (err) => {
    if (!alive || busy) return;
    const d = await diagnose(); d.error = err ?? null;
    render(dlg, d, problem(d));
  };
  const retry = async () => {
    if (busy) return; busy = true;
    dlg.querySelector("#chRetry").textContent = t("ch_checking");
    const err = await tryStart();
    busy = false; dlg.querySelector("#chRetry").textContent = t("ch_retry");
    if (!err) { close(); return; }
    check(err);
  };
  const onChange = () => { check(lastError); setTimeout(retry, 300); };
  const close = () => {
    alive = false; dlg.close();
    navigator.mediaDevices?.removeEventListener?.("devicechange", onChange);
    if (permStatus) permStatus.onchange = null;
  };
  dlg.querySelector("#chRetry").onclick = retry;
  dlg.querySelector("#chClose").onclick = close;
  dlg.querySelector("#chCopy").onclick = async (e) => {
    try { await navigator.clipboard.writeText(location.href.split("?")[0]); e.target.textContent = "✓ " + t("copied"); } catch { prompt(t("copyLink"), location.href); }
  };
  navigator.mediaDevices?.addEventListener?.("devicechange", onChange);
  navigator.permissions?.query({ name: "camera" }).then((s) => { permStatus = s; s.onchange = onChange; }).catch(() => {});
  dlg.addEventListener("close", () => { alive = false; }, { once: true });
  dlg.querySelector("#chRetry").textContent = t("ch_retry");
  dlg.showModal();
  check(lastError);
}
