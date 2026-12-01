// "AI kecil" yang jalan 100% di browser (rule-based + statistik). Tidak ada data keluar.
const _rp0 = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0, maximumFractionDigits: 0 });
const _rp2 = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Tampilkan sen hanya kalau memang ada (mis. Rp1.500,50); selain itu bulat (Rp1.500).
export const rp = (n) => (Math.abs(n - Math.round(n)) > 0.004 ? _rp2 : _rp0).format(n);
export const rpShort = (n) => {
  const a = Math.abs(n), s = n < 0 ? "-" : "";
  if (a >= 1e9) return s + (a / 1e9).toFixed(1).replace(".0", "") + " M";
  if (a >= 1e6) return s + (a / 1e6).toFixed(1).replace(".0", "") + " jt";
  if (a >= 1e3) return s + Math.round(a / 1e3) + " rb";
  return s + a;
};
export const monthKey = (d) => d.slice(0, 7);
export const monthLabel = (k) => {
  const [y, m] = k.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("id-ID", { month: "long", year: "numeric" });
};
export const shiftMonth = (k, delta) => {
  const [y, m] = k.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
};
export const fmtDay = (d) => new Date(d + "T00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short" });
export const todayStr = () => {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};

export function monthStats(entries, mk) {
  const list = entries.filter((e) => monthKey(e.d) === mk);
  let income = 0, expense = 0;
  const cats = new Map();
  let biggest = null;
  for (const e of list) {
    if (e.t === "i") income += e.a;
    else {
      expense += e.a;
      cats.set(e.c, (cats.get(e.c) || 0) + e.a);
      if (!biggest || e.a > biggest.a) biggest = e;
    }
  }
  const categories = [...cats].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  return { mk, list, income, expense, net: income - expense, rate: income > 0 ? (income - expense) / income : null, categories, biggest, count: list.length };
}

export function series(entries, mk, n = 6) {
  return Array.from({ length: n }, (_, i) => monthStats(entries, shiftMonth(mk, i - n + 1)));
}

export function dailyCumulative(entries, mk) {
  const [y, m] = mk.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const per = new Array(days).fill(0);
  for (const e of entries) if (e.t === "e" && monthKey(e.d) === mk) per[Number(e.d.slice(8, 10)) - 1] += e.a;
  let c = 0;
  return { days, points: per.map((v) => (c += v)) };
}

function anomalies(entries, mk) {
  const out = [];
  const byCat = new Map();
  for (const e of entries) if (e.t === "e" && monthKey(e.d) !== mk) (byCat.get(e.c) || byCat.set(e.c, []).get(e.c)).push(e.a);
  for (const e of entries) {
    if (e.t !== "e" || monthKey(e.d) !== mk) continue;
    const h = byCat.get(e.c);
    if (!h || h.length < 5) continue;
    const mean = h.reduce((a, b) => a + b, 0) / h.length;
    const sd = Math.sqrt(h.reduce((a, b) => a + (b - mean) ** 2, 0) / h.length);
    if (sd >= 0 && e.a > mean + 2 * sd && e.a > mean * 1.5) out.push({ e, mean });
  }
  return out;
}

const pct = (x) => Math.round(x * 100) + "%";

export function insights(entries, mk) {
  const cur = monthStats(entries, mk);
  const prev = monthStats(entries, shiftMonth(mk, -1));
  const now = todayStr();
  const isCurrent = monthKey(now) === mk;
  const [y, m] = mk.split("-").map(Number);
  const dim = new Date(y, m, 0).getDate();
  const elapsed = isCurrent ? Number(now.slice(8, 10)) : dim;
  const lines = [];
  if (!cur.count) return { cur, prev, lines: ["Belum ada transaksi di " + monthLabel(mk) + "."], score: null };

  lines.push(`Bulan ${monthLabel(mk)}: pemasukan ${rp(cur.income)}, pengeluaran ${rp(cur.expense)}, selisih ${cur.net >= 0 ? "surplus" : "defisit"} ${rp(Math.abs(cur.net))}.`);
  if (cur.rate !== null) {
    const r = cur.rate;
    lines.push(r >= 0.2 ? `Tingkat tabungan ${pct(r)} — sehat (target umum ≥20%).`
      : r >= 0 ? `Tingkat tabungan ${pct(r)} — di bawah target 20%; ada ruang untuk dipangkas.`
      : `Pengeluaran melebihi pemasukan ${pct(-r)} — perlu perhatian.`);
  }
  if (cur.categories.length) {
    const top = cur.categories[0];
    lines.push(`Kategori terbesar: ${top.name} (${rp(top.value)}, ${pct(top.value / cur.expense)} dari pengeluaran).`);
  }
  if (prev.count) {
    if (prev.expense > 0) {
      const d = (cur.expense - prev.expense) / prev.expense;
      lines.push(`Pengeluaran ${d >= 0 ? "naik" : "turun"} ${pct(Math.abs(d))} dibanding ${monthLabel(prev.mk)}.`);
    }
    const prevMap = new Map(prev.categories.map((c) => [c.name, c.value]));
    let jump = null;
    for (const c of cur.categories) {
      const p = prevMap.get(c.name) || 0;
      if (p > 0 && c.value - p > 0 && (!jump || c.value - p > jump.diff)) jump = { name: c.name, diff: c.value - p, p: (c.value - p) / p };
    }
    if (jump && jump.p >= 0.25) lines.push(`Kenaikan terbesar ada di ${jump.name}: +${rp(jump.diff)} (${pct(jump.p)}).`);
  }
  let forecast = null;
  if (isCurrent && elapsed >= 3 && elapsed < dim) {
    forecast = (cur.expense / elapsed) * dim;
    lines.push(`Dengan laju sekarang, pengeluaran akhir bulan ≈ ${rp(Math.round(forecast))} (rata-rata ${rp(Math.round(cur.expense / elapsed))}/hari).`);
  } else if (cur.expense) lines.push(`Rata-rata pengeluaran harian ${rp(Math.round(cur.expense / elapsed))}.`);
  for (const a of anomalies(entries, mk).slice(0, 3))
    lines.push(`Perlu dicek: "${a.e.n || a.e.c}" ${rp(a.e.a)} jauh di atas biasanya untuk ${a.e.c} (rata-rata ${rp(Math.round(a.mean))}).`);

  let score = null;
  if (cur.rate !== null) score = Math.max(0, Math.min(100, Math.round(50 + cur.rate * 150)));
  return { cur, prev, lines, score, forecast };
}

export function answer(q, entries, mk) {
  const t = q.toLowerCase();
  const ins = insights(entries, mk);
  const { cur, prev } = ins;
  if (!cur.count) return ["Belum ada data di bulan ini."];
  if (/(sumber|aset|saham|crypto|forex|kode|instrumen)/.test(t)) {
    const rows = breakdown(entries, mk, /aset|kode/.test(t) ? "code" : "src");
    return rows.length
      ? rows.slice(0, 5).map((r, i) => `${i + 1}. ${r.name} — net ${rp(r.net)} (masuk ${rp(r.income)}, keluar ${rp(r.expense)})`)
      : ["Belum ada transaksi dengan sumber atau kode aset di bulan ini."];
  }
  if (/(terbesar|paling|boros|kategori)/.test(t))
    return cur.categories.slice(0, 5).map((c, i) => `${i + 1}. ${c.name} — ${rp(c.value)} (${pct(c.value / cur.expense)})`)
      .concat(cur.biggest ? [`Transaksi tunggal terbesar: ${cur.biggest.n || cur.biggest.c} ${rp(cur.biggest.a)} (${cur.biggest.d}).`] : []);
  if (/(banding|lalu|naik|turun)/.test(t))
    return prev.count ? [`Pemasukan: ${rp(prev.income)} → ${rp(cur.income)}`, `Pengeluaran: ${rp(prev.expense)} → ${rp(cur.expense)}`, `Selisih bersih: ${rp(prev.net)} → ${rp(cur.net)}`] : ["Tidak ada data bulan sebelumnya."];
  if (/(prediksi|akhir bulan|proyeksi|forecast)/.test(t))
    return ins.forecast ? [`Perkiraan pengeluaran akhir bulan: ${rp(Math.round(ins.forecast))}.`, `Perkiraan sisa: ${rp(Math.round(cur.income - ins.forecast))} dari pemasukan saat ini.`] : ["Prediksi tersedia untuk bulan berjalan setelah hari ke-3."];
  if (/(hemat|tips|saran|saving|tabung)/.test(t)) {
    const tips = [];
    if (cur.rate !== null && cur.rate < 0.2) tips.push(`Target tabungan 20% = ${rp(Math.round(cur.income * 0.2))}; sekarang ${rp(Math.max(0, cur.net))}.`);
    if (cur.categories[0]) tips.push(`Pangkas 10% dari ${cur.categories[0].name} menghemat ${rp(Math.round(cur.categories[0].value * 0.1))}/bulan.`);
    tips.push("Catat pengeluaran kecil harian; biasanya itu yang paling bocor.");
    return tips;
  }
  return ins.lines;
}

// ---------- sumber dana & kode aset ----------
export const SOURCES = ["Gaji", "Usaha", "Saham", "Forex", "Crypto", "Lainnya"];
export const srcOf = (e) => (SOURCES.includes(e.s) ? e.s : "Lainnya");
export const codeOf = (e) => String(e.k || "").trim().toUpperCase();

export function breakdown(entries, mk, by = "src") {
  const m = new Map();
  for (const e of entries) {
    if (monthKey(e.d) !== mk) continue;
    const key = by === "code" ? codeOf(e) : srcOf(e);
    if (!key) continue;
    let row = m.get(key);
    if (!row) { row = { name: key, src: by === "code" ? srcOf(e) : null, income: 0, expense: 0 }; m.set(key, row); }
    if (e.t === "i") row.income += e.a; else row.expense += e.a;
  }
  const rows = [...m.values()].map((r) => ({ ...r, net: r.income - r.expense, vol: r.income + r.expense }));
  const total = rows.reduce((a, r) => a + r.vol, 0) || 1;
  rows.forEach((r) => { r.share = r.vol / total; });
  return rows.sort((a, b) => b.vol - a.vol);
}
