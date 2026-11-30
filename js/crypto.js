// Enkripsi end-to-end: server (Supabase) hanya melihat ciphertext.
const enc = new TextEncoder();
const dec = new TextDecoder();
const ITER = 600000;

const toHex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, "0")).join("");
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// Satu kali PBKDF2-SHA512 (600k iterasi) -> 64 byte. Separuh pertama = "password" login
// ke server (server tidak pernah melihat password asli), separuh kedua = kunci AES-GCM
// yang tidak pernah meninggalkan browser dan tidak bisa diekspor (extractable:false).
export async function deriveSecrets(username, password) {
  const salt = await crypto.subtle.digest("SHA-256", enc.encode("finvault:v1:" + username.toLowerCase()));
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-512", salt, iterations: ITER }, base, 512)
  );
  const authSecret = toHex(bits.slice(0, 32));
  const key = await crypto.subtle.importKey("raw", bits.slice(32), "AES-GCM", false, ["encrypt", "decrypt"]);
  bits.fill(0);
  return { authSecret, key };
}

// AAD = user id, sehingga baris tidak bisa dipindah/ditukar antar akun.
export async function encryptJSON(key, userId, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(userId) }, key, enc.encode(JSON.stringify(obj)))
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv); out.set(ct, iv.length);
  return "v1." + b64(out);
}

export async function decryptJSON(key, userId, str) {
  if (typeof str !== "string" || !str.startsWith("v1.")) throw new Error("format tidak dikenal");
  const raw = unb64(str.slice(3));
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: raw.slice(0, 12), additionalData: enc.encode(userId) }, key, raw.slice(12)
  );
  return JSON.parse(dec.decode(pt));
}

export async function emailFor(username) {
  const h = await crypto.subtle.digest("SHA-256", enc.encode("finvault:email:" + username.toLowerCase()));
  return "u" + toHex(new Uint8Array(h)).slice(0, 32) + "@vault.example.com";
}

export function passwordScore(pw) {
  let s = 0;
  if (pw.length >= 12) s++;
  if (pw.length >= 16) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(s, 4);
}
