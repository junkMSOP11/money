#!/usr/bin/env python3
"""Buat akun tunggal + aktifkan 2FA (TOTP). Jalankan SEKALI di komputermu, bukan di server.
Butuh: Python 3.9+. Service-role key hanya diketik di sini (jangan di-commit / jangan masuk repo)."""
import getpass, hashlib, json, re, sys, urllib.request, urllib.error
from pathlib import Path

cfg = (Path(__file__).parent.parent / "js" / "config.js").read_text()
URL = re.search(r'SUPABASE_URL\s*=\s*"([^"]+)"', cfg).group(1).rstrip("/")
ANON = re.search(r'SUPABASE_ANON_KEY\s*=\s*"([^"]+)"', cfg).group(1)


def req(path, body, key, bearer=None):
    r = urllib.request.Request(URL + path, json.dumps(body).encode(), method="POST",
                               headers={"apikey": key, "Authorization": "Bearer " + (bearer or key), "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r) as f:
            return f.status, json.loads(f.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


username = (input("Username [junk!%()]: ") or "junk!%()").lower()
password = getpass.getpass("Password: ")
service = getpass.getpass("Supabase service_role key (tidak ditampilkan): ")

# Harus identik dengan js/crypto.js
salt = hashlib.sha256(("finvault:v1:" + username).encode()).digest()
auth_secret = hashlib.pbkdf2_hmac("sha512", password.encode(), salt, 600000, 64)[:32].hex()
email = "u" + hashlib.sha256(("finvault:email:" + username).encode()).hexdigest()[:32] + "@vault.example.com"

st, j = req("/auth/v1/admin/users", {"email": email, "password": auth_secret, "email_confirm": True}, service)
if st not in (200, 201) and "already" not in json.dumps(j).lower():
    sys.exit(f"Gagal membuat user ({st}): {j}")
print("Akun siap.")

st, j = req("/auth/v1/token?grant_type=password", {"email": email, "password": auth_secret}, ANON)
if st != 200:
    sys.exit(f"Gagal login ({st}): {j}")
tok = j["access_token"]

st, f = req("/auth/v1/factors", {"factor_type": "totp", "friendly_name": "vault-" + hashlib.sha1(tok.encode()).hexdigest()[:6], "issuer": "Vault"}, ANON, tok)
if st not in (200, 201):
    sys.exit(f"Gagal membuat 2FA ({st}): {f}")
print("\nTambahkan ke aplikasi authenticator (Google Authenticator / Authy / 1Password):")
print("  Secret :", f["totp"]["secret"])
print("  URI    :", f["totp"]["uri"])
try:
    import qrcode  # opsional: pip install qrcode
    q = qrcode.QRCode(); q.add_data(f["totp"]["uri"]); q.print_ascii(invert=True)
except ImportError:
    pass
code = input("\nMasukkan kode 6 digit dari authenticator: ").strip()
st, c = req(f"/auth/v1/factors/{f['id']}/challenge", {}, ANON, tok)
st, v = req(f"/auth/v1/factors/{f['id']}/verify", {"challenge_id": c.get("id"), "code": code}, ANON, tok)
print("2FA AKTIF ✔. Sekarang matikan 'Allow new users to sign up' di Supabase." if st == 200 else f"Kode salah ({st}): {v}")
