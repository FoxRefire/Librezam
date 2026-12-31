import { parseBlob, updateBuffer, getCover } from "/libs/music-metadata/music-metadata.js"

const WRITABLE_COMMON_KEYS = [
    "title", "artist", "artists", "album", "albumartist", "albumArtist",
    "albumartists", "albumArtists", "date", "year", "genre", "genres",
    "track", "disk", "comment", "comments", "composer", "composers",
    "picture", "lyrics", "bpm", "isrc", "isrcs",
]

export async function readFileMetadata(file) {
    const metadata = await parseBlob(file)
    const cover = getCover(metadata)
    return {
        duration: metadata.format?.duration || 0,
        container: metadata.format?.container || "",
        codec: metadata.format?.codec || "",
        title: metadata.common?.title || "",
        artist: metadata.common?.artist || (metadata.common?.artists || []).join(", "),
        album: metadata.common?.album || "",
        cover,
        common: metadata.common || {},
    }
}

export async function writeRecognitionTags(file, tags) {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const patch = await buildPatch(tags)
    try {
        return await updateBuffer(bytes, patch)
    } catch (firstError) {
        // Existing ID3v2.2/2.3 tags need a full replace; keep unread common fields
        try {
            const metadata = await parseBlob(file)
            const merged = { ...pickWritableCommon(metadata.common), ...patch }
            return await updateBuffer(bytes, merged, { replaceId3: true, id3Version: 3 })
        } catch {
            throw firstError
        }
    }
}

async function buildPatch(tags) {
    const patch = {}
    if (tags.title) patch.title = tags.title
    if (tags.artist) {
        patch.artist = tags.artist
        patch.artists = tags.artists?.length ? tags.artists : [tags.artist]
    }
    if (tags.album) patch.album = tags.album
    if (tags.releaseDate) patch.date = tags.releaseDate
    if (tags.year) patch.year = tags.year
    if (tags.genre) patch.genre = tags.genre
    if (tags.genres?.length) patch.genres = tags.genres
    if (tags.isrc) patch.isrc = tags.isrc
    if (tags.composer) patch.composer = tags.composer
    if (tags.trackNumber) patch.track = { no: Number(tags.trackNumber) }
    if (tags.discNumber) patch.disk = { no: Number(tags.discNumber) }
    if (tags.lyrics) patch.lyrics = tags.lyrics

    const picture = tags.picture || await fetchCoverPicture(tags.art)
    if (picture) patch.picture = [picture]
    return patch
}

function pickWritableCommon(common = {}) {
    const picked = {}
    for (const key of WRITABLE_COMMON_KEYS) {
        if (common[key] != null) picked[key] = common[key]
    }
    return picked
}

async function fetchCoverPicture(url) {
    if (!url) return null
    try {
        const response = await fetch(url)
        if (!response.ok) return null
        const blob = await response.blob()
        const data = new Uint8Array(await blob.arrayBuffer())
        if (!data.length) return null
        return {
            data,
            format: blob.type || "image/jpeg",
            type: "Cover (front)",
        }
    } catch (e) {
        console.log("Cover download failed:", e)
        return null
    }
}

export function taggedFileName(originalName) {
    return originalName || "tagged-audio"
}
