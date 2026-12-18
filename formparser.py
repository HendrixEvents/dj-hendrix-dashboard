"""Liest Anfragen aus dem Website-Formular (Absender z. B. anfrage@hendrix-dj.de) direkt aus,
ohne KI. Erkennt Zeilen der Form „Bezeichnung: Wert“."""
import re

LABELS = {
    "name": ["name", "ihr name", "dein name", "vor- und nachname", "kunde"],
    "email": ["e-mail", "email", "e-mail-adresse", "mail"],
    "telefon": ["telefon", "telefonnummer", "tel", "phone", "handy", "mobil"],
    "typ": ["veranstaltungsart", "art der veranstaltung", "veranstaltung", "anlass", "event"],
    "datum": ["datum", "veranstaltungsdatum", "termin", "wunschtermin", "date"],
    "ort": ["ort", "location", "veranstaltungsort", "ort / location"],
    "personen": ["gästezahl", "gaestezahl", "gäste", "anzahl gäste", "personen", "guests"],
    "leistungen": ["leistungen", "leistung", "service", "angefragt"],
    "beginn": ["beginn der veranstaltung", "beginn", "eventstart"],
    "djbeginn": ["gewünschter dj-beginn", "dj-beginn", "djstart"],
    "fotobox": ["fotobox", "photobooth"],
    "kontakt": ["bevorzugter kontaktweg", "kontaktweg", "kontakt"],
    "musik": ["musikwünsche / musikrichtungen", "musikwünsche", "musikrichtungen", "musik"],
    "anmerkungen": ["anmerkungen", "nachricht", "mitteilung", "weitere angaben", "message"],
}
LOOKUP = {v: k for k, vs in LABELS.items() for v in vs}
LINE = re.compile(r"^\s*[*_]*([A-Za-zÄÖÜäöüß /()\-]{2,45}?)[*_]*\s*(?::|\t+|\s{3,})\s*(.*)$")
BARE = re.compile(r"^\s*[*_]*([A-Za-zÄÖÜäöüß /()\-]{2,45}?)[*_]*\s*:?\s*$")


def _date(v):
    v = v.strip()
    m = re.search(r"(\d{4})-(\d{2})-(\d{2})", v)
    if m:
        return m.group(0)
    m = re.search(r"(\d{1,2})\.(\d{1,2})\.(\d{2,4})", v)
    if m:
        y = int(m.group(3))
        y = y + 2000 if y < 100 else y
        return f"{y:04d}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"
    return ""


def _time(v):
    m = re.search(r"(\d{1,2})[:.](\d{2})", v or "")
    return f"{int(m.group(1)):02d}:{m.group(2)}" if m else ""


def parse_form(text, reply_to=""):
    fields, current, rest = {}, None, []
    in_anm = False
    waiting = None  # Bezeichnung allein in einer Zeile, Wert folgt in der nächsten (z. B. HTML-Tabelle)
    for raw in (text or "").replace("\r", "").split("\n"):
        m = LINE.match(raw)
        key = LOOKUP.get(m.group(1).strip().lower()) if m else None
        bare = BARE.match(raw)
        bare_key = LOOKUP.get(bare.group(1).strip().lower()) if bare else None
        if key:
            current, waiting = key, None
            in_anm = in_anm or key == "anmerkungen"
            fields[key] = m.group(2).strip().strip("*_ ").strip()
            inner = LINE.match(fields[key])
            inner_key = LOOKUP.get(inner.group(1).strip().lower()) if inner else None
            if key == "anmerkungen" and inner_key and inner_key != "anmerkungen":
                fields["anmerkungen"] = ""
                current, key = inner_key, inner_key
                fields[key] = inner.group(2).strip().strip("*_ ").strip()
                current = "anmerkungen"
            if not fields[key]:
                waiting = key
        elif bare_key:
            current = waiting = bare_key
            fields[bare_key] = ""
        elif waiting and raw.strip():
            fields[waiting] = raw.strip().strip("*_ ").strip()
            waiting = None
        elif in_anm and raw.strip():
            fields["anmerkungen"] = (fields.get("anmerkungen", "") + "\n" + raw).strip()
        elif raw.strip():
            rest.append(raw.strip())
    if not fields.get("name") and not fields.get("email"):
        return None
    name = re.sub(r"\s+", " ", fields.get("name", "")).strip()
    parts = name.split(" ")
    vorname, nachname = (parts[0], " ".join(parts[1:])) if len(parts) > 1 else (name, "")
    art = (fields.get("typ", "") + " " + fields.get("leistungen", "")).lower()
    leist = fields.get("leistungen", "").lower()
    typ = ("Fotobox-Vermietung" if "nur fotobox" in leist or leist.strip() == "fotobox" else
           "Hochzeit" if "hochzeit" in art or "trauung" in art else
           "Geburtstag" if "geburtstag" in art else
           "Firmenfeier" if any(w in art for w in ("firm", "betrieb", "weihnachtsfeier", "sommerfest")) else "Sonstiges")
    fb_text = fields.get("fotobox", "").lower()
    fotobox = "nein"
    if "fotobox" in leist or typ == "Fotobox-Vermietung" or (fb_text and not re.search(r"keine|nein|^-$", fb_text)):
        fotobox = "druck" if re.search(r"druck|print|ausdruck", fb_text) else "digital"
    extra = [f"{lab}: {fields[k]}" for k, lab in (("kontakt", "Kontaktweg"), ("musik", "Musik"), ("djbeginn", "DJ-Beginn"),
                                                  ("fotobox", "Fotobox"))
             if fields.get(k) and not re.match(r"(?i)keine angabe|noch offen", fields[k])]
    anm = fields.get("anmerkungen", "")
    anm = "\n".join(l for l in anm.split("\n") if not LINE.match(l) or not LOOKUP.get(LINE.match(l).group(1).strip().lower()))
    if anm and not re.match(r"(?i)keine weiteren angaben", anm.strip()):
        extra.append(anm.strip())
    email = fields.get("email", "")
    m = re.search(r"[\w.+-]+@[\w-]+\.[\w.-]+", email)
    email = m.group(0) if m else (reply_to if reply_to and "hendrix-dj.de" not in reply_to else "")
    ort = fields.get("ort", "")
    return {"vorname": vorname, "nachname": nachname, "email": email, "telefon": fields.get("telefon", ""),
            "typ": typ, "datum": _date(fields.get("datum", "")), "beginn": _time(fields.get("beginn") or fields.get("djbeginn")),
            "ende": "", "location": ort.split(",")[0].strip(), "locationAdresse": ", ".join(p.strip() for p in ort.split(",")[1:]),
            "personen": re.sub(r"\D", "", fields.get("personen", "")), "fotobox": fotobox,
            "besonderheiten": "\n".join(extra), "musik": fields.get("musik", ""), "quelle": "Website"}
