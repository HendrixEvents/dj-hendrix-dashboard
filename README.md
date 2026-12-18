# DJ Hendrix Dashboard

Lokale Büro-Oberfläche für DJ Hendrix: Anfragen, Veranstaltungen, Hochzeitsdetails, Angebote, Verträge, Fotobox, WhatsApp-Texte und Zahlungen. Alles läuft auf deinem Mac, nichts wird ins Internet geschickt.

## Starten (einmalig einrichten)

1. Auf GitHub **Code → Download ZIP** klicken und entpacken, z. B. nach `Dokumente/DJ Dashboard`.
2. Im Ordner auf **„DJ Dashboard starten.command“** doppelklicken.
3. **Beim ersten Mal blockiert macOS die Datei** („Apple konnte nicht überprüfen …“), weil sie nicht aus dem App Store kommt:
   - Meldung mit **Fertig** schließen.
   - **Systemeinstellungen → Datenschutz & Sicherheit** öffnen und nach unten scrollen.
   - Bei „DJ Dashboard starten.command wurde blockiert“ auf **Dennoch öffnen** klicken und mit Passwort oder Touch ID bestätigen.
   - Danach startet die Datei bei jedem Doppelklick ohne Nachfrage.
4. Falls nach Python bzw. Entwicklerwerkzeugen gefragt wird: installieren lassen (kostenlos von Apple).
5. Ein Terminal-Fenster zeigt `DJ Hendrix Dashboard läuft: http://127.0.0.1:8787/` und der Browser öffnet sich. **Das Terminal-Fenster offen lassen**, solange du arbeitest. Öffnet sich der Browser nicht, gib `http://127.0.0.1:8787` in Safari ein.

Tipp: In Safari über **Ablage → Zum Dock hinzufügen** wird das Dashboard eine eigene App im Dock.

## Update auf eine neue Version

Neue ZIP herunterladen, entpacken und den alten App-Ordner ersetzen. Deine Daten bleiben erhalten, denn sie liegen getrennt von der App (siehe unten). Nach dem Ersetzen fragt macOS evtl. noch einmal nach „Dennoch öffnen“.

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

- Alle Daten liegen auf deinem Mac unter `~/Library/Application Support/DJ-Hendrix-Dashboard/` (`db.json`), mit täglicher Sicherung im Unterordner `backups/`. Im Finder erreichst du den Ordner über **Gehe zu → Gehe zum Ordner …**.
- Daten aus Version 1 (Ordner `data/` im App-Ordner) werden beim ersten Start automatisch übernommen.
- Die Daten werden nie zu GitHub hochgeladen.
- Unter Einstellungen kannst du eine Sicherung herunterladen und wieder einspielen.

## Lokale KI

Ollama muss laufen und ein Modell geladen sein, z. B. `ollama pull llama3.1:8b` (passt gut auf ein MacBook Pro M4 Pro mit 24 GB). Das Modell wählst du unter Einstellungen.

## Bestehende Anfragen aus dem Postfach

Bis der automatische Abruf aus Hotmail fertig ist: jede Anfrage-Mail öffnen, Text kopieren, im Dashboard **✨ E-Mail-Anfrage einfügen** klicken, einfügen, **Auslesen und anlegen**. Die lokale KI füllt Name, Datum, Ort usw. aus, du prüfst kurz und ergänzt.

## Hinweise

- Der Mustervertrag ist eine Grundlage und ersetzt keine Rechtsberatung. Bitte einmal von einem Anwalt oder der IHK prüfen lassen, z. B. auch zur Frage des Widerrufsrechts bei Verträgen per E-Mail.
- Geplant: automatische Übergabe von Kunden und Rechnungen an WISO MeinBüro über die offizielle MeinBüro-API und direktes Abholen von Anfragen aus dem Hotmail-Postfach.
