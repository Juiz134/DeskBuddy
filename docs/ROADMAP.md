# Funke – Plan für mehr Interaktion und Lebendigkeit

Stand: 05.12.2026.

## Entscheidungen (05.12.2026)

- **Nur PC, frei schwebender Desktop-Buddy.** Funke sitzt in einem transparenten, rahmenlosen Fenster direkt auf dem Windows-Desktop. Nur er ist sichtbar, und Klicks neben ihm gehen durch. Die iPhone-Ansicht ist entfernt.
  - **pywebview ist erlaubt** (`requirements.txt`: `pywebview==6.2.1`). Das bricht die frühere Regel „nur Standardbibliothek“. `start.cmd` richtet dafür eine `.venv` ein. Nur `--browser` (Testumgebung) kommt weiter ohne Pakete aus.
  - **Nichts verlässt den PC** (früher: „nichts verlässt das WLAN“). Der Server lauscht nur auf `127.0.0.1:8787` und prüft den Host-Header.
  - Standardwerte: kein Taskleisten-Knopf, dafür ein Tray-Icon (scheitert es, gibt es den Knopf als Rückfall). Standardgröße ist Mittel (130 px). Den Musik-Titel zeigt nur noch das Einstellungsfenster. Die Jahreszeit-Teilchen sind dezent und an. „Ausgeblendet“ wird über Neustarts gemerkt.
  - **„Ausweichen“** (Funke weicht dem Zeiger aus) ist gestrichen.
- **Keine Reaktion auf die Tastatur:** Funke soll eigene Szenen haben statt Tippen zu kommentieren. Der Tastatur-Hook ist entfernt. Der PC meldet nur noch, *ob* jemand da ist (Sekunden seit der letzten Eingabe).
- **Keine Worte:** Funke spricht nur „Funke-Sprache“ (Silben ohne Inhalt) und zeigt keinen Text.
- **Pausen-Hinweis: ja.** Funke darf aktiv mit dir interagieren.
- **Töne: ja**, abschaltbar, **standardmäßig an** (Nutzerwunsch 05.12.2026).
- **App-Erkennung: ja.** Gemeint ist der Prozessname der aktiven App, nur als Kategorie weitergegeben (noch offen).
- **Vertrautheit sinkt nie.** Abwesenheit kostet nie etwas, nach einer Pause freut er sich nur.
- **Vertrautheit nur über Verhalten sichtbar:** keine Zahl, kein Text, keine Anzeige.
- **Töne bleiben ein eigener Schritt** (Phase 2), nicht Teil von „Bindung & Optik“.
- ⊘ **Gegenstandslos seit „Nur PC“:**
  - **Bewegungssensoren** (Kippen/Schütteln): Sie waren durch fehlendes HTTPS blockiert und sind ohne iPhone entfallen.
  - **Kein HTTPS / Wake-Lock-Hinweis:** Das brauchte nur das iPhone im WLAN. Jetzt läuft alles über `127.0.0.1`, und der Hinweis ist entfernt.
  - **Modus „Nur Funke“:** Im Desktop-Fenster ist ohnehin nur Funke zu sehen. Der Schalter ist entfernt.

## Status

- ✅ **Phase 1 umgesetzt:** Szenen-System, Energie/Laune/Aufregung mit Tagesrhythmus und Gedächtnis, Begrüßung nach Pause, Streicheln, Kitzeln, Anstupsen, Langdrücken, Doppeltipp-Salto, eigene Szenen (niesen, Schluckauf, grübeln, schütteln, strecken, tagträumen, anschauen, seufzen, tanzen), „Nur Funke“ (inzwischen entfernt).
- ✅ **Bindung & Optik (05.12.2026):**
  - rundere Kopfform, größere und tiefere Augen mit Farbverlauf und Glanzlichtern, immer leichte Wangenröte, Kopfglanz (nicht im weißen Thema), sichtbares Atmen
  - Vertrautheit (`bond`, max. 0,06/Tag, gespeichert) mit freigeschalteten Szenen Kuckuck/Herzaugen/Angeben
  - seltene Tipp-Überraschungen (Herzchenregen, verlegen) und „Dahinschmelzen“ beim langen Streicheln
  - Rituale Morgengruß und Gute Nacht, Vorfreude (Warten auf dich, Aufhorchen)
  - Bugfix: Die Begrüßung wird beim Antippen nicht mehr vom Kichern überdeckt. Testparameter `&bond`, `&away`.
- ✅ **Phase 2 (Teil 1, 05.12.2026):**
  - **Töne** (`sound.js`): synthetisiert mit Web Audio, keine Dateien, Standard an. Nachts, bei Musik und im Fokus keine Leerlauf-Töne, im Schlaf still. Neue Leerlauf-Szene „plappern“ (`chatter`) in „Funke-Sprache“.
  - **Buddy-Hinweise** (`coach.js`): Pause nach 50 min (max. 2), Lob nach der Pause, Trinken, Augenpause, Feierabend-Winken, spätes Gähnen ab 23 Uhr. Jubel mit Konfetti an Geburtstag und Neujahr.
  - **Atem-Übung** (jetzt über das Menü, früher zwei Finger) und **Fokus-Modus** (15/25/50 min, Brille, Fortschrittsring, Jubel am Ende).
  - **Kostüme** (`season.js`) und **Hintergründe** (`backdrop.js`) nach Jahreszeit. Im Desktop-Fenster gibt es davon nur noch die Jahreszeit-Teilchen.
  - Testparameter `&date`, `&costume`, `&backdrop`, `&birthday`, `&work`, `&elapsed`, `&sound`, `?state=working`, `?state=focus`. Die Demo dauert jetzt 178 s.
- ✅ **Desktop-Buddy (05.12.2026):**
  - **Fenster:** transparent, immer im Vordergrund, ohne Taskleisten-Knopf, Klick-Durchlass neben dem Kopf. Größe Klein/Mittel/Groß (100/130/160 px), merkt sich Platz und Größe (`desk.json`). Startet rechts unten über der Taskleiste.
  - **Maus-Gesten:** Klick (kichern/anstupsen), Doppelklick (Salto), lange drücken, **Tragen** (baumelt, plumpst beim Absetzen), Streicheln und Kitzeln durch Drüberfahren ohne Klick. Der Blick folgt dem Zeiger genau, auch über mehrere Monitore.
  - **Menü** per Rechtsklick und Tray: Einstellungen, Atem-Übung, Fokus, Schlafen legen/Aufwecken, Ausblenden/Zeigen, Mit Windows starten, Beenden.
  - **Einstellungsfenster** (`?panel`) statt des Sheets auf dem Handy.
  - **Szenen** „Hallo“ beim Start (`arrive`), Abschied beim Beenden (`bye`), Tragen/Absetzen (`carry`/`land`).
  - **Automatisch:** Funke blendet sich bei Vollbild-Programmen aus, zeichnet im Schlaf mit 30 fps und gar nicht, wenn er ausgeblendet ist. Töne spielen ohne vorherigen Klick.
  - **Start:** `start.cmd` (ohne Konsole), `debug.cmd`, Einzelinstanz, Protokoll in `%LOCALAPPDATA%\DeskBuddy`, Autostart über `HKCU\…\Run` (Standard aus).
  - **Entfernt:** iPhone/Safari/WLAN, Wake Lock, „Nur Funke“, iPhone-Position, Zwei-Finger-Geste, Himmel als Hintergrund.
  - Python-Tests in `tests/`, Machbarkeitstest `tools/desk_spike.py`.
- ⏭️ Offene Punkte und der Rest von Phase 2 und 3 stehen unten (Tastenkürzel-Ideen sind gestrichen).

Ziel: Funke soll wirken, als hätte er **eigene Laune, ein Gedächtnis und einen Tagesrhythmus**, und man soll mit ihm **spielen** können. Weiterhin gilt: kein Text, keine Tasteninhalte, nichts verlässt den PC.

---

## Offen nach dem Desktop-Umbau

| Punkt | Was | Warum |
| --- | --- | --- |
| **Manuelle Prüfung** | Tray-Menü und Rechtsklick-Menü, Ausblenden bei Vollbild (Video, Spiel, PowerPoint), Autostart nach Neuanmeldung, Tragen/Streicheln/Kitzeln im echten Fenster, Aussehen in hellem und dunklem Windows-Thema, Monitorwechsel mit anderer Skalierung, Sperren/Entsperren, Themawechsel, Beenden mit Abschied | Die automatischen Tests laufen ohne Bildschirm und decken das echte Fenster nicht ab |
| **pywebview aktualisieren** | auf die erste Version mit offiziellem Transparenz-Fix für Windows umsteigen (PR #1903, gemergt, noch kein Release) und danach prüfen, ob der eigene DWM-Trick in `winstyle.py` entfallen kann | Weniger eigener ctypes-Code, Transparenz nicht mehr „nur auf manchen Systemen“ |

---

## 0. Grundlage (vor allem anderen) ✅

Damit die Ideen unten sauber hineinpassen, braucht das Gehirn zwei Bausteine:

| Baustein | Was | Warum |
| --- | --- | --- |
| **Szenen-System** | kleine Abläufe mit Zeitachse („niesen“: Augen zu → Kopf zurück → Ruck nach vorn → Blinzeln), die Ausdruck und Kopfbewegung für ein paar Sekunden übernehmen und dann sauber zurückgeben | Für Salto, Niesen, Kopfhörer-Abnehmen usw. braucht es echte Choreografie statt „Ausdruck für X Sekunden“ |
| **Innere Werte** | wenige langsame Zahlen: **Energie** (Tagesrhythmus, sinkt bei langem Arbeiten), **Laune** (steigt bei Zuwendung, sinkt bei Ignorieren), **Aufregung** (kurzfristig) | Daraus ergeben sich Blinzelrate, Tempo, Augenhelligkeit und Fidget-Auswahl, und Funke wirkt „gestimmt“ statt zufällig |

Umgesetzt in `buddy/brain.js`, `buddy/mood.js` und `buddy/scenes.js`.

## 1. Schnelle Gewinne – mehr Leben ohne neue Signale

| Idee | Wie es aussieht | Aufwand |
| --- | --- | --- |
| ✅ **Tagesrhythmus** | morgens langsamer, verschlafen blinzelnd; abends Augen weniger hell; nachts gähnt er öfter und schläft schneller ein | klein |
| ✅ **Begrüßung nach Pause** | nach > 5 min weg: freut sich („^ ^“, hüpft); nach > 1 h: erst verschlafen, dann großes Hallo | klein |
| ✅ **Mehr Leerlauf-Szenen** | niesen, Schluckauf, nach oben schauen und „grübeln“, Kopf schütteln, sich strecken, ins Leere starren und erschrecken | mittel (Szenen-System) |
| **Atem & Blinzeln an Musik koppeln** | bei Musik blinzelt er auf den Schlag; langsame Songs → ruhigeres Wippen | klein |
| **Augen „sprechen“** | Lichtintensität der Augen folgt der Laune; kurzes Aufleuchten bei Freude, Flackern bei Schreck | klein |
| **Blick-Gedächtnis** | war die Maus lange in einer Ecke, schaut er beim Umsehen öfter dorthin | klein |

## 2. Spielen mit der Maus

| Interaktion | Reaktion | Aufwand |
| --- | --- | --- |
| ✅ **Streicheln** (langsam über den Kopf fahren, ohne Klick) | Augen ^ ^, leises „Schnurren“, Herzchen; Laune steigt | klein |
| ✅ **Anstupsen** (Klick an die Seite) | Kopf kippt weg und federt zurück, kurz empört | klein |
| ✅ **Lange drücken** | wird gestaucht, presst die Augen zu; beim Loslassen „ploppt“ er hoch | klein |
| ✅ **Doppelklick** | Salto | mittel |
| ✅ **Kitzeln** (schnelles Hin und Her über dem Kopf) | kichert, windet sich | klein |
| ✅ **Tragen** (mit gedrückter Taste ziehen) | Fenster folgt, er baumelt gegen die Zugrichtung und plumpst beim Absetzen | mittel |
| ✅ **Atem-Übung** | über das Menü (früher: zwei Finger halten) | erledigt |
| **Beim Tragen schütteln** (Idee, Ersatz für „Handy schütteln“) | schwindelig: Spiralaugen, taumelt nach. Das Tempo kommt schon über `drag {vx, vy}` | mittel |
| ⊘ **Handy kippen** (Gyro), ⊘ **Handy schütteln** | gegenstandslos, kein iPhone mehr | – |

## 3. Mehr vom PC mitbekommen

Alle Signale bleiben **grob**: nur Kategorien, nie Inhalte.

| Signal | Reaktion | Aufwand |
| --- | --- | --- |
| **Mausklicks & Scrollen** | Klick → kurzes Augenzucken; Scrollen → Augen rollen hoch/runter. Noch sinnvoll, aber nur selten und dezent, damit er nicht jedes Klicken kommentiert (wie bei der Tastatur-Entscheidung). Klicks auf Funke selbst ausnehmen | klein |
| **Art der aktiven App** (Editor, Browser, Spiel, Videocall, Musik) aus dem Prozessnamen, kein Fenstertitel | Editor → „Arbeitsmodus“; Spiel → aufgeregt, feuert an; Videocall → wird leise, bewegt sich kaum. Vollbild-Spiele und -Präsentationen sind schon abgedeckt (Funke blendet sich aus) | mittel |
| **PC-Last** (CPU hoch, z. B. beim Kompilieren) | schwitzt, Augen drehen sich wie Ladekreise | klein |
| ✅ **Lange Arbeit am Stück** | nach ~50 min: streckt sich demonstrativ, schaut dich an. Sanfter Pausen-Hinweis (abschaltbar), dazu Lob, Trinken, Augenpause, Feierabend, spätes Gähnen | klein |
| **Systemsound / Fehler-Ping** | zuckt zusammen | mittel |

## 4. Musik vertiefen

| Idee | Wie | Aufwand |
| --- | --- | --- |
| **Tempo erkennen** (BPM aus den Pegelspitzen) | langsam → schunkeln seitlich; mittel → wippen; schnell → kurzes Headbangen | mittel |
| **Lautstärke** | Augen und Hörer-Licht leuchten mit dem Pegel | klein |
| **Pause** | Kopfhörer rutschen auf den „Hals“ statt zu verschwinden; bei Weiter wieder hoch | mittel |
| **Song mehrmals übersprungen** | skeptischer Blick („wählerisch heute?“) | klein |
| **Lieblingssong** (läuft oft) | besonders große Freude beim Erkennen | klein (Zähler im WebView2-Speicher) |
| **Ruhige Musik + lange Inaktivität** | schläft mit Kopfhörern ein | klein |

## 5. Persönlichkeit & Einstellungen

- **Charakter-Regler** im Einstellungsfenster: *ruhig ↔ verspielt* (steuert Fidget-Häufigkeit und Bewegungsstärke).
- **Funke-Name änderbar** (für Tray-Tooltip und Fenstertitel; Begrüßungen bleiben ohne Worte).
- ✅ **Töne**: kleine Piep- und Summ-Laute (Web Audio, abschaltbar, standardmäßig **an**, Nutzerwunsch 05.12.2026). Erledigt.
- **„Nicht stören“**: Funke bleibt ruhig, nur Blinzeln und Blick. Teilweise abgedeckt durch den Fokus-Modus (keine eigenen Szenen außer Nicken, keine Hinweise, Töne gedämpft), durch „Schlafen legen“ und durch „Ausblenden“.

---

## Vorgeschlagene Reihenfolge

| Phase | Inhalt | Ergebnis |
| --- | --- | --- |
| **1** | ✅ Grundlage (Szenen + innere Werte), Tagesrhythmus, Begrüßung, Streicheln/Anstupsen/Langdrücken, neue Leerlauf-Szenen | Funke wirkt spürbar „gestimmt“ und lässt sich anfassen |
| **2** | ✅ Töne (abschaltbar), ✅ Pausen-Hinweis (+ Buddy-Hinweise, Atem, Fokus, Kostüme, Hintergründe). Offen: Klicks/Scrollen, Tempo-Erkennung, Kopfhörer auf den Hals | Funke klingt und wirkt „verstanden“ |
| **Desktop** | ✅ frei schwebendes Fenster, Maus-Gesten mit Tragen, Menü/Tray, Einstellungsfenster, Vollbild-Ausblenden, Autostart. Offen: manuelle Prüfung, pywebview-Update | Funke lebt direkt auf dem Desktop |
| **3** | App-Kategorie, PC-Last, Charakter-Regler, Schütteln beim Tragen (⊘ Gyro entfällt) | voller Begleiter |

Jede Phase bekommt Testzustände (`?state=…`, `?scene=…`) und Einträge im Demo-Modus, damit man alles im Browser sehen kann, ohne das Fenster zu starten (`py -3 -m deskbuddy --browser`, dann `http://localhost:8787/?desk&demo`).
