export const Defaults = {
    isRecordAnotherTab: true,
    fallbackRules: {"3500":["shazam"],"7200":["shazam"],"12000":["shazam"]},
    histories: [],
    auddToken: "test",
    acrHost: "",
    acrKey: "",
    acrSecret: "",
    acrIsUseDefaultCredential: true,
    recognizeCoverSongs: true,
    selectedStreamingProviders: ["apple", "deezer", "spotify", "youtube"],
    enableExperimentalFix: true,
    noAppendHosts: ["osu.ppy.sh"],
    sk: "da36b574-e869-41f5-8512-bc261615b84e",
    language: "auto",
    showAutomaticRecognitionNotifications: true,
    spotifyOpenMode: "app",
    uiStyle: "classic",
    fileGuessBackend: "shazam",
    showLyrics: true,
    lyricsFallback: ["lyricsplus", "lrclib", "kugou", "netease", "qq_music", "apple_music"]
}

export async function getStorage(key) {
    return await chrome.storage.local.get(key).then(o => o[key])
        ?? Defaults[key] 
        ?? undefined
}

export async function setStorage(key, value) {
    return await chrome.storage.local.set({ [key]: value })
}
