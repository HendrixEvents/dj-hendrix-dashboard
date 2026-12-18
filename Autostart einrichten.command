#!/bin/bash
# Richtet das DJ Hendrix Dashboard so ein, dass es beim Anmelden am Mac
# automatisch im Hintergrund startet (inkl. Mail-Abruf alle 15 Minuten).
# Nach einem Update einfach noch einmal doppelklicken.
set -e
cd "$(dirname "$0")"
LABEL="de.dj-hendrix.dashboard"
BASE="$HOME/Library/Application Support/DJ-Hendrix-Dashboard"
APP="$BASE/app"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/dj-hendrix-dashboard.log"
PY="$(command -v python3 || true)"
if [ -z "$PY" ]; then echo "Python 3 fehlt. Bitte einmal 'DJ Dashboard starten.command' öffnen und die Entwicklerwerkzeuge installieren."; read -r -p "Enter zum Schließen"; exit 1; fi

echo "Kopiere App nach: $APP"
mkdir -p "$APP" "$HOME/Library/LaunchAgents"
rsync -a --delete --exclude ".git" --exclude "data" ./ "$APP/"

# laufende Version beenden
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
pkill -f "DJ-Hendrix-Dashboard/app/server.py" 2>/dev/null || true
lsof -ti tcp:8787 | xargs kill 2>/dev/null || true
sleep 1

cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$PY</string><string>$APP/server.py</string><string>--no-browser</string></array>
  <key>WorkingDirectory</key><string>$APP</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string><key>PYTHONUNBUFFERED</key><string>1</string></dict>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
PL
launchctl bootstrap "gui/$(id -u)" "$PLIST"
sleep 2
if curl -s -o /dev/null http://127.0.0.1:8787/; then
  echo "✅ Fertig! Das Dashboard läuft jetzt im Hintergrund und startet bei jeder Anmeldung automatisch."
  echo "   Adresse: http://127.0.0.1:8787  (Tipp: in Safari Ablage → Zum Dock hinzufügen)"
  open "http://127.0.0.1:8787/"
else
  echo "⚠️  Der Start hat nicht geklappt. Protokoll: $LOG"
  tail -20 "$LOG" 2>/dev/null || true
fi
read -r -p "Enter zum Schließen"
