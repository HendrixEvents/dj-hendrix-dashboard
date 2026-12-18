"""Sichere HTTPS-Verbindungen auch mit dem Python von python.org auf dem Mac.

Dieses Python bringt keine Stammzertifikate mit („CERTIFICATE_VERIFY_FAILED“), solange man
nicht „Install Certificates.command“ ausgeführt hat. Deshalb nehmen wir der Reihe nach:
1. die Standardzertifikate von Python, falls vorhanden,
2. sonst certifi, falls installiert,
3. sonst die Stammzertifikate des Macs (Schlüsselbund), einmalig exportiert.
Die Prüfung der Zertifikate bleibt dabei immer eingeschaltet."""
import os
import ssl
import subprocess
import sys
import tempfile
import threading

_CTX = None
_LOCK = threading.Lock()
_KEYCHAINS = ["/System/Library/Keychains/SystemRootCertificates.keychain", "/Library/Keychains/System.keychain"]


def _mac_roots():
    pem = []
    for kc in _KEYCHAINS:
        if os.path.exists(kc):
            r = subprocess.run(["/usr/bin/security", "find-certificate", "-a", "-p", kc], capture_output=True, text=True, timeout=30)
            if r.returncode == 0:
                pem.append(r.stdout)
    data = "".join(pem)
    if "BEGIN CERTIFICATE" not in data:
        return None
    path = os.path.join(tempfile.gettempdir(), "dj-dashboard-roots.pem")
    with open(path, "w") as f:
        f.write(data)
    return path


def context():
    global _CTX
    with _LOCK:
        if _CTX is not None:
            return _CTX
        ctx = ssl.create_default_context()
        if not ctx.get_ca_certs() and not os.environ.get("SSL_CERT_FILE"):
            try:
                import certifi
                ctx.load_verify_locations(cafile=certifi.where())
            except Exception:
                if sys.platform == "darwin":
                    try:
                        cafile = _mac_roots()
                        if cafile:
                            ctx.load_verify_locations(cafile=cafile)
                    except Exception:
                        pass
        _CTX = ctx
        return ctx
