import { S } from "../state.js";
import { $, h } from "../ui.js";
import { rp, monthStats, shiftMonth, monthKey, monthLabel, todayStr, insights, answer, breakdown, dailyCumulative } from "../analytics.js";
import { cumulativeLine, categoryBars } from "../charts.js";
import { runPython } from "../pyengine.js";

export function init() {
  $("bd-src").addEventListener("click", () => setBd("src"));
  $("bd-code").addEventListener("click", () => setBd("code"));
  $("chips").addEventListener("click", (e) => { const q = e.target.dataset?.q; if (q) showAsk(answer(q, S.entries, S.month)); });
  $("ask").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = $("ask-in").value;
    if (q.trim()) showAsk(answer(q, S.entries, S.month));
    $("ask-in").value = "";
  });
}

function showAsk(lines) {
  const ul = $("ask-lines"); ul.replaceChildren();
  lines.forEach((l) => ul.append(h("li", { text: l })));
}

function setBd(mode) {
  S.bd = mode;
  $("bd-src").setAttribute("aria-pressed", String(mode === "src"));
  $("bd-code").setAttribute("aria-pressed", String(mode === "code"));
  renderBreakdown();
}

export function render() {
  const cur = monthStats(S.entries, S.month);
  categoryBars($("ch-cats"), cur.categories, cur.expense || 1);

  const now = todayStr();
  const upTo = monthKey(now) === S.month ? Number(now.slice(8, 10)) : 31;
  const pm = shiftMonth(S.month, -1);
  cumulativeLine($("ch-cum"), dailyCumulative(S.entries, S.month), dailyCumulative(S.entries, pm), monthLabel(S.month), monthLabel(pm), upTo);
  $("lg-cur").textContent = monthLabel(S.month);
  $("lg-prev").textContent = monthLabel(pm);

  renderBreakdown();
  if (!$("ask-lines").children.length) showAsk(insights(S.entries, S.month).lines);
  pyRender();
}

function renderBreakdown() {
  $("bd-hint").textContent = S.bd === "src"
    ? "Dari mana uang berasal atau ke mana masuknya, per jenis instrumen."
    : "Per kode aset (BBCA, XAUUSD, BTC…). Net = masuk − keluar.";
  const host = $("bd-list"); host.replaceChildren();
  const rows = breakdown(S.entries, S.month, S.bd);
  if (!rows.length) {
    host.append(h("p", { class: "muted", text: S.bd === "code" ? "Belum ada transaksi dengan kode aset di bulan ini." : "Belum ada transaksi di bulan ini." }));
    return;
  }
  const max = rows[0].vol || 1;
  rows.slice(0, 10).forEach((r, i) => {
    const name = h("span", { class: "bd-name" }, h("span", { text: r.name }));
    if (S.bd === "code" && r.src) name.append(h("span", { class: "bd-pill", text: r.src }));
    const net = h("span", { class: "bd-net " + (r.net > 0 ? "pos" : r.net < 0 ? "neg" : ""), text: (r.net > 0 ? "+" : r.net < 0 ? "−" : "") + rp(Math.abs(r.net)) });
    const fill = h("div", { class: "bd-fill c" + (i % 8) });
    fill.style.width = Math.max(2, (r.vol / max) * 100) + "%";
    host.append(h("div", { class: "bd-row" },
      h("div", { class: "bd-head" }, name, net),
      h("div", { class: "bd-track" }, fill),
      h("div", { class: "bd-meta" }, ...[`masuk ${rp(r.income)}`, `keluar ${rp(r.expense)}`, `${Math.round(r.share * 100)}% dari arus`].map((t) => h("span", { text: t })))));
  });
}

let pyTok = 0;
async function pyRender() {
  const tok = ++pyTok, st = $("py-status");
  st.textContent = "Python memuat…";
  try {
    const r = await runPython(S.entries, S.month, todayStr());
    if (tok !== pyTok || !S.key) return;
    st.textContent = "Dihitung dengan Python, lokal di perangkatmu";
    $("py-score").textContent = r.score ?? "–";
    $("py-ring").style.setProperty("--p", r.score ?? 0);
    const ul = $("py-lines"); ul.replaceChildren();
    r.lines.forEach((l) => ul.append(h("li", { text: l })));
    miniBars($("py-budget"), r.budget.map((b, i) => ({ name: b.name, v: b.pct, label: Math.round(b.pct) + "% (acuan " + b.target + "%)", i })), 100);
    const mx = Math.max(...r.weekday.map((w) => w.value), 1);
    miniBars($("py-wd"), r.weekday.map((w, i) => ({ name: w.name, v: w.value, label: rp(Math.round(w.value)), i })), mx);
  } catch {
    if (tok === pyTok) {
      st.textContent = "Python tidak termuat — memakai analisis bawaan";
      const ul = $("py-lines"); ul.replaceChildren();
      insights(S.entries, S.month).lines.forEach((l) => ul.append(h("li", { text: l })));
    }
  }
}
function miniBars(host, items, max) {
  host.replaceChildren();
  items.forEach((it) => {
    const f = h("div", { class: "cat-fill c" + (it.i % 8) });
    f.style.width = Math.max(2, Math.min(100, (it.v / max) * 100)) + "%";
    host.append(h("div", { class: "cat-row" }, h("span", { class: "cat-name", text: it.name }), h("div", { class: "cat-track" }, f), h("span", { class: "cat-val", text: it.label })));
  });
}
