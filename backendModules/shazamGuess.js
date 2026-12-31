import "/libs/shazam-api.min.js"
import { artistFields, compactResult, secondsToMs, yearFromDate } from "../common/songResult.js"

export async function shazamGuess(audio) {
    let pcm = await convertToPCM(audio)
    let response = await getResponse(pcm)
    console.log(JSON.stringify(response))

    const track = response.track || {}
    const metadata = track.sections?.[0]?.metadata || []
    const album = metadataText(metadata, ["Album", "アルバム", "앨범", "专辑", "專輯", "Альбом"]) || metadata[0]?.text || ""
    const label = metadataText(metadata, ["Label", "レーベル", "레이블", "唱片公司", "Лейбл", "Wytwórnia"]) || metadata[1]?.text || ""
    const releaseDate = metadataText(metadata, ["Released", "リリース日", "발매일", "发行时间", "發行日期", "Дата выпуска", "Data wydania", "Erschienen", "Sortie", "Publicado", "Pubblicato"]) || metadata[2]?.text || ""
    const appleTrackId = track.hub?.actions?.find(action => action.type === "applemusicplay")?.id
    const preview = track.hub?.actions?.find(action =>
        typeof action.uri === "string" && action.uri.includes("itunes.apple.com")
    )?.uri

    return compactResult({
        title: track.title,
        ...artistFields([track.subtitle], track.subtitle),
        album,
        art: track.share?.image || track.images?.coverarthq || track.images?.coverart,
        apple: appleTrackId && track.albumadamid
            ? `https://music.apple.com/album/${track.albumadamid}?i=${appleTrackId}`
            : (track.myshazam?.apple?.actions?.[0]?.uri || ""),
        isrc: track.isrc,
        genre: track.genres?.primary,
        label,
        releaseDate,
        year: yearFromDate(releaseDate),
        explicit: track.hub?.explicit,
        matchOffsetMs: secondsToMs(response.matches?.[0]?.offset),
        preview,
        songUrl: track.url || track.share?.href,
        shazamId: track.key,
        appleTrackId,
        appleAlbumId: track.albumadamid,
    })
}

function metadataText(metadata, titles) {
    const wanted = new Set(titles.map(title => title.toLowerCase()))
    return metadata.find(entry => wanted.has(String(entry.title || "").toLowerCase()))?.text || ""
}

async function convertToPCM(audio) {
    const audioContext = new AudioContext({
        sampleRate: 16000
    });

    const audioBuffer = await audioContext.decodeAudioData(new Uint8Array(audio).buffer);
    const numChannels = audioBuffer.numberOfChannels;
    const length = audioBuffer.length;

    const pcmData = new Int16Array(length);

    for (let i = 0; i < length; i++) {
        let sum = 0;
        for (let ch = 0; ch < numChannels; ch++) {
            sum += audioBuffer.getChannelData(ch)[i];
        }
        let mixed = sum / numChannels;

        pcmData[i] = Math.max(-32768, Math.min(32767, mixed * 32767));
    }

    return new Uint8Array(pcmData.buffer);
}



async function getResponse(pcm) {
    let language = navigator.language.split("-")[0]
    let shazam = new ShazamAPI.Shazam({
        language
    })
    let samples = ShazamAPI.s16LEToSamplesArray(pcm);
    return await shazam.fullRecognizeSong(samples)
}
