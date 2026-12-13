export const Defaults = {
    isRecordAnotherTab: true,
    bgImage: 'url("/images/background-2.webp")',
    fallbackRules: {"3500":["shazam"],"7200":["shazam"],"12000":["shazam"]},
    histories: [],
    auddToken: "test",
    acrHost: "",
    acrKey: "",
    acrSecret: "",
    acrIsUseDefaultCredential: true,
    acrMode: "both",
    tencentMode: "both",
    selectedStreamingProviders: ["apple", "deezer", "spotify", "youtube"],
    enableExperimentalFix: false,
    noDoubleHosts: ["soundcloud.com"],
    noAppendHosts: ["osu.ppy.sh"],
    corsHosts: ["radio.garden"],
    sk: "da36b574-e869-41f5-8512-bc261615b84e",
    language: "auto",
    showAutomaticRecognitionNotifications: true,
    spotifyOpenMode: "app",
    uiStyle: "classic"
}

function migrateStoredValue(key, value) {
    if (key === "bgImage" && typeof value === "string") {
        return value.replace(/\/images\/background-(\d+)\.jpe?g/g, "/images/background-$1.webp")
    }
    return value
}

export async function getStorage(key) {
    const stored = await chrome.storage.local.get(key).then(o => o[key])
    const value = stored ?? Defaults[key] ?? undefined
    return migrateStoredValue(key, value)
}

export async function setStorage(key, value) {
    return await chrome.storage.local.set({ [key]: value })
}
