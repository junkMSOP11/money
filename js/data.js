import { decryptJSON, encryptJSON } from "./crypto.js";
import * as api from "./api.js";
import { S } from "./state.js";
import { toast } from "./ui.js";

// Semua jenis data disimpan sebagai baris terenkripsi di tabel `entries`:
// t = "i"/"e" (transaksi), "g" (target), "p" (pengaturan perencana).
export async function loadAll() {
  const rows = await api.listEntries();
  const tx = [], goals = []; let plan = null, planId = null, bad = 0;
  for (const r of rows) {
    try {
      const o = await decryptJSON(S.key, S.uid, r.data);
      if (o.t === "g") goals.push({ id: r.id, ...o });
      else if (o.t === "p") { plan = o; planId = r.id; }
      else if (o.t === "i" || o.t === "e") tx.push({ id: r.id, ...o });
    } catch { bad++; }
  }
  S.entries = tx; S.goals = goals; S.plan = plan; S.planId = planId;
  if (bad) toast(bad + " data tidak bisa dibaca dan dilewati");
}

export async function saveRow(obj, id) {
  const blob = await encryptJSON(S.key, S.uid, obj);
  if (id) { await api.updateEntry(id, blob); return id; }
  return (await api.addEntry(blob)).id;
}
export const removeRow = (id) => api.deleteEntry(id);

let chain = Promise.resolve();
export function savePlan() {
  chain = chain.catch(() => {}).then(async () => {
    S.planId = await saveRow({ ...S.plan, t: "p" }, S.planId);
  });
  return chain;
}
