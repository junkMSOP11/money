// Format nominal gaya Indonesia: titik = pemisah ribuan, koma = desimal.
// Ketik 20000 -> tampil 20.000 ; ketik 1500,5 -> tampil 1.500,5
const nf = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

export const fmtNum = (n) => nf.format(n);
export const toInput = (n) => (n === null || n === undefined || n === "" || Number.isNaN(Number(n)) ? "" : nf.format(n));

// "1.500,50" -> 1500.5 ; tidak valid -> NaN
export function parseMoney(s) {
  const t = String(s ?? "").trim().replace(/\./g, "").replace(",", ".");
  if (!/^\d{1,13}(\.\d{1,2})?$/.test(t)) return NaN;
  return Number(t);
}

export function formatMoneyText(raw, decimals = true) {
  const s = String(raw).replace(/[^\d,]/g, "");
  const parts = s.split(",");
  let int = parts[0].replace(/^0+(?=\d)/, "").slice(0, 13);
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  if (!decimals || parts.length < 2) return grouped;
  return grouped + "," + parts.slice(1).join("").slice(0, 2);
}

export function attachMoney(inp, decimals = true) {
  inp.addEventListener("input", () => {
    const v = inp.value;
    const pos = inp.selectionStart ?? v.length;
    const sig = v.slice(0, pos).replace(/[^\d,]/g, "").length;
    const nv = formatMoneyText(v, decimals);
    if (nv === v) return;
    inp.value = nv;
    let c = 0, i = 0;
    for (; i < nv.length && c < sig; i++) if (/[\d,]/.test(nv[i])) c++;
    try { inp.setSelectionRange(i, i); } catch { /* ignore */ }
  });
}

export function initMoneyInputs(root = document) {
  root.querySelectorAll("input.money").forEach((inp) => attachMoney(inp, inp.dataset.dec !== "0"));
}
