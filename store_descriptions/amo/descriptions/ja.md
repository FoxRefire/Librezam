この拡張機能はShazamの内部APIや複数の代替バックエンドを利用して現在のタブで再生されている音楽を認識するブラウザ拡張機能です。
これは非公式プロジェクトであり、Apple社や代替バックエンドの提供元によって一切の援助は受けていません。

ソースコード
https://github.com/FoxRefire/Librezam

Librezamはどの類似拡張機能よりも最も高機能かつ最も認識率の高い(複数のバックエンドサポートにより)音楽認識拡張機能です
他の拡張機能との比較はこちらからご確認いただけます。是非チェックしてください
https://github.com/FoxRefire/Librezam/issues/86

==Librezamの特徴==

- フォールバックルールに従って自在に設定可能な6つのバックエンド(Shazam、ACRCloud、Audd、Kugou、Netease、Tencent)
- カスタマイズ可能なストリーミングリンクの表示(Apple Music、Deezer、Spotify、YouTube、YouTube Music、KKBOX、SoundCloud、Tidal、Beatport、QQ Music、Netease Music、Google、DuckDuckGo、MusicBrainz)
- カバー楽曲の認識(ACRCloud、Kugou、Tencent)
- 歌詞の表示(Apple、LyricsPlus、LRCLIB、Kugou、Netease、QQ Musicから取得)
- タブ音声、マイク入力、ファイルから認識可能
- 履歴のエクスポートとバックアップ
- 自動認識
- 別のタブで再生している音声の認識
- ショートカットキーで認識を開始(Ctrl+Eでタブ音声から認識、Ctrl+Alt+Eでマイクから認識)
- オープンソース(AGPL)
- 音楽認識に関係ないテレメトリは行われません
- マルチブラウザ対応

Android向けアプリ版
https://github.com/FoxRefire/LibrezamDroid

===トラブルシューティング===

- Netflixなどの一部のサイトでLibrezamが動作しない
  音声がDRMにより保護されている場合、Librezamは技術的制約により録音を開始できません。
  マイクからの録音や外部アプリをお試しください
- バグを発見した、新機能を提案したい
  是非Githubイシューからお知らせください
  レビュー欄にはバグ報告をしないでください。
  https://github.com/FoxRefire/Librezam/issues
- 全てのウェブサイトでメディア要素が検出されない
  拡張機能のサイト権限が取り消されていることが原因かもしれません。
  これはアドオンを更新したときなどにごく稀に発生することがあります。
  アドオン設定の権限タブを開き、「すべてのウェブサイトの保存されたデータへのアクセス」権限を許可してください。
- 曲が認識されない、誤検出が発生する
  この拡張機能の音楽認識処理は各バックエンドに依存しており、デフォルトではShazamバックエンドのみが使用されます。
  「設定 --> バックエンド --> おすすめ設定 --> 精度最適化」に設定すると認識精度が驚くほど大幅に向上しカバー楽曲も認識できるようになります。
  また誤検知を避けたい場合、3.5秒のShazamバックエンドを無効にしてください
  それでも認識しない場合スマートフォンのGoogle/YoutubeアプリからGoogleの音楽認識機能を試してみて下さい。これは非常に精度が高いですが、Librezamにまだ組み込まれていません。