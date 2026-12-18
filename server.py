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
import urllib.request
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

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


def load_db():
    if DB_FILE.exists():
        return json.loads(DB_FILE.read_text("utf-8"))
    return {}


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
        if ev.get("status") not in ("Gebucht", "Erledigt"):
            title = f"[{ev.get('status')}] {title}"
        lines += ["BEGIN:VEVENT", f"UID:{ev['id']}@dj-hendrix", f"DTSTAMP:{stamp}"]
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
        if ev.get("besonderheiten"):
            notes.append(f"Besonderheiten: {ev['besonderheiten']}")
        if ev.get("notizen"):
            notes.append(f"Notizen: {ev['notizen']}")
        lines += [f"SUMMARY:{ics_escape(title)}", f"LOCATION:{ics_escape(loc)}",
                  f"DESCRIPTION:{ics_escape(chr(10).join(notes))}", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    return "\r\n".join(lines) + "\r\n"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(STATIC), **kw)

    def log_message(self, fmt, *args):
        pass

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

    def _local_only(self):
        # Schutz: andere Webseiten im Browser dürfen nicht an die Daten.
        origin = self.headers.get("Origin")
        if origin and not origin.startswith((f"http://127.0.0.1:{PORT}", f"http://localhost:{PORT}")):
            self._send(403, {"error": "forbidden"})
            return False
        return True

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/api/db":
            with LOCK:
                return self._send(200, load_db())
        if path in ("/calendar.ics", "/kalender.ics"):
            with LOCK:
                return self._send(200, build_ics(load_db()), "text/calendar; charset=utf-8")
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
                save_db(data)
            return self._send(200, {"ok": True})
        self._send(404, {"error": "not found"})

    def do_POST(self):
        if not self._local_only():
            return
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
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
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
