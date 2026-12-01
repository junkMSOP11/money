import { IDLE_LOCK_MINUTES } from "./config.js";
import { deriveSecrets } from "./crypto.js";
import * as api from "./api.js";
import { S, hooks } from "./state.js";
import { $, hydrateIcons, initDialogs, setText } from "./ui.js";
import { initMoneyInputs } from "./money.js";
import { monthLabel, shiftMonth, monthKey, todayStr } from "./analytics.js";
import { loadAll } from "./data.js";
import { initTx, openTx, refreshLists } from "./txform.js";
import * as ringkasan from "./pages/ringkasan.js";
import * as transaksi from "./pages/transaksi.js";
import * as analisis from "./pages/analisis.js";
import * as perencana from "./pages/perencana.js";
import * as target from "./pages/target.js";

// Anti-clickjacking (GitHub Pages tidak bisa set header X-Frame-Options)
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error("framed"); }

const ROUTES = {
  ringkasan: { title: "Ringkasan", sub: "Gambaran keuanganmu bulan ini", page: ringkasan, month: true },
  transaksi: { title: "Transaksi", sub: "Semua pemasukan dan pengeluaran", page: transaksi, month: true },
  analisis: { title: "Analisis", sub: "Pola, tren, dan skor kesehatan keuangan", page: analisis, month: true },
  perencana: { title: "Perencana", sub: "Hitung tabungan dari penghasilan dan pengeluaran", page: perencana, month: false },
  target: { title: "Target", sub: "Rumah, kendaraan, dan impian lainnya", page: target, month: false },
};

/* ---------- login: username -> Lanjut -> password -> Masuk (tidak diubah) ---------- */
function showStep(n) {
  $("step-user").hidden = n !== 1;
  $("step-pass").hidden = n !== 2;
  (n === 1 ? $("u") : $("p")).focus();
}
function resetGate(msg = "") {
  $("p").value = "";
  showStep(1);
  $("gate-err").textContent = msg;
}

$("step-user").addEventListener("submit", (e) => {
  e.preventDefault();
  const u = $("u").value.trim();
  $("gate-err").textContent = "";
  if (!u) { $("gate-err").textContent = "Isi username dulu."; return; }
  S.user = u;
  $("who").textContent = u;
  showStep(2);
});
$("back").addEventListener("click", () => resetGate());
$("toggle-pw").addEventListener("click", (e) => {
  const show = $("p").type === "password";
  $("p").type = show ? "text" : "password";
  e.currentTarget.textContent = show ? "Sembunyi" : "Lihat";
  e.currentTarget.setAttribute("aria-pressed", String(show));
});

$("step-pass").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("gate-err"); err.textContent = "";
  const wait = Math.ceil((S.lockedUntil - Date.now()) / 1000);
  if (wait > 0) { err.textContent = `Terlalu banyak percobaan. Coba lagi dalam ${wait} detik.`; return; }
  const p = $("p").value;
  if (!p) { err.textContent = "Isi password dulu."; return; }

  const btn = $("gate-btn"); btn.disabled = true; btn.textContent = "Membuka…";
  try {
    const { authSecret, key } = await deriveSecrets(S.user, p);
    S.uid = await api.signIn(S.user, authSecret);
    S.key = key;
    await loadAll();
    S.fails = 0; $("p").value = "";
    enterApp();
  } catch (ex) {
    S.fails++;
    S.lockedUntil = Date.now() + Math.min(2 ** S.fails, 60) * 1000;
    S.key = null; $("p").value = "";
    await api.signOut();
    err.textContent = [400, 401, 422].includes(ex.status) ? "Username atau password salah." : "Gagal masuk. Coba lagi.";
  } finally {
    btn.disabled = false; btn.textContent = "Masuk";
  }
});

/* ---------- app shell + router ---------- */
function enterApp() {
  $("gate").hidden = true; $("app").hidden = false;
  S.month = monthKey(todayStr());
  setText("side-user", S.user);
  setText("avatar", S.user.slice(0, 1).toUpperCase());
  perencana.reset();
  if (!ROUTES[routeFromHash()]) location.hash = "#/ringkasan";
  render(); armIdle();
  window.scrollTo(0, 0);
}

async function lock(msg) {
  clearTimeout(S.idle);
  await api.signOut();
  S.key = null; S.uid = null; S.entries = []; S.goals = []; S.plan = null; S.planId = null;
  S.filter = { type: "all", q: "", src: "all" };
  $("q").value = ""; $("f-src").value = "all";
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  for (const id of ["tx-body", "goal-list", "home-goals", "home-tx", "ai-lines", "ask-lines", "py-lines", "py-budget", "py-wd", "bd-list", "ch-months", "ch-cats", "ch-cum", "pl-chart", "pl-miles", "pl-tbl", "cat-list", "code-list"]) $(id).replaceChildren();
  document.querySelectorAll("#p-perencana input").forEach((i) => { if (i.type !== "number") i.value = ""; });
  $("app").hidden = true; $("gate").hidden = false;
  resetGate(msg || "");
}
document.querySelectorAll(".js-lock").forEach((b) => b.addEventListener("click", () => lock()));

function armIdle() {
  clearTimeout(S.idle);
  if (S.key) S.idle = setTimeout(() => lock("Terkunci otomatis karena tidak aktif."), IDLE_LOCK_MINUTES * 60000);
}
["pointerdown", "keydown", "scroll", "touchstart"].forEach((ev) => addEventListener(ev, () => S.key && armIdle(), { passive: true }));
document.addEventListener("visibilitychange", () => {
  if (document.hidden && S.key) S.hiddenAt = Date.now();
  else if (S.key && S.hiddenAt && Date.now() - S.hiddenAt > IDLE_LOCK_MINUTES * 60000) lock("Terkunci otomatis.");
});

const routeFromHash = () => (location.hash.match(/^#\/([a-z]+)/) || [])[1] || "ringkasan";

function render() {
  if (!S.key) return;
  let r = routeFromHash();
  if (!ROUTES[r]) r = "ringkasan";
  S.route = r;
  const cfg = ROUTES[r];
  setText("pg-title", cfg.title); setText("pg-sub", cfg.sub);
  document.title = cfg.title + " · Vault";
  $("month-nav").hidden = !cfg.month;
  setText("month-label", monthLabel(S.month));
  document.querySelectorAll("[data-route]").forEach((a) => {
    const on = a.dataset.route === r;
    a.classList.toggle("active", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  document.querySelectorAll(".page").forEach((p) => { p.hidden = p.id !== "p-" + r; });
  refreshLists();
  cfg.page.render();
}
hooks.render = render;

window.addEventListener("hashchange", () => { if (S.key) { render(); window.scrollTo(0, 0); } });
$("prev").addEventListener("click", () => { S.month = shiftMonth(S.month, -1); render(); });
$("next").addEventListener("click", () => { S.month = shiftMonth(S.month, 1); render(); });
$("open-tx").addEventListener("click", () => openTx());

/* ---------- init ---------- */
hydrateIcons();
initDialogs();
initMoneyInputs();
initTx();
transaksi.init();
analisis.init();
perencana.init();
target.init();
resetGate();
