This browser extension recognizes music playing in the current tab using Shazam's internal API and multiple alternative backends.
This is an unofficial project and is not affiliated with or supported by Apple Inc. or the providers of alternative backends.

Source code
https://github.com/FoxRefire/Librezam

Librezam is the most feature-rich music recognition extension available, with the best recognition rate thanks to support for multiple backends.
Compare it with other extensions here — we encourage you to check it out:
https://github.com/FoxRefire/Librezam/issues/86

==Librezam highlights==

- Six configurable backends (Shazam, ACRCloud, Audd, Kugou, NetEase, Tencent) with customizable fallback rules
- Customizable streaming links (Apple Music, Deezer, Spotify, YouTube, YouTube Music, KKBOX, SoundCloud, Tidal, Beatport, QQ Music, NetEase Music, Google, DuckDuckGo, MusicBrainz)
- Cover track recognition (ACRCloud, Kugou, Tencent)
- Lyrics (from Apple, LyricsPlus, LRCLIB, Kugou, NetEase, QQ Music)
- Recognition from tab audio, microphone, or files
- History export and backup
- Automatic recognition
- Recognize audio playing in another tab
- Keyboard shortcuts to start recognition (Ctrl+E from tab audio, Ctrl+Alt+E from microphone)
- Open source (AGPL)
- No telemetry unrelated to music recognition
- Multi-browser support

Android app
https://github.com/FoxRefire/LibrezamDroid

===Troubleshooting===

- Librezam does not work on some sites such as Netflix
  When audio is protected by DRM, Librezam cannot start recording due to technical limitations.
  Try recording from the microphone or using an external app.
- You found a bug or want to suggest a feature
  Please report it on GitHub Issues.
  Do not file bug reports in reviews.
  https://github.com/FoxRefire/Librezam/issues
- Media elements are not detected on any website
  Extension site permissions may have been revoked.
  This rarely happens after an add-on update.
  Open the add-on's Permissions tab and allow access to saved data on all websites.
- Songs are not recognized or false matches occur
  Recognition depends on each backend; by default only the Shazam backend is used.
  In Settings → Backends → Recommended presets → Optimize for accuracy, recognition improves dramatically and cover tracks can be recognized too.
  To reduce false positives, disable the 3.5-second Shazam backend.
  If recognition still fails, try Google's music recognition in the Google or YouTube app on your phone — it is very accurate but not integrated into Librezam yet.