# VibeDesk auf dem echten iPhone testen

Bisher lief VibeDesk nur im Simulator und auf einem emulierten iPhone. Jede Zeile nennt, was passieren soll. Bitte aufschreiben, was abweicht. Zum Anfang reichen Nr. 1, 3, 6, 8 und 11.

## Installieren mit kostenloser Apple-ID

Stand 24.12.2026. Noch auf keinem echten iPhone ausprobiert.

1. Windows-PC: iTunes installieren, iPhone per USB-Kabel anschließen und dem Computer vertrauen.
2. [iloader](https://github.com/nab138/iloader) öffnen, mit der Apple-ID anmelden und `VibeDesk.ipa` importieren. Die Apple-ID gibst du nur dort ein.
3. Auf dem iPhone unter „VPN und Geräteverwaltung“ dem Profil vertrauen, unter „Datenschutz und Sicherheit“ den Entwicklermodus einschalten. Das iPhone startet dabei neu.

**Alle 7 Tage** Schritt 2 am PC wiederholen, ohne die App vorher zu löschen. Danach sollten Dateien und Fenster noch da sein (Prüfliste 17). Ist die Woche um, öffnet sich die App nicht mehr, bis du sie erneuerst.

**Grenzen der kostenlosen Apple-ID:** höchstens drei selbst installierte Apps gleichzeitig und zehn App-Kennungen je Woche. JIT braucht VibeDesk nicht.

**Erneuern ohne PC:** SideStore brauchte dafür LocalDevVPN. Apple hat diese App im Dezember 2026 aus dem App Store genommen. Wer sie schon hat, kann sie weiter verwenden. SideStore ab 0.7.0 soll auch mit WireGuard gehen, laut [Anleitung](https://www.techy.how/tutorials/sidestore-not-working-localdevvpn-removed-fix) aber nicht bei allen.

Rückweg: App löschen. Damit sind auch ihre Dateien weg, vorher in „Dateien“ sichern.

## Prüfliste

| Nr. | Test | Erwartet |
|---|---|---|
| 1 | App ohne Monitor öffnen | Desktop mit Dock in wenigen Sekunden |
| 2 | „Texte“ öffnen, `äöüß @€` tippen, ⌘S, App ganz schließen und neu öffnen | Datei und Fenster sind wieder da |
| 3 | Monitor an USB-C anstecken, App offen | Monitor zeigt den Desktop, iPhone wird Trackpad |
| 4 | Erst nach Nr. 3: App schließen, Monitor angesteckt lassen, App öffnen | wie 3. Im Simulator nicht belegt, dort meldete iOS der App den Monitor nicht |
| 5 | Fünfmal ab- und anstecken | jedes Mal dieselben Fenster |
| 6 | Mit Monitor auf dem iPhone eine andere App öffnen | Offen: bleibt der Desktop stehen, oder spiegelt der Monitor das iPhone? Danach zurück in VibeDesk: Fenster unverändert |
| 7 | Tastatur anschließen: tippen, ⌃Leertaste, ⌥Tab, ⌃← ⌃→ | Text, Suche, Fensterwechsel, Schreibtischwechsel |
| 8 | Maus anschließen: klicken, Rechtsklick, ziehen, Rad | Zeiger auf dem Monitor folgt. Sonst AssistiveTouch einschalten und noch einmal |
| 9 | In einer iPhone-App Text kopieren, im Desktop ⌘V, dann umgekehrt | Text kommt an, iOS fragt beim ersten Mal nach Erlaubnis |
| 10 | Datei aus der App „Dateien“ über „Teilen“ an VibeDesk schicken | Datei öffnet sich im Desktop |
| 11 | Google Docs oder Office im Browser anmelden und schreiben | Tippen, Markieren, Kopieren. Klemmt die Anmeldung: Menü „Tab“, „Auf dem iPhone bedienen“ |
| 12 | Video abspielen, Vollbild, iPhone sperren | Vollbild füllt den Monitor, Ton läuft weiter |
| 13 | 30 Minuten Browser, Dateien und Editor | keine Abstürze, iPhone höchstens handwarm, Akku notieren |
| 14 | „Schreiben“: Brief tippen, als PDF sichern, drucken. „Tabellen“: `=SUMME(A1:A3)`, eigene Excel-Datei öffnen | PDF sieht aus wie das Dokument, Druckfenster erscheint auf dem iPhone, Excel-Werte stimmen |
| 15 | PDF öffnen, „Unterschreiben“ wählen, auf dem iPhone mit dem Finger zeichnen, auf dem Monitor ins PDF klicken, sichern | Unterschrift sitzt an der Stelle, auch nach dem erneuten Öffnen und in der iPhone-App „Dateien“ |
| 16 | Flugmodus, App neu starten | alles außer Webseiten geht |
| 17 | Nach einigen Tagen in iloader dieselbe `VibeDesk.ipa` noch einmal installieren, App vorher nicht löschen | Dateien, Fenster und Anmeldungen sind noch da |
| 18 | 4K-Monitor: „Einstellungen“ öffnen, „Auflösung am Monitor“ ablesen und die größte wählen. Danach ein 4K-Video auf YouTube öffnen, Qualität und „Statistiken für Interessierte“ ansehen | Angezeigte Bildpunkte, größte angebotene Videoqualität und verworfene Bilder notieren. Ob 4K geht, ist offen |
