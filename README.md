# DJ Hendrix Dashboard

Lokale Büro-Oberfläche für DJ Hendrix: Anfragen, Veranstaltungen, Hochzeitsdetails, Angebote, Verträge, Fotobox, WhatsApp-Texte und Zahlungen. Alles läuft auf deinem Mac, nichts wird ins Internet geschickt.

## Starten (einmalig einrichten)

1. Oben rechts auf GitHub **Code → Download ZIP** klicken und entpacken, z. B. nach `Dokumente/DJ Dashboard`.
2. Im Ordner auf **„DJ Dashboard starten.command“** doppelklicken.
   - Beim ersten Mal meldet macOS evtl. „nicht verifizierter Entwickler“: Rechtsklick auf die Datei → **Öffnen** → **Öffnen**.
   - Falls nach Python gefragt wird: die angebotenen Entwicklerwerkzeuge installieren lassen (kostenlos von Apple).
3. Der Browser öffnet sich mit dem Dashboard unter `http://127.0.0.1:8787`. Das Terminal-Fenster offen lassen, solange du arbeitest.

Tipp: Die Seite im Browser als Lesezeichen speichern oder in Safari über **Ablage → Zum Dock hinzufügen** als eigene App ins Dock legen.

## Was die App kann

- **Übersicht:** neue Anfragen, offene Angebote, Verträge, offene Zahlungen, nächste Termine und eine To-do-Liste.
- **Anfragen & Events:** Kunde, Ort, Zeit, Gäste, Besonderheiten, Leistungen (DJ, Licht/Ton, Fotobox), Notizen, Verlauf. Bei Hochzeiten ein eigener Reiter für Brautpaar, Trauung, Ablauf, Eröffnungstanz, Musikwünsche, No-Gos.
- **✨ E-Mail-Anfrage einfügen:** Anfrage aus dem Postfach hineinkopieren. Die lokale KI (Ollama) liest Name, Datum, Ort usw. aus und legt alles an.
- **Angebote:** Positionen kommen automatisch aus deiner Preisliste, Nummern wie `AN-2026-001`, PDF über die Druckansicht, E-Mail mit fertigem Text.
- **Verträge:** aus deinem Mustervertrag mit allen Kundendaten befüllt. Für einzelne Kunden anpassbar, PDF und E-Mail per Klick.
- **WhatsApp & E-Mail:** fertige Texte im Du-Ton, Knopf „In WhatsApp öffnen“ mit vorausgefülltem Text, eigene Nachrichten per lokaler KI.
- **Kalender:** Monatsansicht und Abo für **Apple Kalender** (Ablage → Neues Kalenderabonnement → `http://127.0.0.1:8787/calendar.ics`).
- **Fotobox:** eigene Liste, auch für Einzelvermietungen.
- **Zahlung & Rechnung:** Anzahlung/Rest verfolgen, Rechnungsdaten zum Einfügen in WISO MeinBüro kopieren.
- **Vorlagen & Einstellungen:** Mustervertrag, E-Mails, WhatsApp-Texte, Firmendaten, Bank, Anzahlung, Preisliste, Logo.

## Daten und Sicherung

- Alle Daten liegen in `data/db.json` im App-Ordner, mit täglicher Sicherung in `data/backups/`.
- Der Ordner `data/` wird nie zu GitHub hochgeladen.
- Unter Einstellungen kannst du eine Sicherung herunterladen und wieder einspielen.

## Lokale KI

Ollama muss laufen und ein Modell geladen sein, z. B. `ollama pull llama3.1:8b` (passt gut auf ein MacBook Pro M4 Pro mit 24 GB). Das Modell wählst du unter Einstellungen.

## Hinweise

- Der Mustervertrag ist eine Grundlage und ersetzt keine Rechtsberatung. Bitte einmal von einem Anwalt oder der IHK prüfen lassen, z. B. auch zur Frage des Widerrufsrechts bei Verträgen per E-Mail.
- Geplant: automatische Übergabe von Kunden und Rechnungen an WISO MeinBüro über die offizielle MeinBüro-API und direktes Abholen von Anfragen aus dem Hotmail-Postfach.
