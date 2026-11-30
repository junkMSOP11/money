
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let session = null; 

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

// Username bebas karakter apa pun: diubah jadi hash agar valid sebagai email Supabase.
async function emailFor(u) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("finvault:user:" + u.normalize("NFKC").toLowerCase())));
  return [...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, "0")).join("") + "@vault.example.com";
}
const setSession = (j) => { session = { access_token: j.access_token, refresh_token: j.refresh_token, user: j.user }; };

export async function signUp(username, secret) {
  const j = await call("/auth/v1/signup", { method: "POST", auth: false, body: { email: await emailFor(username), password: secret } });
  if (!j?.access_token) throw new Error("Pendaftaran butuh 'Confirm email' dimatikan di Supabase (lihat README).");
  setSession(j);
  return session.user.id;
}
export async function signIn(username, secret) {
  const j = await call("/auth/v1/token?grant_type=password", { method: "POST", auth: false, body: { email: await emailFor(username), password: secret } });
  setSession(j);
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
