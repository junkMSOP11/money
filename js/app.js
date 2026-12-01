import { IDLE_LOCK_MINUTES } from "./config.js";
import { deriveSecrets, encryptJSON, decryptJSON } from "./crypto.js";
import { runPython } from "./pyengine.js";
import * as api from "./api.js";
import {
  rp, monthKey, monthLabel, shiftMonth, todayStr, monthStats, series, dailyCumulative,
  insights, answer, breakdown, SOURCES, srcOf, codeOf,
} from "./analytics.js";
import { monthlyBars, cumulativeLine, categoryBars } from "./charts.js";

// Anti-clickjacking (GitHub Pages tidak bisa set header X-Frame-Options)
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error("framed"); }

const $ = (id) => document.getElementById(id);
const S = {
  key: null, uid: null, user: "", entries: [], month: monthKey(todayStr()), editing: null,
  fails: 0, lockedUntil: 0, idle: null, hiddenAt: 0, bd: "src",
};

const toast = (msg) => {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2200);
};
const clean = (s, max) => String(s).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
const cleanCode = (s) => clean(s, 12).toUpperCase();
const CODE_RE = /^[A-Z0-9._\/-]{0,12}$/;

/* ---------- login: username -> Lanjut -> password -> Masuk ---------- */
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

async function loadAll() {
  const rows = await api.listEntries();
  const out = []; let bad = 0;
  for (const r of rows) {
    try { const o = await decryptJSON(S.key, S.uid, r.data); out.push({ id: r.id, ...o }); } catch { bad++; }
  }
  S.entries = out;
  if (bad) toast(bad + " data tidak bisa dibaca dan dilewati");
}

/* ---------- app ---------- */
function enterApp() {
  $("gate").hidden = true; $("app").hidden = false;
  S.month = monthKey(todayStr());
  resetForm(); render(); armIdle();
}
async function lock(msg) {
  clearTimeout(S.idle);
  await api.signOut();
  S.key = null; S.uid = null; S.entries = []; S.editing = null;
  for (const id of ["ai-lines", "ch-months", "ch-cats", "ch-cum", "tx-body", "cat-list", "code-list", "py-lines", "py-budget", "py-wd", "bd-list"]) $(id).replaceChildren();
  $("app").hidden = true; $("gate").hidden = false;
  resetGate(msg || "");
}
$("lock").addEventListener("click", () => lock());
function armIdle() {
  clearTimeout(S.idle);
  if (S.key) S.idle = setTimeout(() => lock("Terkunci otomatis karena tidak aktif."), IDLE_LOCK_MINUTES * 60000);
}
["pointerdown", "keydown", "scroll", "touchstart"].forEach((ev) => addEventListener(ev, () => S.key && armIdle(), { passive: true }));
document.addEventListener("visibilitychange", () => {
  if (document.hidden && S.key) S.hiddenAt = Date.now();
  else if (S.key && S.hiddenAt && Date.now() - S.hiddenAt > IDLE_LOCK_MINUTES * 60000) lock("Terkunci otomatis.");
});

$("prev").addEventListener("click", () => { S.month = shiftMonth(S.month, -1); render(); });
$("next").addEventListener("click", () => { S.month = shiftMonth(S.month, 1); render(); });

function render() {
  const cur = monthStats(S.entries, S.month);
  $("month-label").textContent = monthLabel(S.month);
  $("k-in").textContent = rp(cur.income);
  $("k-out").textContent = rp(cur.expense);
  const net = $("k-net");
  net.textContent = (cur.net > 0 ? "+" : cur.net < 0 ? "−" : "") + rp(Math.abs(cur.net));
  net.className = cur.net > 0 ? "pos" : cur.net < 0 ? "neg" : "";
  $("k-rate").textContent = cur.rate === null ? "–" : Math.round(cur.rate * 100) + "%";

  monthlyBars($("ch-months"), series(S.entries, S.month, 6));
  categoryBars($("ch-cats"), cur.categories, cur.expense || 1);

  const now = todayStr();
  const upTo = monthKey(now) === S.month ? Number(now.slice(8, 10)) : 31;
  const pm = shiftMonth(S.month, -1);
  cumulativeLine($("ch-cum"), dailyCumulative(S.entries, S.month), dailyCumulative(S.entries, pm), monthLabel(S.month), monthLabel(pm), upTo);
  $("lg-cur").textContent = monthLabel(S.month);
  $("lg-prev").textContent = monthLabel(pm);

  showLines(insights(S.entries, S.month).lines);
  renderBreakdown();
  renderTable(cur.list);
  pyRender();

  const cats = [...new Set(S.entries.map((e) => e.c))].sort();
  fillList($("cat-list"), cats);
  fillList($("code-list"), [...new Set(S.entries.map(codeOf).filter(Boolean))].sort());
}
function fillList(dl, values) {
  dl.replaceChildren();
  values.forEach((v) => { const o = document.createElement("option"); o.value = v; dl.append(o); });
}

/* ---------- pecahan uang: per sumber / per aset ---------- */
function setBd(mode) {
  S.bd = mode;
  $("bd-src").setAttribute("aria-pressed", String(mode === "src"));
  $("bd-code").setAttribute("aria-pressed", String(mode === "code"));
  $("bd-hint").textContent = mode === "src"
    ? "Dari mana uang berasal atau ke mana masuknya, per jenis instrumen."
    : "Per kode aset (BBCA, XAUUSD, BTC…). Net = masuk − keluar.";
  renderBreakdown();
}
$("bd-src").addEventListener("click", () => setBd("src"));
$("bd-code").addEventListener("click", () => setBd("code"));

function renderBreakdown() {
  const host = $("bd-list"); host.replaceChildren();
  const rows = breakdown(S.entries, S.month, S.bd);
  if (!rows.length) {
    const p = document.createElement("p"); p.className = "muted";
    p.textContent = S.bd === "code" ? "Belum ada transaksi dengan kode aset di bulan ini." : "Belum ada transaksi di bulan ini.";
    host.append(p); return;
  }
  const max = rows[0].vol || 1;
  rows.slice(0, 10).forEach((r, i) => {
    const row = document.createElement("div"); row.className = "bd-row";

    const head = document.createElement("div"); head.className = "bd-head";
    const name = document.createElement("span"); name.className = "bd-name";
    const nm = document.createElement("span"); nm.textContent = r.name;
    name.append(nm);
    if (S.bd === "code" && r.src) {
      const pill = document.createElement("span"); pill.className = "bd-pill"; pill.textContent = r.src;
      name.append(pill);
    }
    const net = document.createElement("span");
    net.className = "bd-net " + (r.net > 0 ? "pos" : r.net < 0 ? "neg" : "");
    net.textContent = (r.net > 0 ? "+" : r.net < 0 ? "−" : "") + rp(Math.abs(r.net));
    head.append(name, net);

    const track = document.createElement("div"); track.className = "bd-track";
    const fill = document.createElement("div"); fill.className = "bd-fill c" + (i % 8);
    fill.style.width = Math.max(2, (r.vol / max) * 100) + "%";
    track.append(fill);

    const meta = document.createElement("div"); meta.className = "bd-meta";
    [`masuk ${rp(r.income)}`, `keluar ${rp(r.expense)}`, `${Math.round(r.share * 100)}% dari arus`].forEach((t) => {
      const s = document.createElement("span"); s.textContent = t; meta.append(s);
    });

    row.append(head, track, meta);
    host.append(row);
  });
}

let pyTok = 0;
async function pyRender() {
  const tok = ++pyTok, st = $("py-status");
  st.textContent = "· Python memuat…";
  try {
    const r = await runPython(S.entries, S.month, todayStr());
    if (tok !== pyTok || !S.key) return;
    st.textContent = "· Python ✓ lokal";
    $("py-score").textContent = r.score ?? "–";
    $("py-ring").style.setProperty("--p", r.score ?? 0);
    const ul = $("py-lines"); ul.replaceChildren();
    r.lines.forEach((l) => { const li = document.createElement("li"); li.textContent = l; ul.append(li); });
    miniBars($("py-budget"), r.budget.map((b, i) => ({ name: b.name, v: b.pct, label: Math.round(b.pct) + "% (acuan " + b.target + "%)", i })), 100);
    const mx = Math.max(...r.weekday.map((w) => w.value), 1);
    miniBars($("py-wd"), r.weekday.map((w, i) => ({ name: w.name, v: w.value, label: rp(Math.round(w.value)), i })), mx);
  } catch {
    if (tok === pyTok) st.textContent = "· Python tidak termuat — pakai Analis AI bawaan";
  }
}
function miniBars(host, items, max) {
  host.replaceChildren();
  items.forEach((it) => {
    const row = document.createElement("div"); row.className = "cat-row";
    const n = document.createElement("span"); n.className = "cat-name"; n.textContent = it.name;
    const tr = document.createElement("div"); tr.className = "cat-track";
    const f = document.createElement("div"); f.className = "cat-fill c" + (it.i % 8);
    f.style.width = Math.max(2, Math.min(100, (it.v / max) * 100)) + "%";
    tr.append(f);
    const v = document.createElement("span"); v.className = "cat-val"; v.textContent = it.label;
    row.append(n, tr, v); host.append(row);
  });
}
function showLines(lines) {
  const ul = $("ai-lines"); ul.replaceChildren();
  lines.forEach((l) => { const li = document.createElement("li"); li.textContent = l; ul.append(li); });
}
$("chips").addEventListener("click", (e) => { const q = e.target.dataset?.q; if (q) showLines(answer(q, S.entries, S.month)); });
$("ask").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = $("ask-in").value;
  if (q.trim()) showLines(answer(q, S.entries, S.month));
  $("ask-in").value = "";
});

/* ---------- tabel transaksi ---------- */
function renderTable(list) {
  const tb = $("tx-body"); tb.replaceChildren();
  if (!list.length) {
    const tr = tb.insertRow(), td = tr.insertCell();
    td.colSpan = 7; td.className = "muted"; td.textContent = "Belum ada transaksi.";
    return;
  }
  [...list].sort((a, b) => b.d.localeCompare(a.d)).forEach((e) => {
    const tr = tb.insertRow();
    tr.insertCell().textContent = e.d.slice(8) + "/" + e.d.slice(5, 7);
    const src = tr.insertCell(); const tag = document.createElement("span"); tag.className = "tag"; tag.textContent = srcOf(e); src.append(tag);
    const code = tr.insertCell();
    if (codeOf(e)) { const c = document.createElement("span"); c.className = "tag code"; c.textContent = codeOf(e); code.append(c); }
    else code.textContent = "–";
    tr.insertCell().textContent = e.c;
    const note = tr.insertCell(); note.className = "note"; note.textContent = e.n || "";
    const a = tr.insertCell(); a.className = "num " + (e.t === "i" ? "pos" : ""); a.textContent = (e.t === "i" ? "+ " : "− ") + rp(e.a);
    const act = tr.insertCell(); act.className = "num";
    const b1 = document.createElement("button"); b1.textContent = "Ubah"; b1.addEventListener("click", () => startEdit(e));
    const b2 = document.createElement("button"); b2.textContent = "Hapus"; b2.className = "del"; b2.addEventListener("click", () => del(e));
    act.append(b1, b2);
  });
}

/* ---------- form ---------- */
function resetForm() {
  S.editing = null; $("tx-form").reset(); $("f-d").value = todayStr(); $("f-s").value = "Lainnya";
  $("form-title").textContent = "Tambah transaksi";
  $("f-save").textContent = "Simpan";
  $("f-cancel").hidden = true; $("f-err").textContent = "";
}
function startEdit(e) {
  S.editing = e.id;
  document.querySelector(`input[name=t][value=${e.t}]`).checked = true;
  $("f-a").value = String(e.a); $("f-s").value = srcOf(e); $("f-k").value = codeOf(e);
  $("f-c").value = e.c; $("f-d").value = e.d; $("f-n").value = e.n || "";
  $("form-title").textContent = "Ubah transaksi"; $("f-save").textContent = "Simpan perubahan";
  $("f-cancel").hidden = false; $("f-a").focus();
  $("tx-form").scrollIntoView({ behavior: "smooth", block: "center" });
}
$("f-cancel").addEventListener("click", resetForm);
$("f-a").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, ""); });
$("f-k").addEventListener("input", (e) => { e.target.value = e.target.value.toUpperCase(); });

$("tx-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const err = $("f-err"); err.textContent = "";
  const a = Number($("f-a").value);
  const c = clean($("f-c").value, 30);
  const d = $("f-d").value;
  const n = clean($("f-n").value, 80);
  const s = $("f-s").value;
  const k = cleanCode($("f-k").value);
  const t = document.querySelector("input[name=t]:checked").value;

  if (!Number.isSafeInteger(a) || a <= 0 || a > 1e12) { err.textContent = "Jumlah tidak valid."; return; }
  if (!c) { err.textContent = "Kategori wajib diisi."; return; }
  if (!SOURCES.includes(s)) { err.textContent = "Pilih sumber yang tersedia."; return; }
  if (!CODE_RE.test(k)) { err.textContent = "Kode aset: huruf/angka, titik, strip, atau garis miring, maks 12 karakter."; return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) { err.textContent = "Tanggal tidak valid."; return; }

  const btn = $("f-save"); btn.disabled = true;
  try {
    const obj = { t, a, c, n, d, s, k };
    const blob = await encryptJSON(S.key, S.uid, obj);
    if (S.editing) {
      await api.updateEntry(S.editing, blob);
      const i = S.entries.findIndex((x) => x.id === S.editing);
      S.entries[i] = { id: S.editing, ...obj };
    } else {
      const r = await api.addEntry(blob);
      S.entries.push({ id: r.id, ...obj });
    }
    S.month = monthKey(d);
    resetForm(); render(); toast("Tersimpan (terenkripsi)");
  } catch (ex) {
    err.textContent = ex.status === 401 ? "Sesi berakhir, kunci lalu masuk lagi." : "Gagal menyimpan.";
  } finally { btn.disabled = false; }
});

async function del(e) {
  if (!confirm(`Hapus ${e.c}${codeOf(e) ? " (" + codeOf(e) + ")" : ""} ${rp(e.a)}?`)) return;
  try {
    await api.deleteEntry(e.id);
    S.entries = S.entries.filter((x) => x.id !== e.id);
    render(); toast("Dihapus");
  } catch { toast("Gagal menghapus"); }
}

/* ---------- ekspor ---------- */
const csvCell = (v) => { let s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
$("export").addEventListener("click", () => {
  const head = ["tanggal", "jenis", "sumber", "kode_aset", "kategori", "jumlah", "catatan"];
  const body = [...S.entries].sort((a, b) => a.d.localeCompare(b.d))
    .map((e) => [e.d, e.t === "i" ? "pemasukan" : "pengeluaran", srcOf(e), codeOf(e), e.c, e.a, e.n || ""]);
  const csv = [head, ...body].map((r) => r.map(csvCell).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a"); a.href = url; a.download = "vault-" + todayStr() + ".csv"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

resetGate();
