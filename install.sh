#!/bin/bash
# Richtet das DJ Hendrix Dashboard ein: Programm nach ~/Library/Application Support kopieren,
# Autostart bei der Anmeldung (LaunchAgent) und das Programm „DJ Dashboard“ auf Schreibtisch
# und in „Programme“ (Benutzer) legen. Wird von „Autostart einrichten.command“ und beim ersten
# Start von „DJ Dashboard.app“ aufgerufen.
set -e
cd "$(dirname "$0")"

LABEL="de.dj-hendrix.dashboard"
BASE="$HOME/Library/Application Support/DJ-Hendrix-Dashboard"
APP="$BASE/app"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/dj-hendrix-dashboard.log"
PY="$(command -v python3 || true)"
if [ -z "$PY" ]; then echo "Python 3 fehlt. Bitte einmal 'DJ Dashboard starten.command' öffnen und die Entwicklerwerkzeuge installieren."; exit 1; fi

mkdir -p "$APP" "$HOME/Library/LaunchAgents"
if [ "$(pwd -P)" != "$(cd "$APP" && pwd -P)" ]; then
  echo "Kopiere App nach: $APP"
  rsync -a --delete --exclude ".git" --exclude "data" ./ "$APP/"
fi

# Programm-Symbol „DJ Dashboard“ auf den Schreibtisch und in ~/Programme legen
for D in "$HOME/Desktop" "$HOME/Applications"; do
  mkdir -p "$D"
  rm -rf "$D/DJ Dashboard.app"
  cp -R "$APP/DJ Dashboard.app" "$D/"
  xattr -dr com.apple.quarantine "$D/DJ Dashboard.app" 2>/dev/null || true
done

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
  echo "   Auf deinem Schreibtisch liegt jetzt „DJ Dashboard“. Tipp: ins Dock ziehen."
  open "http://127.0.0.1:8787/"
else
  echo "⚠️  Der Start hat nicht geklappt. Protokoll: $LOG"
  tail -20 "$LOG" 2>/dev/null || true
  exit 1
fi
