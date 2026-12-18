"""Holt neue Versionen des Dashboards von GitHub und installiert sie in den Programmordner.
Deine Daten (Application Support/DJ-Hendrix-Dashboard/db.json) werden dabei nicht angefasst."""
import io
import json
import os
import shutil
import sys
import threading
import time
import urllib.request
import sslfix
import zipfile
from pathlib import Path

from integrations import ApiError

REPO = os.environ.get("DJ_UPDATE_REPO", "HendrixEvents/dj-hendrix-dashboard")
API = os.environ.get("DJ_UPDATE_API", "https://api.github.com")
BRANCH = "main"
KEEP = {"data", ".git", "VERSION"}          # nie überschreiben oder löschen
EXEC_SUFFIX = (".command", ".sh")


class UpdateError(ApiError):
    pass


class Updater:
    def __init__(self, app_dir: Path, secrets):
        self.dir = Path(app_dir)
        self.secrets = secrets
        self.state = {"status": "idle", "message": ""}

    # ------------------------------------------------------------------ Hilfen
    def _get(self, url, raw=False, accept="application/vnd.github+json"):
        h = {"User-Agent": "dj-hendrix-dashboard", "Accept": accept}
        tok = (self.secrets.load().get("gh_token") or "").strip() if self.secrets else ""
        if tok:
            h["Authorization"] = f"Bearer {tok}"
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=120, context=sslfix.context()) as r:
                data = r.read()
        except urllib.error.HTTPError as e:
            if e.code in (401, 403, 404):
                raise UpdateError("GitHub lässt den Download nicht zu. Ist das Repository privat? Dann unter "
                                  "Einstellungen → Updates einen Lese-Schlüssel eintragen.") from e
            raise UpdateError(f"GitHub antwortet mit Fehler {e.code}") from e
        except OSError as e:
            raise UpdateError(f"Keine Verbindung zu GitHub: {e}") from e
        return data if raw else json.loads(data)

    def local_version(self):
        f = self.dir / "VERSION"
        if f.exists():
            return f.read_text().strip()
        head = self.dir / ".git" / "HEAD"  # Entwicklungs-Checkout
        try:
            ref = head.read_text().strip()
            if ref.startswith("ref: "):
                return (self.dir / ".git" / ref[5:]).read_text().strip()
            return ref
        except OSError:
            return ""

    # ------------------------------------------------------------------ API
    def app_version(self):
        try:
            return json.loads((self.dir / "static" / "version.json").read_text())
        except (OSError, ValueError):
            return {}

    def check(self):
        c = self._get(f"{API}/repos/{REPO}/commits/{BRANCH}")
        latest = c["sha"]
        local = self.local_version()
        datum = (c.get("commit", {}).get("committer", {}) or {}).get("date", "")
        msg = (c.get("commit", {}).get("message") or "").split("\n")[0]
        if local and local == latest:
            changes = []
        else:
            changes = [msg] if msg else []
            if local:
                try:
                    cmp = self._get(f"{API}/repos/{REPO}/compare/{local}...{latest}")
                    changes = [x["commit"]["message"].split("\n")[0] for x in cmp.get("commits", [])][::-1][:15]
                except UpdateError:
                    pass
        mine = self.app_version()
        try:
            neu = json.loads(self._get(f"{API}/repos/{REPO}/contents/static/version.json?ref={latest}", raw=True,
                                       accept="application/vnd.github.raw+json"))
        except (UpdateError, ValueError):
            neu = {}
        return {"local": local[:7], "latest": latest[:7], "latestFull": latest, "date": datum,
                "version": mine.get("version", ""), "versionDatum": mine.get("datum", ""),
                "neueVersion": neu.get("version", ""), "neueVersionDatum": neu.get("datum", ""),
                "available": local != latest, "changes": changes}

    def install(self, restart=True):
        info = self.check()
        data = self._get(f"{API}/repos/{REPO}/zipball/{info['latestFull']}", raw=True)
        try:
            z = zipfile.ZipFile(io.BytesIO(data))
        except zipfile.BadZipFile as e:
            raise UpdateError("Die heruntergeladene Datei ist beschädigt.") from e
        names = z.namelist()
        top = names[0].split("/")[0] + "/"
        if top + "server.py" not in names or top + "static/app.js" not in names:
            raise UpdateError("Das Update sieht nicht wie das DJ Dashboard aus und wurde nicht installiert.")
        # erst komplett in einen Zwischenordner entpacken, dann austauschen
        tmp = self.dir.parent / (self.dir.name + ".update")
        shutil.rmtree(tmp, ignore_errors=True)
        for zi in z.infolist():
            rel = zi.filename[len(top):]
            if not rel or rel.split("/")[0] in KEEP or ".." in rel.split("/"):
                continue
            target = tmp / rel
            if zi.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(z.read(zi))
            mode = (zi.external_attr >> 16) & 0o777
            if mode & 0o111 or rel.endswith(EXEC_SUFFIX) or "/Contents/MacOS/" in rel:
                os.chmod(target, 0o755)
        # alte Programmdateien ersetzen (Daten bleiben)
        for p in self.dir.iterdir():
            if p.name in KEEP or p.name == tmp.name:
                continue
            shutil.rmtree(p) if p.is_dir() and not p.is_symlink() else p.unlink()
        for p in tmp.iterdir():
            shutil.move(str(p), str(self.dir / p.name))
        shutil.rmtree(tmp, ignore_errors=True)
        (self.dir / "VERSION").write_text(info["latestFull"] + "\n")
        self._refresh_launcher()
        self.state = {"status": "done", "message": f"Version {info['latest']} installiert"}
        if restart:
            threading.Timer(1.0, restart_self).start()
        return {"ok": True, "version": info["latest"], "changes": info["changes"]}

    def _refresh_launcher(self):
        """Neue Version von „DJ Dashboard.app“ auf Schreibtisch und in ~/Programme legen, falls dort vorhanden."""
        src = self.dir / "DJ Dashboard.app"
        if sys.platform != "darwin" or not src.exists():
            return
        for d in (Path.home() / "Desktop", Path.home() / "Applications"):
            dst = d / "DJ Dashboard.app"
            if dst.exists():
                try:
                    shutil.rmtree(dst)
                    shutil.copytree(src, dst, symlinks=True)
                except OSError:
                    pass


def restart_self():
    """Startet den Server mit dem neuen Programmcode neu (gleicher Prozess, kein Fenster)."""
    args = [a for a in sys.argv if a != "--no-browser"] + ["--no-browser"]
    os.environ["DJ_RESTART"] = "1"
    sys.stdout.flush()
    os.execv(sys.executable, [sys.executable] + args)
