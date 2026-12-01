// Grafik SVG buatan sendiri (tanpa library/CDN). Warna dari CSS variable (lihat app.css).
import { rp, rpShort, monthLabel } from "./analytics.js";
const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}, text) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  return n;
};
const root = (w, h, label) => el("svg", { viewBox: `0 0 ${w} ${h}`, role: "img", "aria-label": label, class: "chart" });
const niceMax = (v) => { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); const f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
const bar = (x, y, w, h, cls, r = 4) => {
  if (h <= 0) return el("g");
  r = Math.min(r, h, w / 2);
  return el("path", { class: cls, d: `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z` });
};

export function monthlyBars(host, data) {
  const W = 640, H = 260, L = 48, R = 8, T = 16, B = 32;
  const svg = root(W, H, "Pemasukan dan pengeluaran 6 bulan terakhir");
  const max = niceMax(Math.max(...data.flatMap((d) => [d.income, d.expense]), 1));
  const iw = W - L - R, ih = H - T - B, gw = iw / data.length, bw = Math.min(26, gw / 3);
  for (let i = 0; i <= 4; i++) {
    const y = T + ih - (ih * i) / 4;
    svg.append(el("line", { class: "gl", x1: L, x2: W - R, y1: y, y2: y }), el("text", { class: "axis", x: L - 6, y: y + 4, "text-anchor": "end" }, rpShort((max * i) / 4)));
  }
  data.forEach((d, i) => {
    const cx = L + gw * i + gw / 2;
    const hi = (d.income / max) * ih, he = (d.expense / max) * ih;
    const g = el("g");
    const b1 = bar(cx - bw - 1, T + ih - hi, bw, hi, "s1"), b2 = bar(cx + 1, T + ih - he, bw, he, "s2");
    b1.append(el("title", {}, `${monthLabel(d.mk)} — Pemasukan ${rp(d.income)}`));
    b2.append(el("title", {}, `${monthLabel(d.mk)} — Pengeluaran ${rp(d.expense)}`));
    g.append(b1, b2, el("text", { class: "axis", x: cx, y: H - 10, "text-anchor": "middle" }, new Date(d.mk + "-01T00:00").toLocaleDateString("id-ID", { month: "short" })));
    svg.append(g);
  });
  host.replaceChildren(svg);
}

export function cumulativeLine(host, cur, prev, curLabel, prevLabel, upTo) {
  const W = 640, H = 220, L = 48, R = 12, T = 16, B = 28;
  const svg = root(W, H, "Akumulasi pengeluaran harian");
  const days = Math.max(cur.days, prev.days);
  const max = niceMax(Math.max(...cur.points, ...prev.points, 1));
  const ih = H - T - B, iw = W - L - R;
  const X = (d) => L + (iw * d) / (days - 1), Y = (v) => T + ih - (ih * v) / max;
  for (let i = 0; i <= 4; i++) {
    const y = T + ih - (ih * i) / 4;
    svg.append(el("line", { class: "gl", x1: L, x2: W - R, y1: y, y2: y }), el("text", { class: "axis", x: L - 6, y: y + 4, "text-anchor": "end" }, rpShort((max * i) / 4)));
  }
  [1, 8, 15, 22, 29].filter((d) => d <= days).forEach((d) => svg.append(el("text", { class: "axis", x: X(d - 1), y: H - 8, "text-anchor": "middle" }, String(d))));
  const path = (pts, n) => pts.slice(0, n).map((v, i) => (i ? "L" : "M") + X(i).toFixed(1) + "," + Y(v).toFixed(1)).join("");
  svg.append(el("path", { class: "line l2", d: path(prev.points, prev.days) }));
  const n = Math.min(upTo, cur.days);
  svg.append(el("path", { class: "line l1", d: path(cur.points, n) }));
  const last = n - 1;
  svg.append(el("circle", { class: "dot", cx: X(last), cy: Y(cur.points[last]), r: 4 }, undefined));
  svg.lastChild.append(el("title", {}, `${curLabel}: ${rp(cur.points[last])} sampai tanggal ${n}`));
  host.replaceChildren(svg);
  return { curLabel, prevLabel };
}

export function categoryBars(host, cats, total) {
  host.replaceChildren();
  if (!cats.length) { host.append(Object.assign(document.createElement("p"), { className: "muted", textContent: "Belum ada pengeluaran." })); return; }
  const shown = cats.slice(0, 8), rest = cats.slice(8).reduce((a, c) => a + c.value, 0);
  if (rest > 0) shown.push({ name: "Lainnya", value: rest });
  const max = shown[0].value;
  shown.forEach((c, i) => {
    const row = document.createElement("div"); row.className = "cat-row";
    const name = document.createElement("span"); name.className = "cat-name"; name.textContent = c.name;
    const track = document.createElement("div"); track.className = "cat-track";
    const fill = document.createElement("div"); fill.className = "cat-fill c" + (i % 8);
    fill.style.width = Math.max(2, (c.value / max) * 100) + "%";
    track.append(fill);
    const val = document.createElement("span"); val.className = "cat-val"; val.textContent = rp(c.value) + " · " + Math.round((c.value / total) * 100) + "%";
    row.append(name, track, val);
    host.append(row);
  });
}

// Proyeksi tabungan: garis + area, titik 0..n bulan. Mendukung nilai negatif.
export function projectionChart(host, points, goalLine = null) {
  const W = 640, H = 240, L = 56, R = 16, T = 16, B = 30;
  const svg = root(W, H, "Proyeksi tabungan");
  const n = points.length - 1;
  const hi = Math.max(...points, goalLine || 0, 1), lo = Math.min(...points, 0);
  const max = niceMax(hi), min = lo < 0 ? -niceMax(-lo) : 0;
  const ih = H - T - B, iw = W - L - R;
  const X = (i) => L + (iw * i) / Math.max(n, 1), Y = (v) => T + ih - (ih * (v - min)) / (max - min);
  for (let i = 0; i <= 4; i++) {
    const v = min + ((max - min) * i) / 4, y = Y(v);
    svg.append(el("line", { class: "gl", x1: L, x2: W - R, y1: y, y2: y }), el("text", { class: "axis", x: L - 8, y: y + 4, "text-anchor": "end" }, rpShort(v)));
  }
  const step = n <= 12 ? 2 : n <= 24 ? 4 : 12;
  for (let i = 0; i <= n; i += step) svg.append(el("text", { class: "axis", x: X(i), y: H - 8, "text-anchor": i === n ? "end" : i === 0 ? "start" : "middle" }, i === 0 ? "Kini" : (n > 24 ? i / 12 + " th" : i + " bln")));
  const d = points.map((v, i) => (i ? "L" : "M") + X(i).toFixed(1) + "," + Y(v).toFixed(1)).join("");
  svg.append(el("path", { class: "area", d: d + `L${X(n)},${Y(0)}L${X(0)},${Y(0)}Z` }));
  svg.append(el("path", { class: "line l3", d }));
  if (goalLine) svg.append(el("line", { class: "goalline", x1: L, x2: W - R, y1: Y(goalLine), y2: Y(goalLine) }));
  const last = points[n];
  const dot = el("circle", { class: "dot d3", cx: X(n), cy: Y(last), r: 4 });
  dot.append(el("title", {}, rp(last)));
  svg.append(dot);
  host.replaceChildren(svg);
}
