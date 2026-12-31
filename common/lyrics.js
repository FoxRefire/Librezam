// Lyrics lookup adapted from the provider samples in .tmp/.
// Providers are tried in the stored fallback order; synced lyrics win over plain text.

const USER_AGENT = "Librezam (https://github.com/FoxRefire/Librezam)"
const APPLE_SEARCH = "https://amp-api.music.apple.com/v1/catalog/us/search"
const APPLE_PAGE_URL = "https://beta.music.apple.com"
const APPLE_SCRIPT_REGEX = /\/assets\/index~[^"' <]+\.js/
const APPLE_TOKEN_REGEX = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g
// Fast-path guest token from the Apple Music sample. Refreshed only after HTTP 401.
const APPLE_FALLBACK_TOKEN = "eyJ0eXAiOiJKV1QiLCJhbGciOiJFUzI1NiIsImtpZCI6IldlYlBsYXlLaWQifQ.eyJpc3MiOiJBTVBXZWJQbGF5IiwiaWF0IjoxNzg2MzYyMTUwLCJleHAiOjE3OTI0MTAxNTAsInJvb3RfaHR0cHNfb3JpZ2luIjpbImFwcGxlLmNvbSJdfQ.wmgvODbrLN8VxNt45wP6fxrI-U2PJhDD1Y1ZokU1ZqAKg_2F8rB30P_MwzPlQ0SyEGPXNg8Pfh7HUsO1cBv3cQ"
const LYRICSPLUS_MIRRORS = [
    "https://lyricsplus.binimum.org",
    "https://lyricsplus.prjktla.workers.dev",
    "https://lyricsplus.prjktla.my.id",
    "https://lyricsplus.atomix.one",
]

export const LYRICS_PROVIDERS = [
    { id: "lyricsplus", name: "LyricsPlus" },
    { id: "lrclib", name: "LRCLIB" },
    { id: "kugou", name: "KuGou" },
    { id: "apple_music", name: "Apple Music" },
]

export const DEFAULT_LYRICS_FALLBACK = LYRICS_PROVIDERS.map(provider => provider.id)

const PROVIDERS = [
    { id: "apple_music", name: "Apple Music", getLyrics: getAppleMusicLyrics },
    { id: "lyricsplus", name: "LyricsPlus", getLyrics: getLyricsPlusLyrics },
    { id: "lrclib", name: "LRCLIB", getLyrics: getLrclibLyrics },
    { id: "kugou", name: "KuGou", getLyrics: getKugouLyrics },
]

let appleDynamicToken = null
const lyricsCache = new Map()

export function normalizeLyricsFallback(order) {
    const known = new Set(DEFAULT_LYRICS_FALLBACK)
    const normalized = []
    for (const id of Array.isArray(order) ? order : []) {
        if (known.has(id) && !normalized.includes(id)) normalized.push(id)
    }
    return normalized.length ? normalized : [...DEFAULT_LYRICS_FALLBACK]
}

export async function isLyricsEnabled() {
    try {
        if (typeof chrome !== "undefined" && chrome.storage?.local) {
            const stored = await chrome.storage.local.get("showLyrics").then(result => result.showLyrics)
            return stored ?? true
        }
    } catch (error) {
        console.log("Failed to read lyrics display setting:", error)
    }
    return true
}

export async function fetchLyrics(track) {
    if (!track?.title) return null
    if (!(await isLyricsEnabled())) return null
    const fallback = await readLyricsFallback()
    const key = lyricsCacheKey(track, fallback)
    if (lyricsCache.has(key)) return lyricsCache.get(key)

    const pending = lookupLyrics(track, fallback).catch(error => {
        console.log("Lyrics lookup failed:", error)
        return null
    })
    lyricsCache.set(key, pending)
    const result = await pending
    lyricsCache.set(key, result)
    return result
}

export function parseLyrics(raw) {
    const text = String(raw || "").replace(/^\uFEFF/, "").trim()
    if (!text) return { synced: false, lines: [], plain: "" }

    const lines = []
    for (const row of text.split(/\r?\n/)) {
        const stamps = [...row.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)]
        if (!stamps.length) {
            if (/^\[[a-zA-Z]+:/.test(row.trim())) continue
            const plainLine = stripWordTimings(row).trim()
            if (plainLine) lines.push({ timeMs: null, text: plainLine })
            continue
        }
        const lyricText = stripWordTimings(row.replace(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g, "")).trim()
        for (const stamp of stamps) {
            lines.push({ timeMs: lrcStampToMs(stamp), text: lyricText })
        }
    }

    const syncedLines = lines.filter(line => line.timeMs != null)
    if (syncedLines.length) {
        syncedLines.sort((a, b) => a.timeMs - b.timeMs)
        return {
            synced: true,
            lines: syncedLines,
            plain: syncedLines.map(line => line.text).filter(Boolean).join("\n"),
        }
    }

    const plain = lines.map(line => line.text).filter(Boolean).join("\n") || text
    return {
        synced: false,
        lines: plain.split(/\n/).map(line => ({ timeMs: null, text: line })),
        plain,
    }
}

export function activeLyricIndex(lines, offsetMs) {
    if (!Array.isArray(lines) || offsetMs == null || !Number.isFinite(Number(offsetMs))) return -1
    const time = Number(offsetMs)
    let index = -1
    for (let i = 0; i < lines.length; i++) {
        if (lines[i].timeMs == null) continue
        if (lines[i].timeMs <= time) index = i
        else break
    }
    return index
}

async function lookupLyrics(track, fallback) {
    const query = {
        title: track.title,
        artist: track.artist || "",
        album: track.album || "",
        durationMs: Number(track.durationMs) || 0,
    }

    let plainFallback = null
    for (const id of fallback) {
        const provider = PROVIDERS.find(entry => entry.id === id)
        if (!provider) continue
        try {
            const raw = await provider.getLyrics(query)
            if (!raw || !String(raw).trim()) continue
            const parsed = parseLyrics(raw)
            if (!parsed.plain) continue
            const hit = { provider: provider.name, raw: String(raw).trim(), ...parsed }
            if (hit.synced) return hit
            if (!plainFallback) plainFallback = hit
        } catch (error) {
            console.log(`${provider.name} lyrics failed:`, error)
        }
    }
    return plainFallback
}

async function readLyricsFallback() {
    try {
        if (typeof chrome !== "undefined" && chrome.storage?.local) {
            const stored = await chrome.storage.local.get("lyricsFallback").then(result => result.lyricsFallback)
            return normalizeLyricsFallback(stored ?? DEFAULT_LYRICS_FALLBACK)
        }
    } catch (error) {
        console.log("Failed to read lyrics fallback settings:", error)
    }
    return [...DEFAULT_LYRICS_FALLBACK]
}

async function getLrclibLyrics(track) {
    const title = cleanLrclibText(track.title)
    const artist = cleanLrclibText(track.artist || "")
    const durationSec = Math.floor((track.durationMs || 0) / 1000)

    try {
        const getUrl = "https://lrclib.net/api/get?track_name=" + encodeURIComponent(title) +
            "&artist_name=" + encodeURIComponent(artist) +
            "&duration=" + durationSec
        const getRes = await fetch(getUrl, { headers: { "User-Agent": USER_AGENT } })
        if (getRes.ok) {
            const data = await getRes.json()
            if (data.syncedLyrics?.trim()) return data.syncedLyrics
            if (data.plainLyrics?.trim()) return data.plainLyrics
        }
    } catch (e) {}

    try {
        const searchUrl = "https://lrclib.net/api/search?track_name=" + encodeURIComponent(title) +
            "&artist_name=" + encodeURIComponent(artist)
        const searchRes = await fetch(searchUrl, { headers: { "User-Agent": USER_AGENT } })
        if (!searchRes.ok) return null
        const hits = await searchRes.json()
        if (!Array.isArray(hits) || !hits.length) return null

        const syncedHits = hits.filter(hit => hit.syncedLyrics?.trim())
        if (syncedHits.length) {
            syncedHits.sort((a, b) => Math.abs((a.duration || 0) - durationSec) - Math.abs((b.duration || 0) - durationSec))
            return syncedHits[0].syncedLyrics
        }
        const plainHits = hits.filter(hit => hit.plainLyrics?.trim())
        if (plainHits.length) {
            plainHits.sort((a, b) => Math.abs((a.duration || 0) - durationSec) - Math.abs((b.duration || 0) - durationSec))
            return plainHits[0].plainLyrics
        }
    } catch (e) {}

    return null
}

async function getKugouLyrics(track) {
    const keyword = `${track.title} ${track.artist || ""}`.trim()
    try {
        const searchUrl = "https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&keyword=" +
            encodeURIComponent(keyword) + "&duration=" + (track.durationMs || 0) + "&hash="
        const searchRes = await fetch(searchUrl, { headers: { "User-Agent": USER_AGENT } })
        if (!searchRes.ok) return null
        const searchData = await searchRes.json()
        const best = searchData?.candidates?.[0]
        if (!best?.id || !best?.accesskey) return null

        const downloadUrl = "https://lyrics.kugou.com/download?ver=1&client=pc&id=" +
            encodeURIComponent(best.id) + "&accesskey=" + encodeURIComponent(best.accesskey) +
            "&fmt=lrc&charset=utf8"
        const downloadRes = await fetch(downloadUrl, { headers: { "User-Agent": USER_AGENT } })
        if (!downloadRes.ok) return null
        const downloadData = await downloadRes.json()
        if (!downloadData?.content) return null
        return decodeBase64Utf8(downloadData.content)
    } catch (e) {
        return null
    }
}

async function getLyricsPlusLyrics(track) {
    const title = cleanTitle(track.title)
    const artist = cleanArtist(track.artist || "")
    const durationSec = (track.durationMs || 0) / 1000

    for (const server of LYRICSPLUS_MIRRORS) {
        try {
            const url = server + "/v2/lyrics/get?title=" + encodeURIComponent(title) +
                "&artist=" + encodeURIComponent(artist) +
                (durationSec > 0 ? "&duration=" + durationSec : "")
            const res = await fetch(url, {
                headers: { "Accept": "application/json", "User-Agent": USER_AGENT },
            })
            if (!res.ok) continue
            const data = await res.json()
            if (!data || !Array.isArray(data.lyrics) || !data.lyrics.length) continue
            const lrc = buildLyricsPlusLRC(data)
            if (lrc?.trim()) return lrc.trim()
        } catch (e) {}
    }
    return null
}

async function getAppleMusicLyrics(track) {
    const title = cleanTitle(track.title)
    const rawArtist = (track.artist || "").trim()
    const artist = cleanArtist(rawArtist)
    const durationMs = track.durationMs || 0

    try {
        let token = appleDynamicToken || APPLE_FALLBACK_TOKEN
        let songs = await searchAppleMusic(token, title, rawArtist)
        if (songs === null) {
            token = await refreshAppleToken()
            if (!token) return null
            songs = await searchAppleMusic(token, title, rawArtist)
        }
        if ((!songs || !songs.length) && artist && artist !== rawArtist) {
            songs = await searchAppleMusic(token, title, artist)
        }
        if (!songs?.length) songs = await searchAppleMusic(token, title, "")
        if (!songs?.length) return null

        const bestSong = selectBestAppleSong(songs, title, artist, durationMs)
        if (!bestSong?.id) return null
        return await fetchAppleLyricsById(bestSong.id)
    } catch (e) {
        return null
    }
}

async function searchAppleMusic(token, title, artist) {
    if (!token) return null
    const term = `${title} ${artist}`.trim()
    const searchUrl = APPLE_SEARCH + "?term=" + encodeURIComponent(term) + "&types=songs&limit=10&l=en-US"
    const searchRes = await fetch(searchUrl, {
        headers: {
            "Authorization": "Bearer " + token,
            "Origin": "https://music.apple.com",
            "Referer": "https://music.apple.com/",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
    })
    if (searchRes.status === 401) return null
    if (!searchRes.ok) return []
    const searchData = await searchRes.json()
    const songs = searchData?.results?.songs?.data
    return Array.isArray(songs) ? songs : []
}

async function refreshAppleToken() {
    try {
        const pageRes = await fetch(APPLE_PAGE_URL, {
            headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
        })
        if (!pageRes.ok) return null
        const pageHtml = await pageRes.text()
        const scriptMatch = pageHtml.match(APPLE_SCRIPT_REGEX)
        if (!scriptMatch) return null

        const jsRes = await fetch(APPLE_PAGE_URL + scriptMatch[0], {
            headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
        })
        if (!jsRes.ok) return null
        const tokens = (await jsRes.text()).match(APPLE_TOKEN_REGEX)
        if (!tokens?.length) return null
        appleDynamicToken = tokens[0]
        return appleDynamicToken
    } catch (e) {
        return null
    }
}

async function fetchAppleLyricsById(songId) {
    const lyricsRes = await fetch("https://lyrics.paxsenix.org/apple-music/lyrics?id=" + encodeURIComponent(songId), {
        headers: { "User-Agent": USER_AGENT },
    })
    if (!lyricsRes.ok) return null
    const data = await lyricsRes.json()
    if (!data) return null
    if (data.elrc?.trim()) return data.elrc.trim()
    if (data.lrc?.trim()) return data.lrc.trim()
    if (Array.isArray(data.content) && data.content.length) {
        return formatPaxContent(data.type || "Line", data.content)
    }
    if (data.plain?.trim()) return data.plain.trim()
    return null
}

function selectBestAppleSong(songs, title, artist, durationMs) {
    const normTitle = cleanTitle(title).toLowerCase()
    let best = null
    let bestScore = -1

    for (const song of songs) {
        const songName = cleanTitle(song.attributes?.name || "").toLowerCase()
        const songDur = song.attributes?.durationInMillis || 0
        let score = 0
        if (songName === normTitle) score += 100
        else if (songName.startsWith(normTitle)) score += 50
        else if (songName.includes(normTitle)) score += 20
        else continue

        if (durationMs > 0 && songDur > 0) {
            const diff = Math.abs(songDur - durationMs)
            if (diff < 10000) score += 30
            else if (diff < 30000) score += 10
        }
        if (score > bestScore) {
            bestScore = score
            best = song
        }
    }
    return best || songs[0] || null
}

function formatPaxContent(lyricsType, content) {
    const isSyllable = lyricsType === "Syllable" || lyricsType === "syllable"
    const lines = []
    for (const line of content) {
        const timeTag = msToLRCTimestamp(line.timestamp || 0)
        if (isSyllable && Array.isArray(line.text) && line.text.length) {
            let lineStr = timeTag
            for (const detail of line.text) {
                if (detail.timestamp !== undefined && detail.timestamp !== null) {
                    lineStr += "<" + msToLRCTimestampInline(detail.timestamp) + ">" + (detail.text || "")
                } else {
                    lineStr += detail.text || ""
                }
                if (!detail.part) lineStr += " "
            }
            lines.push(lineStr.trim())
        } else if (Array.isArray(line.text) && line.text.length) {
            lines.push(timeTag + (line.text[0].text || ""))
        }
    }
    return lines.join("\n")
}

function buildLyricsPlusLRC(data) {
    const isWordType = ["Word", "Syllable", "word", "syllable"].includes(data.type)
    const lines = []
    for (const line of data.lyrics) {
        const timeTag = msToLRCTimestamp(Math.floor(line.time || 0))
        if (isWordType && Array.isArray(line.syllabus) && line.syllabus.length) {
            let lineStr = timeTag
            for (const syl of line.syllabus) {
                lineStr += "<" + msToLRCTimestampInline(Math.floor(syl.time || 0)) + ">" + (syl.text || "")
            }
            lines.push(lineStr)
        } else {
            let text = line.text || ""
            if (!text && Array.isArray(line.syllabus)) {
                text = line.syllabus.map(syl => syl.text || "").join("")
            }
            lines.push(timeTag + text.trim())
        }
    }
    return lines.join("\n")
}

function decodeBase64Utf8(base64) {
    const binary = atob(base64)
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
    return new TextDecoder("utf-8").decode(bytes)
}

function lyricsCacheKey(track, fallback) {
    return [track.title, track.artist, track.album, track.durationMs || 0, ...(fallback || [])]
        .map(value => String(value || "").toLowerCase())
        .join("|")
}

function cleanLrclibText(text) {
    return String(text || "")
        .replace(/\((?:from|feat\.?|official|lyrical|video|audio|remix)[^)]*\)/gi, " ")
        .replace(/\[[^\]]*\]/g, " ")
        .replace(/\b(?:official (?:video|audio|music video)|lyrical|full song|4k video)\b/gi, " ")
        .replace(/\s+/g, " ")
        .trim()
}

function cleanTitle(title) {
    return String(title || "")
        .replace(/\((?:feat\.?|official|video|audio|remix)[^)]*\)/gi, " ")
        .replace(/\[[^\]]*\]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
}

function cleanArtist(artist) {
    return String(artist || "").split(/[,&/]/)[0].trim()
}

function stripWordTimings(text) {
    return String(text || "").replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, "")
}

function lrcStampToMs(stamp) {
    const minutes = Number(stamp[1])
    const seconds = Number(stamp[2])
    const fraction = stamp[3] || "0"
    const millis = fraction.length === 1 ? Number(fraction) * 100 : fraction.length === 2 ? Number(fraction) * 10 : Number(fraction.slice(0, 3))
    return ((minutes * 60) + seconds) * 1000 + millis
}

function msToLRCTimestamp(ms) {
    const totalSec = Math.floor(ms / 1000)
    const minutes = Math.floor(totalSec / 60)
    const seconds = totalSec % 60
    const hundredths = Math.floor((ms % 1000) / 10)
    return `[${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(hundredths, 2)}]`
}

function msToLRCTimestampInline(ms) {
    const totalSec = Math.floor(ms / 1000)
    const minutes = Math.floor(totalSec / 60)
    const seconds = totalSec % 60
    const hundredths = Math.floor((ms % 1000) / 10)
    return `${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(hundredths, 2)}`
}

function pad(n, width) {
    return String(n).padStart(width, "0")
}
