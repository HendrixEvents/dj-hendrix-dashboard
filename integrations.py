"""Anbindungen an WISO MeinBüro (REST-API) und Microsoft/Hotmail (Graph).

Zugangsdaten liegen nur lokal in secrets.json im Datenordner (nur für dich lesbar).
"""
import base64
import html
import json
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import sslfix
from pathlib import Path

MB_BASE = os.environ.get("MB_BASE", "https://api.meinbuero.de/openapi")
MS_AUTH = os.environ.get("MS_AUTH", "https://login.microsoftonline.com/consumers/oauth2/v2.0")
MS_GRAPH = os.environ.get("MS_GRAPH", "https://graph.microsoft.com/v1.0")
MS_SCOPE = "offline_access User.Read Mail.Read"


class ApiError(Exception):
    pass


class Secrets:
    def __init__(self, data_dir: Path):
        self.file = data_dir / "secrets.json"
        self.lock = threading.Lock()

    def load(self):
        if self.file.exists():
            return json.loads(self.file.read_text("utf-8"))
        return {}

    def update(self, **kw):
        with self.lock:
            s = self.load()
            for k, v in kw.items():
                if v is None:
                    s.pop(k, None)
                else:
                    s[k] = v
            self.file.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.file.with_suffix(".tmp")
            tmp.write_text(json.dumps(s, indent=1), "utf-8")
            os.chmod(tmp, 0o600)
            os.replace(tmp, self.file)
            return s


def http(method, url, body=None, headers=None, form=False, raw=False, timeout=30):
    headers = dict(headers or {})
    data = None
    if body is not None:
        if form:
            data = urllib.parse.urlencode(body).encode()
            headers["Content-Type"] = "application/x-www-form-urlencoded"
        else:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
    headers.setdefault("Accept", "application/json")
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=sslfix.context()) as r:
            content = r.read()
            if raw:
                return content
            return json.loads(content) if content else {}
    except urllib.error.HTTPError as e:
        text = e.read().decode("utf-8", "replace")
        try:
            j = json.loads(text)
        except ValueError:
            j = {"message": text[:300]}
        err = ApiError(j.get("message") or j.get("error_description") or j.get("error") or f"HTTP {e.code}")
        err.status = e.code
        err.payload = j
        raise err
    except urllib.error.URLError as e:
        raise ApiError(f"Keine Verbindung: {e.reason}")


# ---------------------------------------------------------------- MeinBüro
class MeinBuero:
    def __init__(self, secrets: Secrets):
        self.secrets = secrets
        self.token = None

    def configured(self):
        s = self.secrets.load()
        return bool(s.get("mb_key") and s.get("mb_secret") and s.get("mb_ownership"))

    def _token(self, force=False):
        if self.token and not force:
            return self.token
        s = self.secrets.load()
        if not self.configured():
            raise ApiError("MeinBüro ist noch nicht eingerichtet (Einstellungen → WISO MeinBüro).")
        basic = base64.b64encode(f"{s['mb_key']}:{s['mb_secret']}".encode()).decode()
        r = http("POST", f"{MB_BASE}/auth/token", {"ownershipId": s["mb_ownership"]},
                 {"Authorization": f"Basic {basic}"})
        self.token = r.get("token") or r.get("data", {}).get("token")
        if not self.token:
            raise ApiError("MeinBüro hat kein Token geliefert. Bitte API-Key, Secret und Ownership-ID prüfen.")
        return self.token

    def call(self, method, path, body=None, raw=False):
        for attempt in (0, 1):
            try:
                return http(method, MB_BASE + path, body,
                            {"Authorization": f"Bearer {self._token(force=attempt == 1)}"}, raw=raw)
            except ApiError as e:
                if getattr(e, "status", 0) == 401 and attempt == 0:
                    continue
                raise

    def test(self):
        u = self.call("GET", "/user")
        d = u.get("data", u)
        if isinstance(d, list):
            d = d[0] if d else {}
        return {"ok": True, "user": d.get("email") or d.get("name") or "verbunden"}

    def find_or_create_customer(self, k):
        name = " ".join(x for x in [k.get("vorname"), k.get("nachname")] if x).strip() or "Unbekannt"
        for term in [k.get("email"), name]:
            if not term:
                continue
            q = urllib.parse.urlencode({"search": term, "limit": 10})
            res = self.call("GET", f"/customer?{q}").get("data", [])
            for c in res:
                if (k.get("email") and (c.get("email") or "").lower() == k["email"].lower()) or c.get("name") == name:
                    return int(c["id"]), False
        addr = {"kind": "person", "firstName": k.get("vorname", ""), "lastName": k.get("nachname") or name,
                "street": k.get("strasse", ""), "zipCode": k.get("plz", ""), "city": k.get("ort", ""), "countryIso": "DE"}
        body = {"kind": "person", "name": name, "firstName": k.get("vorname", ""), "lastName": k.get("nachname", ""),
                "email": k.get("email", ""), "mobile": k.get("telefon", ""), "discount": 0,
                "customerDefaultAddress": {"billingAddress": addr}}
        r = self.call("POST", "/customer/", body)
        cid = (r.get("data") or {}).get("id") or r.get("id")
        if cid is None:
            raise ApiError("Kunde konnte in MeinBüro nicht angelegt werden.")
        return int(cid), True

    def create_invoice(self, ev, kleinunternehmer=True):
        cid, neu = self.find_or_create_customer(ev.get("kunde", {}))
        vat = 0 if kleinunternehmer else 19
        positions = []
        for p in ev.get("positionen", []):
            if p.get("preis") in (None, ""):
                raise ApiError(f"Position „{p.get('text')}“ hat noch keinen Preis.")
            gross = float(p["preis"])
            net = round(gross / (1 + vat / 100), 2)
            positions.append({"title": p.get("text", ""), "amount": float(p.get("menge") or 1), "unit": "Pauschal",
                              "priceGross": gross, "priceNet": net, "vatPercent": vat})
        if not positions:
            raise ApiError("Das Angebot hat noch keine Positionen.")
        notes = f"{ev.get('typ', 'Veranstaltung')} am {ev.get('datumText', '')}" + (f", {ev['location']}" if ev.get("location") else "")
        if ev.get("anzahlungBezahlt"):
            notes += f". Bereits erhaltene Anzahlung: {ev.get('anzahlungText', '')}."
        body = {"customerId": cid, "positions": positions, "priceKind": "gross", "notes": notes}
        if ev.get("datum"):
            body["deliveryDate"] = ev["datum"]
        r = self.call("POST", "/invoice/", body)
        inv = (r.get("data") or {}).get("invoice") or r.get("data") or {}
        number = inv.get("number", "")
        inv_id = inv.get("id")
        if inv_id is None and number:
            found = self.call("GET", "/invoice?" + urllib.parse.urlencode({"search": number, "limit": 5})).get("data", [])
            inv_id = next((i.get("id") for i in found if i.get("number") == number), None)
        return {"number": number, "id": inv_id, "customerId": cid, "customerNew": neu,
                "total": inv.get("totalGross"), "state": inv.get("state", "draft")}

    def invoices(self, limit=100):
        q = urllib.parse.urlencode({"limit": limit, "orderBy": "date", "desc": "true"})
        res = self.call("GET", f"/invoice?{q}").get("data", [])
        return [{"id": i.get("id"), "number": i.get("number"), "state": i.get("state"),
                 "total": i.get("totalGross"), "outstanding": i.get("outstandingAmount"),
                 "date": i.get("date"), "dueToDate": i.get("dueToDate")} for i in res]

    def invoice_pdf(self, inv_id):
        return self.call("GET", f"/invoice/document/{inv_id}?type=inline", raw=True)


# ---------------------------------------------------------------- Microsoft / Hotmail
class Hotmail:
    def __init__(self, secrets: Secrets):
        self.secrets = secrets
        self.access = None
        self.access_until = 0
        self.login_state = {"status": "idle"}

    def status(self):
        s = self.secrets.load()
        return {"clientId": bool(s.get("ms_client_id")), "connected": bool(s.get("ms_refresh")),
                "account": s.get("ms_account", ""), "login": self.login_state}

    def start_login(self):
        s = self.secrets.load()
        if not s.get("ms_client_id"):
            raise ApiError("Bitte zuerst die Anwendungs-ID (Client-ID) eintragen.")
        r = http("POST", f"{MS_AUTH}/devicecode", {"client_id": s["ms_client_id"], "scope": MS_SCOPE}, form=True)
        self.login_state = {"status": "waiting", "code": r["user_code"], "url": r["verification_uri"],
                            "message": r.get("message", "")}
        threading.Thread(target=self._poll, args=(s["ms_client_id"], r), daemon=True).start()
        return self.login_state

    def _poll(self, client_id, dc):
        interval = int(dc.get("interval", 5))
        deadline = time.time() + int(dc.get("expires_in", 900))
        while time.time() < deadline:
            time.sleep(interval)
            try:
                t = http("POST", f"{MS_AUTH}/token", {"grant_type": "urn:ietf:params:oauth:grant-type:device_code",
                                                      "client_id": client_id, "device_code": dc["device_code"]}, form=True)
            except ApiError as e:
                code = (getattr(e, "payload", {}) or {}).get("error")
                if code == "authorization_pending":
                    continue
                if code == "slow_down":
                    interval += 5
                    continue
                self.login_state = {"status": "error", "message": str(e)}
                return
            self._store(t)
            try:
                me = self.graph("GET", "/me?$select=userPrincipalName,mail")
                self.secrets.update(ms_account=me.get("mail") or me.get("userPrincipalName") or "")
            except ApiError:
                pass
            self.login_state = {"status": "done"}
            return
        self.login_state = {"status": "error", "message": "Der Code ist abgelaufen. Bitte neu verbinden."}

    def _store(self, t):
        self.access = t["access_token"]
        self.access_until = time.time() + int(t.get("expires_in", 3600)) - 60
        if t.get("refresh_token"):
            self.secrets.update(ms_refresh=t["refresh_token"])

    def _access(self):
        if self.access and time.time() < self.access_until:
            return self.access
        s = self.secrets.load()
        if not s.get("ms_refresh"):
            raise ApiError("Hotmail ist noch nicht verbunden.")
        try:
            t = http("POST", f"{MS_AUTH}/token", {"grant_type": "refresh_token", "client_id": s["ms_client_id"],
                                                  "refresh_token": s["ms_refresh"], "scope": MS_SCOPE}, form=True)
        except ApiError as e:
            raise ApiError(f"Anmeldung bei Microsoft abgelaufen, bitte neu verbinden ({e}).")
        self._store(t)
        return self.access

    def graph(self, method, path, body=None):
        url = path if path.startswith("http") else MS_GRAPH + path
        return http(method, url, body, {"Authorization": f"Bearer {self._access()}",
                                        "Prefer": 'outlook.body-content-type="text"'})

    def logout(self):
        self.access = None
        self.secrets.update(ms_refresh=None, ms_account=None)

    def messages(self, since, max_count=500):
        flt = urllib.parse.quote(f"receivedDateTime ge {since}T00:00:00Z")
        url = (f"/me/mailFolders/inbox/messages?$filter={flt}&$orderby=receivedDateTime%20desc&$top=50"
               "&$select=id,subject,from,replyTo,receivedDateTime,body,bodyPreview,isRead")
        out = []
        while url and len(out) < max_count:
            r = self.graph("GET", url)
            for m in r.get("value", []):
                frm = (m.get("from") or {}).get("emailAddress", {})
                text = (m.get("body") or {}).get("content") or m.get("bodyPreview") or ""
                if (m.get("body") or {}).get("contentType") == "html":
                    text = re.sub(r"(?i)<br\s*/?>|</(p|div|tr|li|h\d)>", "\n", text)
                    text = re.sub(r"(?i)</t[dh]>", "\t", text)
                    text = html.unescape(re.sub(r"<[^>]+>", " ", text))
                    text = re.sub(r"[ \xa0]{2,}", " ", text)
                text = re.sub(r"\n{3,}", "\n\n", text).strip()
                out.append({"id": m["id"], "subject": m.get("subject") or "(ohne Betreff)",
                            "from": frm.get("address", ""), "fromName": frm.get("name", ""),
                            "replyTo": ((m.get("replyTo") or [{}])[0].get("emailAddress") or {}).get("address", ""),
                            "received": m.get("receivedDateTime", ""), "preview": m.get("bodyPreview", "")[:200],
                            "text": text[:8000], "isRead": m.get("isRead", False)})
            url = r.get("@odata.nextLink")
        return out


# ---------------------------------------------------------------- Apple Mail (ohne Registrierung)
APPLESCRIPT = r'''
on run argv
	set dayCount to (item 1 of argv) as integer
	set maxCount to (item 2 of argv) as integer
	set cutoff to (current date) - (dayCount * days)
	set RS to character id 30
	set US to character id 31
	set out to ""
	set n to 0
	tell application "Mail"
		set msgs to (messages of inbox whose date received > cutoff)
		repeat with m in msgs
			if n ≥ maxCount then exit repeat
			try
				set c to content of m
				if (length of c) > 6000 then set c to text 1 thru 6000 of c
				set secs to ((date received of m) - cutoff) as integer
				set rt to ""
				try
					set rt to (reply to of m) as string
				end try
				set out to out & (message id of m) & US & (subject of m) & US & (sender of m) & US & secs & US & rt & US & c & RS
				set n to n + 1
			end try
		end repeat
	end tell
	return out
end run
'''


def parse_sender(s):
    m = re.match(r'\s*"?([^"<]*?)"?\s*<([^>]+)>', s or "")
    if m:
        return m.group(1).strip(), m.group(2).strip()
    return "", (s or "").strip()


def parse_apple_output(out, cutoff_ts):
    msgs = []
    for rec in out.split("\x1e"):
        parts = rec.split("\x1f")
        if len(parts) < 6:
            continue
        mid, subject, sender, secs, rt, text = parts[0], parts[1], parts[2], parts[3], parts[4], "\x1f".join(parts[5:])
        name, addr = parse_sender(sender)
        reply_to = parse_sender(rt)[1] if rt.strip() else ""
        try:
            ts = cutoff_ts + int(float(secs.replace(",", ".")))
        except ValueError:
            ts = time.time()
        received = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(ts))
        text = re.sub(r"\n{3,}", "\n\n", text.replace("\r", "\n")).strip()
        msgs.append({"id": "apple:" + mid.strip(), "subject": subject.strip() or "(ohne Betreff)", "from": addr,
                     "fromName": name, "replyTo": reply_to if reply_to != addr else "", "received": received, "preview": text[:200],
                     "text": text[:8000], "isRead": True})
    msgs.sort(key=lambda m: m["received"], reverse=True)
    return msgs


class AppleMail:
    """Liest den Posteingang von Apple Mail auf diesem Mac (alle dort eingerichteten Konten)."""

    def messages(self, since, max_count=500):
        import datetime as _dt
        import subprocess
        import sys
        if sys.platform != "darwin":
            raise ApiError("Apple Mail gibt es nur auf dem Mac.")
        days = max(1, (_dt.date.today() - _dt.date.fromisoformat(since)).days + 1)
        cutoff_ts = time.time() - days * 86400
        import tempfile
        with tempfile.NamedTemporaryFile("w", suffix=".applescript", delete=False, encoding="utf-8") as f:
            f.write(APPLESCRIPT)
        try:
            r = subprocess.run(["osascript", f.name, str(days), str(max_count)],
                               capture_output=True, text=True, timeout=600)
        finally:
            os.unlink(f.name)
        if r.returncode != 0:
            err = r.stderr.strip()
            if "-1743" in err or "not authorized" in err.lower() or "nicht berechtigt" in err.lower():
                raise ApiError("Das Dashboard darf Apple Mail noch nicht lesen. Systemeinstellungen → Datenschutz & Sicherheit → "
                               "Automation: beim Eintrag „python3“ bzw. „Terminal“ den Schalter „Mail“ einschalten.")
            raise ApiError(f"Apple Mail konnte nicht gelesen werden: {err[:300]}")
        return parse_apple_output(r.stdout, cutoff_ts)


class MailHub:
    """Wählt die Mail-Quelle: Apple Mail (Standard) oder Microsoft direkt."""

    def __init__(self, secrets, hotmail, apple, get_settings):
        self.secrets, self.ms, self.apple, self.get_settings = secrets, hotmail, apple, get_settings

    def source(self):
        return self.get_settings().get("mailQuelle") or "apple"

    def connected(self):
        if self.source() == "microsoft":
            return bool(self.secrets.load().get("ms_refresh"))
        return bool(self.secrets.load().get("apple_ok"))

    def messages(self, since, max_count=500):
        if self.source() == "microsoft":
            return self.ms.messages(since, max_count)
        msgs = self.apple.messages(since, max_count)
        self.secrets.update(apple_ok=True)
        return msgs

    def test(self):
        import datetime as _dt
        msgs = self.messages((_dt.date.today() - _dt.timedelta(days=7)).isoformat(), 200)
        return {"ok": True, "count": len(msgs)}
