// Lyrics lookup adapted from the provider samples in .tmp/.
// Providers are tried in the stored fallback order; synced lyrics win over plain text.

import { region } from "./region.js"

const USER_AGENT = "Librezam (https://github.com/FoxRefire/Librezam)"

const PAXSENIX_APPLE_LYRICS = "https://lyrics.paxsenix.org/apple-music/lyrics"
const ITUNES_SEARCH = "https://itunes.apple.com/search"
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
        appleTrackId: track.appleTrackId,
        apple: track.apple,
        isrc: track.isrc,
        upc: track.upc,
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
    const artist = cleanArtist(track.artist || "")
    const durationMs = track.durationMs || 0

    try {
        const songIds = await resolveAppleTrackIds(track, title, artist, durationMs)
        for (const songId of songIds) {
            const lyrics = await fetchAppleLyricsById(songId)
            if (lyrics?.trim()) return lyrics.trim()
        }
        return null
    } catch (e) {
        return null
    }
}

async function resolveAppleTrackIds(track, title, artist, durationMs) {
    const knownId = appleTrackIdFromResult(track)
    if (knownId) return [knownId]

    const isrcIds = await lookupItunesTrackIdsByIsrc(track.isrc)
    if (isrcIds.length) return isrcIds

    const upcIds = await lookupItunesTrackIdsByUpc(track.upc, title, artist, durationMs)
    if (upcIds.length) return upcIds

    return searchItunesTrackIds(title, artist, durationMs)
}

function appleTrackIdFromResult(track) {
    const direct = String(track.appleTrackId || "").trim()
    if (/^\d+$/.test(direct)) return direct
    const url = String(track.apple || "")
    return url.match(/[?&]i=(\d+)/)?.[1] || url.match(/\/song\/(?:[^/?#]+\/)?(\d+)/)?.[1] || null
}

async function lookupItunesTrackIdsByIsrc(isrc) {
    const code = normalizeIsrc(isrc)
    if (!code) return []
    const lookupUrl = "https://itunes.apple.com/lookup?isrc=" + encodeURIComponent(code) +
        "&country=" + encodeURIComponent(region()) + "&entity=song"
    const lookupRes = await fetch(lookupUrl, { headers: { "User-Agent": USER_AGENT } })
    if (!lookupRes.ok) return []
    const songs = ((await lookupRes.json())?.results || []).filter(song => song.wrapperType === "track" && song.trackId)
    return songs.map(song => song.trackId)
}

async function lookupItunesTrackIdsByUpc(upc, title, artist, durationMs) {
    const code = String(upc || "").replace(/\D/g, "")
    if (!code) return []
    const lookupUrl = "https://itunes.apple.com/lookup?upc=" + encodeURIComponent(code) +
        "&country=" + encodeURIComponent(region()) + "&entity=song"
    const lookupRes = await fetch(lookupUrl, { headers: { "User-Agent": USER_AGENT } })
    if (!lookupRes.ok) return []
    const songs = ((await lookupRes.json())?.results || []).filter(song => song.wrapperType === "track" && song.trackId)
    return matchingItunesTrackIds(songs, title, artist, durationMs)
}

async function searchItunesTrackIds(title, artist, durationMs) {
    const term = `${title} ${artist}`.trim()
    if (!term) return []
    const searchUrl = ITUNES_SEARCH + "?media=music&entity=song&limit=8&country=" + encodeURIComponent(region()) + "&term=" + encodeURIComponent(term)
    const searchRes = await fetch(searchUrl, { headers: { "User-Agent": USER_AGENT } })
    if (!searchRes.ok) return []
    const songs = (await searchRes.json())?.results
    if (!Array.isArray(songs) || !songs.length) return []
    return matchingItunesTrackIds(songs, title, artist, durationMs)
}

function matchingItunesTrackIds(songs, title, artist, durationMs) {
    return rankItunesSongs(songs, title, artist, durationMs)
        .filter(song => isAcceptableItunesSong(song, title, artist, durationMs))
        .map(song => song.trackId)
        .filter(Boolean)
        .slice(0, 2)
}

function isAcceptableItunesSong(song, title, artist, durationMs) {
    const songName = cleanTitle(song.trackName || "").toLowerCase()
    const normTitle = cleanTitle(title).toLowerCase()
    if (!normTitle || !(songName === normTitle || songName.startsWith(normTitle) || songName.includes(normTitle))) {
        return false
    }
    const normArtist = cleanArtist(artist).toLowerCase()
    const songArtist = cleanArtist(song.artistName || "").toLowerCase()
    if (normArtist && songArtist && songArtist !== normArtist && !songArtist.includes(normArtist) && !normArtist.includes(songArtist)) {
        return false
    }
    const songDur = song.trackTimeMillis || 0
    if (durationMs > 0 && songDur > 0 && Math.abs(songDur - durationMs) > 15000) return false
    return true
}

function normalizeIsrc(isrc) {
    const code = String(isrc || "").replace(/[^0-9A-Za-z]/g, "").toUpperCase()
    return /^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/.test(code) ? code : ""
}

function rankItunesSongs(songs, title, artist, durationMs) {
    const normTitle = cleanTitle(title).toLowerCase()
    const normArtist = cleanArtist(artist).toLowerCase()
    return [...songs].sort((a, b) => itunesSongScore(b, normTitle, normArtist, durationMs) - itunesSongScore(a, normTitle, normArtist, durationMs))
}

function itunesSongScore(song, normTitle, normArtist, durationMs) {
    const songName = cleanTitle(song.trackName || "").toLowerCase()
    const songArtist = cleanArtist(song.artistName || "").toLowerCase()
    let score = 0
    if (songName === normTitle) score += 100
    else if (songName.startsWith(normTitle)) score += 50
    else if (songName.includes(normTitle)) score += 20
    if (normArtist && songArtist === normArtist) score += 40
    else if (normArtist && songArtist.includes(normArtist)) score += 15
    const songDur = song.trackTimeMillis || 0
    if (durationMs > 0 && songDur > 0) {
        const diff = Math.abs(songDur - durationMs)
        if (diff < 10000) score += 30
        else if (diff < 30000) score += 10
    }
    return score
}

async function fetchAppleLyricsById(songId) {
    const lyricsRes = await fetch(PAXSENIX_APPLE_LYRICS + "?id=" + encodeURIComponent(songId), {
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
    return [track.title, track.artist, track.album, track.durationMs || 0, track.appleTrackId, track.isrc, track.upc, ...(fallback || [])]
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
