Diese Browser-Erweiterung erkennt Musik, die im aktuellen Tab abgespielt wird, mithilfe von Shazams interner API und mehreren alternativen Backends.
Dies ist ein inoffizielles Projekt und steht in keiner Verbindung zu Apple Inc. oder den Anbietern alternativer Backends.

Quellcode
https://github.com/FoxRefire/Librezam

Librezam ist die funktionsreichste Erweiterung zur Musikerkennung mit der besten Erkennungsrate dank mehrerer Backends.
Vergleichen Sie sie mit anderen Erweiterungen hier:
https://github.com/FoxRefire/Librezam/issues/86

==Funktionen von Librezam==

- Sechs konfigurierbare Backends mit anpassbaren Fallback-Regeln
- Anpassbare Streaming-Links
- Erkennung von Cover-Versionen (einige Backends)
- Songtexte aus mehreren Quellen
- Erkennung aus Tab-Audio, Mikrofon oder Dateien
- Verlauf exportieren und sichern
- Automatische Erkennung
- Audio erkennen, das in einem anderen Tab abgespielt wird
- Tastenkürzel zum Starten (Strg+E für Tab-Audio, Strg+Alt+E für Mikrofon)
- Open Source (AGPL)
- Keine Telemetrie ohne Bezug zur Musikerkennung
- Unterstützung mehrerer Browser

Unterstützte Backends und Streaming-Ziele sind in den Screenshots zu sehen.

Android-App
https://github.com/FoxRefire/LibrezamDroid

===Fehlerbehebung===

- Sie haben einen Fehler gefunden oder möchten eine Funktion vorschlagen
  Bitte melden Sie sich über GitHub Issues.
  Schreiben Sie keine Fehlerberichte in Rezensionen.
  https://github.com/FoxRefire/Librezam/issues
- Titel werden nicht erkannt oder es gibt Fehltreffer
  Die Erkennung hängt von den Backends ab; standardmäßig wird nur Shazam verwendet.
  Unter Einstellungen → Backends → Empfohlene Voreinstellungen → Genauigkeit optimieren steigt die Erkennungsqualität deutlich und Cover werden erkannt.
  Um Fehlalarme zu reduzieren, deaktivieren Sie das 3,5-Sekunden-Shazam-Backend.
  Wenn es weiterhin nicht klappt, probieren Sie die Musikerkennung in der Google- oder YouTube-App auf dem Smartphone — sehr genau, aber noch nicht in Librezam integriert.
