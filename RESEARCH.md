# Messungen, Quellen und Entscheidungen

VibeDesk entstand im Repository [Vibe-IOSX](https://github.com/tckwonka/Vibe-IOSX) im Ordner `desk`. Läufe und Commit-Nummern bis zum Umzug am 24.12.2026 gehören dorthin.

## 24.12.2026 · Anfang

- Anlass: Das iPhone soll für Menschen ohne PC der einzige Rechner sein. Emulation ist dafür zu langsam (Messungen in [Vibe-IOSX](https://github.com/tckwonka/Vibe-IOSX/blob/main/RESEARCH.md)). VibeDesk läuft als normale App ohne Emulation. Aufbau: [README.md](README.md).
- Upstream, Apple: Auf dem iPhone bekommt eine App den Monitor nur zum Anzeigen (`windowExternalDisplayNonInteractive`). Mit dem SDK von iOS 27 muss sie ihn über `registerSceneAccessory` anmelden, sonst spiegelt iOS nur ([Apple](https://developer.apple.com/documentation/uikit/presenting-content-on-a-connected-display.md)).
- Upstream, Erfahrungen anderer: `GCMouse` liefert Mausbewegungen auch auf dem iPhone, den Systemzeiger kann man dort nicht ausblenden ([Forum](https://developer.apple.com/forums/thread/677631)). Ohne `UIApplicationSupportsIndirectInputEvents` kommt nichts an ([muguet](https://github.com/c22dev/muguet/pull/10), auf einem iPad getestet).
- Vergleich: [XeOS](https://apps.apple.com/us/app/xeos-external-display-desktop/id6758286241) (App Store, Käufe in der App) und [DeskMode](https://github.com/micull199/desktop-productivity-app) (Quelltext ohne erkennbare Lizenz, deshalb nichts übernommen) lösen es ebenso: eigener Zeiger, nachgestellte Ereignisse in Webseiten. Beide nennen fremde eingebettete Rahmen als Lücke. VibeDesk erreicht sie über eine Zufallszahl, mit der sich jeder Rahmen selbst bei der App meldet.
- Eigener Test, Linux: Rechenkern 13 von 13, Browser-Brücke in Chromium 22 von 22. Das sagt noch nichts über WebKit auf dem iPhone.
- GitHub: Der Standard-Runner `xcode-27` ist für öffentliche Repositories laut [GitHub](https://docs.github.com/en/actions/reference/runners/github-hosted-runners) kostenlos. Mac-Läufe brechen zurzeit öfter nach 15 Minuten ohne Rechner ab, auch [bei anderen](https://github.com/orgs/community/discussions/215089). Dann hilft nur neu starten.

### Erster Simulatorlauf von VibeDesk

- Lauf [51555217078](https://github.com/tckwonka/Vibe-IOSX/actions/runs/51555217078), Commit 83e6e62, Xcode 27.1, Simulator iPhone Duo mit iOS 27.2. Kein echtes iPhone.
- IPA gebaut und geprüft: 787 KB, ARM64, Geräteplattform, unsigniert.
- Bedientests ohne Monitor: 16 von 20 bestanden. Fehler: Mausrad scrollte doppelt, Download kam nicht an, Sitzung kam danach nicht zurück, dazu ein Testfehler bei der Fensterbreite.
- Monitor: War er beim Start schon angesteckt, blieb er schwarz. Danach fünf von fünf Wechseln ohne Fensterverlust.
- App-Wechsel: Der Monitor zeigte weiter den Desktop, nachdem der Test die Einstellungen geöffnet hatte. Ein Bild des iPhones fehlt dazu, und auf einem Gerät kann es anders sein.
- Tempo bis zur Antwort der Webseite: Zeiger Median 1,1 ms, 95 % unter 3,8 ms. Taste Median 7,8 ms, 95 % unter 15,4 ms.
- Konsequenz: Fehler behoben, Nachtest offen. Tests laufen ab jetzt auf einem iPhone 18 Pro.
- Web-Editoren lokal in WebKit (Playwright 1.63): 45 von 45 Schritten in Quill, CodeMirror, ProseMirror, Lexical und Monaco bestanden. Google Docs und Office sind damit nicht geprüft.

### Zweiter und dritter Simulatorlauf von VibeDesk

- Lauf [51575796291](https://github.com/tckwonka/Vibe-IOSX/actions/runs/51575796291), Commit 0d51be4, iPhone 18 Pro mit iOS 27.2. Kein echtes iPhone.
- Bedientests am Monitor: 30 von 30. Ohne Monitor: 28 von 30. Beim Ziehen lag das Ziel außerhalb des schmalen Fensters, eine Seite vom Testserver lud zu langsam. Berührung und Bildschirmtastatur: bestanden. iOS 26.5 ohne Monitor: 28 von 31.
- Start mit angestecktem Monitor: bestanden, seit die Anmeldung erst nach dem Anzeigen der Ansicht läuft.
- Wechsel: 3 von 5. In den beiden anderen meldete der Simulator der App nur einen Bildschirm. Der Test wartet jetzt bis zu 30 s und trennt diesen Fall als BLOCKED ab.
- App-Wechsel, an den Bildern: Auf dem iPhone liegen die Einstellungen vorn, der Monitor zeigt weiter den Desktop, vermutlich als stehendes Bild. Auf einem Gerät ungeprüft.
- Tempo am Monitor: Zeiger Median 1,5 ms, Taste Median 5,0 ms, 95 % unter 7,6 ms.
- Echte Seiten: YouTube, Office-Startseite, GitHub, OpenStreetMap, Excalidraw und Tagesschau laden in voller Breite. Wikipedia war vergrößert, die Tagesschau zeigte ein App-Store-Banner. Beides ist geändert, Nachtest offen. Google Tabellen und alles hinter einer Anmeldung sind nicht geprüft.

### Vierter und fünfter Simulatorlauf von VibeDesk

- Lauf [51579449007](https://github.com/tckwonka/Vibe-IOSX/actions/runs/51579449007), Commit 4aa79d1, iPhone 18 Pro mit iOS 27.2. Kein echtes iPhone. Bedientests je 29 von 30, mit und ohne Monitor. Start mit angestecktem Monitor bestanden, Wechsel 5 von 5 nach 17, 13, 7, 3 und 3 s.
- Bilder dieses Laufs angesehen: Wikipedia in normaler Größe, Banner der Tagesschau weg, Google Tabellen leitet auf die Anmeldeseite um. Hinter der Anmeldung ist nichts geprüft.
- Lauf [51583890941](https://github.com/tckwonka/Vibe-IOSX/actions/runs/51583890941) sollte klären, ob die Oberfläche stehen bleibt. iOS 27.2: kein Stillstand gemeldet, ein Bedientest wegen Zeitablauf beim Laden der Testseite FAIL. Start mit Monitor FAIL und Wechsel 1 BLOCKED, weil der Simulator der App keinen Monitor meldete. Wechsel 2 bis 5 bestanden.
- iOS 26.5: beim Start 8,3 s und 4,4 s Stillstand. Der Stapel zeigt `UIPasteControl` beim ersten Layout in einer synchronen Systemanfrage. Das Mausrad scrollte innere Bereiche doppelt so weit.
- Konsequenz: Der Einfügen-Knopf entsteht erst nach dem ersten Bild, das Mausrad setzt feste Ziele (Commit 67f6836). Nachtest offen.

### Sechster Simulatorlauf von VibeDesk: ohne Fehler

- Lauf [51588525983](https://github.com/tckwonka/Vibe-IOSX/actions/runs/51588525983), Commit 67f6836, zweiter Anlauf (der erste bekam keinen Mac). Simulator, kein echtes iPhone.
- iPhone 18 Pro mit iOS 27.2: Bedientests 30 von 30 ohne Monitor und 30 von 30 mit Monitor, Berührung und Bildschirmtastatur bestanden, acht echte Seiten in 1920 Breite geladen.
- Start mit angestecktem Monitor bestanden. Wechsel 5 von 5 nach 3, 4, 3, 153 und 3 s. Die 153 s kamen vom Runner: Die Warteschleife in `test.sh` liest nur eine Protokolldatei und macht höchstens 15 Pausen zu 2 s, sie wäre sonst nach rund 30 s fertig gewesen. Der ganze Mac stand also zeitweise. Dazu passt die Pause von 142 s in einem anderen Test desselben Laufs. Wie schnell die App in diesem Wechsel war, ist damit nicht gemessen. Auf dem Gerät nachmessen.
- iPhone 17 Pro Max mit iOS 26.5: 30 von 30, kein Stillstand mehr beim Start, Mausrad richtig. Monitor dort nicht geprüft (braucht Xcode 27).
- Tempo am Monitor: Zeiger Median 1,1 ms, Taste Median 5,8 ms, 95 % unter 10,5 ms.
- IPA aus dem Job `xcode-27`: SHA-256 `3643fc3aba5c108066590c4b749b166bf444b860c7b3a257f7119f77616260d2`.
- vphone (emuliertes iPhone), dieselbe IPA: Installation, Startansicht nach 15,9 s, nach 30 s noch im Vordergrund und Gegenprobe Home-Bildschirm PASS. Nicht geprüft: Bedienung, Browser, Monitor. Das vphone prüft die Signatur nicht wie ein echtes iPhone, die Installation über SideStore ist damit nicht belegt.
- Offen: echtes iPhone, Google Docs und Office mit Anmeldung.

## 24.12.2026 · Schreiben und Tabellen

- Anlass: Ohne PC fehlte bisher ein Weg, Briefe und Tabellen ohne Netz und ohne Konto zu bearbeiten. Google Docs und Office gehen nur im Browser mit Anmeldung.
- Entscheidung: zwei mitgelieferte Webseiten statt UIKit-Ansichten. Sie laufen über denselben Eingabeweg wie jede Webseite und lassen sich ohne Mac in WebKit testen. Keine fremde Bibliothek, damit Lizenz und Größe klein bleiben.
- Eigener Test, lokal in Chromium und WebKit (Playwright 1.63, Linux): Schreiben 11 von 11, Tabellen 12 von 12, dazu je eine fremde Datei aus python-docx und openpyxl. Rechenkern 9 von 9 in Node. LibreOffice, python-docx und openpyxl lesen die erzeugten Dateien. Word und Excel selbst sind nicht geprüft.
- Tempo in WebKit unter Linux: 100.000 Zellen rechnen 264 ms, zeichnen 4 ms, sichern 215 ms, öffnen 866 ms. Dokument mit 3.000 Absätzen sichern 222 ms, öffnen 210 ms. Auf dem iPhone nachmessen.
- Konsequenz: Dateien aus anderen Programmen überschreibt VibeDesk erst nach Rückfrage, denn nicht alles darin bleibt erhalten.
- Mac-Läufe starten nur noch von Hand. Im ersten Lauf dieses Repositorys ([51608722196](https://github.com/tckwonka/VibeDesk/actions/runs/51608722196)) hatte GitHub zweimal 15 Minuten lang keinen Mac frei. Ein Fehler im Code war es nicht.

## 24.12.2026 · PDF bearbeiten

- Anlass: Formulare ausfüllen und Verträge unterschreiben gehört zu dem, wofür man sonst einen PC sucht.
- Entscheidung: PDFKit liest, zeichnet und sichert. Die Ansicht ist selbst gebaut, weil `PDFView` Berührungen braucht und auf dem Monitor keine ankommen. Unterschrieben wird mit dem Finger auf dem iPhone, das Dokument bleibt dabei auf dem Monitor.
- Die Unterschrift liegt nur in der App, verschlüsselt bei gesperrtem iPhone und ohne Backup.
- Stand: Die Umrechnung der Seitenkoordinaten ist unter Linux getestet. Die App samt PDF-Programm lässt sich für das iPhone übersetzen (Lauf [51632329452](https://github.com/tckwonka/VibeDesk/actions/runs/51632329452)). Der Lauf endete trotzdem mit failure, weil der Selbsttest nicht übersetzte. Bedient wurde das Programm noch nicht.

## 24.12.2026 · Kostenlose Apple-ID auf iOS 27

- Eigene Prüfung: Die App verlangt keine besonderen Berechtigungen von Apple (keine Entitlements-Datei, kein iCloud-Container, keine App-Gruppe, kein Push). Ordner aus iCloud und vom USB-Stick kommen über das Auswahlfenster von iOS. Auf einem echten Gerät ist das noch nicht bestätigt.
- LocalDevVPN, bisher für SideStore nötig, ist laut [techy.how](https://www.techy.how/tutorials/sidestore-not-working-localdevvpn-removed-fix) und [pindrift.app](https://pindrift.app/guides/what-is-localdevvpn) seit etwa 9. oder 10. Dezember nicht mehr im App Store. Das Projekt selbst nennt [keinen Ersatz](https://github.com/jkcoxson/LocalDevVPN/issues/42).
- Passkeys in einer WebView brauchen laut [Apple-Forum](https://developer.apple.com/forums/thread/837755) die Berechtigung `com.apple.developer.web-browser`. VibeDesk hat sie nicht.
- Konsequenz: Die Anleitung installiert jetzt direkt mit iloader vom PC. Das Ziel „ohne PC“ ist mit kostenloser Apple-ID beim Erneuern nicht erreicht.

## 24.12.2026 · Erster Mac-Lauf im eigenen Repository

- Lauf [51624408348](https://github.com/tckwonka/VibeDesk/actions/runs/51624408348), Commit 6d9ec4e, iPhone 18 Pro iOS 27.2 im Simulator, Ergebnis **failure**. Ohne Monitor 32 von 33, danach 30 von 33.
- Tabellen (samt PDF) und Entwürfe bestanden. „Schreiben“ scheiterte an einer falschen Erwartung im Test: Zwischen Absätzen liefert die Seite eine Leerzeile. Sichern und PDF sind damit noch ungeprüft.
- Monitor: Nur 2 von 5 Wechseln belegt, sonst meldete der Simulator der App keinen Monitor (BLOCKED). Im vorigen Lauf waren es 5 von 5.
- Offen: Im zweiten Durchgang begann der Download nie, und eine Seite lud nach 20 s noch. Im ersten Durchgang bestand beides, der Mac stand dabei aber bis zu 48 s. Ob das der Grund ist, ist nicht belegt. Die Wartezeiten sind jetzt länger. Kommt es wieder, liegt es an der App.

## 24.12.2026 · Lauf mit Schreiben, Tabellen und PDF

- Lauf [51634470802](https://github.com/tckwonka/VibeDesk/actions/runs/51634470802), Commit 5704d5a, iPhone 18 Pro iOS 27.2 im Simulator: Bedienung 34 von 34 ohne und 34 von 34 mit Monitor. IPA SHA-256 `62c42d76da3ae96514b991158e0fe39bead3cd777bc09493aead20b9aeb67013`. Der erste Anlauf brach ohne freien Mac ab.
- Der Lauf endet trotzdem mit **failure**: Nur 2 von 5 Monitorwechseln sind belegt. In den anderen drei meldete der Simulator der App nur einen Bildschirm (BLOCKED).
- PDF: Markierung, Text, Strich und Unterschrift stehen nach dem Sichern in der Datei. Formularfelder, Seiten ordnen und das Zeichnen mit dem Finger prüft der Test nicht.
- Der hängende Download aus dem vorigen Lauf trat nicht wieder auf. Die Ursache bleibt offen.
- Tempo mit Monitor: Zeiger Median 0,9 ms, Taste Median 7,2 ms.
- Konsequenz: Der Test wiederholt ein nicht gemeldetes Anstecken jetzt, verlangt aber weiter fünf belegte Wechsel.

## 24.12.2026 · Mängel aus den Testbildern

- Bilder und vphone zu Lauf 51634470802, geprüft auf dem Windows-PC: Die IPA startet auf dem emulierten iPhone (iOS 27.0.1), „Suche öffnen“ nach 18,2 s, nach 30 s noch vorn, Gegenprobe am Home-Bildschirm bestanden. Bedienung und echte Signatur sind damit nicht geprüft.
- Strg+Ende und Strg+Pos1 sprangen nur ans Zeilenende. Das war ein Fehler in der App, nicht im Test. Jetzt geht es an den Rand des Dokuments, in Webseiten ebenso.
- Schreiben und Tabellen hatten Schriftzeichen als Symbole, teils bunte Emojis. Jetzt eigene Strichsymbole. Die Leiste passt bei 960 Punkten Breite in eine Zeile.
- Im schmalen Fenster ragte die A4-Seite heraus. Jetzt läuft der Text in Fensterbreite um, Datei und PDF bleiben A4.
- Eigener Test, lokal: Schreiben 14 von 14 in WebKit, 15 von 15 in Chromium. Tabellen und Browser-Steuerung unverändert bestanden.
- Neu im Selbsttest, auf dem Mac noch nicht gelaufen: PDF-Formular, Seiten ordnen, Unterschrift mit dem Finger.

## 24.12.2026 · Rahmenlinien, Diagramme, Auflösung am Monitor

- Tabellen: Rahmenlinien und vier Diagrammarten, auch beim Drucken und in Excel-Dateien. Eigener Code (`Web/charts.js`), keine fremde Bibliothek.
- Eigener Test, lokal: `WebTests/sheet.js` in Chromium und WebKit bestanden. openpyxl und LibreOffice öffnen die gesicherte Datei mit allen vier Diagrammen. Microsoft Excel ist nicht geprüft.
- 4K: iOS nennt mit [`UIScreen.availableModes`](https://developer.apple.com/documentation/uikit/uiscreen/availablemodes) die Auflösungen eines Monitors. Die App bietet sie jetzt in den Einstellungen an, Vorgabe bleibt die Wahl von iOS. Laut [MacRumors](https://www.macrumors.com/2023/09/13/all-iphone-15-models-support-displayport/) geben iPhones mit USB-C bis zu 4K aus. Ob iOS der App 4K anbietet, ist nicht gemessen.
- YouTube in 4K: Welche Qualität YouTube in einer WebView auf dem iPhone anbietet, ließ sich nicht belegen. Konsequenz: eigener Punkt im Gerätetest.

## 24.12.2026 · Kopf- und Fußzeile in Schreiben

- Eine Zeile mit drei Teilen (links, Mitte, rechts), dazu `[Seite]` und `[Seiten]`. In Word-Dateien stehen dafür echte Felder. Strg+Enter setzt einen Seitenumbruch.
- Eigener Test, lokal: 15 von 15 in Chromium und in WebKit. LibreOffice zeigt „1/2“ und „2/2“ auf den richtigen Seiten. Eine mit python-docx erzeugte Datei mit Seitenzahlfeld wird gelesen. Microsoft Word ist nicht geprüft.
- Das PDF der App zeichnet die Zeilen selbst. Der Selbsttest dafür ist auf dem Mac noch nicht gelaufen.

## 25.12.2026 · Rechtschreibprüfung

- Die Seite sammelt Wörter, `UITextChecker` von iOS prüft sie auf dem Gerät, die Seite unterstreicht mit der CSS Custom Highlight API. Der Text im Dokument bleibt dabei unverändert, nichts geht ins Netz.
- Eigener Test, lokal: 16 von 16 in Chromium und in WebKit, dort mit nachgestelltem Prüfer. Den echten Prüfer testet erst der Mac-Lauf. Welche Wörterbücher ein iPhone mitbringt, ist nicht gemessen.
- Der Lauf vom 25.12., 4 Uhr, bekam keinen Mac.

## 25.12.2026 · Mac-Lauf mit allen neuen Teilen, offene Pause

- Lauf [51755591969](https://github.com/tckwonka/VibeDesk/actions/runs/51755591969), Commit 623f888, iPhone 18 Pro iOS 27.2 im Simulator, Ergebnis **failure**. Bestanden: Diagramm und Rahmenlinien nach dem Öffnen, Seitenzahl im PDF, Rechtschreibung mit den Wörterbüchern de_DE und en_US, PDF-Formular, Seiten ordnen, Berührungstest, fünf von fünf Monitorwechseln nach 2 bis 3 s.
- Nicht bestanden: Ohne Monitor blieb der Selbsttest bei „Web-App“ stehen und wurde nicht fertig. Mit Monitor begann der Download nicht. „Entwurf“ scheiterte am Test, er las die Datei mitten im Tippen.
- **Korrektur:** Die langen Pausen (142, 48, 78 und jetzt 28 s) schrieb ich bisher einem stehenden Mac zu. Sie traten in vier Läufen aber immer im selben Test auf, beim Laden der Web-App. Das spricht gegen Zufall, die Ursache ist offen. Sie kann in der App liegen.
- Konsequenz: Der nächste Lauf hält getrennt fest, ob der Mac, die ganze App oder nur die Oberfläche stand, dazu Speicher, Anfragen am Testserver und die Zahl nicht freigegebener Webseiten.

## 25.12.2026 · Lauf unter iOS 26, Pausen eingegrenzt

- Lauf [51783022442](https://github.com/tckwonka/VibeDesk/actions/runs/51783022442) auf macos-26, iOS 26.5 im Simulator, ohne Monitor: **success**, 36 von 36. Download nach 0,7 s, Web-App nach 1,2 s, keine Pause. Drei Anläufe mit xcode-27 am selben Tag bekamen keinen Mac.
- Messung: Der Mac hatte im Test eine Last um 447 und stand dreimal 8 bis 13 s, auch für ein Hilfsprogramm außerhalb der App. Geschlossene Webseiten bleiben nicht im Speicher, übrig war eine.
- Einordnung: Stehende Macs gibt es also. Warum die langen Pausen unter iOS 27 immer im selben Test lagen, ist damit nicht erklärt. Offen bleibt auch der dort nicht begonnene Download.
- Konsequenz: `test.sh` wartet jetzt, bis die Last gesunken ist. Der nächste Lauf mit xcode-27 trägt dieselben Messungen.

## 25.12.2026 · Unterschrift mit dem Finger war abgeschnitten

- Die Testbilder aus Lauf 51755591969 zeigen nur die Anfänge der Striche, rund 7 statt 50 % der Breite, obwohl der Test bestand. Er prüfte nur, dass überhaupt etwas im PDF landet.
- Vermutete Ursache: Das Zeichenfeld lag in einem Blatt, dessen Wischgeste zum Schließen die Berührung übernimmt.
- Konsequenz: Das Feld füllt jetzt den Bildschirm. Der Test misst die Breite der Striche und muss bei abgebrochenen scheitern. Auf dem Mac noch nicht gelaufen.
- Dazu: Hinweise erscheinen unten rechts statt über den Fensterknöpfen und verschwinden, sobald die Unterschrift sitzt.
- Auf dem emulierten iPhone (vphone) startet die IPA dieses Laufs und bleibt nach 30 s vorn. Bedient wurde sie dort nicht.
- Nachtest, Lauf [51845957932](https://github.com/tckwonka/VibeDesk/actions/runs/51845957932), Commit 9ff3e31, macos-26 mit iOS 26.5, ohne Monitor: **success**, 36 von 36. Der Berührungstest misst jetzt mindestens 44 und 25 % Breite für die beiden Striche und besteht. Unter iOS 27 steht der Nachtest aus, ein Lauf mit xcode-27 bekam auch um 21 Uhr keinen Mac.
- In diesem Lauf stand der Mac bis zu 42 s, bevor die Tests begannen. Seit `test.sh` darauf wartet, gab es unter iOS 26 keine Pause im Test.

## 26.12.2026 · Lauf unter iOS 27 mit korrigierter Unterschrift

- Lauf [51922049445](https://github.com/tckwonka/VibeDesk/actions/runs/51922049445), macos-Label xcode-27, iPhone 18 Pro iOS 27.2 im Simulator. Bedienung 36 von 36, zweimal hintereinander. Fünf von fünf Monitorwechseln nach je 2 s. Berührungstest mit gemessenen Strichen bestanden. IPA SHA-256 `ab520821bac9ab386e06b34ffc6adf2c041a8f517f7145314b32ce6ea49e85a9`.
- Der Lauf endet mit **failure**, weil der Simulator der App beim Start mit angestecktem Monitor keinen meldete (BLOCKED). Der zweite Durchgang lief dadurch auch auf dem iPhone-Bildschirm. Die volle Bedienung auf dem Monitor ist für diesen Stand nicht belegt, zuletzt war sie es in Lauf 51755591969 mit 35 von 36.
- Download (3 s) und Web-App (1 s) ohne Pause. Gleichzeitig stand der ganze Mac nachweislich zwölfmal für 7 bis 54 s. Ein stehender Mac ist damit wieder die wahrscheinlichere Erklärung der früheren Pausen, bewiesen ist sie für jene Läufe nicht.
- Konsequenz: `test.sh` steckt den Monitor beim Start ein zweites Mal an, wenn die App ihn nicht sieht.

- Prüfung am PC: Beide Striche der Unterschrift sind im Bild vollständig, alle fünf Monitorbilder zeigen den Desktop. Die IPA startet auf dem emulierten iPhone und bleibt 30 s vorn. Der Start mit schon angestecktem Monitor und das echte iPhone bleiben offen.
