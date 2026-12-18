"""Location-Suche ohne Konto und ohne Kosten über OpenStreetMap (Photon von komoot).
Es wird nur der eingetippte Suchbegriff übertragen. Ergebnisse werden zwischengespeichert,
damit der kostenlose Dienst nicht unnötig belastet wird."""
import json
import os
import urllib.parse
import urllib.request

import sslfix

PHOTON = os.environ.get("DJ_PHOTON_URL", "https://photon.komoot.io/api/")
_CACHE = {}


def _fmt(p):
    street = " ".join(x for x in [p.get("street"), p.get("housenumber")] if x)
    city = " ".join(x for x in [p.get("postcode"), p.get("city") or p.get("town") or p.get("village") or p.get("county")] if x)
    return ", ".join(x for x in [street, city] if x)


def search(q, lat=52.42, lon=10.78):
    q = (q or "").strip()
    if len(q) < 3:
        return []
    key = q.lower()
    if key in _CACHE:
        return _CACHE[key]
    url = PHOTON + "?" + urllib.parse.urlencode({"q": q, "lang": "de", "limit": 8, "lat": lat, "lon": lon})
    req = urllib.request.Request(url, headers={"User-Agent": "dj-dashboard (local desktop app)"})
    with urllib.request.urlopen(req, timeout=8, context=sslfix.context()) as r:
        data = json.loads(r.read())
    out, seen = [], set()
    for f in data.get("features", []):
        p = f.get("properties", {})
        if p.get("countrycode") and p["countrycode"] not in ("DE", "AT", "CH", "NL", "PL", "DK"):
            continue
        name = p.get("name") or p.get("street") or ""
        adresse = _fmt(p)
        if not name or (name, adresse) in seen:
            continue
        seen.add((name, adresse))
        art = p.get("osm_value") or p.get("type") or ""
        out.append({"name": name, "adresse": adresse, "art": art})
    _CACHE[key] = out
    return out
