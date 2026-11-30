// Klien Supabase minimal via fetch (tanpa library pihak ketiga = permukaan serangan lebih kecil).
// Semua query lewat PostgREST (parameterized) + RLS: tidak ada SQL mentah dari browser.
import { emailFor } from "./crypto.js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let session = null; // hanya di memori; refresh halaman = harus login lagi (disengaja)

const base = (path) => SUPABASE_URL.replace(/\/$/, "") + path;

async function call(path, { method = "GET", body, headers = {}, auth = true } = {}) {
  const h = { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json", ...headers };
  if (auth && session) h.Authorization = "Bearer " + session.access_token;
  const res = await fetch(base(path), {
    method, headers: h, body: body ? JSON.stringify(body) : undefined,
    credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer",
  });
  if (res.status === 401 && auth && session?.refresh_token) {
    if (await refresh()) return call(path, { method, body, headers, auth });
  }
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* ignore */ }
  if (!res.ok) {
    const err = new Error(json?.msg || json?.error_description || json?.message || "Permintaan gagal (" + res.status + ")");
    err.status = res.status; err.code = json?.error_code || json?.code;
    throw err;
  }
  return json;
}

const setSession = (j) => { session = { access_token: j.access_token, refresh_token: j.refresh_token, user: j.user }; };

export async function signIn(username, secret, code) {
  const email = await emailFor(username);
  setSession(await call("/auth/v1/token?grant_type=password", { method: "POST", auth: false, body: { email, password: secret } }));
  // Faktor kedua (TOTP) wajib: tanpa aal2, RLS menolak semua akses data.
  const f = (session.user?.factors || []).find((x) => x.factor_type === "totp" && x.status === "verified");
  if (!f || !UUID.test(f.id)) throw new Error("2FA belum aktif. Jalankan tools/setup_user.py.");
  const ch = await call("/auth/v1/factors/" + f.id + "/challenge", { method: "POST", body: {} });
  setSession(await call("/auth/v1/factors/" + f.id + "/verify", { method: "POST", body: { challenge_id: ch.id, code } }));
  return session.user.id;
}
async function refresh() {
  try {
    const j = await call("/auth/v1/token?grant_type=refresh_token", { method: "POST", auth: false, body: { refresh_token: session.refresh_token } });
    setSession(j); return true;
  } catch { session = null; return false; }
}
export async function signOut() {
  try { if (session) await call("/auth/v1/logout", { method: "POST" }); } catch { /* ignore */ }
  session = null;
}

export async function listEntries() {
  const rows = []; const page = 1000;
  for (let from = 0; ; from += page) {
    const part = await call("/rest/v1/entries?select=id,data&order=created_at.asc", {
      headers: { Range: from + "-" + (from + page - 1), "Range-Unit": "items" },
    });
    rows.push(...part);
    if (part.length < page) break;
  }
  return rows;
}
export async function addEntry(data) {
  const r = await call("/rest/v1/entries", { method: "POST", body: { data }, headers: { Prefer: "return=representation" } });
  return r[0];
}
export async function updateEntry(id, data) {
  if (!UUID.test(id)) throw new Error("id tidak valid");
  await call("/rest/v1/entries?id=eq." + id, { method: "PATCH", body: { data } });
}
export async function deleteEntry(id) {
  if (!UUID.test(id)) throw new Error("id tidak valid");
  await call("/rest/v1/entries?id=eq." + id, { method: "DELETE" });
}
