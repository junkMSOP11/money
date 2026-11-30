# Mesin analisis keuangan (Python murni, jalan di browser lewat Pyodide).
# Data tidak keluar dari perangkat. Dipanggil dari js/pyengine.js -> analyze().
import json, calendar, statistics as st
from collections import defaultdict
from datetime import date

NEEDS = ("makan", "sewa", "kontrak", "kos", "listrik", "air", "pln", "pulsa", "internet", "transport",
         "bensin", "cicilan", "kredit", "angsuran", "asuransi", "sekolah", "spp", "kesehatan", "obat",
         "belanja", "gas", "bpjs", "pajak")
HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"]


def shift(mk, n):
    y, m = map(int, mk.split("-"))
    i = y * 12 + m - 1 + n
    return f"{i // 12}-{i % 12 + 1:02d}"


def rp(n):
    return ("-" if n < 0 else "") + "Rp" + f"{round(abs(n)):,}".replace(",", ".")


def clamp(x, lo=0.0, hi=1.0):
    return max(lo, min(hi, x))


def analyze(raw, mk, today):
    es = json.loads(raw)
    by = defaultdict(lambda: {"i": 0, "e": 0})
    for e in es:
        by[e["d"][:7]][e["t"]] += e["a"]
    cur = by[mk]
    if not any(e["d"][:7] == mk for e in es):
        return json.dumps({"score": None, "lines": ["Belum ada transaksi di bulan ini."], "budget": [], "weekday": []})

    y, m = map(int, mk.split("-"))
    dim = calendar.monthrange(y, m)[1]
    is_cur = today[:7] == mk
    el = int(today[8:10]) if is_cur else dim
    income, spent = cur["i"], cur["e"]
    net = income - spent
    hist = [x for x in (shift(mk, -k) for k in range(1, 7)) if by[x]["i"] or by[x]["e"]]  # terbaru -> lama
    hist_exp = [by[x]["e"] for x in hist]
    lines = []

    # 1) Prakiraan akhir bulan: campuran laju berjalan & kebiasaan 3 bulan terakhir (bobot sesuai hari berjalan)
    forecast = spent
    if is_cur and el < dim and el >= 1:
        run = spent / el
        base = st.mean(hist_exp[:3]) / 30 if hist_exp else run
        frac = el / dim
        forecast = spent + (dim - el) * (frac * run + (1 - frac) * base)
        lines.append(f"Prakiraan pengeluaran akhir bulan {rp(forecast)} (laju kini {rp(run)}/hari). "
                     + (f"Sisa dari pemasukan ≈ {rp(income - forecast)}." if income else ""))
    else:
        lines.append(f"Rata-rata pengeluaran {rp(spent / max(el, 1))}/hari.")

    # 2) Tren pengeluaran (regresi linier atas bulan-bulan sebelumnya)
    slope_pct = None
    if len(hist_exp) >= 3:
        vals = hist_exp[::-1]
        slope, icpt = st.linear_regression(range(len(vals)), vals)
        mean = st.mean(vals) or 1
        slope_pct = slope / mean
        nxt = max(0, icpt + slope * len(vals))
        arah = "naik" if slope_pct > 0.02 else "turun" if slope_pct < -0.02 else "stabil"
        lines.append(f"Tren pengeluaran {len(vals)} bulan terakhir {arah} ({slope_pct * 100:+.1f}%/bulan); "
                     f"perkiraan bulan depan {rp(nxt)}.")

    # 3) Dana darurat (runway) dari saldo kumulatif
    balance = sum(v["i"] - v["e"] for v in by.values())
    avg3 = st.mean(hist_exp[:3]) if hist_exp else spent
    runway = balance / avg3 if avg3 > 0 else None
    if runway is not None:
        lines.append(f"Saldo tercatat {rp(balance)} ≈ {max(runway, 0):.1f} bulan pengeluaran "
                     f"({'cukup, target 3–6 bulan' if runway >= 3 else 'di bawah target dana darurat 3–6 bulan'}).")

    # 4) Transaksi janggal: modified z-score (median & MAD) per kategori
    others = defaultdict(list)
    for e in es:
        if e["t"] == "e" and e["d"][:7] != mk:
            others[e["c"]].append(e["a"])
    odd = []
    for e in es:
        if e["t"] != "e" or e["d"][:7] != mk:
            continue
        h = others.get(e["c"], [])
        if len(h) < 5:
            continue
        med = st.median(h)
        mad = st.median([abs(x - med) for x in h]) or max(med * 0.1, 1)
        if 0.6745 * (e["a"] - med) / mad > 3.5 and e["a"] > med * 1.5:
            odd.append((e["a"], e["c"], med))
    for a, c, med in sorted(odd, reverse=True)[:3]:
        lines.append(f"Perlu dicek: {c} {rp(a)} jauh di atas biasanya (median {rp(med)}).")

    # 5) Pola 50/30/20
    needs = sum(e["a"] for e in es if e["t"] == "e" and e["d"][:7] == mk and any(k in e["c"].lower() for k in NEEDS))
    wants = spent - needs
    budget = []
    if income > 0:
        saving = max(net, 0)
        budget = [{"name": "Kebutuhan", "pct": needs / income * 100, "target": 50},
                  {"name": "Keinginan", "pct": wants / income * 100, "target": 30},
                  {"name": "Tabungan", "pct": saving / income * 100, "target": 20}]
        if wants / income > 0.3:
            lines.append(f"Keinginan {wants / income * 100:.0f}% dari pemasukan (acuan 30%); "
                         f"memangkas ke 30% menambah tabungan ≈ {rp(wants - income * 0.3)}.")

    # 6) Hari paling boros
    tot = [0.0] * 7
    cnt = [0] * 7
    for d in range(1, dim + 1):
        cnt[date(y, m, d).weekday()] += 1
    for e in es:
        if e["t"] == "e" and e["d"][:7] == mk:
            tot[date.fromisoformat(e["d"]).weekday()] += e["a"]
    weekday = [{"name": HARI[i], "value": tot[i] / cnt[i]} for i in range(7)]
    top = max(weekday, key=lambda w: w["value"])
    if top["value"] > 0:
        lines.append(f"Hari paling boros: {top['name']} (rata-rata {rp(top['value'])}).")

    # 7) Proyeksi 12 bulan
    avg_net = st.mean([by[x]["i"] - by[x]["e"] for x in hist[:3]]) if hist else net
    lines.append(f"Jika pola ini bertahan (selisih rata-rata {rp(avg_net)}/bulan), saldo 12 bulan lagi ≈ {rp(balance + 12 * avg_net)}.")

    # Skor kesehatan 0–100
    rate = net / income if income else 0
    p_rate = clamp(rate / 0.2) * 40
    cv = (st.pstdev(hist_exp) / st.mean(hist_exp)) if len(hist_exp) >= 3 and st.mean(hist_exp) else None
    p_stab = 10 if cv is None else (1 - clamp(cv / 0.5)) * 20
    p_run = clamp((runway or 0) / 6) * 20
    p_trend = 10 if slope_pct is None else (1 - clamp(slope_pct / 0.2)) * 20
    score = round(p_rate + p_stab + p_run + p_trend)
    return json.dumps({"score": score, "lines": lines, "budget": budget, "weekday": weekday, "forecast": forecast})
