Cette extension de navigateur reconnaît la musique jouée dans l'onglet actuel à l'aide de l'API interne de Shazam et de plusieurs backends alternatifs.
Il s'agit d'un projet non officiel, sans lien avec Apple Inc. ni avec les fournisseurs des backends alternatifs.

Code source
https://github.com/FoxRefire/Librezam

Librezam est l'extension de reconnaissance musicale la plus complète, avec le meilleur taux de réussite grâce à plusieurs backends.
Comparez-la aux autres extensions ici :
https://github.com/FoxRefire/Librezam/issues/86

==Points forts de Librezam==

- Six backends configurables (Shazam, ACRCloud, Audd, Kugou, NetEase, Tencent) avec règles de secours personnalisables
- Liens de streaming personnalisables (Apple Music, Deezer, Spotify, YouTube, YouTube Music, KKBOX, SoundCloud, Tidal, Beatport, QQ Music, NetEase Music, Google, DuckDuckGo, MusicBrainz)
- Reconnaissance des reprises (ACRCloud, Kugou, Tencent)
- Paroles (Apple, LyricsPlus, LRCLIB, Kugou, NetEase, QQ Music)
- Reconnaissance depuis l'audio de l'onglet, le micro ou des fichiers
- Export et sauvegarde de l'historique
- Reconnaissance automatique
- Reconnaître l'audio joué dans un autre onglet
- Raccourcis clavier (Ctrl+E pour l'onglet, Ctrl+Alt+E pour le micro)
- Open source (AGPL)
- Aucune télémétrie sans rapport avec la reconnaissance musicale
- Prise en charge de plusieurs navigateurs

Application Android
https://github.com/FoxRefire/LibrezamDroid

===Dépannage===

- Librezam ne fonctionne pas sur certains sites comme Netflix
  Lorsque l'audio est protégé par DRM, Librezam ne peut pas démarrer l'enregistrement pour des raisons techniques.
  Essayez le micro ou une application externe.
- Vous avez trouvé un bug ou souhaitez proposer une fonctionnalité
  Signalez-le sur GitHub Issues.
  Ne signalez pas les bugs dans les avis.
  https://github.com/FoxRefire/Librezam/issues
- Aucun élément média n'est détecté sur les sites
  Les autorisations du site pour l'extension ont peut-être été révoquées.
  Cela arrive rarement après une mise à jour.
  Ouvrez l'onglet Autorisations et autorisez l'accès aux données enregistrées sur tous les sites.
- Les morceaux ne sont pas reconnus ou des faux positifs apparaissent
  La reconnaissance dépend des backends ; par défaut seul Shazam est utilisé.
  Dans Paramètres → Backends → Préréglages recommandés → Optimiser la précision, la qualité s'améliore fortement et les reprises sont reconnues.
  Pour limiter les faux positifs, désactivez le backend Shazam de 3,5 secondes.
  Sinon, essayez la reconnaissance musicale de Google dans les apps Google ou YouTube sur mobile — très précise, mais pas encore intégrée à Librezam.