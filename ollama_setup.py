"""Sorgt automatisch dafür, dass die lokale KI (Ollama) bereit ist.

- Startet die Ollama-App, falls sie installiert ist, aber nicht läuft.
- Lädt das Standard-Modell herunter, wenn noch keins vorhanden ist.
Der Fortschritt wird im Dashboard angezeigt, kein Terminal nötig.
"""
import json
import subprocess
import sys
import threading
import time
import urllib.request

DEFAULT_MODEL = "llama3.1:8b"


class OllamaSetup:
    def __init__(self, url):
        self.url = url
        self.state = {"status": "unbekannt", "model": DEFAULT_MODEL, "percent": 0, "message": ""}
        self.lock = threading.Lock()

    def models(self):
        with urllib.request.urlopen(f"{self.url}/api/tags", timeout=5) as r:
            return [m["name"] for m in json.loads(r.read()).get("models", [])]

    def _start_app(self):
        if sys.platform == "darwin":
            subprocess.run(["open", "-g", "-a", "Ollama"], capture_output=True, timeout=15)
            for _ in range(20):
                time.sleep(1.5)
                try:
                    self.models()
                    return True
                except Exception:
                    pass
        return False

    def ensure(self, model=None):
        """Im Hintergrund prüfen und bei Bedarf laden. Mehrfachaufrufe sind harmlos."""
        if not self.lock.acquire(blocking=False):
            return self.state
        threading.Thread(target=self._ensure, args=(model or DEFAULT_MODEL,), daemon=True).start()
        return self.state

    def _ensure(self, model):
        try:
            try:
                have = self.models()
            except Exception:
                self.state.update(status="startet", message="Starte die Ollama-App …")
                if not self._start_app():
                    self.state.update(status="fehlt", message="Ollama ist nicht installiert oder startet nicht. "
                                      "Lade es kostenlos von ollama.com und öffne es einmal.")
                    return
                have = self.models()
            if have and (model in have or not self.state.get("forceModel")):
                self.state.update(status="bereit", model=model if model in have else have[0], percent=100, message="")
                return
            self._pull(model)
        finally:
            self.lock.release()

    def _pull(self, model):
        self.state.update(status="laedt", model=model, percent=0, message="KI-Modell wird heruntergeladen (einmalig, ca. 5 GB) …")
        req = urllib.request.Request(f"{self.url}/api/pull", json.dumps({"model": model, "stream": True}).encode(),
                                     {"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=3600) as r:
                for line in r:
                    try:
                        j = json.loads(line)
                    except ValueError:
                        continue
                    if j.get("error"):
                        raise RuntimeError(j["error"])
                    if j.get("total"):
                        self.state["percent"] = int(100 * j.get("completed", 0) / j["total"])
                    if j.get("status") == "success":
                        break
            self.state.update(status="bereit", percent=100, message="")
        except Exception as e:
            self.state.update(status="fehler", message=f"Download fehlgeschlagen: {e}. Prüfe die Internetverbindung, "
                              "es wird beim nächsten Start erneut versucht.")
