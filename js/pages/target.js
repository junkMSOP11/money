import { S, DEFAULT_PLAN, hooks } from "../state.js";
import { $, h, icon, emptyState, setText, clean, toast, openDialog } from "../ui.js";
import { rp } from "../analytics.js";
import { parseMoney, toInput } from "../money.js";
import { planSummary, goalCalc, monthsToReach, needMonthly, fmtDuration, dateAfter } from "../plan.js";
import { saveRow, removeRow } from "../data.js";
import { barEl } from "./ringkasan.js";

let editing = null, depositFor = null;
const R = (n) => Math.round(n);
const sumNow = () => planSummary(S.plan || DEFAULT_PLAN);

export function init() {
  $("g-new").addEventListener("click", () => openGoal());
  document.querySelectorAll("input[name=gm]").forEach((r) => r.addEventListener("change", onMode));
  ["g-p", "g-v", "g-gr", "g-ca", "g-cw"].forEach((id) => $(id).addEventListener("input", preview));
  $("g-cp").addEventListener("change", () => { onMode(); });
  $("goal-form").addEventListener("submit", submitGoal);
  $("dep-form").addEventListener("submit", submitDeposit);
}

function onMode() {
  const custom = document.querySelector("input[name=gm]:checked").value === "custom";
  $("g-custom").hidden = !custom;
  $("g-plan-hint").hidden = custom;
  $("g-cw-row").hidden = !(custom && $("g-cp").value === "day");
  preview();
}

function readGoal() {
  const num = (id) => { const s = $(id).value.trim(); if (s === "") return 0; const v = parseMoney(s); return Number.isFinite(v) ? v : NaN; };
  const m = document.querySelector("input[name=gm]:checked").value;
  return {
    t: "g", n: clean($("g-n").value, 40), k: $("g-kind").value,
    p: num("g-p"), v: num("g-v"), gr: num("g-gr"), m,
    ca: num("g-ca"), cp: $("g-cp").value, cw: Math.min(7, Math.max(1, Math.round(Number($("g-cw").value) || 7))),
  };
}

function preview() {
  const g = readGoal(), box = $("g-preview"); box.replaceChildren();
  if (!(g.p > 0) || Number.isNaN(g.v)) { box.append(h("p", { class: "muted", text: "Isi harga target untuk melihat perkiraan." })); return; }
  const c = goalCalc(g, sumNow());
  if (c.done) { box.append(h("b", { class: "pos", text: "Dana sudah cukup. Target tercapai." })); return; }
  if (!(c.monthly > 0)) { box.append(h("p", { class: "muted", text: g.m === "plan" ? "Tabungan di Perencana masih nol atau minus, jadi belum bisa dihitung. Isi Perencana dulu atau pilih “Atur sendiri”." : "Isi nominal tabungan untuk melihat perkiraan." })); return; }
  box.append(
    h("small", { class: "muted", text: "Perkiraan tercapai" }),
    h("div", { class: "pv-main", text: Number.isFinite(c.months) ? fmtDuration(c.months) : "Lebih dari 100 tahun" }),
    h("small", { class: "muted", text: (Number.isFinite(c.months) ? dateAfter(c.months) + " · " : "") + `menabung ${rp(R(c.monthly))}/bulan` }));
}

function openGoal(g = null) {
  editing = g ? g.id : null;
  $("goal-form").reset();
  $("g-err").textContent = "";
  $("g-title").textContent = g ? "Ubah target" : "Target baru";
  $("g-save").textContent = g ? "Simpan perubahan" : "Simpan target";
  const sum = sumNow();
  $("g-plan-hint").textContent = sum.saving.month > 0
    ? `Memakai tabungan dari Perencana: ${rp(R(sum.saving.month))} per bulan.`
    : "Perencana belum diisi, jadi tabungan masih nol.";
  if (g) {
    $("g-n").value = g.n; $("g-kind").value = g.k || "Lainnya";
    $("g-p").value = toInput(g.p); $("g-v").value = g.v ? toInput(g.v) : "";
    $("g-gr").value = g.gr ? toInput(g.gr) : "";
    document.querySelector(`input[name=gm][value=${g.m === "custom" ? "custom" : "plan"}]`).checked = true;
    $("g-ca").value = g.ca ? toInput(g.ca) : ""; $("g-cp").value = g.cp || "month"; $("g-cw").value = g.cw || 7;
  } else {
    $("g-cw").value = 7;
  }
  onMode();
  openDialog($("goal-dialog"));
  setTimeout(() => $("g-n").focus(), 30);
}

async function submitGoal(ev) {
  ev.preventDefault();
  const err = $("g-err"); err.textContent = "";
  const g = readGoal();
  if (!g.n) { err.textContent = "Nama target wajib diisi."; return; }
  if (!(g.p > 0) || g.p > 1e12) { err.textContent = "Harga target tidak valid. Contoh: 500.000.000"; return; }
  if (Number.isNaN(g.v) || g.v < 0) { err.textContent = "Dana terkumpul tidak valid."; return; }
  if (Number.isNaN(g.gr) || g.gr < 0 || g.gr > 100) { err.textContent = "Kenaikan harga harus 0–100%."; return; }
  if (g.m === "custom" && !(g.ca > 0)) { err.textContent = "Isi nominal tabungan, atau pilih “Ikuti Perencana”."; return; }
  const btn = $("g-save"); btn.disabled = true;
  try {
    const id = await saveRow(g, editing);
    if (editing) { const i = S.goals.findIndex((x) => x.id === editing); S.goals[i] = { id, ...g }; }
    else S.goals.push({ id, ...g });
    $("goal-dialog").close(); hooks.render(); toast("Target tersimpan");
  } catch { err.textContent = "Gagal menyimpan."; }
  finally { btn.disabled = false; }
}

function openDeposit(g) {
  depositFor = g;
  $("dep-form").reset(); $("dep-err").textContent = "";
  setText("dep-title", "Tambah dana — " + g.n);
  setText("dep-sub", `Terkumpul ${rp(g.v)} dari ${rp(g.p)}.`);
  openDialog($("dep-dialog"));
  setTimeout(() => $("dep-a").focus(), 30);
}
async function submitDeposit(ev) {
  ev.preventDefault();
  const a = parseMoney($("dep-a").value);
  if (!Number.isFinite(a) || a <= 0) { $("dep-err").textContent = "Jumlah tidak valid."; return; }
  const g = depositFor, obj = { ...g, v: Math.round((g.v + a) * 100) / 100 };
  delete obj.id;
  const btn = $("dep-save"); btn.disabled = true;
  try {
    await saveRow(obj, g.id);
    const i = S.goals.findIndex((x) => x.id === g.id); S.goals[i] = { id: g.id, ...obj };
    $("dep-dialog").close(); hooks.render(); toast("Dana ditambahkan");
  } catch { $("dep-err").textContent = "Gagal menyimpan."; }
  finally { btn.disabled = false; }
}

async function delGoal(g) {
  if (!confirm(`Hapus target "${g.n}"?`)) return;
  try { await removeRow(g.id); S.goals = S.goals.filter((x) => x.id !== g.id); hooks.render(); toast("Target dihapus"); }
  catch { toast("Gagal menghapus"); }
}

export function render() {
  const sum = sumNow();
  const active = S.goals.filter((g) => g.v < g.p);
  setText("g-count", String(active.length));
  setText("g-total", rp(R(S.goals.reduce((a, g) => a + g.p, 0))));
  setText("g-saved", rp(R(S.goals.reduce((a, g) => a + Math.min(g.v, g.p), 0))));
  setText("g-plan", sum.saving.month > 0 ? rp(R(sum.saving.month)) + "/bln" : "–");

  const host = $("goal-list"); host.replaceChildren();
  if (!S.goals.length) {
    host.append(emptyState("Belum ada target", "Contoh: rumah Rp500.000.000. Vault menghitung berapa lama tercapai dari tabunganmu.",
      h("button", { class: "btn solid", type: "button", onclick: () => openGoal() }, icon("plus"), h("span", { text: "Buat target pertama" }))));
    return;
  }
  S.goals.forEach((g) => host.append(card(g, sum)));
}

function card(g, sum) {
  const c = goalCalc(g, sum);
  const pct = Math.round(c.progress * 100);
  const est = c.done ? "Tercapai" : !(c.monthly > 0) ? "Belum bisa dihitung" : Number.isFinite(c.months) ? fmtDuration(c.months) : "> 100 tahun";
  const when = !c.done && c.monthly > 0 && Number.isFinite(c.months) ? dateAfter(c.months) : "";
  const per = c.monthly > 0 ? `${rp(R(c.monthly))}/bln · ${rp(R(c.monthly / 30.4375))}/hari` : "—";

  const scen = h("div", { class: "scen" });
  if (!c.done) {
    scen.append(h("p", { class: "scen-cap", text: "Kalau menabung lebih banyak" }));
    [1, 1.5, 2].forEach((f) => {
      const m = c.monthly * f;
      const mo = monthsToReach(g.p, g.v, m, g.gr);
      scen.append(h("div", { class: "scen-row" }, h("span", { text: c.monthly > 0 ? `${rp(R(m))}/bln` + (f > 1 ? ` (×${f})` : "") : "—" }), h("b", { text: c.monthly > 0 && Number.isFinite(mo) ? fmtDuration(mo) : "–" })));
    });
    scen.append(h("p", { class: "scen-cap", text: "Mau tercapai dalam…" }));
    [1, 2, 3, 5, 10].forEach((y) => {
      const m = needMonthly(g.p, g.v, y * 12, g.gr);
      scen.append(h("div", { class: "scen-row" }, h("span", { text: y + " tahun" }), h("b", { text: `${rp(R(m))}/bln · ${rp(R(m / 30.4375))}/hari` })));
    });
  }

  return h("article", { class: "goal" + (c.done ? " done" : "") },
    h("div", { class: "goal-top" },
      h("span", { class: "goal-ic" }, icon(c.done ? "check" : "target")),
      h("div", { class: "goal-title" }, h("b", { text: g.n }), h("span", { class: "tag", text: g.k || "Lainnya" })),
      h("div", { class: "goal-act" },
        h("button", { type: "button", class: "ibtn", title: "Ubah", "aria-label": "Ubah", onclick: () => openGoal(g) }, icon("edit")),
        h("button", { type: "button", class: "ibtn del", title: "Hapus", "aria-label": "Hapus", onclick: () => delGoal(g) }, icon("trash")))),
    h("div", { class: "goal-amt" }, h("b", { text: rp(g.v) }), h("span", { class: "muted", text: " dari " + rp(g.p) })),
    barEl(c.progress),
    h("div", { class: "goal-meta" }, h("span", { class: "muted", text: pct + "% tercapai" }), h("span", { class: "muted", text: c.done ? "" : "sisa " + rp(R(c.remaining)) })),
    h("div", { class: "goal-est" },
      h("div", {}, h("small", { class: "muted", text: "Perkiraan tercapai" }), h("b", { text: est }), when ? h("small", { class: "muted", text: when }) : null),
      h("div", {}, h("small", { class: "muted", text: g.m === "custom" ? "Tabungan (manual)" : "Tabungan (Perencana)" }), h("b", { class: "sm-b", text: per }))),
    g.gr ? h("p", { class: "muted sm", text: `Dengan asumsi harga naik ${toInput(g.gr)}% per tahun.` }) : null,
    h("div", { class: "goal-foot" },
      h("button", { type: "button", class: "btn", onclick: () => openDeposit(g) }, icon("plus"), h("span", { text: "Tambah dana" })),
      c.done ? null : h("details", {}, h("summary", { text: "Skenario" }), scen)));
}
