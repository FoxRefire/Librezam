import { artistFields, compactResult, dateFromTimestamp, yearFromDate } from "../common/songResult.js"

export async function neteaseGuess(audio) {
    let pcm = await convertToPCM(audio)
    let response = await getResponse(pcm)
    console.log(JSON.stringify(response))

    const match = response?.[0]
    const song = match?.song
    if (!song) throw new Error("NetEase recognition found no match")

    // NetEase publishTime is China Standard Time midnight.
    const releaseDate = dateFromTimestamp(song.album?.publishTime, 8 * 60 * 60 * 1000) || ""
    const artistNames = song.artists?.map(artist => artist.name) || []

    return compactResult({
        title: song.name,
        ...artistFields(artistNames, artistNames[0]),
        album: song.album?.name,
        art: song.album?.picUrl,
        netease_music: song.id ? `https://music.163.com/#/song?id=${song.id}` : "",
        releaseDate,
        year: yearFromDate(releaseDate),
        label: song.album?.company,
        durationMs: song.duration,
        trackNumber: Number(song.no) || undefined,
        discNumber: Number(song.disc) || undefined,
        matchOffsetMs: match.startTime,
        score: song.score,
        translatedTitle: song.transName,
        songId: song.id,
        albumId: song.album?.id,
    })
}

async function convertToPCM(audio) {
    // Create AudioContext
    const audioContext = new AudioContext();

    // Convert to ArrayBuffer
    const arrayBuffer = (audio instanceof ArrayBuffer) ? audio : new Uint8Array(audio).buffer;

    // Decode it
    const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);

    // Original sampleRates
    const inputChannels = audioBuffer.numberOfChannels;
    const inputLength = audioBuffer.length;

    // ---- Monauralize it ----
    const monoData = new Float32Array(inputLength);
    for (let i = 0; i < inputLength; i++) {
        let sum = 0;
        for (let ch = 0; ch < inputChannels; ch++) {
            sum += audioBuffer.getChannelData(ch)[i];
        }
        monoData[i] = sum / inputChannels;
    }

    return monoData.buffer
}

async function getResponse(pcm) {
    let response = await fetch(`https://ncm-recognizer-proxy-0vx43g2d4hq2.foxrefire.deno.net/api`, {
        method: "POST",
        body: pcm
    }).then(r => r.json())
    return response
}
