"""Hintergrund-Aufgaben des Dashboards.

- Alle paar Tage (Einstellung, Standard 3 Tage) neue Hotmail-Mails holen, mit der lokalen KI prüfen,
  ob es eine DJ-/Fotobox-Anfrage ist, und sie als Anfrage anlegen.
- Einmal am Tag (ab 9 Uhr) an offene Aufgaben erinnern.
- Beides als Mac-Mitteilung.
"""
import datetime as dt
import json
import random
import re
import string
import subprocess
import sys
import threading
import time
import urllib.request

from formparser import parse_form
from integrations import ApiError

TYPEN = ["Hochzeit", "Geburtstag", "Firmenfeier", "Fotobox-Vermietung", "Sonstiges"]
INTERVAL = 60 * 60  # stündlich nachsehen, ob ein Abruf oder eine Erinnerung fällig ist


def notify(title, text):
    """Mac-Mitteilung (auf anderen Systemen nur Ausgabe im Terminal)."""
    print(f"[Mitteilung] {title}: {text}")
    if sys.platform == "darwin":
        esc = lambda s: s.replace("\\", "\\\\").replace('"', '\\"')
        subprocess.run(["osascript", "-e", f'display notification "{esc(text)}" with title "{esc(title)}" sound name "Glass"'],
                       capture_output=True, timeout=10)


def uid():
    return format(int(time.time() * 1000), "x") + "".join(random.choices(string.ascii_lowercase + string.digits, k=5))


def fmt(iso):
    try:
        return dt.date.fromisoformat(iso).strftime("%d.%m.%Y")
    except (TypeError, ValueError):
        return "-"


class Worker:
    def __init__(self, db_load, db_update, secrets, hotmail, ollama_url):
        self.db_load = db_load        # () -> dict
        self.db_update = db_update    # (fn(db) -> None) -> dict, atomar mit Revision
        self.secrets = secrets
        self.ms = hotmail
        self.ollama = ollama_url
        self.status = {"lastRun": None, "lastResult": "", "running": False}
        self.wake = threading.Event()

    # ------------------------------------------------------------ KI
    def ask(self, prompt, as_json=False):
        db = self.db_load()
        model = db.get("settings", {}).get("ollamaModel")
        if not model:
            with urllib.request.urlopen(f"{self.ollama}/api/tags", timeout=5) as r:
                models = [m["name"] for m in json.loads(r.read()).get("models", [])]
            if not models:
                raise ApiError("Kein Ollama-Modell installiert")
            model = models[0]
        body = {"model": model, "prompt": prompt, "stream": False, "options": {"temperature": 0.2}}
        if as_json:
            body["format"] = "json"
        req = urllib.request.Request(f"{self.ollama}/api/generate", json.dumps(body).encode(),
                                     {"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=300) as r:
            return json.loads(r.read()).get("response", "")

    def ask_json(self, prompt):
        out = self.ask(prompt, True)
        return json.loads(out[out.find("{"): out.rfind("}") + 1])

    # ------------------------------------------------------------ Anfrage anlegen
    def build_event(self, db, m, j, antwort):
        s = db.get("settings", {})
        kat = {k["id"]: k for k in s.get("katalog", [])}
        typ = j.get("typ") if j.get("typ") in TYPEN else "Sonstiges"
        fotobox = j.get("fotobox") if j.get("fotobox") in ("digital", "druck") else "nein"
        dj = typ != "Fotobox-Vermietung"
        if not dj and fotobox == "nein":
            fotobox = "digital"
        kids = []
        if dj:
            kids.append({"Hochzeit": "dj-hochzeit", "Firmenfeier": "dj-firma"}.get(typ, "dj-privat"))
        if fotobox == "digital":
            kids.append("fb-digital")
        if fotobox == "druck":
            kids.append("fb-druck")
        kids.append("anfahrt")
        valid = lambda v, rx: v if isinstance(v, str) and re.fullmatch(rx, v) else ""
        today = dt.date.today().isoformat()
        text = f"Betreff: {m['subject']}\n\n{m['text']}"
        return {
            "id": uid(), "created": (m.get("received") or today)[:10], "status": "Anfrage", "typ": typ, "quelle": j.get("quelle") or "E-Mail",
            "kunde": {"vorname": j.get("vorname", ""), "nachname": j.get("nachname", ""), "strasse": j.get("strasse", ""),
                      "plz": j.get("plz", ""), "ort": j.get("ort", ""), "email": j.get("email") or m.get("replyTo") or m.get("from", ""),
                      "telefon": j.get("telefon", "")},
            "datum": valid(j.get("datum"), r"\d{4}-\d\d-\d\d"), "beginn": valid(j.get("beginn"), r"\d\d:\d\d"),
            "ende": valid(j.get("ende"), r"\d\d:\d\d"), "location": j.get("location", ""),
            "locationAdresse": j.get("locationAdresse", ""), "personen": re.sub(r"\D", "", str(j.get("personen", ""))),
            "besonderheiten": j.get("besonderheiten", ""), "notizen": "Original-Anfrage:\n" + text,
            "leistungen": {"dj": dj, "technik": dj, "fotobox": fotobox, "requisiten": False, "layout": False},
            "hochzeit": {"partner1": j.get("partner1", ""), "partner2": j.get("partner2", ""), "trauung": "", "ablauf": "",
                         "eroeffnungstanz": "", "musikwuensche": j.get("musik", ""), "nogos": "", "ansprechpartner": ""},
            "positionen": [{"kid": k, "text": kat[k]["name"], "menge": 1, "preis": kat[k].get("preis")} for k in kids if k in kat],
            "anzahlung": None, "angebot": {"nr": "", "datum": ""}, "vertrag": {"datum": "", "unterschrieben": False, "manuell": False, "text": ""},
            "zahlung": {"anzahlung": False, "rest": False, "rechnungNr": "", "meinbuero": False},
            "verlauf": [{"datum": today, "text": "Automatisch aus dem Postfach übernommen"}],
            "anfrageText": text, "neu": True,
            "antwort": {"status": "fertig", "text": antwort, "datum": today} if antwort else {"status": "fehler"},
        }

    @staticmethod
    def existing_event(db, j):
        mail = (j.get("email") or "").lower()
        name = " ".join(x for x in [j.get("vorname"), j.get("nachname")] if x).strip().lower()
        for e in db.get("events", []):
            k = e.get("kunde", {})
            if not j.get("datum") or e.get("datum") != j.get("datum"):
                continue
            if (mail and (k.get("email") or "").lower() == mail) or \
                    (name and " ".join(x for x in [k.get("vorname"), k.get("nachname")] if x).strip().lower() == name):
                return e
        return None

    def extract(self, m):
        return self.ask_json(
            "Lies die folgende Anfrage an einen DJ und gib NUR JSON zurück mit diesen Feldern (leere Zeichenkette, wenn unbekannt):\n"
            '{"vorname":"","nachname":"","email":"","telefon":"","strasse":"","plz":"","ort":"","typ":"Hochzeit|Geburtstag|Firmenfeier|Fotobox-Vermietung|Sonstiges",'
            '"datum":"YYYY-MM-DD","beginn":"HH:MM","ende":"HH:MM","location":"","locationAdresse":"","personen":"","fotobox":"nein|digital|druck","besonderheiten":"","partner1":"","partner2":""}\n'
            f"Heute ist {m['received'][:10]}. Wenn kein Jahr genannt ist, nimm das nächste passende Datum in der Zukunft.\n"
            f"Absender: {m['fromName']} <{m['from']}>\nAnfrage:\n\"\"\"Betreff: {m['subject']}\n\n{m['text']}\"\"\"")

    def reply_draft(self, firma, m):
        return self.ask(
            f"Du bist {firma}, ein DJ. Schreibe eine persönliche, kurze Antwort (WhatsApp-tauglich, Du-Ton, 4–7 Sätze, 1–2 Emojis) auf diese Anfrage. "
            "Bedanke dich mit Namen, geh konkret auf Datum, Anlass, Ort und Wünsche ein, sag dass du gern ein Angebot schickst, und frag nur nach fehlenden Infos. "
            f'Unterschreibe mit "{firma}". Gib nur die Nachricht aus.\nAnfrage:\n"""{m["text"][:4000]}"""').strip()

    def check_mail(self, force=False):
        if not self.ms.connected():
            return "Postfach nicht verbunden"
        db = self.db_load()
        state = db.get("mail") or {}
        tage = float(db.get("settings", {}).get("mailIntervallTage") or 3)
        last = state.get("lastAuto")
        if not force and last and (dt.datetime.now() - dt.datetime.fromisoformat(last)).total_seconds() < tage * 86400 - 600:
            return self.status.get("lastResult") or f"Nächster Abruf in {tage:g} Tagen"
        seen = set(state.get("imported", {})) | set(state.get("ignored", {})) | set(state.get("klass", {}))
        since = state.get("autoSince") or (dt.date.today() - dt.timedelta(days=3)).isoformat()
        msgs = [m for m in self.ms.messages(since, max_count=100) if m["id"] not in seen]
        firma = db.get("settings", {}).get("firma", {}).get("name", "DJ")
        neu, klass, created = [], {}, set()
        ki_fehler = None
        absender = db.get("settings", {}).get("anfrageAbsender") or "anfrage@hendrix-dj.de"
        if isinstance(absender, list):
            absender = ",".join(absender)
        absender = [a.strip().lower() for a in re.split(r"[,;\s]+", absender) if a.strip()]
        for m in msgs:
            if (m.get("from") or "").lower() in absender:
                # Website-Formular: immer eine Anfrage, Felder direkt auslesen (keine KI nötig)
                klass[m["id"]] = True
                j = parse_form(m["text"], m.get("replyTo", ""))
                if not j or not (j.get("vorname") or j.get("email")):
                    try:
                        j = self.extract(m)
                    except Exception:
                        j = j or {"email": m.get("replyTo", ""), "quelle": "Website"}
                try:
                    antwort = self.reply_draft(firma, m)
                except Exception:
                    antwort = ""
                neu.append((m, j, antwort))
                continue
            try:
                k = self.ask_json("Ist diese E-Mail eine Anfrage an einen DJ oder eine Fotobox-Vermietung (Buchung, Preisanfrage, "
                                  'Verfügbarkeit für eine Feier)? Antworte NUR mit JSON {"anfrage": true} oder {"anfrage": false}.\n'
                                  f"Betreff: {m['subject']}\nVon: {m['from']}\n{m['text'][:2500]}")
            except Exception as e:  # Ollama aus? Diese Mails beim nächsten Lauf erneut prüfen
                ki_fehler = f"KI nicht erreichbar: {e}"
                break
            ist = bool(k.get("anfrage"))
            klass[m["id"]] = ist
            if not ist:
                continue
            j = self.extract(m)
            try:
                antwort = self.reply_draft(firma, m)
            except Exception:
                antwort = ""
            neu.append((m, j, antwort))

        def apply(db):
            mail = db.setdefault("mail", {})
            for key in ("imported", "ignored", "klass"):
                mail.setdefault(key, {})
            mail["klass"].update(klass)
            for m, j, antwort in neu:
                if m["id"] in mail["imported"]:
                    continue
                da = self.existing_event(db, j)
                if da:  # schon vorhanden (z. B. aus dem Termin-Import): nur zuordnen und leere Kontaktdaten ergänzen
                    k = da.setdefault("kunde", {})
                    for f in ("email", "telefon"):
                        if not k.get(f) and j.get(f):
                            k[f] = j[f]
                    da.setdefault("verlauf", []).append({"datum": dt.date.today().isoformat(), "text": "Anfrage aus dem Postfach zugeordnet"})
                    mail["imported"][m["id"]] = da["id"]
                    continue
                ev = self.build_event(db, m, j, antwort)
                created.add(m["id"])
                db.setdefault("events", []).append(ev)
                mail["imported"][m["id"]] = ev["id"]
            if not ki_fehler:
                mail["autoSince"] = (dt.date.today() - dt.timedelta(days=2)).isoformat()
                mail["lastAuto"] = dt.datetime.now().isoformat(timespec="minutes")
        self.db_update(apply)
        for m, j, _ in neu:
            if m["id"] not in created:
                continue
            name = " ".join(x for x in [j.get("vorname"), j.get("nachname")] if x) or m.get("fromName") or m["from"]
            notify("🎉 Neue Anfrage", f"{name}: {j.get('typ') or 'Anfrage'} am {fmt(j.get('datum'))}")
        if ki_fehler:
            return f"{len(created)} Anfrage(n) angelegt, Rest später: {ki_fehler}"
        return f"{len(msgs)} neue Mail(s) geprüft, {len(created)} Anfrage(n) angelegt"

    # ------------------------------------------------------------ Erinnerungen
    def reminders(self):
        now = dt.datetime.now()
        db = self.db_load()
        if now.hour < 9 or db.get("reminderDate") == now.date().isoformat():
            return
        s = db.get("settings", {})
        today = now.date()
        punkte = []
        for e in db.get("events", []):
            name = " ".join(x for x in [e.get("kunde", {}).get("vorname"), e.get("kunde", {}).get("nachname")] if x) or "Kunde"
            d = dt.date.fromisoformat(e["datum"]) if e.get("datum") else None
            st = e.get("status")
            if st == "Anfrage" and e.get("created") and (today - dt.date.fromisoformat(e["created"])).days >= 2:
                punkte.append(f"{name}: Anfrage noch offen")
            if st == "Angebot" and e.get("angebot", {}).get("datum") and (today - dt.date.fromisoformat(e["angebot"]["datum"])).days == 5:
                punkte.append(f"{name}: beim Angebot nachfragen")
            if st in ("Vertrag", "Gebucht") and not e.get("zahlung", {}).get("anzahlung") and e.get("vertrag", {}).get("datum"):
                faellig = dt.date.fromisoformat(e["vertrag"]["datum"]) + dt.timedelta(days=int(s.get("anzahlungFaelligTage", 14)))
                if today > faellig:
                    punkte.append(f"{name}: Anzahlung überfällig")
            if st == "Gebucht" and d and (d - today).days == 7:
                punkte.append(f"{name}: {e.get('typ')} in einer Woche")
            if st == "Gebucht" and d and (d - today).days == 1:
                punkte.append(f"{name}: {e.get('typ')} ist morgen!")
            if st == "Gebucht" and d and (today - d).days == 1:
                punkte.append(f"{name}: Danke sagen und Rechnung erstellen")
        self.db_update(lambda db: db.__setitem__("reminderDate", today.isoformat()))
        if punkte:
            notify(f"DJ Hendrix: {len(punkte)} Aufgabe(n) heute", "; ".join(punkte[:4]) + (" …" if len(punkte) > 4 else ""))

    # ------------------------------------------------------------ Schleife
    def run_once(self, force=False):
        self.status["running"] = True
        try:
            self.status["lastResult"] = self.check_mail(force)
        except Exception as e:
            self.status["lastResult"] = f"Fehler: {e}"
        try:
            self.reminders()
        except Exception as e:
            print("Erinnerungen:", e)
        last = (self.db_load().get("mail") or {}).get("lastAuto")
        self.status.update(running=False, lastRun=last)
        return self.status

    def loop(self):
        time.sleep(20)  # Ollama und Netzwerk nach dem Hochfahren Zeit geben
        while True:
            self.run_once()
            self.wake.wait(INTERVAL)
            self.wake.clear()

    def start(self):
        threading.Thread(target=self.loop, daemon=True).start()
