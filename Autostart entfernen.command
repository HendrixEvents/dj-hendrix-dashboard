#!/bin/bash
# Stoppt das Dashboard im Hintergrund und entfernt den Autostart.
# Deine Daten bleiben erhalten.
LABEL="de.dj-hendrix.dashboard"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
rm -rf "$HOME/Library/Application Support/DJ-Hendrix-Dashboard/app"
rm -rf "$HOME/Desktop/DJ Dashboard.app" "$HOME/Applications/DJ Dashboard.app"
echo "✅ Autostart entfernt. Deine Daten sind weiterhin gespeichert."
read -r -p "Enter zum Schließen"
