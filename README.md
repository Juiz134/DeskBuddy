# DeskBuddy

**Funke** ist ein kleiner Roboter-Kopf, der frei auf deinem Windows-Desktop schwebt. Er schaut deiner Maus nach, hat eigene Launen und Macken (niest, grübelt, tagträumt, streckt sich) und freut sich, wenn du ihn streichelst. Du kannst ihn mit der Maus herumtragen. Läuft Spotify, setzt er Kopfhörer auf und wippt im Takt, und wenn du weg bist, schläft er ein. Er piept und plappert leise in seiner Robotersprache, erinnert sanft an Pausen, Wasser und Feierabend, atmet mit dir, hält beim Fokussieren mit und trägt je nach Jahreszeit ein Kostüm.

Funke läuft nur auf dem PC. Die frühere iPhone-Ansicht gibt es nicht mehr.

## Aussehen

Zu sehen ist nur Funke selbst: Kopf, Schatten, Teilchen und Kostüm. Dahinter scheint der Desktop durch. Klicks neben ihm gehen an die Fenster darunter.

- **Immer im Vordergrund.** Statt eines Taskleisten-Knopfs gibt es ein Tray-Icon „Funke“.
- **Platz:** Beim ersten Start sitzt er rechts unten knapp über der Taskleiste. Wohin du ihn trägst, merkt er sich. Sein Kopf bleibt immer im Arbeitsbereich des Monitors.
- **Größe:** Klein, Mittel (Standard) oder Groß, also 100, 130 oder 160 px Kopfbreite. Die Werte wachsen mit der Windows-Anzeigeskalierung. Trägst du ihn auf einen Monitor mit anderer Skalierung, passt er seine Größe an.
- **Kommen und Gehen:** Beim Start taucht er von unten auf und winkt („Hallo“). Beim Beenden winkt er und sinkt nach unten weg.

Der Kopf ist fast rund und hat leuchtende Kapsel-Augen. Gefühle zeigt er über die Lidkanten der Augen statt über Brauen.

- **Augen:** groß, nah beieinander und etwas unter der Kopfmitte (Kindchenschema). Offene Augen haben einen Farbverlauf (oben hell, unten in der Themenfarbe) und zwei Glanzlichter. Bei ^ ^, ‿ und > < gibt es keine.
- **Wangen:** immer ein Hauch Röte, bei Freude deutlich mehr.
- **Kopfglanz:** ein weicher Lichtfleck oben links (bei Graphit und Aurora, nicht im weißen Thema).
- **Atmen:** Der Kopf wird ganz leicht höher und schmaler, im Schlaf langsamer und tiefer. Ist „Bewegung reduzieren“ aktiv (`prefers-reduced-motion`, in Windows: Animationseffekte aus), sieht man ihn nicht atmen.

Die Maße stehen oben in `web/js/buddy/render.js`, nämlich Form (`HEAD_ASPECT` = Höhe/Breite, `SQUIRCLE_N`: kleiner = runder) und Gesicht (`EYE_Y`, `EYE_R`, `EYE_H`, `EYE_GAP`, `MOUTH_DY`, `BLUSH_DX`/`BLUSH_DY`). Die Kopfgrößen stehen in `deskbuddy/config.py` (`DESK_SIZES`). Das Fenster-Layout in Kopfbreiten steht dort ebenfalls (`DESK_W_U` usw.) und muss zu `DESK` in `web/js/config.js` passen. Die Farben für Augenverlauf, Glanzlichter und Kopfglanz pro Thema stehen in `web/js/config.js` (`eyeDeep`, `catch`, `gloss`).

Was als Nächstes geplant ist: [docs/ROADMAP.md](docs/ROADMAP.md).

## Starten

Du brauchst Windows 10 oder 11 mit der Microsoft-Edge-**WebView2**-Laufzeit und Python 3 mit dem Launcher `py`.

1. `start.cmd` doppelklicken.
   - Beim ersten Mal legt die Datei `.venv` an und installiert `pywebview==6.2.1` aus `requirements.txt` (dafür braucht es Internet). Ändert sich `requirements.txt`, wird erneut installiert. Verglichen wird dafür mit `.venv\req.stamp`.
   - Danach startet Funke ohne Konsolenfenster (`.venv\Scripts\pythonw.exe funke.pyw`).
2. Funke erscheint rechts unten. Startest du ihn noch einmal, holt das nur die laufende Funke zurück, auch wenn sie ausgeblendet war. Es läuft immer nur eine Instanz.

| Aufruf | Was |
| --- | --- |
| `start.cmd` | normaler Start, ohne Konsole |
| `debug.cmd` (= `start.cmd debug`) | mit Konsole und Entwicklerwerkzeugen |
| `.venv\Scripts\python.exe -m deskbuddy --opaque` | deckendes Fenster ohne Klick-Durchlass, als Notlösung, falls die Transparenz nicht klappt |
| `py -3 -m deskbuddy --browser` | nur der Server, ohne pywebview und ohne Pakete; Ansicht im Browser unter `http://localhost:8787/?desk` (siehe [Testen](#testen)) |

Die Schalter lassen sich kombinieren, z. B. `.venv\Scripts\python.exe -m deskbuddy --debug --opaque`.

**Daten und Protokoll** liegen in `%LOCALAPPDATA%\DeskBuddy`, nicht im Projektordner:

| Was | Inhalt |
| --- | --- |
| `WebView2\` | Browser-Profil des Fensters: Laune, Vertrautheit, Rituale, Fokus und alle Einstellungen aus dem Einstellungsfenster |
| `desk.json` | Platz (Kopfmitte), Größe und ob Funke ausgeblendet ist, z. B. `{"head": [2380, 1290], "size": "m", "hidden": false}` |
| `work-items.json` | Aufgaben, Notizen und einmalige Erinnerungen; bleibt lokal auf diesem PC |
| `deskbuddy.log` | Protokoll (max. 1 MB, 2 ältere Dateien). Fatale Startfehler (Port belegt, pywebview oder WebView2 fehlt) erscheinen zusätzlich als Meldungsfenster. |

**Datenschutz:** Der Server lauscht nur auf `127.0.0.1:8787` und beantwortet nur Anfragen an `127.0.0.1:8787` oder `localhost:8787` (sonst 403). Deshalb fragt die Firewall nicht nach, und nichts verlässt den PC. Texteingaben werden nicht mitgelesen; für den Schnellzugriff erkennt Windows nur die Tastenkombination `Strg+Alt+Leertaste`.
Notiz- und Aufgabentexte werden nicht analysiert und nicht übertragen. Funke verwendet dafür keine KI.

## Bedienen

### Mit der Maus

| Du … | Funke … |
| --- | --- |
| klickst auf die Kopfmitte | kichert, Herzchen. Selten (ca. 12 %, bei mehr Vertrautheit etwas öfter, höchstens alle 20 s) kommt stattdessen eine Überraschung: **Herzchenregen** oder er schaut **verlegen** zur Seite |
| klickst an die Kopfseite | wird angestupst und kippt weg. Beim dritten Mal kurz hintereinander ist er genervt |
| doppelklickst | macht einen **Salto** |
| drückst lange (≥ 0,45 s) | wird zusammengedrückt (> <) und „ploppt“ beim Loslassen hoch |
| ziehst mit gedrückter Taste | wird **getragen**: Augen groß, baumelt gegen die Zugrichtung, plumpst beim Absetzen. Zählt als Zuwendung |
| fährst langsam über den Kopf (ohne Klick) | wird **gestreichelt**: schließt genießerisch die Augen, „schnurrt“, Herzchen, Laune steigt. Nach ein paar Sekunden **schmilzt** er dahin (Augen halb zu, größere Herzen), nach 6 s kommt ein Schwung großer Herzen und Funken |
| fährst schnell hin und her (ohne Klick) | wird gekitzelt und windet sich lachend |
| klickst rechts | öffnet das [Menü](#menü) |

- Kurz über ihn hinwegfahren zählt nicht als Streicheln. Das beginnt erst nach 0,25 s und 24 px Weg über dem Kopf.
- Fährst du mit gedrückter Taste über ihn (z. B. beim Verschieben eines Fensters), bleibt er durchlässig.
- Hat er gerade geschlafen oder warst du länger weg, begrüßt er dich beim ersten Klick oder Doppelklick. Kichern oder Salto kommen dann nicht dazu.

Sein Blick folgt dem Mauszeiger genau, auch über mehrere Monitore, denn er schaut vom Kopf aus in Richtung Zeiger.

### Menü

Ein Rechtsklick auf Funke und ein Rechtsklick aufs Tray-Icon öffnen dasselbe Menü. Ein Linksklick aufs Tray-Icon blendet Funke aus oder wieder ein.

| Eintrag | Was |
| --- | --- |
| **Einstellungen…** | öffnet das [Einstellungsfenster](#einstellungsfenster) |
| **Arbeit** | Aufgaben & Notizen ansehen, eine Aufgabe hinzufügen oder eine Notiz festhalten |
| Atem-Übung (1 min) | startet die [Atem-Übung](#atem-übung-und-fokus), ein zweites Mal beendet sie |
| Fokus starten (25 min) / Fokus beenden | die Dauer kommt aus den Einstellungen |
| Schlafen legen / Aufwecken | Er schläft dann trotz Arbeit am PC und trotz Musik. Ein Klick, Streicheln oder Tragen weckt ihn, ebenso „Aufwecken“ |
| Ausblenden / Zeigen | Wird über einen Neustart hinweg gemerkt. Atem-Übung und Fokus holen ihn zurück |
| Mit Windows starten (✓) | siehe unten |
| Beenden | Er winkt zum Abschied, dann schließt alles. Alt+F4 auf Funke macht dasselbe |

**Schnellzugriff:** `Strg+Alt+Leertaste` öffnet den Bereich „Arbeit“. Ist die Tastenkombination bereits belegt, bleibt der Zugriff über das Tray-Menü verfügbar.

### Einstellungsfenster

Das Fenster heißt „Funke – Einstellungen“ und ist ein normales Fenster. Das X versteckt es nur. Der Bereich **Arbeit** enthält Aufgaben und Notizen.

| Einstellung | Standard | Was |
| --- | --- | --- |
| Status | – | Verbindung und Quellen: Maus, Da sein, Spotify („spielt „Titel““, „pausiert“, „App ist zu“) |
| Größe | Mittel | Klein / Mittel / Groß. Die Kopfmitte bleibt dabei, wo sie ist |
| Farbe | Graphit | Graphit, Weiß oder Aurora |
| Kostüm | Automatisch | Automatisch (nach Jahreszeit), Aus oder ein festes Kostüm |
| Geburtstag (optional) | leer | nur Monat und Tag (`MM-TT`), bleibt auf diesem PC. „Löschen“ entfernt ihn |
| Töne | an | Es gilt die Windows-Lautstärke, siehe [Töne](#töne) |
| Jahreszeit-Teilchen | an | ein paar Schneeflocken, Blüten, Blätter oder Glühwürmchen um Funke, siehe [Kostüme](#kostüme-und-jahreszeit-teilchen) |
| Buddy-Hinweise | an | Pausen, Trinken, Augenpausen. Darunter steht die Feierabend-Zeit (Standard 18:00) |
| Zusammen | 25 min | Fokus-Dauer 15/25/50 min, „Atem-Übung (1 min)“, „Fokus starten“/„Fokus beenden“ |
| Mit Windows starten | aus | wie im Menü |
| Funke ausblenden / zeigen, Beenden | – | wie im Menü |

Einstellungen gelten sofort, auch für die laufende Funke.

### Aufgaben und Notizen

Im Bereich „Arbeit“ kannst du Aufgaben und Notizen anlegen, bearbeiten und löschen. Aufgaben lassen sich abhaken und optional mit einer einmaligen Erinnerung versehen. Eine fällige Erinnerung erscheint als Windows-Hinweis im Tray; ein Klick darauf öffnet die Aufgabenliste. Dort kannst du die Aufgabe erledigen oder die Erinnerung um 10 Minuten verschieben. Während Fokus, Vollbild oder wenn Funke ausgeblendet ist, wartet die Erinnerung. Ist Funke beendet, zeigt er fällige Erinnerungen nach dem nächsten Start an.

Die Daten liegen lokal in `%LOCALAPPDATA%\DeskBuddy\work-items.json`. Im Browser-Testmodus werden sie stattdessen im lokalen Browser-Profil gespeichert.

**Mit Windows starten** schreibt unter `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` den Wert `DeskBuddy`, z. B. `"C:\…\DeskBuddy\.venv\Scripts\pythonw.exe" "C:\…\DeskBuddy\funke.pyw"`. Hast du den Projektordner verschoben, wird ein vorhandener Eintrag beim nächsten Start auf die neuen Pfade gebracht.

### Automatisch

- **Vollbild:** Läuft ein Spiel, Video oder eine Präsentation im Vollbild, verschwindet Funke von selbst und kommt danach wieder. Geprüft wird alle 2 s über Windows (`SHQueryUserNotificationState`) und darüber, ob das Fenster im Vordergrund genau Funkes Monitor füllt.
- **Strom sparen:** Im Schlaf zeichnet er nur 30 Bilder/s, ausgeblendet gar nicht.
- **Töne** spielen im Funke-Fenster sofort, ohne vorherigen Klick.

## Was Funke macht

### Von sich aus

Funke hat **Energie** und **Laune**. Die Energie folgt einem Tagesrhythmus: morgens verschlafen, nach dem Mittag ein Tief, abends und nachts müde. Die Laune steigt, wenn du dich kümmerst, sinkt bei Ärger und pendelt sich langsam auf einen Ruhewert ein. Sie wird gespeichert. Warst du weg, hat sie sich beim nächsten Start entsprechend weit eingependelt. Beides bestimmt, wie oft und welche eigenen Szenen er spielt, wie hell seine Augen leuchten, wie oft er blinzelt und wie schnell er müde wird.

Eigene Szenen: zwinkern, summen, wackeln, gähnen, **niesen**, **Schluckauf**, **grübeln** (mit „?“ und Geistesblitz „!“), sich schütteln, **strecken**, **tagträumen** und erschrecken, dich anschauen und lächeln, seufzen (schlechte Laune), **tanzen** (gute Laune und fit) und **plappern**. Beim Plappern bewegt sich der Mund und er spricht „Funke-Sprache“, öfter bei guter Laune.

### Vertrautheit

Funke merkt sich, wie vertraut ihr seid (**bond**, 0 bis 1, gespeichert zusammen mit Laune und Ritualen). Sie wächst durch Klicken, Doppelklicken, Streicheln, Kitzeln, Tragen und Begrüßungen. Je vertrauter ihr seid, desto langsamer wächst sie, höchstens um 0,06 pro Tag. Sie **sinkt nie**.

Zu sehen ist sie nur am Verhalten, nicht als Zahl:

- etwas mehr Wangenröte, und er schaut dich öfter an
- mehr Herzchen bei der Begrüßung, öfter seltene Klick-Überraschungen
- neue eigene Szenen: **Kuckuck** (ab 0,15: versteckt sich, dann „Kuckuck!“), **Herzaugen** (ab 0,35: schaut dich an und strahlt, Herzchen), **Angeben** (ab 0,6, nur bei guter Laune und fit: Salto aus eigenem Antrieb, dann stolzer Blick)

**Grundsatz: Abwesenheit kostet nie etwas.** Er wird nicht traurig, verliert keine Vertrautheit und schimpft nicht. Nach einer Pause freut er sich nur.

### Rituale und Vorfreude

- **Morgengruß:** erstes Wiedersehen zwischen 5 und 11:30 Uhr, wenn du mehr als 1 h weg warst oder er geschlafen hat. Er ist verschlafen, gähnt, streckt sich, dann kommt ein großes Hallo mit Funken. Einmal pro Tag.
- **Gute Nacht:** zwischen 21:30 und 4 Uhr, kurz bevor er einschläft. Er lächelt dich an, Herzchen, gähnt, Augen zu. Einmal pro Nacht, nicht während Musik läuft.
- **Warten auf dich:** Nach mehr als 18 s ohne Eingabe (und noch nicht müde) schaut er einmal erwartungsvoll zur Mitte deines Bildschirms. Einmal pro Pause.
- **Aufhorchen:** Kommst du danach zurück, ohne dass es eine Begrüßung gibt, strahlt er kurz. Höchstens alle 10 min.

### Mit deinem PC

| Du … | Funke … |
| --- | --- |
| bewegst die Maus | schaut dem Zeiger nach und dreht den Kopf leicht mit |
| arbeitest (irgendeine Eingabe) | weiß, dass du da bist, und schläft nicht ein. Auf einzelne Tasten reagiert er **nicht** |
| kommst nach mehr als 5 min zurück | begrüßt dich. Nach mehr als 1 h oder wenn er geschlafen hat, ist er erst verschlafen, dann kommt ein großes Hallo (morgens der Morgengruß). Je länger du weg warst und je vertrauter ihr seid, desto mehr Herzchen |
| startest Spotify | „Ooh!“, setzt Kopfhörer auf und wippt im Takt. Bei jedem Schlag läuft ein Lichtring vom Kopf weg. Den Titel zeigt das Einstellungsfenster („spielt …“) |
| machst nichts | wird nach ~45 s müde und schläft nach ~75 s ein (abends schneller) |

**Datenschutz:** Der PC liest keine Texteingaben, nur *wie lange* die letzte Eingabe her ist (Windows `GetLastInputInfo`) und die ausdrücklich registrierte Tastenkombination `Strg+Alt+Leertaste`.

**Spotify** wird über den Fenstertitel der Desktop-App erkannt, ohne Login. Den Takt misst Funke am Lautstärkepegel des Standard-Ausgabegeräts. Klappt das nicht, schätzt er einen gemütlichen Takt.

### Töne

Kleine Roboterlaute, live mit Web Audio erzeugt (keine Tondateien, `web/js/buddy/sound.js`). Sie sind standardmäßig **an**. Es gilt die Windows-Lautstärke.

- Im Funke-Fenster sind die Töne sofort hörbar. In der Browser-Ansicht hört man sie erst nach dem ersten Klick.
- **Nachts (22–7 Uhr), bei Musik und im Fokus:** keine Leerlauf-Töne, Berührungstöne leiser. Im Schlaf ganz still.
- Mindestabstände: Derselbe Ton kommt nicht ständig. Höchstens ein Leerlauf-Ton alle 20 s, Plappern höchstens alle 90 s, höchstens 6 Töne gleichzeitig.

| Ton | Wann |
| --- | --- |
| `chirp` (Zwitschern) | Hallo beim Start, Abschied, Begrüßung, Aufhorchen, Herzchenregen, Winken, Pausen-Hinweis |
| `giggle` | Kichern, Kitzeln |
| `purr` | Schnurren beim Streicheln (leiser, wenn er dahinschmilzt) |
| `wiii` | Salto, Angeben |
| `plop` | Loslassen nach Langdrücken, Absetzen nach dem Tragen |
| `startle` | Anstupsen, Erschrecken nach dem Tagtraum |
| `sneeze`, `hic`, `yawn`, `hum` | Niesen, Schluckauf, Gähnen, Summen (auch Gute Nacht) |
| `babble` | „Funke-Sprache“ ohne Worte: Silbenzahl und Tonhöhe folgen der Laune, eine Frage geht am Ende hoch (Plappern, manchmal beim Anschauen/Herzaugen, Pausen-Hinweis) |
| `gulp` | Schlucken beim Trink-Hinweis |
| `fanfare` | Jubel (Geburtstag, Neujahr, Fokus geschafft) |
| `breathIn`, `breathOut` | leiser Ton zur Atem-Übung |

### Buddy-Hinweise

Schalter „Buddy-Hinweise“ (Standard an, `web/js/buddy/coach.js`). Funke zählt dafür **nur Signale vom PC**, also Anwesenheit und Mauszeiger. Klicks, Streicheln oder Tragen zählen nicht extra. Kommt länger als 10 s kein Signal vom PC-Teil, gibt es keine Hinweise.

| Hinweis | Wann | Funke … |
| --- | --- | --- |
| **Pause** | nach 50 min am Stück, ein zweites Mal nach 75 min, höchstens 2 pro Sitzung | streckt sich, schaut dich fragend an, nickt |
| **Lob** | du kommst nach ≥ 5 min Pause zurück und hast vorher ≥ 30 min gearbeitet oder einen Pausen-Hinweis bekommen | freut sich stolz, Funken und Herzchen (der Morgengruß hat Vorrang) |
| **Trinken** | etwa alle 60 min aktiver Arbeit | trinkt aus einem kleinen Glas, schluckt hörbar |
| **Augenpause** | alle 20 min | schaut 20 s still in die Ferne. Bei Musik wird sie aufgeschoben (nach 10 min ausgelassen). Eine Berührung unterbricht sie |
| **Feierabend** | ab der Feierabend-Zeit (Standard 18:00) für 3 h, einmal pro Tag, nur wenn du am PC arbeitest | winkt dir mit einer kleinen Hand |
| **Spät** | 23–4 Uhr, alle 20 min, solange du arbeitest | gähnt demonstrativ. Andere Hinweise ruhen dann |

Zwischen zwei Hinweisen liegen mindestens 4 min. Es gibt keine Hinweise, während er schläft, müde ist, im Fokus ist oder während du ihn berührst. Eine Pause von mehr als 5 min startet eine neue Sitzung.

Außerdem jubelt er mit **Konfetti** einmal an deinem **Geburtstag** (im Einstellungsfenster eingetragen) und an **Neujahr** (1.1., 0:00–0:30 Uhr).

### Atem-Übung und Fokus

**Atem-Übung:** Starten kannst du sie im Menü oder im Einstellungsfenster („Atem-Übung (1 min)“). Sie dauert 1 min, jeweils 4 s ein und 6 s aus. Beim Einatmen wächst der Kopf (bei „Bewegung reduzieren“ nur halb so stark), die Augen leuchten heller, dazu kommt ein leiser Ton. Ein Klick auf Funke oder der Menüeintrag beendet sie. Danach zeigt er ein zufriedenes Herz.

**Fokus-Modus:** Dauer wählen (15/25/50 min) und „Fokus starten“ (Menü oder Einstellungsfenster). Funke trägt eine Brille, am Boden läuft ein Fortschrittsring. Es gibt keine eigenen Szenen außer gelegentlichem aufmunterndem Nicken (alle 2–4 min) und keine Buddy-Hinweise. Die Töne sind gedämpft, und er wird viel später müde. Am Ende jubelt er mit Konfetti. Der Fokus übersteht einen Neustart von Funke. „Fokus beenden“ bricht ohne Jubel ab.

### Kostüme und Jahreszeit-Teilchen

Bei „Kostüm: Automatisch“ und eingeschalteten „Jahreszeit-Teilchen“ gilt (`web/js/buddy/season.js`, `backdrop.js`):

| Zeitraum | Kostüm | Teilchen um Funke |
| --- | --- | --- |
| Geburtstag | Partyhut | (wie die Jahreszeit) |
| 31.12. und 1.1. | Partyhut | keine |
| 20.–31.10. | Kürbismütze | ein paar Blätter |
| Ostersonntag ± 7 Tage | Hasenohren | Blütenblätter |
| 1.–30.12. | Weihnachtsmütze mit Schal | Schnee |
| März–Mai | Blüte | Blütenblätter |
| Juni–August | Sonnenbrille auf der Stirn (nur 8–20 Uhr) | Glühwürmchen (nur 19–5 Uhr) |
| 1.–14.9. | – | Glühwürmchen (19–5 Uhr) |
| 15.9.–30.11. | – | Blätter |
| Januar, Februar | – | keine |

Bei Überschneidungen gilt die Reihenfolge der Tabelle (z. B. Geburtstag am 24.12.: Partyhut, dazu Schnee). Die Sonnenbrille trägt er nicht, wenn er schläft, müde ist oder die Fokus-Brille aufhat.

Es sind nur wenige Teilchen: höchstens 8 Schneeflocken oder 4 Blüten, Blätter oder Glühwürmchen (`BACKDROP.deskMax` in `web/js/config.js`). Es gibt keinen Himmel, kein Feuerwerk und keine Fledermäuse. Bei „Bewegung reduzieren“ sind es halb so viele, und im Schlaf fallen sie langsamer und nur halb so dicht. Nur die Browser-Ansicht ohne `?desk` zeigt noch den vollen Hintergrund (Himmel nach Uhrzeit, Sterne, Feuerwerk, Fledermäuse).

## Projektstruktur

```
start.cmd                 Start per Doppelklick: richtet .venv ein, startet ohne Konsole
debug.cmd                 Start mit Konsole und Entwicklerwerkzeugen
funke.pyw                 Einstieg für pythonw.exe (ohne Konsolenfenster)
requirements.txt          pywebview==6.2.1
deskbuddy/                PC-Teil (Python; Fenster mit pywebview, --browser nur Standardbibliothek)
  __main__.py             Einstieg: Schalter, Einzelinstanz, Quellen, Server, Fenster
  config.py               Port, Datenordner, Abtastraten, Kopfgrößen, Fenster-Layout
  work_items.py           lokale Aufgaben, Notizen und einmalige Erinnerungen
  app_log.py              Protokoll nach %LOCALAPPDATA%\DeskBuddy\deskbuddy.log, Fehlerfenster
  hub.py                  verteilt Ereignisse an alle verbundenen Fenster
  webserver.py            liefert web/ aus (nur 127.0.0.1, Host-Prüfung), streamt /events (SSE)
  desk/                   das schwebende Fenster
    window.py             pywebview-Fenster, Einstellungsfenster, Zeigen/Ausblenden, Beenden
    winstyle.py           Fensterstile, DWM-Transparenz, Monitor-Abfragen (ctypes)
    msgwin.py             verstecktes Fenster für System-Nachrichten (Thema, Entsperren, Monitore)
    tray.py               Tray-Icon und Menü
    api.py                JS → Python (window.pywebview.api)
    tracker.py            60 Hz: Zeiger → Blick, Klick-Durchlass, Tragen, Größe, Vollbild
    geometry.py           reine Rechenfunktionen (testbar)
    state.py              desk.json lesen/schreiben
    instance.py           Einzelinstanz (zweiter Start holt Funke nach vorn)
    autostart.py          „Mit Windows starten“ (Registry)
  sources/
    mouse.py              Mausposition (0..1), nur bei --browser
    presence.py           Sekunden seit der letzten Eingabe (keine Inhalte)
    spotify.py            läuft gerade? Titel/Künstler aus dem Fenstertitel
    audio.py              Lautstärkepegel für den Takt (Windows Core Audio)
    win32.py              gemeinsame ctypes-Helfer, DPI
web/                      Funke selbst (HTML/CSS/JS, ES-Module, kein Build)
  index.html              ?panel = Einstellungsfenster, sonst Funke
  funke.ico               Icon für Tray und Fenster
  css/app.css
  js/
    main.js               Einstieg und Animationsschleife
    desk.js               Zugang zur Python-Seite, Bildtakt (Pause, 30 fps im Schlaf)
    panel.js              Einstellungsfenster
    work.js               Aufgaben- und Notizverwaltung
    config.js             Zeiten, Fenster-Maße, Farbthemen
    connection.js         Ereignisse vom PC, Demo- und Testmodus
    gestures.js           Maus-Gesten (klicken, streicheln, kitzeln, drücken, tragen, Rechtsklick)
    ui.js                 Einstellungs-Sheet, Statusliste, „Läuft gerade“ (nur Browser)
    util.js               Mathe-Helfer, Uhr
    buddy/
      brain.js            Gehirn: verbindet Signale, Laune und Szenen zu einem Ausdruck; Atem-Übung, Fokus, Tragen, Blick
      mood.js             Energie (Tagesrhythmus), Laune, Aufregung, Gedächtnis
      scenes.js           alle Szenen mit Zeitachse (eigene + Reaktionen)
      render.js           zeichnet Kopf, Augen, Kopfhörer, Brille, Glas, Hand, Kostüme, Effekte
      particles.js        Zzz, Noten, Funken, Herzchen, Takt-Ringe, Sprechblasen, Konfetti
      sound.js            Töne (Web Audio, synthetisiert) und Lautstärke-Politik
      coach.js            Buddy-Hinweise: Arbeitszeit, Pause, Trinken, Augen, Feierabend
      season.js           Kostüm und Teilchen nach Datum (inkl. Ostern)
      backdrop.js         Jahreszeit-Teilchen (im Browser auch Himmel, Feuerwerk …)
tests/                    Python-Tests (unittest)
tools/
  desk_spike.py           Machbarkeitstest Transparenz/Klick-Durchlass
  make_icon.py            erzeugt web/funke.ico
```

**Eine neue Szene** ist ein Eintrag in `SCENES` in `scenes.js` mit einer Dauer, bei Leerlauf-Szenen einem Gewicht (abhängig von Laune/Energie), optionalen Ereignissen und Tönen zu Zeitpunkten und einer `pose(t)`, die Ausdruck und Kopfbewegung liefert. Beispiel für Töne: `sound: [[0.25, 'hic'], [1.0, 'hic']]`.

### Ereignisse vom PC (`/events`)

| Ereignis | Daten | Wann |
| --- | --- | --- |
| `hello` | `{mouse, presence, spotify, audio}` | beim Verbinden: welche Quellen laufen |
| `cursor` | `{x, y, wx, wy}` | Maus oder Fenster bewegt. `x, y` 0..1 über alle Monitore, `wx, wy` in CSS px relativ zur linken oberen Fensterecke (nur im Fenster) |
| `desk` | `{scale, mcx, mcy}` | Mitte des Monitor-Arbeitsbereichs relativ zum Fenster. Das erste Mal löst „Hallo“ aus |
| `drag` | `{active, vx, vy}` | beim Tragen (Fenstertempo in CSS px/s), `active: false` beim Absetzen |
| `action` | `{name, arg}` | aus Menü/Einstellungsfenster: Atemübung, Fokus, Schlafen/Aufwecken und Schnellzugriff auf Arbeit |
| `workItemsChanged` | `{}` | Aufgaben oder Notizen wurden gespeichert; verbundene Einstellungsfenster laden sie bei Bedarf erneut |
| `workRequest` | `{kind}` | Bereich „Arbeit“ öffnen und optional Aufgabe/Notiz fokussieren |
| `workReminder` | `{id}` | eine einmalige Erinnerung wurde angezeigt |
| `setting` | `{key, value}` | Einstellung aus dem Einstellungsfenster, z. B. `{"key": "theme", "value": "aurora"}` |
| `visibility` | `{visible, hidden}` | ausgeblendet (Nutzer oder Vollbild) bzw. wieder da |
| `status` | `{focus, asleep, focusMin}` | Stand von Funke, für Menü und Einstellungsfenster |
| `presence` | `{idle}` (Sekunden) | jede Sekunde |
| `music` | `{playing, title, artist, closed?}` | Spotify-Status geändert (auch beim Verbinden) |
| `level` | `{v}` (0..1) | Pegel, ~30×/s solange Musik läuft |

In die andere Richtung ruft die Web-Seite über `window.pywebview.api` unter anderem `head`, `drag`, `menu_model`, `status`, `setting`, `action`, `get_state`, `get_work_items`, `save_work_items`, `take_work_request` und `diag` auf (`deskbuddy/desk/api.py`). Im normalen Browser fehlt diese API; Aufgaben und Notizen werden dort getrennt im Browserprofil gespeichert.

## Testen

**Python-Tests** (ohne Bildschirm, im Projektordner):

```
.venv\Scripts\python.exe -m unittest discover -s tests -t .
```

**Werkzeuge:**

- `.venv\Scripts\python.exe tools\desk_spike.py` prüft, ob Transparenz und Klick-Durchlass auf diesem PC funktionieren. Achtung: Das Skript bewegt kurz den Mauszeiger und klickt. Das Ergebnis steht als `RESULT {...}` in der Konsole.
- `.venv\Scripts\python.exe tools\make_icon.py` erzeugt `web/funke.ico` neu.

**Im Browser:** Starte `py -3 -m deskbuddy --browser` (oder lass Funke laufen) und öffne `http://localhost:8787/…`. Der Browser hat einen eigenen Speicher (`localhost` statt `127.0.0.1`), das Gedächtnis von Funke bleibt also unberührt.

- `?desk` zeigt Funke wie im Fenster, `&bg=checker` legt ein Schachbrett dahinter, damit man die Transparenz sieht
- `?panel` öffnet das Einstellungsfenster als Seite, `?settings` die Seite mit geöffnetem Sheet
- `?demo` spielt in einer 178-s-Schleife alles vor: Warten, Aufhorchen, Morgengruß, Gute Nacht, Herzchenregen, Schüchternsein, die Vertrautheits-Szenen (Kuckuck, Herzaugen, Angeber-Salto), Plappern, alle Buddy-Hinweise, Lob, eine 20-s-Atem-Übung und einen 12-s-Fokus mit Jubel. Kostüm und Teilchen wechseln alle 22 s reihum

Zustände und Szenen zum Anschauen und für Screenshots (die Zeit wird vorgespult):

- `?state=music|drowsy|asleep`
- `?state=working`: Du arbeitest am PC (meldet jede Sekunde „da“), Buddy-Hinweise sind an. Mit `&work=<min>` tut die Seite so, als liefe die Sitzung schon so lange
- `?state=focus`: Ein 25-min-Fokus läuft. Mit `&elapsed=<min>` sind schon so viele Minuten vorbei
- `?scene=<name>`, z. B. `sneeze`, `ponder`, `salto`, `pet`, `press`, `greetSleepy` (alle Namen in `scenes.js`). Bindung: `heartBurst`, `shy`, `perk`, `greetMorning`, `goodnight`, `waitForYou`, `peekaboo`, `heartEyes`, `showOff`. Hinweise und Zusammen: `chatter`, `breakHint`, `drink`, `eyeBreak`, `wave`, `lateYawn`, `focusNod`, `greetProud`, `celebrate`, `breathe`, `breatheEnd`. Fenster: `arrive`, `bye`, `carry`, `land`
- `&t=1.2` spult so viele Sekunden vor (Standard 6), `&freeze` hält das Bild an
- `&hour=7` täuscht eine Uhrzeit für den Tagesrhythmus vor
- `&bond=0..1` gibt die Vertrautheit vor, z. B. `?bond=0.7` (schaltet Kuckuck, Herzaugen, Angeben frei)
- `&away=<Sekunden>` tut so, als wärst du so lange weg gewesen. Z. B. zeigt `?away=7200&hour=8` beim Laden den Morgengruß (sofern heute noch keiner gespeichert ist, sonst das verschlafene Hallo)
- `&date=YYYY-MM-DD` setzt ein anderes Datum (Kostüm, Teilchen, Feiertage)
- `&costume=santa|party|flower|bunny|sunglasses|pumpkin|none` erzwingt ein Kostüm (die Sonnenbrille dann zu jeder Uhrzeit)
- `&backdrop=snow|petals|leaves|fireflies|bats|fireworks|none` erzwingt den Hintergrund. `none` schaltet ihn aus. Mit `?desk` werden `bats` zu ein paar Blättern, und `fireworks` zeigt nichts
- `&birthday=MM-DD` gibt einen Geburtstag vor
- `&sound=1` schaltet Töne bei `?state`/`?scene` ein (sonst sind sie dort stumm; während des Vorspulens immer)
- `&theme=graphite|white|aurora`. `&debug` schreibt Gesichtswerte und `bond` in den Seitentitel (nur zusammen mit `?state`/`?scene`)

Beispiele:

| Adresse | zeigt |
| --- | --- |
| `?desk&bg=checker&scene=arrive&t=0.8` | Funke taucht beim Start auf, vor einem Schachbrett |
| `?desk&bg=checker&scene=carry&t=1` | Funke wird getragen |
| `?state=working&work=49.95` | nach wenigen Sekunden den Pausen-Hinweis (tagsüber vor Feierabend; sonst kommt erst das Winken bzw. das späte Gähnen) |
| `?state=working&hour=18.05` | Feierabend-Winken (bei Feierabend 18:00) |
| `?state=focus&elapsed=12` | Fokus mit Brille, Ring knapp halb voll |
| `?scene=breathe&t=2` | Atem-Übung beim Einatmen |
| `?desk&scene=lookAtYou&date=2026-12-24&t=2` | Weihnachtsmütze mit Schal und Schnee |
| `?scene=lookAtYou&backdrop=fireworks&t=4` | Feuerwerk (nur ohne `?desk`) |

Steht `demo`, `state`, `scene`, `bond`, `away`, `hour`, `date`, `costume`, `backdrop`, `work`, `elapsed` oder `birthday` in der Adresse, wird nichts gespeichert. Laune, Vertrautheit, Rituale, Arbeitszeit der Buddy-Hinweise und Fokus bleiben unverändert (die Einstellungen werden trotzdem gespeichert). Feste Zustände (`?state`/`?scene`) schalten außerdem Gute Nacht, Warten auf dich, „Hallo“ beim Start, Geburtstag/Neujahr und die Buddy-Hinweise ab (außer `?state=working`).

## Bekannte Grenzen

- **Transparenz per DWM-Trick:** pywebview 6.2.1 unterstützt transparente Fenster unter Windows offiziell nicht. DeskBuddy färbt das Fenster schwarz und schaltet `DwmEnableBlurBehindWindow` mit leerer Region ein (`winstyle.py`). Nach einem Themawechsel, einer Einstellungsänderung oder dem Entsperren wird das erneut angewendet. Klappt es trotzdem nicht, hilft `--opaque`.
- **Speicher:** Die WebView2-Laufzeit braucht etwa 100–200 MB RAM.
- **Ohne Tray-Icon:** Lässt sich das Tray-Icon nicht anlegen, bekommt Funke einen Taskleisten-Knopf. Ohne Nachrichtenfenster öffnet ein Rechtsklick direkt das Einstellungsfenster.
