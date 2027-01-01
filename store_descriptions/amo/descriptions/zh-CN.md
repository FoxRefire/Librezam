本浏览器扩展使用 Shazam 内部 API 和多个替代后端，识别当前标签页中正在播放的音乐。
这是非官方项目，与 Apple Inc. 及替代后端提供方无关。

源代码
https://github.com/FoxRefire/Librezam

Librezam 凭借多后端支持，是功能最丰富、识别率最高的音乐识别扩展。
与其他扩展的对比请见：
https://github.com/FoxRefire/Librezam/issues/86

==Librezam 特性==

- 可按回退规则自由配置的 6 个后端（Shazam、ACRCloud、Audd、Kugou、网易云、腾讯）
- 可自定义流媒体链接（Apple Music、Deezer、Spotify、YouTube、YouTube Music、KKBOX、SoundCloud、Tidal、Beatport、QQ 音乐、网易云音乐、Google、DuckDuckGo、MusicBrainz）
- 翻唱曲目识别（ACRCloud、Kugou、腾讯）
- 歌词显示（来自 Apple、LyricsPlus、LRCLIB、Kugou、网易云、QQ 音乐）
- 支持标签页音频、麦克风输入、文件识别
- 历史记录导出与备份
- 自动识别
- 识别在其他标签页播放的音频
- 快捷键开始识别（Ctrl+E 标签页音频，Ctrl+Alt+E 麦克风）
- 开源（AGPL）
- 不进行与音乐识别无关的遥测
- 多浏览器支持

Android 版
https://github.com/FoxRefire/LibrezamDroid

===故障排除===

- 在 Netflix 等部分网站上 Librezam 无法工作
  音频受 DRM 保护时，受技术限制无法开始录制。
  请尝试麦克风录制或外部应用。
- 发现 bug 或想建议新功能
  请通过 GitHub Issues 反馈。
  请勿在评价中报告 bug。
  https://github.com/FoxRefire/Librezam/issues
- 所有网站都无法检测到媒体元素
  可能是扩展的网站权限被撤销。
  这在更新附加组件后极少发生。
  打开附加组件设置的权限选项卡，允许访问所有网站的已保存数据。
- 无法识别歌曲或出现误识别
  识别依赖各后端，默认仅使用 Shazam。
  在「设置 → 后端 → 推荐预设 → 精度优化」可大幅提高识别率并识别翻唱。
  若要减少误识别，请禁用 3.5 秒的 Shazam 后端。
  若仍无法识别，可尝试手机 Google/YouTube 应用中的音乐识别，精度很高但尚未集成到 Librezam。