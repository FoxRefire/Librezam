이 브라우저 확장 프로그램은 Shazam 내부 API와 여러 대체 백엔드를 사용해 현재 탭에서 재생 중인 음악을 인식합니다.
비공식 프로젝트이며 Apple Inc.나 대체 백엔드 제공자와 제휴 관계가 없습니다.

소스 코드
https://github.com/FoxRefire/Librezam

Librezam은 여러 백엔드를 지원해 기능이 가장 풍부하고 인식률이 가장 높은 음악 인식 확장 프로그램입니다.
다른 확장 프로그램과의 비교는 여기에서 확인하세요.
https://github.com/FoxRefire/Librezam/issues/86

==Librezam 특징==

- 폴백 규칙으로 자유롭게 설정 가능한 6개 백엔드(Shazam, ACRCloud, Audd, Kugou, NetEase, Tencent)
- 사용자 지정 스트리밍 링크(Apple Music, Deezer, Spotify, YouTube, YouTube Music, KKBOX, SoundCloud, Tidal, Beatport, QQ Music, NetEase Music, Google, DuckDuckGo, MusicBrainz)
- 커버 곡 인식(ACRCloud, Kugou, Tencent)
- 가사 표시(Apple, LyricsPlus, LRCLIB, Kugou, NetEase, QQ Music)
- 탭 오디오, 마이크, 파일에서 인식
- 기록 내보내기 및 백업
- 자동 인식
- 다른 탭에서 재생 중인 오디오 인식
- 단축키로 인식 시작(탭 오디오 Ctrl+E, 마이크 Ctrl+Alt+E)
- 오픈 소스(AGPL)
- 음악 인식과 무관한 원격 측정 없음
- 여러 브라우저 지원

Android 앱
https://github.com/FoxRefire/LibrezamDroid

===문제 해결===

- Netflix 등 일부 사이트에서 Librezam이 작동하지 않음
  오디오가 DRM으로 보호되면 기술적 제한으로 녹음을 시작할 수 없습니다.
  마이크 녹음이나 외부 앱을 사용해 보세요.
- 버그를 발견했거나 기능을 제안하고 싶음
  GitHub Issues로 알려 주세요.
  리뷰에 버그 보고를 하지 마세요.
  https://github.com/FoxRefire/Librezam/issues
- 모든 웹사이트에서 미디어 요소가 감지되지 않음
  확장 프로그램의 사이트 권한이 취소되었을 수 있습니다.
  애드온 업데이트 후 드물게 발생합니다.
  애드온 설정의 권한 탭에서 모든 웹사이트의 저장된 데이터 액세스를 허용하세요.
- 곡이 인식되지 않거나 오인식이 발생함
  인식은 각 백엔드에 따라 달라지며 기본값은 Shazam만 사용합니다.
  설정 → 백엔드 → 추천 사전 설정 → 정확도 최적화를 사용하면 인식률이 크게 올라가고 커버 곡도 인식됩니다.
  오인식을 줄이려면 3.5초 Shazam 백엔드를 비활성화하세요.
  그래도 안 되면 스마트폰의 Google/YouTube 앱 음악 인식을 시도해 보세요. 정확도가 높지만 Librezam에는 아직 통합되지 않았습니다.