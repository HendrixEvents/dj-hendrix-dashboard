#!/bin/bash
# Doppelklick: richtet das DJ Hendrix Dashboard ein (Autostart beim Anmelden, Mail-Abruf im
# Hintergrund, Programm „DJ Dashboard“ auf dem Schreibtisch). Nach einem Update einfach noch einmal.
cd "$(dirname "$0")"
bash ./install.sh
read -r -p "Enter zum Schließen"
