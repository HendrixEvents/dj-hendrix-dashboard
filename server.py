#!/usr/bin/env python3
"""DJ Hendrix Dashboard – lokaler Server.

Startet einen kleinen Webserver nur auf diesem Rechner (127.0.0.1).
Alle Daten liegen im Ordner ./data und verlassen den Mac nicht.
Benötigt nur Python 3 (keine Zusatzpakete).
"""
import datetime as dt
import json
import os
import shutil
import sys
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from integrations import ApiError, AppleMail, Hotmail, MailHub, MeinBuero, Secrets
from ollama_setup import OllamaSetup
from worker import Worker
from formparser import parse_form
from updater import Updater, UpdateError
import places

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
# Daten liegen außerhalb des App-Ordners, damit ein Update (neue ZIP) nichts löscht.
DATA = Path(os.environ.get("DJ_DATA_DIR",
            Path.home() / "Library" / "Application Support" / "DJ-Hendrix-Dashboard"))
OLD_DATA = ROOT / "data"  # Speicherort von Version 1
DB_FILE = DATA / "db.json"
BACKUPS = DATA / "backups"
PORT = int(os.environ.get("DJ_PORT", "8787"))
OLLAMA = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")

LOCK = threading.Lock()
SECRETS = Secrets(DATA)
UPDATER = Updater(ROOT, SECRETS)
MB = MeinBuero(SECRETS)
MS = Hotmail(SECRETS)
AI = OllamaSetup(OLLAMA)
MAIL = MailHub(SECRETS, MS, AppleMail(), lambda: load_db().get("settings", {}))


def load_db():
    if DB_FILE.exists():
        return json.loads(DB_FILE.read_text("utf-8"))
    return {}


def db_update(fn):
    """Änderung durch den Hintergrund-Abruf: laden, ändern, Revision erhöhen, speichern."""
    with LOCK:
        db = load_db()
        fn(db)
        db["rev"] = int(db.get("rev") or 0) + 1
        save_db(db)
        return db


def merge_incoming(incoming, current):
    """Die App schickt die ganze Datenbank. Hat der Hintergrund inzwischen etwas
    hinzugefügt (höhere Revision), bleibt das erhalten."""
    if int(current.get("rev") or 0) > int(incoming.get("rev") or 0):
        ids = {e.get("id") for e in incoming.get("events", [])}
        known = set((incoming.get("mail") or {}).get("imported", {}).values())
        for e in current.get("events", []):
            # nur vom Hintergrund neu angelegte Anfragen übernehmen (nicht in der App gelöschte)
            if e.get("id") not in ids and e.get("id") not in known and e.get("neu"):
                incoming.setdefault("events", []).append(e)
        cm, im = current.get("mail") or {}, incoming.setdefault("mail", {})
        for key in ("imported", "ignored", "klass"):
            im[key] = {**cm.get(key, {}), **im.get(key, {})}
        for key in ("autoSince", "lastAuto"):
            if cm.get(key):
                im[key] = cm[key]
        if current.get("reminderDate"):
            incoming["reminderDate"] = current["reminderDate"]
    incoming["rev"] = int(current.get("rev") or 0) + 1
    return incoming


def save_db(data):
    DATA.mkdir(parents=True, exist_ok=True)
    BACKUPS.mkdir(parents=True, exist_ok=True)
    tmp = DB_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), "utf-8")
    os.replace(tmp, DB_FILE)
    # eine Sicherung pro Tag, die letzten 60 bleiben erhalten
    day = BACKUPS / f"db-{dt.date.today().isoformat()}.json"
    shutil.copyfile(DB_FILE, day)
    old = sorted(BACKUPS.glob("db-*.json"))[:-60]
    for f in old:
        f.unlink()


def ics_escape(s):
    return (str(s or "").replace("\\", "\\\\").replace(";", "\\;")
            .replace(",", "\\,").replace("\n", "\\n"))


def build_ics(db):
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//DJ Hendrix//Dashboard//DE",
             "CALSCALE:GREGORIAN", "X-WR-CALNAME:DJ Hendrix Events",
             "REFRESH-INTERVAL;VALUE=DURATION:PT15M", "X-PUBLISHED-TTL:PT15M"]
    stamp = dt.datetime.utcnow().strftime("%Y%m%dT%H%M%SZ")
    for ev in db.get("events", []):
        if not ev.get("datum") or ev.get("status") == "Abgesagt":
            continue
        d = ev["datum"].replace("-", "")
        k = ev.get("kunde", {})
        name = " ".join(x for x in [k.get("vorname"), k.get("nachname")] if x)
        title = f"{ev.get('typ', 'Event')}: {name}".strip()
        fest = ev.get("status") in ("Gebucht", "Erledigt")
        if not fest:  # vorläufig, bis du den Status auf „Gebucht“ setzt
            title = f"❓ {title} ({ev.get('status')})"
        lines += ["BEGIN:VEVENT", f"UID:{ev['id']}@dj-hendrix", f"DTSTAMP:{stamp}",
                  "STATUS:CONFIRMED" if fest else "STATUS:TENTATIVE"]
        beg, end = ev.get("beginn"), ev.get("ende")
        if beg:
            lines.append(f"DTSTART:{d}T{beg.replace(':', '')}00")
            if end:
                end_day = d
                if end <= beg:  # Ende nach Mitternacht
                    nd = dt.date.fromisoformat(ev["datum"]) + dt.timedelta(days=1)
                    end_day = nd.strftime("%Y%m%d")
                lines.append(f"DTEND:{end_day}T{end.replace(':', '')}00")
        else:
            nd = (dt.date.fromisoformat(ev["datum"]) + dt.timedelta(days=1)).strftime("%Y%m%d")
            lines += [f"DTSTART;VALUE=DATE:{d}", f"DTEND;VALUE=DATE:{nd}"]
        loc = ", ".join(x for x in [ev.get("location"), ev.get("locationAdresse")] if x)
        notes = [f"Personen: {ev.get('personen') or '-'}", f"Telefon: {k.get('telefon') or '-'}"]
        if ev.get("paket"):
            notes.append(f"Paket: {ev['paket'].capitalize()}")
        if ev.get("besonderheiten"):
            notes.append(f"Besonderheiten: {ev['besonderheiten']}")
        if ev.get("notizen"):
            notes.append(f"Notizen: {ev['notizen']}")
        lines += [f"SUMMARY:{ics_escape(title)}", f"LOCATION:{ics_escape(loc)}",
                  f"DESCRIPTION:{ics_escape(chr(10).join(notes))}", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"


WORKER = Worker(lambda: (LOCK.acquire(), load_db(), LOCK.release())[1], db_update, SECRETS, MAIL, OLLAMA)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(STATIC), **kw)

    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".webmanifest": "application/manifest+json", ".js": "text/javascript"}

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        # Programmdateien nie aus dem Browser-Zwischenspeicher nehmen, damit nach einem Update sofort
        # die neue Version angezeigt wird.
        if not any(b"Cache-Control" in h for h in getattr(self, "_headers_buffer", [])):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _send(self, code, body, ctype="application/json; charset=utf-8"):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False)
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(n) or b"{}")

    def _api(self, fn):
        try:
            return self._send(200, fn())
        except ApiError as e:
            return self._send(502, {"error": str(e)})
        except Exception as e:  # unerwartete Antwort
            return self._send(500, {"error": f"Unerwarteter Fehler: {e}"})

    def _host_ok(self):
        host = (self.headers.get("Host") or "").split(":")[0]
        if host not in ("127.0.0.1", "localhost"):
            self._send(403, {"error": "forbidden"})
            return False
        return True

    def _local_only(self):
        # Schutz: andere Webseiten im Browser dürfen nicht an die Daten.
        if not self._host_ok():
            return False
        origin = self.headers.get("Origin")
        if origin and not origin.startswith((f"http://127.0.0.1:{PORT}", f"http://localhost:{PORT}")):
            self._send(403, {"error": "forbidden"})
            return False
        return True

    def do_GET(self):
        if not self._host_ok():
            return
        path = self.path.split("?")[0]
        if path == "/api/db":
            with LOCK:
                return self._send(200, load_db())
        if path in ("/calendar.ics", "/kalender.ics"):
            with LOCK:
                return self._send(200, build_ics(load_db()), "text/calendar; charset=utf-8")
        if path == "/meinbuero/callback":
            q = urllib.parse.parse_qs(self.path.partition("?")[2])
            iid = (q.get("iid") or [""])[0]
            if iid:
                SECRETS.update(mb_ownership=iid)
                MB.token = None
            msg = "Verbindung zu MeinBüro gespeichert. Du kannst dieses Fenster schließen." if iid else "Keine Ownership-ID erhalten."
            return self._send(200, f"<!DOCTYPE html><meta charset=utf-8><body style='font-family:-apple-system;padding:40px'><h2>{msg}</h2><a href='/#/einstellungen'>Zurück zum Dashboard</a>", "text/html; charset=utf-8")
        if path == "/api/ollama/setup":
            return self._send(200, AI.state)
        if path == "/api/location":
            q = (urllib.parse.parse_qs(self.path.partition("?")[2]).get("q") or [""])[0]
            try:
                return self._send(200, {"results": places.search(q)})
            except Exception as e:  # offline o. Ä.: einfach keine Vorschläge
                return self._send(200, {"results": [], "error": str(e)})
        if path == "/api/rev":
            with LOCK:
                return self._send(200, {"rev": int(load_db().get("rev") or 0)})
        if path == "/api/worker/status":
            return self._send(200, {**WORKER.status, "connected": MAIL.connected()})
        if path == "/api/mb/status":
            s = SECRETS.load()
            out = {"configured": MB.configured(), "hasKey": bool(s.get("mb_key")), "hasOwnership": bool(s.get("mb_ownership"))}
            if MB.configured() and "test" in self.path:
                try:
                    out.update(MB.test())
                except ApiError as e:
                    out.update({"ok": False, "error": str(e)})
            return self._send(200, out)
        if path == "/api/mb/invoices":
            return self._api(lambda: {"invoices": MB.invoices()})
        if path.startswith("/api/mb/invoice-pdf/"):
            try:
                pdf = MB.invoice_pdf(path.rsplit("/", 1)[1])
                return self._send(200, pdf, "application/pdf")
            except ApiError as e:
                return self._send(502, {"error": str(e)})
        if path == "/api/ms/status":
            return self._send(200, MS.status())
        if path == "/api/mail/status":
            st = MS.status()
            return self._send(200, {"source": MAIL.source(), "connected": MAIL.connected(),
                                    "account": st.get("account") if MAIL.source() == "microsoft" else "Apple Mail"})
        if path in ("/api/ms/messages", "/api/mail/messages"):
            q = urllib.parse.parse_qs(self.path.partition("?")[2])
            since = (q.get("since") or [(dt.date.today() - dt.timedelta(days=90)).isoformat()])[0]
            return self._api(lambda: {"messages": MAIL.messages(since)})
        if path == "/api/ollama/models":
            try:
                with urllib.request.urlopen(f"{OLLAMA}/api/tags", timeout=5) as r:
                    tags = json.loads(r.read())
                return self._send(200, {"models": [m["name"] for m in tags.get("models", [])]})
            except Exception as e:  # Ollama läuft nicht
                return self._send(200, {"models": [], "error": str(e)})
        return super().do_GET()

    def do_PUT(self):
        if not self._local_only():
            return
        if self.path == "/api/db":
            data = self._body()
            with LOCK:
                data = merge_incoming(data, load_db())
                save_db(data)
            return self._send(200, {"ok": True, "rev": data["rev"]})
        self._send(404, {"error": "not found"})

    def do_POST(self):
        if not self._local_only():
            return
        if self.path == "/api/ollama/setup":
            return self._send(200, AI.ensure())
        if self.path == "/api/worker/run":
            if not WORKER.status["running"]:
                threading.Thread(target=WORKER.run_once, args=(True,), daemon=True).start()
            return self._send(200, {"ok": True})
        if self.path == "/api/mb/config":
            b = self._body()
            SECRETS.update(**{k: (b.get(f) or None) for k, f in
                              [("mb_key", "apiKey"), ("mb_secret", "apiSecret"), ("mb_ownership", "ownershipId")] if f in b})
            MB.token = None
            return self._send(200, {"ok": True, "configured": MB.configured()})
        if self.path == "/api/mb/invoice":
            b = self._body()
            return self._api(lambda: MB.create_invoice(b["event"], b.get("kleinunternehmer", True)))
        if self.path == "/api/ms/config":
            b = self._body()
            SECRETS.update(ms_client_id=(b.get("clientId") or "").strip() or None)
            return self._send(200, MS.status())
        if self.path == "/api/mail/test":
            return self._api(MAIL.test)
        if self.path == "/api/update/check":
            return self._api(UPDATER.check)
        if self.path == "/api/update/install":
            return self._api(UPDATER.install)
        if self.path == "/api/update/token":
            SECRETS.update(gh_token=(self._body().get("token") or "").strip() or None)
            return self._send(200, {"ok": True})
        if self.path == "/api/parse-form":
            b = self._body()
            return self._send(200, {"result": parse_form(b.get("text", ""), b.get("replyTo", ""))})
        if self.path == "/api/ms/login":
            return self._api(MS.start_login)
        if self.path == "/api/ms/logout":
            MS.logout()
            return self._send(200, MS.status())
        if self.path == "/api/ollama/generate":
            req = self._body()
            payload = json.dumps({"model": req.get("model"), "prompt": req.get("prompt"),
                                  "stream": False, **({"format": "json"} if req.get("json") else {}),
                                  "options": {"temperature": 0.2}}).encode()
            try:
                r = urllib.request.Request(f"{OLLAMA}/api/generate", data=payload,
                                           headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(r, timeout=300) as resp:
                    out = json.loads(resp.read())
                return self._send(200, {"text": out.get("response", "")})
            except Exception as e:
                return self._send(502, {"error": f"Ollama nicht erreichbar: {e}"})
        self._send(404, {"error": "not found"})


def migrate_old_data():
    if (OLD_DATA / "db.json").exists() and not DB_FILE.exists() and "DJ_DATA_DIR" not in os.environ:
        DATA.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(OLD_DATA / "db.json", DB_FILE)
        print(f"Daten aus {OLD_DATA} übernommen.")


def main():
    DATA.mkdir(parents=True, exist_ok=True)
    migrate_old_data()
    srv = None
    for _ in range(20 if os.environ.pop("DJ_RESTART", "") else 1):  # nach Update: kurz warten, bis der Port frei ist
        try:
            srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
            break
        except OSError:
            time.sleep(0.5)
    if srv is None:
        # Läuft schon (z. B. per Autostart): nur den Browser öffnen
        print("Das Dashboard läuft bereits, öffne den Browser …")
        if "--no-browser" not in sys.argv:
            webbrowser.open(f"http://127.0.0.1:{PORT}/")
        return
    if "--no-worker" not in sys.argv:
        WORKER.start()
    AI.ensure()  # lokale KI prüfen und bei Bedarf automatisch einrichten
    url = f"http://127.0.0.1:{PORT}/"
    print(f"DJ Hendrix Dashboard läuft: {url}")
    print(f"Kalender-Abo für Apple Kalender: {url}calendar.ics")
    print(f"Deine Daten: {DATA}")
    print("Zum Beenden dieses Fenster schließen oder Ctrl+C drücken.")
    if "--no-browser" not in sys.argv:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
