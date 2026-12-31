import { getStorage } from "../common/storageHelper.js"
import { artistFields, compactResult, timecodeToMs, yearFromDate } from "../common/songResult.js"

export async function auddGuess(audio) {
    let response = await getResponse(audio)
    console.log(JSON.stringify(response))

    const song = response.result || {}
    const apple = song.apple_music || {}
    const deezer = song.deezer || {}
    const spotify = song.spotify || {}
    const artistNames = spotify.artists?.map(artist => artist.name)
        || deezer.contributors?.map(artist => artist.name)
        || [song.artist]
    const releaseDate = song.release_date || apple.releaseDate || deezer.release_date || spotify.album?.release_date || ""
    const durationMs = apple.durationInMillis || spotify.duration_ms
        || (deezer.duration ? deezer.duration * 1000 : undefined)
    const genres = apple.genreNames || []

    // Keep the AudD song_link thumbnail. Apple Music artwork is omitted on purpose:
    // that block is occasionally missing from the API response.
    return compactResult({
        title: song.title,
        ...artistFields(artistNames, song.artist),
        album: song.album || apple.albumName || deezer.album?.title || spotify.album?.name,
        art: song.song_link ? `${song.song_link}?thumb` : "",
        apple: apple.url,
        appleTrackId: apple.playParams?.id || apple.id,
        deezer: deezer.link,
        spotify: spotify.external_urls?.spotify,
        isrc: song.isrc || apple.isrc || deezer.isrc || spotify.external_ids?.isrc,
        genre: genres[0],
        genres,
        label: song.label,
        releaseDate,
        year: yearFromDate(releaseDate),
        durationMs,
        trackNumber: apple.trackNumber || deezer.track_position || spotify.track_number,
        discNumber: apple.discNumber || deezer.disk_number || spotify.disc_number,
        composer: apple.composerName,
        explicit: spotify.explicit ?? deezer.explicit_lyrics,
        matchOffsetMs: timecodeToMs(song.timecode),
        preview: apple.previews?.[0]?.url || deezer.preview || spotify.preview_url,
        hasLyrics: apple.hasLyrics,
        songUrl: song.song_link,
        popularity: spotify.popularity,
    })
}

async function getResponse(audio) {
    let body = new FormData()
    let auddToken = await getStorage("auddToken")
    body.append("api_token", auddToken)
    body.append("file", new Blob([audio]))
    body.append("return", "apple_music,spotify,deezer")

    return await fetch("https://api.audd.io/?jsonp=?", {
        method: "POST",
        body: body
    }).then(r => r.text()).then(t => JSON.parse(t.slice(2, -1)))
}
