// Perhitungan perencana & target. Semua murni (tanpa DOM) supaya mudah dites.
export const WPM = 52 / 12;   // minggu per bulan
export const PERIODS = { day: "Hari", week: "Minggu", month: "Bulan" };
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// nominal per periode -> per bulan. "day" dikalikan jumlah hari aktif per minggu.
export function toMonth(amount, period, daysPerWeek = 7) {
  const a = Number(amount) || 0;
  const d = clamp(Math.round(Number(daysPerWeek) || 7), 1, 7);
  if (period === "day") return a * d * WPM;
  if (period === "week") return a * WPM;
  return a;
}

const spread = (m) => ({ day: (m * 12) / 365, week: m / WPM, month: m, year: m * 12 });

export function planSummary(p) {
  const inc = toMonth(p.ia, p.ip, p.iw);
  const exp = toMonth(p.ea, p.ep, p.ew);
  const sav = inc - exp;
  return { income: spread(inc), expense: spread(exp), saving: spread(sav), rate: inc > 0 ? sav / inc : null };
}

export function projection(startSaved, monthlySaving, months) {
  return Array.from({ length: months + 1 }, (_, i) => (Number(startSaved) || 0) + monthlySaving * i);
}

// Berapa bulan sampai tabungan >= harga (harga boleh naik per tahun, gr dalam %)
export function monthsToReach(price, saved, monthly, gr = 0) {
  if (saved >= price) return 0;
  if (!(monthly > 0)) return Infinity;
  const g = Math.pow(1 + (Number(gr) || 0) / 100, 1 / 12);
  let p = price, s = saved;
  for (let n = 1; n <= 1200; n++) {
    p *= g; s += monthly;
    if (s >= p) return n;
  }
  return Infinity;
}

// Tabungan per bulan yang dibutuhkan agar tercapai dalam `months` bulan
export function needMonthly(price, saved, months, gr = 0) {
  const future = price * Math.pow(1 + (Number(gr) || 0) / 100, months / 12);
  return Math.max(0, (future - saved) / months);
}

export function goalMonthly(g, planSum) {
  return g.m === "custom" ? toMonth(g.ca, g.cp, g.cw) : Math.max(0, planSum.saving.month);
}

export function goalCalc(g, planSum) {
  const monthly = goalMonthly(g, planSum);
  const progress = g.p > 0 ? clamp(g.v / g.p, 0, 1) : 0;
  const done = g.v >= g.p;
  const months = done ? 0 : monthsToReach(g.p, g.v, monthly, g.gr);
  return { monthly, progress, done, months, remaining: Math.max(0, g.p - g.v) };
}

export function fmtDuration(months) {
  if (!Number.isFinite(months)) return "belum bisa dihitung";
  if (months <= 0) return "tercapai";
  const y = Math.floor(months / 12), m = months % 12;
  if (y && m) return `${y} tahun ${m} bulan`;
  if (y) return `${y} tahun`;
  return `${m} bulan`;
}

export function dateAfter(months, from = new Date()) {
  const d = new Date(from.getFullYear(), from.getMonth() + months, Math.min(from.getDate(), 28));
  return d.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
}
