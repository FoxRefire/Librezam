本瀏覽器擴充功能使用 Shazam 內部 API 與多個替代後端，辨識目前分頁中正在播放的音樂。
這是非官方專案，與 Apple Inc. 及替代後端提供方無關。

原始碼
https://github.com/FoxRefire/Librezam

Librezam 憑藉多後端支援，是功能最豐富、辨識率最高的音樂辨識擴充功能。
與其他擴充功能的比較請見：
https://github.com/FoxRefire/Librezam/issues/86

==Librezam 特色==

- 可依後備規則自由設定的 6 個後端（Shazam、ACRCloud、Audd、Kugou、網易雲、騰訊）
- 可自訂串流連結（Apple Music、Deezer、Spotify、YouTube、YouTube Music、KKBOX、SoundCloud、Tidal、Beatport、QQ 音樂、網易雲音樂、Google、DuckDuckGo、MusicBrainz）
- 翻唱曲目辨識（ACRCloud、Kugou、騰訊）
- 歌詞顯示（來自 Apple、LyricsPlus、LRCLIB、Kugou、網易雲、QQ 音樂）
- 支援分頁音訊、麥克風輸入、檔案辨識
- 歷史記錄匯出與備份
- 自動辨識
- 辨識在其他分頁播放的音訊
- 快捷鍵開始辨識（Ctrl+E 分頁音訊，Ctrl+Alt+E 麥克風）
- 開源（AGPL）
- 不進行與音樂辨識無關的遙測
- 多瀏覽器支援

Android 版
https://github.com/FoxRefire/LibrezamDroid

===疑難排解===

- 在 Netflix 等部分網站上 Librezam 無法運作
  音訊受 DRM 保護時，受技術限制無法開始錄製。
  請嘗試麥克風錄製或外部應用程式。
- 發現 bug 或想建議新功能
  請透過 GitHub Issues 回報。
  請勿在評論中回報 bug。
  https://github.com/FoxRefire/Librezam/issues
- 所有網站都偵測不到媒體元素
  可能是擴充功能的網站權限被撤銷。
  這在更新附加元件後極少發生。
  開啟附加元件設定的權限分頁，允許存取所有網站的已儲存資料。
- 無法辨識歌曲或出現誤判
  辨識依賴各後端，預設僅使用 Shazam。
  在「設定 → 後端 → 推薦預設 → 精準度最佳化」可大幅提高辨識率並辨識翻唱。
  若要減少誤判，請停用 3.5 秒的 Shazam 後端。
  若仍無法辨識，可嘗試手機 Google/YouTube 應用程式的音樂辨識，準確度很高但尚未整合到 Librezam。