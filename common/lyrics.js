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
    { id: "netease", name: "NetEase" },
    { id: "qq_music", name: "QQ Music" },
    { id: "apple_music", name: "Apple Music" },
]

export const DEFAULT_LYRICS_FALLBACK = LYRICS_PROVIDERS.map(provider => provider.id)

const PROVIDERS = [
    { id: "apple_music", name: "Apple Music", getLyrics: getAppleMusicLyrics },
    { id: "lyricsplus", name: "LyricsPlus", getLyrics: getLyricsPlusLyrics },
    { id: "lrclib", name: "LRCLIB", getLyrics: getLrclibLyrics },
    { id: "kugou", name: "KuGou", getLyrics: getKugouLyrics },
    { id: "netease", name: "NetEase", getLyrics: getNeteaseLyrics },
    { id: "qq_music", name: "QQ Music", getLyrics: getQqMusicLyrics },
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
    let lrcOffsetMs = 0
    for (const row of text.split(/\r?\n/)) {
        const trimmed = row.trim()
        const offsetMatch = trimmed.match(/^\[offset:\s*(-?\d+)\s*\]$/i)
        if (offsetMatch) {
            lrcOffsetMs = Number(offsetMatch[1]) || 0
            continue
        }
        const stamps = [...row.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)]
        if (!stamps.length) {
            if (/^\[[a-zA-Z]+:/.test(trimmed)) continue
            const plainLine = stripWordTimings(row).trim()
            if (plainLine) lines.push({ timeMs: null, text: plainLine })
            continue
        }
        const lyricText = stripWordTimings(row.replace(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g, "")).trim()
        for (const stamp of stamps) {
            lines.push({ timeMs: lrcStampToMs(stamp) + lrcOffsetMs, text: lyricText })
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
        songId: track.songId,
        songMid: track.songMid,
        netease_music: track.netease_music,
        qq_music: track.qq_music,
        lyricsId: track.lyricsId,
        artists: track.artists,
    }

    await enrichLyricsQuery(query)

    let plainFallback = null
    for (const id of fallback) {
        const provider = PROVIDERS.find(entry => entry.id === id)
        if (!provider) continue
        try {
            const raw = await lookupProviderLyrics(provider, query)
            if (!raw || !String(raw).trim()) continue
            const parsed = parseLyrics(raw)
            if (!parsed.plain || lyricPlainLooksUnusable(parsed.plain)) continue
            const hit = { provider: provider.name, raw: String(raw).trim(), ...parsed }
            if (hit.synced) return hit
            if (!plainFallback) plainFallback = hit
        } catch (error) {
            console.log(`${provider.name} lyrics failed:`, error)
        }
    }
    return plainFallback
}

async function lookupProviderLyrics(provider, query) {
    for (const identity of searchIdentities(query)) {
        const raw = await provider.getLyrics({
            ...query,
            title: identity.title,
            artist: identity.artist,
            matchTitle: query.title,
            matchArtist: query.artist,
        })
        if (raw && String(raw).trim()) return raw
    }
    return null
}

function searchIdentities(query) {
    const titles = lyricsSearchTitles(query)
    const artists = lyricsSearchArtists(query)
    const identities = []
    for (const title of titles) {
        for (const artist of artists.length ? artists : [""]) {
            identities.push({ title, artist })
        }
    }
    return identities.length ? identities : [{ title: query.title, artist: query.artist || "" }]
}

function uniqueLyricValues(values) {
    const seen = new Set()
    const out = []
    for (const value of values) {
        const text = String(value || "").trim()
        if (!text) continue
        const key = text.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        out.push(text)
    }
    return out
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

async function enrichLyricsQuery(query) {
    try {
        const song = await lookupItunesCatalogSong(query)
        if (!song) return query
        if (!query.durationMs && song.trackTimeMillis) query.durationMs = song.trackTimeMillis
        if (!query.appleTrackId && song.trackId) query.appleTrackId = String(song.trackId)
        if (!query.album && song.collectionName) query.album = song.collectionName

        const catalogTitle = String(song.trackName || "").trim()
        if (catalogTitle) query.catalogTitle = catalogTitle

        const catalogArtist = String(song.artistName || "").trim()
        if (catalogArtist) query.catalogArtist = catalogArtist
    } catch (e) {}
    return query
}

async function lookupItunesCatalogSong(query) {
    const knownId = appleTrackIdFromResult(query)
    if (knownId) {
        const song = await lookupItunesSongById(knownId)
        if (song) return song
    }

    const isrcIds = await lookupItunesTrackIdsByIsrc(query.isrc)
    if (isrcIds[0]) {
        const song = await lookupItunesSongById(isrcIds[0])
        if (song) return song
    }

    return searchItunesCatalogSong(query.title, query.artist, query.durationMs)
}

async function searchItunesCatalogSong(title, artist, durationMs) {
    const term = `${title || ""} ${artist || ""}`.trim()
    if (!term) return null
    for (const country of itunesSearchCountries()) {
        try {
            const searchUrl = ITUNES_SEARCH + "?media=music&entity=song&limit=8&term=" + encodeURIComponent(term) +
                (country ? "&country=" + encodeURIComponent(country) : "")
            const searchRes = await fetch(searchUrl, { headers: { "User-Agent": USER_AGENT } })
            if (!searchRes.ok) continue
            const songs = (await searchRes.json())?.results
            if (!Array.isArray(songs) || !songs.length) continue
            const match = pickItunesSearchSong(songs, title, artist, durationMs)
            if (!match?.trackId) continue
            return await lookupItunesSongById(match.trackId) || match
        } catch (e) {}
    }
    return null
}

function itunesSearchCountries() {
    const countries = ["us"]
    try {
        const current = region()
        if (current && !countries.includes(current)) countries.push(current)
    } catch (e) {}
    countries.push("")
    return countries
}

function pickItunesSearchSong(songs, title, artist, durationMs) {
    const close = rankItunesSongs(songs, title, artist, durationMs).filter(song => {
        const songName = cleanTitle(song.trackName || "").toLowerCase()
        const normTitle = cleanTitle(title).toLowerCase()
        if (!isCloseTitleMatch(songName, normTitle) || isAlternateCut(song.trackName, title)) return false
        const songDur = song.trackTimeMillis || 0
        if (durationMs > 0 && songDur > 0 && Math.abs(songDur - durationMs) > 15000) return false
        return true
    })
    if (!close.length) return null

    const normArtist = cleanArtist(artist).toLowerCase()
    const artistHits = close.filter(song => {
        const songArtist = cleanArtist(song.artistName || "").toLowerCase()
        return !normArtist || (songArtist && artistsLooselyMatch(songArtist, normArtist))
    })
    if (artistHits.length) return artistHits[0]
    if (!normArtist) return close[0]

    const topArtist = cleanArtist(close[0].artistName || "").toLowerCase()
    if (!topArtist) return null
    const agreeing = close.filter(song => artistsLooselyMatch(cleanArtist(song.artistName || "").toLowerCase(), topArtist))
    return agreeing.length >= 2 ? close[0] : null
}

function itunesLookupCountries() {
    const countries = ["", "us"]
    try {
        const current = region()
        if (current && !countries.includes(current)) countries.push(current)
    } catch (e) {}
    return countries
}

async function lookupItunesSongById(trackId) {
    const id = String(trackId || "").trim()
    if (!/^\d+$/.test(id)) return null
    for (const country of itunesLookupCountries()) {
        try {
            const lookupUrl = "https://itunes.apple.com/lookup?id=" + encodeURIComponent(id) +
                "&entity=song" + (country ? "&country=" + encodeURIComponent(country) : "")
            const lookupRes = await fetch(lookupUrl, { headers: { "User-Agent": USER_AGENT } })
            if (!lookupRes.ok) continue
            const songs = ((await lookupRes.json())?.results || []).filter(song => song.wrapperType === "track" && song.trackId)
            const match = songs.find(song => String(song.trackId) === id) || songs[0]
            if (match) return match
        } catch (e) {}
    }
    return null
}

async function getLrclibLyrics(track) {
    const title = cleanLrclibText(track.title)
    const artist = cleanLrclibText(track.artist || "")
    const durationSec = Math.floor((track.durationMs || 0) / 1000)

    if (durationSec > 0) {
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
    }

    try {
        const searchUrl = "https://lrclib.net/api/search?track_name=" + encodeURIComponent(title) +
            "&artist_name=" + encodeURIComponent(artist)
        const searchRes = await fetch(searchUrl, { headers: { "User-Agent": USER_AGENT } })
        if (!searchRes.ok) return null
        const hits = (await searchRes.json() || []).filter(hit => isAcceptableLrclibHit(hit, title, artist, durationSec, track))
        if (!hits.length) return null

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

function isAcceptableLrclibHit(hit, title, artist, durationSec, track) {
    if (!titlesMatchQuery(hit.trackName || hit.name, title, track) || isAlternateCut(hit.trackName || hit.name, title)) return false
    const songDur = Number(hit.duration) || 0
    if (durationSec > 0 && songDur > 0 && Math.abs(songDur - durationSec) > 15) return false
    const songArtist = cleanArtist(hit.artistName || "")
    if ((artist || track?.catalogArtist) && songArtist && !artistsMatchQuery(songArtist, artist, track)) return false
    return true
}

async function getKugouLyrics(track) {
    const keyword = `${track.title} ${track.artist || ""}`.trim()
    try {
        const searchUrl = "https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&keyword=" +
            encodeURIComponent(keyword) + "&duration=" + (track.durationMs || 0) + "&hash="
        const searchRes = await fetch(searchUrl, { headers: { "User-Agent": USER_AGENT } })
        if (!searchRes.ok) return null
        const searchData = await searchRes.json()
        const candidates = rankKugouCandidates(searchData?.candidates, track)
        for (const candidate of candidates) {
            const downloadUrl = "https://lyrics.kugou.com/download?ver=1&client=pc&id=" +
                encodeURIComponent(candidate.id) + "&accesskey=" + encodeURIComponent(candidate.accesskey) +
                "&fmt=lrc&charset=utf8"
            const downloadRes = await fetch(downloadUrl, { headers: { "User-Agent": USER_AGENT } })
            if (!downloadRes.ok) continue
            const downloadData = await downloadRes.json()
            if (!downloadData?.content) continue
            const raw = decodeBase64Utf8(downloadData.content)
            if (lyricPlainLooksUnusable(parseLyrics(raw).plain)) continue
            return raw
        }
        return null
    } catch (e) {
        return null
    }
}

function rankKugouCandidates(candidates, track) {
    if (!Array.isArray(candidates) || !candidates.length) return []
    const title = cleanTitle(track.title).toLowerCase()
    const artist = cleanArtist(track.artist || "").toLowerCase()
    const durationMs = track.durationMs || 0
    const lyricsId = Number(track.lyricsId) || 0
    return [...candidates]
        .sort((a, b) => kugouCandidateScore(b, title, artist, durationMs, lyricsId) - kugouCandidateScore(a, title, artist, durationMs, lyricsId))
        .filter(candidate => isAcceptableKugouCandidate(candidate, track.title, track.artist, durationMs, track))
}

function pickKugouCandidate(candidates, track) {
    if (!Array.isArray(candidates) || !candidates.length) return null
    const title = cleanTitle(track.title).toLowerCase()
    const artist = cleanArtist(track.artist || "").toLowerCase()
    const durationMs = track.durationMs || 0
    const ranked = [...candidates].sort((a, b) => kugouCandidateScore(b, title, artist, durationMs) - kugouCandidateScore(a, title, artist, durationMs))
    return ranked.find(candidate => isAcceptableKugouCandidate(candidate, track.title, track.artist, durationMs, track)) || null
}

function isAcceptableKugouCandidate(candidate, title, artist, durationMs, track) {
    const songTitle = candidate.song || candidate.songname
    if (!titlesMatchQuery(songTitle, title, track) || isAlternateCut(songTitle, title)) return false
    if (isLowQualityKugouCandidate(candidate, songTitle)) return false
    const songDur = Number(candidate.duration) || 0
    const durationClose = durationMs > 0 && songDur > 0 && Math.abs(songDur - durationMs) <= 30000
    if (durationMs > 0 && songDur > 0 && !durationClose) return false
    const songArtist = String(candidate.singer || candidate.singername || "")
    if ((artist || track?.catalogArtist) && songArtist && !artistsMatchQuery(songArtist, artist, track)) return false
    return Boolean(candidate.id && candidate.accesskey)
}

function kugouCandidateScore(candidate, normTitle, normArtist, durationMs, lyricsId = 0) {
    const songName = cleanTitle(candidate.song || candidate.songname || "").toLowerCase()
    const songArtist = String(candidate.singer || candidate.singername || "").toLowerCase()
    let score = Number(candidate.score) || 0
    if (songName === normTitle) score += 100
    else if (isCloseTitleMatch(songName, normTitle)) score += 50
    if (normArtist && songArtist.includes(normArtist)) score += 40
    const songDur = Number(candidate.duration) || 0
    if (durationMs > 0 && songDur > 0) {
        const diff = Math.abs(songDur - durationMs)
        if (diff < 10000) score += 30
        else if (diff < 30000) score += 10
    }
    const productFrom = String(candidate.product_from || "")
    if (productFrom.includes("官方")) score += 30
    const language = String(candidate.language || "")
    if (language.includes("日语")) score += 25
    else if (language.includes("汉语") || language.includes("国语")) score += 15
    else if (language.includes("纯音乐")) score -= 80
    if (lyricsId && Number(candidate.id) === lyricsId) score += 120
    return score
}

function isLowQualityKugouCandidate(candidate, songTitle) {
    const language = String(candidate.language || "")
    if (language.includes("纯音乐")) return true
    const song = String(songTitle || "")
    if (/instrumental|off[\s-]?vocal|伴奏/i.test(song)) return true
    return false
}

function lyricPlainLooksUnusable(plain) {
    const lines = String(plain || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 10)
    if (!lines.length) return false
    let brokenLines = 0
    for (const line of lines) {
        if (/[\u3040-\u30ff\u3400-\u9fff]/.test(line)) continue
        const tokens = line.split(/\s+/)
        if (tokens.length < 5) continue
        const shortLatin = tokens.filter(token => token.length >= 1 && token.length <= 4 && /^[A-Za-z]+$/.test(token)).length
        if (shortLatin >= Math.floor(tokens.length * 0.65)) brokenLines++
    }
    return brokenLines >= 2
}

async function getNeteaseLyrics(track) {
    const title = cleanTitle(track.title)
    const artist = cleanArtist(track.artist || "")
    const durationMs = track.durationMs || 0

    try {
        const knownId = neteaseSongIdFromResult(track)
        let songIds = knownId ? [knownId] : await searchNeteaseSongIds(title, artist, durationMs, track.album, artist, track)
        if (!knownId && !songIds.length && artist) {
            songIds = await searchNeteaseSongIds(title, "", durationMs, track.album, artist, track)
        }
        for (const songId of songIds) {
            const lyrics = await fetchNeteaseLyricsById(songId)
            if (lyrics?.trim()) return lyrics.trim()
        }
    } catch (e) {}
    return null
}

function neteaseSongIdFromResult(track) {
    const url = String(track.netease_music || "")
    return url.match(/[?&]id=(\d+)/)?.[1] || url.match(/\/song\/(\d+)/)?.[1] || null
}

async function searchNeteaseSongIds(title, artist, durationMs, album, matchArtist = artist, track) {
    const keyword = `${title} ${artist}`.trim()
    if (!keyword) return []
    const searchUrl = "https://music.163.com/api/cloudsearch/pc?s=" + encodeURIComponent(keyword) +
        "&type=1&offset=0&limit=10"
    const searchRes = await fetch(searchUrl, {
        headers: { "Accept": "application/json", "User-Agent": USER_AGENT },
    })
    if (!searchRes.ok) return []
    const songs = (await searchRes.json())?.result?.songs
    if (!Array.isArray(songs) || !songs.length) return []
    return rankNeteaseSongs(songs, title, matchArtist, durationMs, album)
        .filter(song => isAcceptableNeteaseSong(song, title, matchArtist, durationMs, track))
        .map(song => song.id)
        .filter(Boolean)
        .slice(0, 2)
}

function neteaseSongArtists(song) {
    return (song.ar || song.artists || []).map(artist => artist?.name).filter(Boolean)
}

function isAcceptableNeteaseSong(song, title, artist, durationMs, track) {
    if (!titlesMatchQuery(song.name, title, track) || isAlternateCut(song.name, title)) return false
    const songDur = song.dt || song.duration || 0
    const durationClose = durationMs > 0 && songDur > 0 && Math.abs(songDur - durationMs) <= 15000
    if (durationMs > 0 && songDur > 0 && !durationClose) return false
    const songArtist = neteaseSongArtists(song).join(" ")
    if ((artist || track?.catalogArtist) && (!songArtist || !artistsMatchQuery(songArtist, artist, track))) {
        return false
    }
    return true
}

function rankNeteaseSongs(songs, title, artist, durationMs, album) {
    const normTitle = cleanTitle(title).toLowerCase()
    const normArtist = cleanArtist(artist).toLowerCase()
    const normAlbum = String(album || "").trim().toLowerCase()
    return [...songs].sort((a, b) => neteaseSongScore(b, normTitle, normArtist, durationMs, normAlbum) - neteaseSongScore(a, normTitle, normArtist, durationMs, normAlbum))
}

function neteaseSongScore(song, normTitle, normArtist, durationMs, normAlbum) {
    const songName = cleanTitle(song.name || "").toLowerCase()
    const songArtist = neteaseSongArtists(song).join(" ").toLowerCase()
    const songAlbum = String(song.al?.name || song.album?.name || "").toLowerCase()
    let score = 0
    if (songName === normTitle) score += 100
    else if (songName.startsWith(normTitle)) score += 50
    else if (songName.includes(normTitle)) score += 20
    if (normArtist && songArtist.includes(normArtist)) score += 40
    const songDur = song.dt || song.duration || 0
    if (durationMs > 0 && songDur > 0) {
        const diff = Math.abs(songDur - durationMs)
        if (diff < 10000) score += 30
        else if (diff < 30000) score += 10
    }
    if (normAlbum && songAlbum && (songAlbum === normAlbum || songAlbum.includes(normAlbum))) score += 10
    return score
}

async function fetchNeteaseLyricsById(songId) {
    const lyricsRes = await fetch("https://music.163.com/api/song/lyric/v1?id=" + encodeURIComponent(songId) +
        "&lv=1&kv=1&tv=-1&yv=1", {
        headers: { "Accept": "application/json", "User-Agent": USER_AGENT },
    })
    if (!lyricsRes.ok) return null
    const data = await lyricsRes.json()
    const yrc = convertYrcToEnhancedLrc(data?.yrc?.lyric)
    if (yrc?.trim()) return stripNeteaseCreditRows(yrc)
    const lrc = stripNeteaseCreditRows(data?.lrc?.lyric)
    return lrc?.trim() || null
}

function convertYrcToEnhancedLrc(yrc) {
    if (!yrc || !String(yrc).trim()) return null
    const lines = []
    for (const rawLine of String(yrc).split(/\r?\n/)) {
        const trimmed = rawLine.trim()
        if (!trimmed || trimmed.startsWith("{")) continue
        const lineMatch = trimmed.match(/^\[(\d+),(\d+)](.*)$/)
        if (!lineMatch) continue
        const lineStart = Number(lineMatch[1])
        const content = lineMatch[3] || ""
        const words = [...content.matchAll(/\((\d+),(\d+),\d+\)([^(]*)/g)]
        if (!words.length) {
            const text = content.replace(/\(\d+,\d+(?:,\d+)?\)/g, "").trim()
            if (text) lines.push(msToLRCTimestamp(lineStart) + text)
            continue
        }
        let lineStr = msToLRCTimestamp(lineStart)
        let previous = ""
        for (const word of words) {
            const text = word[3] || ""
            lineStr += "<" + msToLRCTimestampInline(Number(word[1])) + ">" + latinWordGap(previous, text) + text
            previous = text
        }
        lines.push(lineStr)
    }
    return lines.length ? lines.join("\n") : null
}

function stripNeteaseCreditRows(raw) {
    if (!raw) return ""
    return String(raw).split(/\r?\n/).filter(line => {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith("{")) return false
        const text = trimmed.replace(/^(?:\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?])+/, "").trim()
        return !/^(?:作词|作曲|编曲|作詞|編曲|詞曲|词曲|制作人|製作人|词|曲)\s*[:：]/.test(text)
    }).join("\n")
}

async function getQqMusicLyrics(track) {
    const title = cleanTitle(track.title)
    const artist = cleanArtist(track.artist || "")
    const durationMs = track.durationMs || 0

    try {
        const knownMid = qqSongMidFromResult(track)
        let candidates = knownMid
            ? [{ mid: knownMid, id: qqSongIdFromResult(track), title: track.title, artist: track.artist, album: track.album }]
            : await searchQqSongs(title, artist)
        if (!knownMid && !candidates.length && artist) {
            candidates = await searchQqSongs(title, "")
        }
        const selected = knownMid ? candidates : pickQqSongs(candidates, title, artist, durationMs, track.album, track)
        for (const song of selected) {
            const lyrics = await fetchQqLyricsByMid(song.mid)
            const cleaned = cleanQqLyrics(lyrics, song.title || title, song.artist || artist)
            if (cleaned?.trim()) return cleaned.trim()
            const pax = await fetchQqPaxLyrics(song)
            const paxCleaned = cleanQqLyrics(pax, song.title || title, song.artist || artist)
            if (paxCleaned?.trim()) return paxCleaned.trim()
        }
        const portato = await fetchQqPortatoLyrics(title, artist, durationMs, track.album)
        const portatoCleaned = cleanQqLyrics(portato, title, artist)
        if (portatoCleaned?.trim()) return portatoCleaned.trim()
    } catch (e) {}
    return null
}

function qqSongMidFromResult(track) {
    const direct = String(track.songMid || "").trim()
    if (/^[0-9A-Za-z]+$/.test(direct)) return direct
    return String(track.qq_music || "").match(/songDetail\/([0-9A-Za-z]+)/)?.[1] || null
}

function qqSongIdFromResult(track) {
    const url = String(track.qq_music || "")
    if (!/songDetail\//.test(url) && !track.songMid) return 0
    const id = Number(track.songId)
    return Number.isFinite(id) && id > 0 ? id : 0
}

async function searchQqSongs(title, artist) {
    const query = `${title} ${artist}`.trim()
    if (!query) return []
    const smartbox = await searchQqSmartbox(query)
    if (smartbox.length) return smartbox
    return searchQqCatalog(query)
}

async function searchQqCatalog(query) {
    try {
        const searchUrl = "https://c.y.qq.com/soso/fcgi-bin/client_search_cp?format=json&inCharset=utf8&outCharset=utf8&platform=yqq.json&new_json=1&n=20&p=1&w=" +
            encodeURIComponent(query)
        const searchRes = await fetch(searchUrl, {
            headers: { "Accept": "application/json", "User-Agent": USER_AGENT },
            signal: AbortSignal.timeout(2500),
        })
        if (!searchRes.ok) return []
        const songs = (await searchRes.json())?.data?.song?.list
        if (!Array.isArray(songs) || !songs.length) return []
        return songs.map(song => {
            const artists = (song.singer || song.artists || []).map(item => item?.name).filter(Boolean)
            const durationMs = song.interval ? song.interval * 1000 : (song.duration > 20000 ? song.duration : (song.duration || 0) * 1000)
            return {
                id: song.id || 0,
                mid: song.mid || song.songmid || "",
                title: song.title || song.name || "",
                artist: artists.join(", "),
                artists,
                album: song.album?.name || song.album || "",
                durationMs,
            }
        }).filter(song => song.mid)
    } catch (e) {
        return []
    }
}

async function searchQqSmartbox(query) {
    try {
        const searchUrl = "https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?format=json&inCharset=utf-8&outCharset=utf-8&key=" +
            encodeURIComponent(query)
        const searchRes = await fetch(searchUrl, {
            headers: { "Accept": "application/json", "User-Agent": USER_AGENT },
        })
        if (!searchRes.ok) return []
        const songs = (await searchRes.json())?.data?.song?.itemlist
        if (!Array.isArray(songs) || !songs.length) return []
        return songs.map(song => ({
            id: Number(song.id) || 0,
            mid: song.mid || "",
            title: song.name || "",
            artist: song.singer || "",
            artists: song.singer ? [song.singer] : [],
            album: "",
            durationMs: 0,
        })).filter(song => song.mid)
    } catch (e) {
        return []
    }
}

function pickQqSongs(candidates, title, artist, durationMs, album, track) {
    const normTitle = cleanTitle(title).toLowerCase()
    const normArtist = cleanArtist(artist).toLowerCase()
    const ranked = [...candidates].sort((a, b) => qqSongScore(b, normTitle, normArtist, durationMs, album) - qqSongScore(a, normTitle, normArtist, durationMs, album))
    return ranked.filter(song => isAcceptableQqSong(song, title, artist, durationMs, track)).slice(0, 2)
}

function isAcceptableQqSong(song, title, artist, durationMs, track) {
    if (!titlesMatchQuery(song.title, title, track) || isAlternateCut(song.title, title)) return false
    const durationClose = durationMs > 0 && song.durationMs > 0 && Math.abs(song.durationMs - durationMs) <= 15000
    if (durationMs > 0 && song.durationMs > 0 && !durationClose) return false
    const songArtist = String(song.artist || "")
    if ((artist || track?.catalogArtist) && (!songArtist || !artistsMatchQuery(songArtist, artist, track))) {
        return false
    }
    return true
}

function qqSongScore(song, normTitle, normArtist, durationMs, album) {
    const songName = cleanTitle(song.title || "").toLowerCase()
    const songArtist = String(song.artist || "").toLowerCase()
    const songAlbum = String(song.album || "").toLowerCase()
    const normAlbum = String(album || "").trim().toLowerCase()
    let score = 0
    if (songName === normTitle) score += 100
    else if (songName.startsWith(normTitle)) score += 50
    else if (songName.includes(normTitle)) score += 20
    if (normArtist && songArtist.includes(normArtist)) score += 40
    if (durationMs > 0 && song.durationMs > 0) {
        const diff = Math.abs(song.durationMs - durationMs)
        if (diff < 10000) score += 30
        else if (diff < 30000) score += 10
    }
    if (normAlbum && songAlbum && (songAlbum === normAlbum || songAlbum.includes(normAlbum))) score += 10
    return score
}

async function fetchQqLyricsByMid(songMid) {
    if (!songMid) return null
    const lyricsRes = await fetch("https://u.y.qq.com/cgi-bin/musicu.fcg", {
        method: "POST",
        headers: { "Accept": "application/json", "Content-Type": "application/json", "User-Agent": USER_AGENT },
        body: JSON.stringify({
            lyric: {
                module: "music.musichallSong.PlayLyricInfo",
                method: "GetPlayLyricInfo",
                param: { songMID: songMid, songID: 0 },
            },
        }),
    })
    if (!lyricsRes.ok) return null
    const data = (await lyricsRes.json())?.lyric?.data
    const lyric = decodeMaybeBase64(data?.lyric)
    if (lyric?.trim()) return lyric.trim()
    return decodeMaybeBase64(data?.trans)?.trim() || null
}

async function fetchQqPaxLyrics(song) {
    try {
        const lyricsRes = await fetch("https://paxsenix.alwaysdata.net/getQQLyrics.php", {
            method: "POST",
            headers: { "Accept": "application/json", "Content-Type": "application/json", "User-Agent": USER_AGENT },
            body: JSON.stringify({
                artist: song.artists?.length ? song.artists : String(song.artist || "").split(/[,、/&]/).map(name => name.trim()).filter(Boolean),
                album: song.album || "",
                id: song.id || 0,
                title: song.title || "",
            }),
        })
        if (!lyricsRes.ok) return null
        const raw = await lyricsRes.text()
        return convertPaxQqResponse(raw)
    } catch (e) {
        return null
    }
}

async function fetchQqPortatoLyrics(title, artist, durationMs, album) {
    try {
        const durationSec = Math.floor((durationMs || 0) / 1000)
        const url = "https://lyrics-api.boidu.dev/qq/getLyrics?s=" + encodeURIComponent(title) +
            "&a=" + encodeURIComponent(artist) +
            (durationSec > 0 ? "&d=" + durationSec : "") +
            (album ? "&al=" + encodeURIComponent(album) : "")
        const res = await fetch(url, { headers: { "Accept": "application/json", "User-Agent": USER_AGENT } })
        if (!res.ok) return null
        const data = await res.json()
        const raw = data?.lyrics || data?.lrc || data?.ttml || ""
        return convertQqRawLyrics(raw)
    } catch (e) {
        return null
    }
}

function convertPaxQqResponse(raw) {
    const text = String(raw || "").trim()
    if (!text) return null
    try {
        const data = JSON.parse(text)
        const rows = Array.isArray(data) ? data : data?.content
        if (Array.isArray(rows) && rows.length) {
            return formatPaxContent(data?.type || "Syllable", rows)
        }
        if (typeof data?.lrc === "string" && data.lrc.trim()) return data.lrc.trim()
        if (typeof data?.lyrics === "string" && data.lyrics.trim()) return convertQqRawLyrics(data.lyrics)
    } catch (e) {}
    return convertQqRawLyrics(text)
}

function convertQqRawLyrics(raw) {
    let text = String(raw || "").trim()
    if (!text) return null
    const xmlContent = text.match(/LyricContent="([^"]*)"/)
    if (xmlContent) {
        text = xmlContent[1]
            .replace(/&quot;/g, "\"")
            .replace(/&apos;/g, "'")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&amp;/g, "&")
    }
    if (/^\[\d+,\d+]/.test(text.split(/\r?\n/).find(line => /^\[\d+,\d+]/.test(line.trim())) || "")) {
        return convertKaraokeLrc(text)
    }
    return text
}

function convertKaraokeLrc(raw) {
    const lines = []
    for (const rawLine of String(raw || "").split(/\r?\n/)) {
        const trimmed = rawLine.trim()
        const lineMatch = trimmed.match(/^\[(\d+),(\d+)](.*)$/)
        if (!lineMatch) {
            if (trimmed) lines.push(trimmed)
            continue
        }
        const lineStart = Number(lineMatch[1])
        const body = lineMatch[3] || ""
        const prefixWords = [...body.matchAll(/\((\d+),(\d+)(?:,\d+)?\)([^()]*)/g)]
        const suffixWords = [...body.matchAll(/([^()]*)\((\d+),(\d+)(?:,\d+)?\)/g)]
        const prefixText = prefixWords.map(word => word[3] || "").join("")
        const suffixText = suffixWords.map(word => word[1] || "").join("")
        if (prefixWords.length && prefixText.length >= suffixText.length) {
            let lineStr = msToLRCTimestamp(lineStart)
            let previous = ""
            for (const word of prefixWords) {
                const text = word[3] || ""
                lineStr += "<" + msToLRCTimestampInline(Number(word[1])) + ">" + latinWordGap(previous, text) + text
                previous = text
            }
            lines.push(lineStr)
            continue
        }
        if (suffixWords.length) {
            let lineStr = msToLRCTimestamp(lineStart)
            let previous = ""
            for (const word of suffixWords) {
                const text = word[1] || ""
                lineStr += "<" + msToLRCTimestampInline(Number(word[2])) + ">" + latinWordGap(previous, text) + text
                previous = text
            }
            lines.push(lineStr)
            continue
        }
        const text = body.replace(/\(\d+,\d+(?:,\d+)?\)/g, "").trim()
        lines.push(msToLRCTimestamp(lineStart) + text)
    }
    return lines.join("\n")
}

function cleanQqLyrics(raw, songTitle, artist) {
    const converted = convertQqRawLyrics(raw)
    if (!converted?.trim()) return null
    const title = compactLyricText(cleanTitle(songTitle) || songTitle)
    const artistName = compactLyricText(cleanArtist(artist))
    const lines = converted.split(/\r?\n/)
    const cleaned = []
    let seenLyric = false
    for (const line of lines) {
        const text = line.replace(/^(?:\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?])+/, "").replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, "").trim()
        const compact = compactLyricText(text)
        if (/^\[[a-zA-Z]+:/.test(text)) continue
        if (/^(?:作词|作詞|作曲|作曲者|编曲|编曲者|編曲|編曲者|詞曲|词曲|作詞作曲|作词作曲|詞|词|曲)\s*[:：]/.test(text)) continue
        if (!seenLyric && title && compact.includes(title) && (!artistName || compact.includes(artistName) || /\s[-–—]\s/.test(text))) continue
        if (text) seenLyric = true
        cleaned.push(line)
    }
    return cleaned.join("\n").trim()
}

function isCloseTitleMatch(songName, normTitle) {
    if (!normTitle || !songName) return false
    if (songName === normTitle) return true
    const songBase = titleBase(songName)
    const queryBase = titleBase(normTitle)
    if (songBase && queryBase && songBase === queryBase) return true
    return ["(", "（", "[", "【", " - ", " feat.", " feat ", " ft.", " ft "].some(suffix =>
        songName.startsWith(normTitle + suffix) || songName.startsWith(normTitle + " " + suffix) ||
        (queryBase && (songName.startsWith(queryBase + suffix) || songName.startsWith(queryBase + " " + suffix)))
    )
}

function titleBase(title) {
    let text = cleanTitle(title).toLowerCase()
    let previous = ""
    while (text && text !== previous) {
        previous = text
        text = text.replace(/\s*[\(（\[【][^\)）\]】]*[\)）\]】]\s*$/u, "").trim()
    }
    return text || cleanTitle(title).toLowerCase()
}

function titlesMatchQuery(songTitle, queryTitle, track) {
    const songName = cleanTitle(songTitle).toLowerCase()
    const titles = uniqueLyricValues([
        ...lyricsSearchTitles(track || {}),
        queryTitle,
        lyricsPrimaryTitle(queryTitle),
        titleBase(queryTitle),
    ])
    return titles.some(title => isCloseTitleMatch(songName, cleanTitle(title).toLowerCase()))
}

function artistsLooselyMatch(songArtist, normArtist) {
    return songArtist.includes(normArtist) || normArtist.includes(cleanArtist(songArtist).toLowerCase())
}

function artistsMatch(songArtist, queryArtist) {
    const song = cleanArtist(songArtist).toLowerCase()
    const query = cleanArtist(queryArtist).toLowerCase()
    if (!song || !query) return false
    if (artistsLooselyMatch(String(songArtist || "").toLowerCase(), query) || artistsLooselyMatch(song, query)) return true
    return cjkArtistsClose(song, query)
}

function artistsMatchQuery(songArtist, queryArtist, track) {
    const names = uniqueLyricValues([
        ...lyricsSearchArtists(track || {}),
        queryArtist,
        track?.matchArtist,
    ])
    if (!names.length) return true
    return names.some(name => artistsMatch(songArtist, name))
}

function cjkArtistsClose(left, right) {
    if (!/[\u3040-\u30ff\u3400-\u9fff]/.test(left) || !/[\u3040-\u30ff\u3400-\u9fff]/.test(right)) return false
    if (Math.min(left.length, right.length) < 4 || Math.abs(left.length - right.length) > 1) return false
    return levenshtein(left, right) <= 1
}

function levenshtein(left, right) {
    const rows = Array.from({ length: left.length + 1 }, (_, i) => [i])
    for (let j = 1; j <= right.length; j++) rows[0][j] = j
    for (let i = 1; i <= left.length; i++) {
        for (let j = 1; j <= right.length; j++) {
            const cost = left[i - 1] === right[j - 1] ? 0 : 1
            rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost)
        }
    }
    return rows[left.length][right.length]
}

function isAlternateCut(songTitle, queryTitle) {
    const song = String(songTitle || "").toLowerCase()
    const query = String(queryTitle || "").toLowerCase()
    return /カラオケ|karaoke|instrumental|inst\.|伴奏|off vocal|original karaoke/.test(song) &&
        !/カラオケ|karaoke|instrumental|inst\.|伴奏|off vocal|original karaoke/.test(query)
}

function compactLyricText(text) {
    return String(text || "").toLowerCase().replace(/\s+/g, "")
}

function latinWordGap(previous, next) {
    if (!previous || !next) return ""
    if (/\s$/.test(previous) || /^\s/.test(next)) return ""
    return /[A-Za-z0-9]$/.test(previous) && /^[A-Za-z0-9]/.test(next) ? " " : ""
}

function decodeMaybeBase64(value) {
    const text = String(value || "").trim()
    if (!text) return ""
    if (/^\[[a-zA-Z]+:/.test(text) || /^\[\d{1,3}:\d{2}/.test(text)) return text
    try {
        return decodeBase64Utf8(text)
    } catch (e) {
        return text
    }
}

async function getLyricsPlusLyrics(track) {
    const durationSec = Math.max(0, Math.floor((track.durationMs || 0) / 1000))
    const titles = lyricsSearchTitles(track)
    const artists = lyricsSearchArtists(track)
    if (!artists.length) return null

    for (const title of titles) {
        for (const artist of artists) {
            const hit = await fetchLyricsPlusHit(title, artist, durationSec)
            if (hit?.trim()) return hit.trim()
        }
    }
    return null
}

async function fetchLyricsPlusHit(title, artist, durationSec) {
    const durations = [...new Set(durationSec > 0 ? [durationSec, 0] : [0])]
    for (const duration of durations) {
        for (const server of LYRICSPLUS_MIRRORS) {
            try {
                const url = server + "/v2/lyrics/get?title=" + encodeURIComponent(title) +
                    "&artist=" + encodeURIComponent(artist) +
                    (duration > 0 ? "&duration=" + duration : "")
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
    }
    return null
}

function lyricsSearchTitles(track) {
    const ordered = []
    const seen = new Set()
    const addTitle = raw => {
        const text = String(raw || "").trim()
        if (!text) return
        const candidates = [
            lyricsPrimaryTitle(text),
            cleanTitle(text),
            titleBase(text),
            text,
        ]
        for (const title of candidates) {
            const key = String(title || "").trim()
            if (!key || seen.has(key)) continue
            seen.add(key)
            ordered.push(key)
        }
    }
    addTitle(track.catalogTitle)
    addTitle(track.title)
    addTitle(track.matchTitle)
    return ordered
}

function lyricsSearchArtists(track) {
    const ordered = []
    const seen = new Set()
    const add = name => {
        const text = String(name || "").trim()
        if (!text) return
        const candidates = [lyricsArtistBase(text), ...splitArtistTokens(text).map(lyricsArtistBase)]
        for (const artist of candidates) {
            const key = String(artist || "").trim()
            if (!key || seen.has(key)) continue
            seen.add(key)
            ordered.push(key)
        }
    }
    add(track.catalogArtist)
    add(track.artist || "")
    if (Array.isArray(track.artists)) track.artists.forEach(add)
    for (const name of lyricArtistNames(track)) add(name)
    return ordered
}

function lyricsPrimaryTitle(title) {
    let text = cleanTitle(title)
    text = text.replace(/\s+sung by\b.*$/i, "").trim()
    return stripTrailingParentheticals(text).trim()
}

function lyricsArtistBase(name) {
    return cleanArtist(name)
}

function stripTrailingParentheticals(text) {
    let out = String(text || "").trim()
    let previous = ""
    while (out && out !== previous) {
        previous = out
        out = out.replace(/\s*[\(（][^)）]*[\)）]\s*$/u, "").trim()
    }
    return out
}

function lyricArtistNames(track) {
    const seeds = [track.artist, track.catalogArtist, ...(Array.isArray(track.artists) ? track.artists : [])]
    const tokens = []
    for (const seed of seeds) {
        const text = String(seed || "").trim()
        if (!text) continue
        tokens.push(text)
        tokens.push(...splitArtistTokens(text))
    }
    return uniqueLyricValues(...tokens)
}

function splitArtistTokens(text) {
    return String(text || "").split(/[,&/、]/).map(part => part.trim()).filter(Boolean)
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

    const upcIds = await lookupItunesTrackIdsByUpc(track.upc, title, artist, durationMs, track)
    if (upcIds.length) return upcIds

    return searchItunesTrackIds(title, artist, durationMs, track)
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
    for (const country of itunesLookupCountries()) {
        try {
            const lookupUrl = "https://itunes.apple.com/lookup?isrc=" + encodeURIComponent(code) +
                "&entity=song" + (country ? "&country=" + encodeURIComponent(country) : "")
            const lookupRes = await fetch(lookupUrl, { headers: { "User-Agent": USER_AGENT } })
            if (!lookupRes.ok) continue
            const songs = ((await lookupRes.json())?.results || []).filter(song => song.wrapperType === "track" && song.trackId)
            if (songs.length) return songs.map(song => song.trackId)
        } catch (e) {}
    }
    return []
}

async function lookupItunesTrackIdsByUpc(upc, title, artist, durationMs, track) {
    const code = String(upc || "").replace(/\D/g, "")
    if (!code) return []
    const lookupUrl = "https://itunes.apple.com/lookup?upc=" + encodeURIComponent(code) +
        "&country=" + encodeURIComponent(region()) + "&entity=song"
    const lookupRes = await fetch(lookupUrl, { headers: { "User-Agent": USER_AGENT } })
    if (!lookupRes.ok) return []
    const songs = ((await lookupRes.json())?.results || []).filter(song => song.wrapperType === "track" && song.trackId)
    return matchingItunesTrackIds(songs, title, artist, durationMs, track)
}

async function searchItunesTrackIds(title, artist, durationMs, track) {
    const term = `${title} ${artist}`.trim()
    if (!term) return []
    const searchUrl = ITUNES_SEARCH + "?media=music&entity=song&limit=8&country=" + encodeURIComponent(region()) + "&term=" + encodeURIComponent(term)
    const searchRes = await fetch(searchUrl, { headers: { "User-Agent": USER_AGENT } })
    if (!searchRes.ok) return []
    const songs = (await searchRes.json())?.results
    if (!Array.isArray(songs) || !songs.length) return []
    return matchingItunesTrackIds(songs, title, artist, durationMs, track)
}

function matchingItunesTrackIds(songs, title, artist, durationMs, track) {
    return rankItunesSongs(songs, title, artist, durationMs)
        .filter(song => isAcceptableItunesSong(song, title, artist, durationMs, track))
        .map(song => song.trackId)
        .filter(Boolean)
        .slice(0, 2)
}

function isAcceptableItunesSong(song, title, artist, durationMs, track) {
    if (!titlesMatchQuery(song.trackName, title, track) || isAlternateCut(song.trackName, title)) {
        return false
    }
    const songArtist = cleanArtist(song.artistName || "")
    if ((artist || track?.catalogArtist) && songArtist && !artistsMatchQuery(songArtist, artist, track)) {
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
    return [track.title, track.artist, track.album, track.durationMs || 0, track.appleTrackId, track.isrc, track.upc, track.songId, track.songMid, ...(fallback || [])]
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
    return splitArtistTokens(stripTrailingParentheticals(String(artist || "").trim()))[0] || ""
}

function stripWordTimings(text) {
    return String(text || "")
        .replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, "")
        .replace(/<\d+,\d+,\d+>/g, "")
        .replace(/(?<=[\u3040-\u30ff\u3400-\u9fff])\s+(?=[\u3040-\u30ff\u3400-\u9fff])/g, "")
        .replace(/\s{2,}/g, " ")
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
