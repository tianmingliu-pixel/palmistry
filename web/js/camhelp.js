// Palmistry · camera helper: diagnoses why the camera will not start and
// walks the visitor through turning it on, for their own OS and browser.
import { t } from "./i18n.js";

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

const mark = (ok) => (ok === null || ok === undefined ? "…" : ok ? "✓" : "✕");

export function render(el, d, p) {
  const permTxt = { granted: t("ch_perm_granted"), denied: t("ch_perm_denied"), prompt: t("ch_perm_prompt") }[d.perm] || t("ch_perm_unknown");
  const rows = [
    [t("ch_chk_api"), d.api], [t("ch_chk_secure"), d.secure],
    [`${t("ch_chk_perm")} · ${permTxt}`, d.perm === "denied" ? false : d.perm === "granted" ? true : null],
    [`${t("ch_chk_cams")} · ${d.cams ?? "?"}`, d.cams === null ? null : d.cams > 0],
  ];
  const links = (p === "blocked" || p === "none") ? (SYS_LINKS[ENV.os] || []) : [];
  el.querySelector("#chChecks").innerHTML = rows.map(([k, ok]) => `<li class="${ok === false ? "bad" : ok ? "good" : ""}"><b>${mark(ok)}</b>${k}</li>`).join("");
  el.querySelector("#chTitle").textContent = t("ch_p_" + p);
  el.querySelector("#chSteps").innerHTML = steps(p).map((k) => `<li>${t(k)}</li>`).join("");
  el.querySelector("#chLinks").innerHTML = links.map(([href, k]) => `<a class="btnlike small" href="${href}">↗ ${t(k)}</a>`).join("");
  el.querySelector("#chEnv").textContent = `${{ win: "Windows", mac: "macOS", ios: "iOS / iPadOS", android: "Android", other: "—" }[ENV.os]} · ${{ chrome: "Chrome", edge: "Edge", firefox: "Firefox", safari: "Safari", other: "—" }[ENV.browser]}`;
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
