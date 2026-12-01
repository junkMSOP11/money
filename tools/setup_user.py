#!/usr/bin/env python3
"""Buat akun tunggal (username + password). Jalankan SEKALI di komputermu, bukan di server.
Butuh: Python 3.9+. Service-role key hanya diketik di sini (jangan di-commit / jangan masuk repo)."""
import getpass, hashlib, json, re, sys, urllib.request, urllib.error
from pathlib import Path

cfg = (Path(__file__).parent.parent / "js" / "config.js").read_text()
URL = re.search(r'SUPABASE_URL\s*=\s*"([^"]+)"', cfg).group(1).rstrip("/")
ANON = re.search(r'SUPABASE_ANON_KEY\s*=\s*"([^"]+)"', cfg).group(1)


def req(path, body, key):
    r = urllib.request.Request(URL + path, json.dumps(body).encode(), method="POST",
                               headers={"apikey": key, "Authorization": "Bearer " + key, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r) as f:
            return f.status, json.loads(f.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


username = input("Username (3-64 karakter, huruf/angka/._-): ").strip().lower()
if not re.fullmatch(r"[a-z0-9._-]{3,64}", username):
    sys.exit("Username tidak valid.")
password = getpass.getpass("Password: ")
if len(password) < 8:
    sys.exit("Password minimal 8 karakter.")
if getpass.getpass("Ulangi password: ") != password:
    sys.exit("Password tidak sama.")
service = getpass.getpass("Supabase service_role key (tidak ditampilkan): ")

# Harus identik dengan js/crypto.js
salt = hashlib.sha256(("finvault:v1:" + username).encode()).digest()
auth_secret = hashlib.pbkdf2_hmac("sha512", password.encode(), salt, 600000, 64)[:32].hex()
email = "u" + hashlib.sha256(("finvault:email:" + username).encode()).hexdigest()[:32] + "@vault.example.com"

st, j = req("/auth/v1/admin/users", {"email": email, "password": auth_secret, "email_confirm": True}, service)
if st not in (200, 201) and "already" not in json.dumps(j).lower():
    sys.exit(f"Gagal membuat user ({st}): {j}")
print("Akun siap. Sekarang matikan 'Allow new users to sign up' di Supabase.")
