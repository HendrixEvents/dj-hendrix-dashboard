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

**Eigenes Fenster statt Browser-Tab:** Dashboard einmal in Safari öffnen und **Ablage → „Zum Dock hinzufügen …“** wählen (Name „DJ Büro“ so lassen). Danach läuft es als eigenes Programm mit Symbol im Dock, und „DJ Dashboard“ auf dem Schreibtisch öffnet automatisch dieses Fenster.

## Autostart (empfohlen)

Doppelklick auf **„Autostart einrichten.command“** (beim ersten Mal wieder über „Dennoch öffnen“ freigeben). Danach:

- läuft das Dashboard immer im Hintergrund und startet bei jeder Anmeldung am Mac von selbst, ein Terminal-Fenster brauchst du nicht mehr,
- prüft es dein Hotmail-Postfach automatisch (Standard alle 3 Tage, unter Einstellungen → Hotmail einstellbar, „Jetzt prüfen“ unter Postfach), erkennt Anfragen mit der lokalen KI, legt sie an und schreibt eine persönliche Antwort vor,
- meldet neue Anfragen als **Mac-Mitteilung** und erinnert einmal am Tag ab 9 Uhr an offene Aufgaben (Anfrage offen, Angebot nachfassen, Anzahlung überfällig, Event in einer Woche oder morgen, Danke und Rechnung nach dem Event),
- bleibt der Apple-Kalender immer aktuell.

Außerdem liegt danach das Programm **„DJ Dashboard“** auf deinem Schreibtisch und in deinem Benutzerordner unter „Programme“. Doppelklick darauf öffnet das Dashboard (und startet es, falls es nicht läuft). Tipp: einfach ins Dock ziehen.

Stoppen: **„Autostart entfernen.command“**. Protokoll bei Problemen: `~/Library/Logs/dj-hendrix-dashboard.log`.

## Update auf eine neue Version

**Einfach im Dashboard:** Gibt es eine neue Version, erscheint auf der Übersicht „Es gibt eine neue Version“. Klick auf **„Update holen“**, das Dashboard lädt sie von GitHub, ersetzt die Programmdateien und startet in wenigen Sekunden neu. Deine Daten bleiben unverändert. Manuell geht es unter **Einstellungen → Updates**.

Ist dein GitHub-Repository privat, braucht das Dashboard einmalig einen Lese-Schlüssel. Die Anleitung steht unter Einstellungen → Updates. Bei einem öffentlichen Repository ist nichts nötig.

Ohne Autostart bzw. als Notlösung: neue ZIP herunterladen, entpacken und einmal „Autostart einrichten.command“ doppelklicken.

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

## Pakete und Erstgespräch

Unter Einstellungen → Preisliste stehen drei DJ-Pakete (Basis ab 1.200 €, Ambiente ab 1.500 €, Premium ab 1.900 €) mit ihren Inhalten. Die Inhalte erscheinen im Angebot und im Vertrag. Wer ein Paket und die Fotobox bucht, bekommt Requisiten, Hintergründe und Drucklayout automatisch gratis (Kombi-Vorteil). Verlängerung: 100 € je Stunde vor oder nach der Spielzeit.

**📞 Erstgespräch** (Übersicht) legt eine neue Anfrage an und öffnet den Leitfaden mit allen Fragen zum Abhaken. Jede Antwort wird sofort gespeichert und fließt in Angebot, Vertrag („Absprachen aus dem Vorgespräch“) und den druckbaren Ablaufplan. Den Leitfaden gibt es bei jeder Anfrage im Reiter „Vorgespräch“. Zu jeder Frage steht ein 💬 Gesprächstipp (warum die Frage wichtig ist, was du erzählen kannst); die Tipps lassen sich oben ausblenden. Thema 7 endet mit dem nächsten Schritt; ein „Nachfassen am“-Datum erscheint auf der Übersicht unter „Zu erledigen“. Bei jedem Thema stehen „💡 Argumente, warum sich ein Profi lohnt“ (Ausfallsicherheit, DJ-Netzwerk, Erfahrung …), änderbar unter Einstellungen → Argumente fürs Gespräch.

## Anfragen vom Website-Formular

Mails vom Kontaktformular auf hendrix-dj.de kommen von **anfrage@hendrix-dj.de**. Diese erkennt das Dashboard immer als Anfrage, ohne KI: Name, E-Mail, Telefon, Anlass, Datum, Ort, Gäste, Leistungen, Fotobox und Musikwünsche werden direkt aus der Mail gelesen. Der Kunde wird aus dem Formular bzw. „Antwort an“ übernommen. Gibt es zum Datum schon ein Event mit dem gleichen Namen (z. B. aus dem Termin-Import), wird die Mail nur zugeordnet und nicht doppelt angelegt.

Mails, die Kunden direkt an dich schreiben, prüft weiterhin die lokale KI. Im **Postfach** kannst du oben filtern: „Nur Anfragen“, „Nur Website-Formular“ oder „Alle Mails“. Die Absenderadresse des Formulars lässt sich unter Einstellungen → Postfach ändern.

## Bestehende Anfragen aus dem Postfach

Nach der Hotmail-Verbindung unter **Postfach** das Startdatum z. B. auf den Jahresanfang stellen, **Abrufen** und **✨ Alle mit KI prüfen**. Ohne Verbindung geht es per Kopieren und **✨ E-Mail-Anfrage einfügen**.

## Hinweise

- Der Mustervertrag ist eine Grundlage und ersetzt keine Rechtsberatung. Bitte einmal von einem Anwalt oder der IHK prüfen lassen, z. B. auch zur Frage des Widerrufsrechts bei Verträgen per E-Mail.

## Diktieren im Erstgespräch

Im Reiter „② Vorgespräch“ gibt es oben das Feld **🎙 Diktieren**. Ins Feld klicken, zweimal die Fn-Taste (🌐) drücken und erzählen. Danach „✨ In Felder übernehmen“: Die lokale KI (Ollama) trägt Name, Datum, Location, Gäste, Spielzeit, Sektempfang, Paket, Fotobox und Musik in die Felder ein. Nicht genannte Angaben bleiben leer und erscheinen weder im Angebot noch im Vertrag. Es wird nichts aufgenommen und nichts ins Internet geschickt.
