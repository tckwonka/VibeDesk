# VibeDesk

Ziel: Das iPhone ist für Menschen ohne PC der einzige Rechner. Monitor an USB-C, iPhone als Trackpad und Tastatur, Fenster, Browser, Editor und Dateien. Alles lokal, kostenlos und offen. Bedienung und Aufbau: [README.md](README.md), Messungen und Quellen: [RESEARCH.md](RESEARCH.md).

## Regeln

- Nie einen geplanten, simulierten oder blockierten Test als bestanden bezeichnen. Simulator, vphone und echtes iPhone getrennt berichten.
- Kein Fernzugriff, kein macOS, keine Emulation als Voraussetzung.
- Keine Kosten: nur Standard-Runner von GitHub. Keine Veröffentlichung im App Store oder als Release ohne Zustimmung.
- Das Repository ist öffentlich. Keine Namen, privaten Adressen, PC-Pfade, Gerätekennungen, Schlüssel oder Kontodaten in Code, Commits oder Protokollen.
- Benutzerdaten nie still ersetzen.
- Lizenz und NOTICE vor jeder Codeübernahme prüfen. DeskMode hat keine erkennbare Lizenz, daraus nichts übernehmen.
- Änderungen am Aufbau mit Datum, Link, Commit, Messung und Konsequenz in RESEARCH.md eintragen.

## Prüfungen vor einer Übergabe

1. Lokal: Rechenkern und Browser-Brücke in Chromium und WebKit (Befehle in der README).
2. GitHub Actions: Selbsttest mit und ohne Monitor, fünf Wechsel, Berührung und Tastatur.
3. IPA: Commit und Prüfsumme gehören zum bestellten Lauf.
4. Echtes iPhone: [GERAETETEST.md](GERAETETEST.md).
