import { S, DEFAULT_PLAN } from "../state.js";
import { $, h, setText, signed } from "../ui.js";
import { rp, monthStats, shiftMonth } from "../analytics.js";
import { parseMoney, toInput } from "../money.js";
import { planSummary, projection, fmtDuration } from "../plan.js";
import { projectionChart } from "../charts.js";
import { savePlan } from "../data.js";

let horizon = 12, timer = null, filled = false;
const R = (n) => Math.round(n);

export function init() {
  ["pl-ia", "pl-ea", "pl-sv", "pl-iw", "pl-ew"].forEach((id) => $(id).addEventListener("input", onChange));
  ["pl-ip", "pl-ep"].forEach((id) => $(id).addEventListener("change", onChange));
  $("pl-fill").addEventListener("click", fillFromData);
  document.querySelectorAll("#p-perencana [data-n]").forEach((b) => b.addEventListener("click", () => {
    horizon = Number(b.dataset.n);
    document.querySelectorAll("#p-perencana [data-n]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    renderResult();
  }));
}

export function reset() { filled = false; }

function readForm() {
  const num = (id) => { const v = parseMoney($(id).value); return Number.isFinite(v) ? v : 0; };
  const days = (id) => Math.min(7, Math.max(1, Math.round(Number($(id).value) || 7)));
  return { t: "p", ia: num("pl-ia"), ip: $("pl-ip").value, iw: days("pl-iw"), ea: num("pl-ea"), ep: $("pl-ep").value, ew: days("pl-ew"), sv: num("pl-sv") };
}
function fillForm(p) {
  $("pl-ia").value = p.ia ? toInput(p.ia) : ""; $("pl-ip").value = p.ip; $("pl-iw").value = p.iw;
  $("pl-ea").value = p.ea ? toInput(p.ea) : ""; $("pl-ep").value = p.ep; $("pl-ew").value = p.ew;
  $("pl-sv").value = p.sv ? toInput(p.sv) : "";
  toggleDays();
}
function toggleDays() {
  $("pl-iw-row").hidden = $("pl-ip").value !== "day";
  $("pl-ew-row").hidden = $("pl-ep").value !== "day";
}

function onChange() {
  toggleDays();
  S.plan = readForm();
  renderResult();
  setText("pl-save-state", "Menyimpan…");
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try { await savePlan(); setText("pl-save-state", "Tersimpan otomatis (terenkripsi)."); }
    catch { setText("pl-save-state", "Gagal menyimpan. Coba lagi atau kunci lalu masuk lagi."); }
  }, 900);
}

function fillFromData() {
  // rata-rata 3 bulan terakhir yang punya data (sebelum bulan yang sedang dilihat, jika ada)
  const months = [];
  for (let i = 0; i <= 6 && months.length < 3; i++) {
    const s = monthStats(S.entries, shiftMonth(S.month, -i));
    if (s.count) months.push(s);
  }
  if (!months.length) { setText("pl-save-state", "Belum ada transaksi untuk dijadikan acuan."); return; }
  const avg = (k) => months.reduce((a, m) => a + m[k], 0) / months.length;
  const p = { ...readForm(), ia: R(avg("income")), ip: "month", ea: R(avg("expense")), ep: "month" };
  fillForm(p); onChange();
}

export function render() {
  if (!filled) { fillForm({ ...DEFAULT_PLAN, ...(S.plan || {}) }); filled = true; }
  renderResult();
}

function renderResult() {
  const p = readForm();
  const sum = planSummary(p);
  const hero = $("pl-hero");
  const hasData = p.ia > 0 || p.ea > 0;
  hero.className = "hero-num " + (sum.saving.month > 0 ? "pos" : sum.saving.month < 0 ? "neg" : "");
  hero.textContent = hasData ? signed(R(sum.saving.month), rp) + " / bulan" : "–";

  const sub = $("pl-hero-sub");
  if (!hasData) sub.textContent = "Isi penghasilan dan pengeluaran di sebelah untuk melihat hitungannya.";
  else if (sum.income.month <= 0) sub.textContent = "Isi penghasilanmu untuk menghitung tingkat tabungan.";
  else if (sum.saving.month < 0) sub.textContent = `Pengeluaran lebih besar ${rp(R(-sum.saving.month))} dari penghasilan tiap bulan. Perlu dipangkas atau penghasilan ditambah.`;
  else {
    const r = sum.rate;
    const need = sum.income.month * 0.2 - sum.saving.month;
    sub.textContent = `Itu ${Math.round(r * 100)}% dari penghasilan. ` + (r >= 0.2 ? "Sudah sehat (acuan ≥ 20%)." : `Untuk mencapai 20% kamu perlu menyisihkan ${rp(R(need))} lebih banyak per bulan.`);
  }

  // batang pembagian
  const wrap = $("pl-split-wrap");
  wrap.hidden = !(sum.income.month > 0);
  if (!wrap.hidden) {
    const ex = Math.min(1, sum.expense.month / sum.income.month), sv = Math.max(0, 1 - ex);
    $("pl-split-exp").style.width = ex * 100 + "%";
    $("pl-split-sav").style.width = sv * 100 + "%";
    setText("pl-lg-exp", Math.round(ex * 100) + "%");
    setText("pl-lg-sav", Math.round(sv * 100) + "%");
  }

  // tabel
  const tb = $("pl-tbl"); tb.replaceChildren();
  [["Per hari", "day"], ["Per minggu", "week"], ["Per bulan", "month"], ["Per tahun", "year"]].forEach(([label, k]) => {
    const tr = tb.insertRow();
    tr.insertCell().textContent = label;
    const a = tr.insertCell(); a.className = "num"; a.textContent = rp(R(sum.income[k]));
    const b = tr.insertCell(); b.className = "num"; b.textContent = rp(R(sum.expense[k]));
    const c = tr.insertCell(); c.className = "num strong " + (sum.saving[k] > 0 ? "pos" : sum.saving[k] < 0 ? "neg" : ""); c.textContent = signed(R(sum.saving[k]), rp);
  });

  // proyeksi
  const pts = projection(p.sv, sum.saving.month, horizon);
  projectionChart($("pl-chart"), pts);
  const miles = $("pl-miles"); miles.replaceChildren();
  [1, 3, 6, 12, 24, 60].forEach((m) => {
    const v = p.sv + sum.saving.month * m;
    miles.append(h("div", { class: "mile" }, h("small", { class: "muted", text: m >= 12 ? m / 12 + " tahun" : m + " bulan" }), h("b", { class: v < 0 ? "neg" : "", text: signed(R(v), rp) })));
  });
}
