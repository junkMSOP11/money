import { S, DEFAULT_PLAN } from "../state.js";
import { $, h, icon, emptyState, setText, signed } from "../ui.js";
import { rp, monthStats, shiftMonth, series, insights, monthLabel, fmtDay, srcOf, codeOf } from "../analytics.js";
import { monthlyBars } from "../charts.js";
import { planSummary, goalCalc, fmtDuration } from "../plan.js";
import { openTx } from "../txform.js";

function delta(el, cur, prev, upIsGood) {
  el.className = "delta muted"; el.textContent = "";
  if (!prev) { el.textContent = cur ? "Belum ada pembanding" : ""; return; }
  const d = (cur - prev) / Math.abs(prev);
  if (Math.abs(d) < 0.005) { el.textContent = "Sama seperti bulan lalu"; return; }
  const good = (d > 0) === upIsGood;
  el.className = "delta " + (good ? "pos" : "neg");
  el.textContent = (d > 0 ? "▲ " : "▼ ") + Math.round(Math.abs(d) * 100) + "% vs bulan lalu";
}

export function render() {
  const cur = monthStats(S.entries, S.month);
  const prev = monthStats(S.entries, shiftMonth(S.month, -1));
  setText("k-in", rp(cur.income));
  setText("k-out", rp(cur.expense));
  const net = $("k-net");
  net.textContent = signed(cur.net, rp);
  net.className = cur.net > 0 ? "pos" : cur.net < 0 ? "neg" : "";
  setText("k-rate", cur.rate === null ? "–" : Math.round(cur.rate * 100) + "%");
  delta($("d-in"), cur.income, prev.income, true);
  delta($("d-out"), cur.expense, prev.expense, false);
  delta($("d-net"), cur.net, prev.net, true);

  monthlyBars($("ch-months"), series(S.entries, S.month, 6));

  const ul = $("ai-lines"); ul.replaceChildren();
  const lines = insights(S.entries, S.month).lines.slice(0, 4);
  lines.forEach((l) => ul.append(h("li", { text: l })));

  // target
  const gh = $("home-goals"); gh.replaceChildren();
  const sum = planSummary(S.plan || DEFAULT_PLAN);
  const active = S.goals.filter((g) => g.v < g.p).slice(0, 3);
  if (!active.length) {
    gh.append(emptyState("Belum ada target", "Buat target seperti rumah atau kendaraan, lalu lihat kapan tercapai.",
      h("a", { class: "btn", href: "#/target" }, icon("plus"), h("span", { text: "Buat target" }))));
  } else active.forEach((g) => {
    const c = goalCalc(g, sum);
    gh.append(h("div", { class: "mini-goal" },
      h("div", { class: "mg-top" }, h("b", { text: g.n }), h("span", { class: "muted", text: Math.round(c.progress * 100) + "%" })),
      barEl(c.progress),
      h("div", { class: "mg-sub muted" }, `${rp(g.v)} dari ${rp(g.p)}`, h("span", { text: c.months > 0 ? "≈ " + fmtDuration(c.months) : "" }))));
  });

  // transaksi terakhir
  const th = $("home-tx"); th.replaceChildren();
  const recent = [...cur.list].sort((a, b) => b.d.localeCompare(a.d)).slice(0, 6);
  if (!recent.length) {
    th.append(emptyState("Belum ada transaksi", "Catat pemasukan atau pengeluaran pertamamu di bulan ini.",
      h("button", { class: "btn solid", type: "button", onclick: () => openTx() }, icon("plus"), h("span", { text: "Tambah transaksi" }))));
  } else recent.forEach((e) => {
    const inc = e.t === "i";
    th.append(h("div", { class: "tx-row" },
      h("span", { class: "tx-ic " + (inc ? "in" : "out") }, icon(inc ? "down" : "up")),
      h("div", { class: "tx-mid" }, h("b", { text: e.c }), h("small", { class: "muted", text: [fmtDay(e.d), srcOf(e), codeOf(e), e.n].filter(Boolean).join(" · ") })),
      h("span", { class: "tx-amt " + (inc ? "pos" : ""), text: (inc ? "+ " : "− ") + rp(e.a) })));
  });
}

export function barEl(p) {
  const f = h("div", { class: "bar-fill" });
  f.style.width = Math.max(p > 0 ? 2 : 0, p * 100) + "%";
  return h("div", { class: "bar" }, f);
}
