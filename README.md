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

## Autostart (empfohlen)

Doppelklick auf **„Autostart einrichten.command“** (beim ersten Mal wieder über „Dennoch öffnen“ freigeben). Danach:

- läuft das Dashboard immer im Hintergrund und startet bei jeder Anmeldung am Mac von selbst, ein Terminal-Fenster brauchst du nicht mehr,
- prüft es dein Hotmail-Postfach automatisch (Standard alle 3 Tage, unter Einstellungen → Hotmail einstellbar, „Jetzt prüfen“ unter Postfach), erkennt Anfragen mit der lokalen KI, legt sie an und schreibt eine persönliche Antwort vor,
- meldet neue Anfragen als **Mac-Mitteilung** und erinnert einmal am Tag ab 9 Uhr an offene Aufgaben (Anfrage offen, Angebot nachfassen, Anzahlung überfällig, Event in einer Woche oder morgen, Danke und Rechnung nach dem Event),
- bleibt der Apple-Kalender immer aktuell.

Öffnen: `http://127.0.0.1:8787` im Browser (am besten als Dock-App). Stoppen: **„Autostart entfernen.command“**. Protokoll bei Problemen: `~/Library/Logs/dj-hendrix-dashboard.log`.

## Update auf eine neue Version

Neue ZIP herunterladen, entpacken und den alten App-Ordner ersetzen. Deine Daten bleiben erhalten, denn sie liegen getrennt von der App (siehe unten). Nach dem Ersetzen fragt macOS evtl. noch einmal nach „Dennoch öffnen“. **Mit Autostart:** danach einmal „Autostart einrichten.command“ doppelklicken, das übernimmt die neue Version.

## Was die App kann

- **Übersicht:** neue Anfragen, offene Angebote, Verträge, offene Zahlungen, nächste Termine und eine To-do-Liste.
- **Postfach (Hotmail):** Mails der letzten Wochen oder Monate abrufen, mit **✨ Alle mit KI prüfen** werden Anfragen erkannt und automatisch als Anfrage angelegt, auch rückwirkend.
- **Anfragen & Events:** Kunde, Ort, Zeit, Gäste, Besonderheiten, Leistungen, Notizen, Verlauf, eigener Reiter für Hochzeiten. Oben zeigt **„Nächster Schritt“** immer, was als Nächstes zu tun ist, mit einem Knopf direkt dorthin.
- **✨ E-Mail-Anfrage einfügen:** Text einer Anfrage hineinkopieren, die lokale KI legt alles an.
- **Persönliche Antwort:** Zu jeder Anfrage schreibt die KI automatisch eine Antwort mit Namen, Datum und Details, fertig für WhatsApp oder E-Mail.
- **Angebote per Klick:** Leistungen als Bausteine antippen, Preise kommen aus deiner Preisliste. Änderst du in den Details z. B. die Fotobox, passt sich das Angebot an.
- **Verträge automatisch:** Der Vertrag füllt sich immer aktuell aus Mustervertrag, Kundendaten und Angebot. Änderungen nur für einen Kunden sind möglich.
- **WhatsApp:** fertige Vorlagen im Du-Ton mit Namen und Datum, Knopf „In WhatsApp öffnen“ mit vorausgefülltem Text.
- **Rechnungen über WISO MeinBüro:** ein Klick legt Kunde und Rechnung als Entwurf in MeinBüro an. „Zahlungsstatus aus MeinBüro holen“ markiert bezahlte Rechnungen.
- **Kalender:** Monatsansicht und Abo für **Apple Kalender** (Ablage → Neues Kalenderabonnement → `http://127.0.0.1:8787/calendar.ics`).
- **Fotobox:** eigene Liste, auch für Einzelvermietungen.
- **Vorlagen & Einstellungen:** Mustervertrag, E-Mails, WhatsApp-Texte, Firmendaten, Bank, Anzahlung, Preisliste, Logo.

## Einmalige Verbindungen

Beide Anleitungen stehen auch in der App unter **Einstellungen**.

**WISO MeinBüro:** In MeinBüro unter Marktplatz → Eigene Erweiterungen eine Erweiterung „DJ Dashboard“ anlegen, als Callback-URL `http://127.0.0.1:8787/meinbuero/callback` eintragen, API-Key erzeugen, bei API-Zugriffe Kunden und Rechnungen anhaken, als Entwurf speichern. Key und Secret im Dashboard eintragen und in MeinBüro auf „Erweiterung testen“ klicken (das Dashboard muss laufen), dann wird die Ownership-ID automatisch übernommen.

**Postfach (empfohlen über Apple Mail):** Dein DJ-Postfach in den **Systemeinstellungen → Internetaccounts → Account hinzufügen → Microsoft Exchange** anmelden (falls es noch nicht in Apple Mail ist). Im Dashboard unter Einstellungen → Postfach „Apple Mail“ wählen und „Verbindung testen“ klicken. Die Nachfrage des Mac, ob das Dashboard „Mail“ steuern darf, mit OK bestätigen. Das Dashboard liest dann den Posteingang von Apple Mail, ganz ohne Registrierung bei Microsoft. Hat der Mac die Nachfrage nicht gezeigt oder du hast abgelehnt: Systemeinstellungen → Datenschutz & Sicherheit → Automation → bei „python3“ bzw. „Terminal“ den Schalter „Mail“ einschalten.

**Alternative Microsoft direkt:** nur möglich, wenn dein Konto Zugang zu entra.microsoft.com hat (bei reinen Hotmail-Konten meist nicht). Anleitung in der App.

Zugangsdaten liegen nur in `secrets.json` im Datenordner auf deinem Mac.

## Daten und Sicherung

- Alle Daten liegen auf deinem Mac unter `~/Library/Application Support/DJ-Hendrix-Dashboard/` (`db.json`), mit täglicher Sicherung im Unterordner `backups/`. Im Finder erreichst du den Ordner über **Gehe zu → Gehe zum Ordner …**.
- Daten aus Version 1 (Ordner `data/` im App-Ordner) werden beim ersten Start automatisch übernommen.
- Die Daten werden nie zu GitHub hochgeladen.
- Unter Einstellungen kannst du eine Sicherung herunterladen und wieder einspielen.

## Lokale KI

Die App richtet die KI selbst ein: Beim Start wird die Ollama-App gestartet und, falls noch kein Modell da ist, einmalig `llama3.1:8b` (ca. 5 GB) heruntergeladen. Den Fortschritt siehst du auf der Übersicht, ein Terminal brauchst du nicht. Ist Ollama gar nicht installiert, zeigt die App einen Link zu ollama.com. Das Modell wählst du unter Einstellungen.

## Bestehende Anfragen aus dem Postfach

Nach der Hotmail-Verbindung unter **Postfach** das Startdatum z. B. auf den Jahresanfang stellen, **Abrufen** und **✨ Alle mit KI prüfen**. Ohne Verbindung geht es per Kopieren und **✨ E-Mail-Anfrage einfügen**.

## Hinweise

- Der Mustervertrag ist eine Grundlage und ersetzt keine Rechtsberatung. Bitte einmal von einem Anwalt oder der IHK prüfen lassen, z. B. auch zur Frage des Widerrufsrechts bei Verträgen per E-Mail.
