import { S, hooks } from "./state.js";
import { $, clean, toast, openDialog } from "./ui.js";
import { parseMoney, toInput } from "./money.js";
import { SOURCES, srcOf, codeOf, monthKey, todayStr, rp } from "./analytics.js";
import { saveRow, removeRow } from "./data.js";

const CODE_RE = /^[A-Z0-9._\/-]{0,12}$/;
const cleanCode = (s) => clean(s, 12).toUpperCase();
let editing = null;

export function openTx(e = null) {
  editing = e ? e.id : null;
  $("tx-form").reset();
  $("f-err").textContent = "";
  if (e) {
    document.querySelector(`input[name=t][value=${e.t}]`).checked = true;
    $("f-a").value = toInput(e.a); $("f-s").value = srcOf(e); $("f-k").value = codeOf(e);
    $("f-c").value = e.c; $("f-d").value = e.d; $("f-n").value = e.n || "";
  } else {
    $("f-d").value = todayStr(); $("f-s").value = "Lainnya";
  }
  $("form-title").textContent = e ? "Ubah transaksi" : "Tambah transaksi";
  $("f-save").textContent = e ? "Simpan perubahan" : "Simpan";
  openDialog($("tx-dialog"));
  setTimeout(() => $("f-a").focus(), 30);
}

function fillList(dl, values) {
  dl.replaceChildren();
  values.forEach((v) => { const o = document.createElement("option"); o.value = v; dl.append(o); });
}
export function refreshLists() {
  fillList($("cat-list"), [...new Set(S.entries.map((e) => e.c))].sort());
  fillList($("code-list"), [...new Set(S.entries.map(codeOf).filter(Boolean))].sort());
}

export async function deleteTx(e) {
  if (!confirm(`Hapus ${e.c}${codeOf(e) ? " (" + codeOf(e) + ")" : ""} ${rp(e.a)}?`)) return;
  try {
    await removeRow(e.id);
    S.entries = S.entries.filter((x) => x.id !== e.id);
    hooks.render(); toast("Transaksi dihapus");
  } catch { toast("Gagal menghapus"); }
}

export function initTx() {
  $("f-k").addEventListener("input", (ev) => { ev.target.value = ev.target.value.toUpperCase(); });
  $("tx-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const err = $("f-err"); err.textContent = "";
    const a = parseMoney($("f-a").value);
    const c = clean($("f-c").value, 30);
    const d = $("f-d").value;
    const n = clean($("f-n").value, 80);
    const s = $("f-s").value;
    const k = cleanCode($("f-k").value);
    const t = document.querySelector("input[name=t]:checked").value;

    if (!Number.isFinite(a) || a <= 0 || a > 1e12) { err.textContent = "Jumlah tidak valid. Contoh: 20.000 atau 1.500,50"; return; }
    if (!c) { err.textContent = "Kategori wajib diisi."; return; }
    if (!SOURCES.includes(s)) { err.textContent = "Pilih sumber yang tersedia."; return; }
    if (!CODE_RE.test(k)) { err.textContent = "Kode aset: huruf/angka, titik, strip, atau garis miring, maks 12 karakter."; return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) { err.textContent = "Tanggal tidak valid."; return; }

    const btn = $("f-save"); btn.disabled = true;
    try {
      const obj = { t, a, c, n, d, s, k };
      const id = await saveRow(obj, editing);
      if (editing) { const i = S.entries.findIndex((x) => x.id === editing); S.entries[i] = { id, ...obj }; }
      else S.entries.push({ id, ...obj });
      S.month = monthKey(d);
      $("tx-dialog").close();
      hooks.render(); toast("Tersimpan (terenkripsi)");
    } catch (ex) {
      err.textContent = ex.status === 401 ? "Sesi berakhir, kunci lalu masuk lagi." : "Gagal menyimpan.";
    } finally { btn.disabled = false; }
  });
}
