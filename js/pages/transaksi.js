import { S } from "../state.js";
import { $, h, emptyState, setText, signed } from "../ui.js";
import { rp, monthStats, fmtDay, srcOf, codeOf, todayStr } from "../analytics.js";
import { openTx, deleteTx } from "../txform.js";
import { icon } from "../ui.js";

export function init() {
  document.querySelectorAll("#p-transaksi [data-type]").forEach((b) => b.addEventListener("click", () => {
    S.filter.type = b.dataset.type;
    document.querySelectorAll("#p-transaksi [data-type]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    render();
  }));
  $("q").addEventListener("input", (e) => { S.filter.q = e.target.value.trim().toLowerCase(); render(); });
  $("f-src").addEventListener("change", (e) => { S.filter.src = e.target.value; render(); });
  $("export").addEventListener("click", exportCsv);
}

export function render() {
  const cur = monthStats(S.entries, S.month);
  const { type, q, src } = S.filter;
  const list = cur.list.filter((e) =>
    (type === "all" || e.t === type) &&
    (src === "all" || srcOf(e) === src) &&
    (!q || [e.c, e.n || "", codeOf(e), srcOf(e)].some((x) => x.toLowerCase().includes(q))));

  let inc = 0, out = 0;
  list.forEach((e) => (e.t === "i" ? (inc += e.a) : (out += e.a)));
  setText("s-count", String(list.length));
  setText("s-in", rp(inc)); setText("s-out", rp(out));
  const net = $("s-net"); net.textContent = signed(inc - out, rp); net.className = inc - out > 0 ? "pos" : inc - out < 0 ? "neg" : "";

  const tb = $("tx-body"); tb.replaceChildren();
  if (!list.length) {
    const tr = tb.insertRow(), td = tr.insertCell();
    td.colSpan = 7; td.className = "nodata";
    td.append(emptyState(cur.list.length ? "Tidak ada yang cocok" : "Belum ada transaksi", cur.list.length ? "Ubah filter atau kata pencarian." : "Tekan tombol Transaksi di kanan atas untuk mulai mencatat."));
    return;
  }
  [...list].sort((a, b) => b.d.localeCompare(a.d)).forEach((e) => {
    const tr = tb.insertRow();
    tr.insertCell().textContent = fmtDay(e.d);
    const cat = tr.insertCell(); cat.className = "cat-cell";
    cat.append(h("span", { class: "tx-ic sm " + (e.t === "i" ? "in" : "out") }, icon(e.t === "i" ? "down" : "up")), h("b", { text: e.c }));
    const s = tr.insertCell(); s.className = "hide-s"; s.append(h("span", { class: "tag", text: srcOf(e) }));
    const code = tr.insertCell(); code.className = "hide-s";
    if (codeOf(e)) code.append(h("span", { class: "tag code", text: codeOf(e) })); else code.textContent = "–";
    const note = tr.insertCell(); note.className = "note hide-m"; note.textContent = e.n || "";
    const a = tr.insertCell(); a.className = "num " + (e.t === "i" ? "pos" : ""); a.textContent = (e.t === "i" ? "+ " : "− ") + rp(e.a);
    const act = tr.insertCell(); act.className = "num act";
    act.append(
      h("button", { type: "button", class: "ibtn", "aria-label": "Ubah", title: "Ubah", onclick: () => openTx(e) }, icon("edit")),
      h("button", { type: "button", class: "ibtn del", "aria-label": "Hapus", title: "Hapus", onclick: () => deleteTx(e) }, icon("trash")));
  });
}

const csvCell = (v) => { let s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
function exportCsv() {
  const head = ["tanggal", "jenis", "sumber", "kode_aset", "kategori", "jumlah", "catatan"];
  const body = [...S.entries].sort((a, b) => a.d.localeCompare(b.d))
    .map((e) => [e.d, e.t === "i" ? "pemasukan" : "pengeluaran", srcOf(e), codeOf(e), e.c, e.a, e.n || ""]);
  const csv = [head, ...body].map((r) => r.map(csvCell).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a"); a.href = url; a.download = "vault-" + todayStr() + ".csv"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
