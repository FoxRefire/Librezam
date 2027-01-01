Diese Browser-Erweiterung erkennt Musik, die im aktuellen Tab abgespielt wird, mithilfe von Shazams interner API und mehreren alternativen Backends.
Dies ist ein inoffizielles Projekt und steht in keiner Verbindung zu Apple Inc. oder den Anbietern alternativer Backends.

Quellcode
https://github.com/FoxRefire/Librezam

Librezam ist die funktionsreichste Erweiterung zur Musikerkennung mit der besten Erkennungsrate dank mehrerer Backends.
Vergleichen Sie sie mit anderen Erweiterungen hier:
https://github.com/FoxRefire/Librezam/issues/86

==Funktionen von Librezam==

- Sechs konfigurierbare Backends (Shazam, ACRCloud, Audd, Kugou, NetEase, Tencent) mit anpassbaren Fallback-Regeln
- Anpassbare Streaming-Links (Apple Music, Deezer, Spotify, YouTube, YouTube Music, KKBOX, SoundCloud, Tidal, Beatport, QQ Music, NetEase Music, Google, DuckDuckGo, MusicBrainz)
- Erkennung von Cover-Versionen (ACRCloud, Kugou, Tencent)
- Songtexte (von Apple, LyricsPlus, LRCLIB, Kugou, NetEase, QQ Music)
- Erkennung aus Tab-Audio, Mikrofon oder Dateien
- Verlauf exportieren und sichern
- Automatische Erkennung
- Audio erkennen, das in einem anderen Tab abgespielt wird
- Tastenkürzel zum Starten (Strg+E für Tab-Audio, Strg+Alt+E für Mikrofon)
- Open Source (AGPL)
- Keine Telemetrie ohne Bezug zur Musikerkennung
- Unterstützung mehrerer Browser

Android-App
https://github.com/FoxRefire/LibrezamDroid

===Fehlerbehebung===

- Librezam funktioniert auf einigen Websites wie Netflix nicht
  Wenn Audio durch DRM geschützt ist, kann Librezam aus technischen Gründen keine Aufnahme starten.
  Versuchen Sie die Mikrofonaufnahme oder eine externe App.
- Sie haben einen Fehler gefunden oder möchten eine Funktion vorschlagen
  Bitte melden Sie sich über GitHub Issues.
  Schreiben Sie keine Fehlerberichte in Rezensionen.
  https://github.com/FoxRefire/Librezam/issues
- Auf keiner Website werden Medienelemente erkannt
  Möglicherweise wurden die Website-Berechtigungen der Erweiterung widerrufen.
  Das passiert selten nach einem Add-on-Update.
  Öffnen Sie den Bereich Berechtigungen und erlauben Sie den Zugriff auf gespeicherte Daten aller Websites.
- Titel werden nicht erkannt oder es gibt Fehltreffer
  Die Erkennung hängt von den Backends ab; standardmäßig wird nur Shazam verwendet.
  Unter Einstellungen → Backends → Empfohlene Voreinstellungen → Genauigkeit optimieren steigt die Erkennungsqualität deutlich und Cover werden erkannt.
  Um Fehlalarme zu reduzieren, deaktivieren Sie das 3,5-Sekunden-Shazam-Backend.
  Wenn es weiterhin nicht klappt, probieren Sie die Musikerkennung in der Google- oder YouTube-App auf dem Smartphone — sehr genau, aber noch nicht in Librezam integriert.