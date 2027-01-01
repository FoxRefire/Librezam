// Kugou "listen and recognize" client.
// Request shape follows lx-music-desktop-enhanced's kgRecognizer:
// s16le mono 8 kHz PCM, Android signature MD5(key + sorted params + raw body + key).

import { getStorage } from "../common/storageHelper.js"
import { artistFields, compactResult, yearFromDate } from "../common/songResult.js"

const ANDROID_KEY = "OIlwieks28dk2k092lksi2UIkp"
const APP_ID = 1005
const CLIENT_VERSION = 20489

export async function kugouGuess(audio) {
    const pcm = await convertToPCM(audio)
    const response = await getResponse(pcm)
    console.log(JSON.stringify(response))

    const items = Array.isArray(response?.data)
        ? response.data
        : (response?.data?.list ?? response?.data?.songs ?? [])
    const recognizeCovers = await getStorage("recognizeCoverSongs")
    // db_from "cover" means the input matched through Kugou's cover index.
    // Related suggestions omit db_from, so they must not count as original matches.
    const candidates = recognizeCovers
        ? items
        : items.filter(item => item?.db_from && item.db_from !== "cover")
    const song = candidates.map(mapItem).find(Boolean)
    if (response?.status !== 1 || !song) {
        throw new Error(response?.error_msg || response?.msg || "Kugou recognition found no match")
    }
    return song
}

function mapItem(item) {
    const baseName = item.songname ?? item.song_name ?? ""
    if (!baseName) return null
    const nameSuffix = item.songNameSuffix ?? item.song_name_suffix
    const authors = Array.isArray(item.authors) ? item.authors : []
    const album = Array.isArray(item.album) ? item.album[0] : item.album
    const albumName = typeof album === "string"
        ? album
        : (album?.albumname ?? album?.album_name ?? album?.name ?? item.album_name ?? "")
    const cover = item.union_cover ? item.union_cover.replace("{size}", "400") : ""
    const artistNames = authors.map(author => author.name ?? author.author_name)
    const fallbackArtist = item.singername ?? item.singer_name ?? ""
    const albumId = album?.albumid ?? album?.album_id ?? item.album_id ?? ""
    const hash = item.hash_128 || item.hash_hit || item.hash_320 || item.hash_flac || ""
    const releaseDate = album?.publish_date || item.publish_date || ""
    const durationMs = item.timelength_128 || item.timelength_320 || item.timelength_flac
    const kugouUrl = item.mixsongid
        ? `https://www.kugou.com/mixsong/${item.mixsongid}.html`
        : (hash && albumId ? `https://www.kugou.com/song/#hash=${hash}&album_id=${albumId}` : "")

    return compactResult({
        title: nameSuffix ? `${baseName} (${nameSuffix})` : baseName,
        ...artistFields(artistNames.length ? artistNames : String(fallbackArtist).split(/[,、]/), fallbackArtist),
        album: albumName || "",
        art: cover,
        kugou: kugouUrl,
        releaseDate,
        year: yearFromDate(releaseDate),
        durationMs,
        // Kugou reports match offset in 64 ms fingerprint frames.
        matchOffsetMs: Number.isFinite(Number(item.timeoffset)) ? Math.round(Number(item.timeoffset) * 64) : undefined,
        lyricsId: item.lyric_id,
        language: item.res_privilege?.[0]?.trans_param?.language,
        songId: item.mixsongid || item.songid,
        albumId,
        hash,
    })
}

async function convertToPCM(audio) {
    const audioContext = new AudioContext({ sampleRate: 16000 })
    try {
        const audioBuffer = await audioContext.decodeAudioData(new Uint8Array(audio).buffer)
        const channels = audioBuffer.numberOfChannels
        const length = audioBuffer.length
        const mono = new Float32Array(length)
        for (let i = 0; i < length; i++) {
            let sum = 0
            for (let ch = 0; ch < channels; ch++) sum += audioBuffer.getChannelData(ch)[i]
            mono[i] = sum / channels
        }
        const at16k = audioBuffer.sampleRate === 16000
            ? mono
            : resampleFloat(mono, audioBuffer.sampleRate, 16000)
        return resample16kTo8k(floatToS16le(at16k))
    } finally {
        await audioContext.close()
    }
}

function resampleFloat(input, fromRate, toRate) {
    const outLength = Math.max(0, Math.floor(input.length * toRate / fromRate))
    const out = new Float32Array(outLength)
    const ratio = fromRate / toRate
    for (let i = 0; i < outLength; i++) {
        const pos = i * ratio
        const index = Math.floor(pos)
        const frac = pos - index
        const a = input[index] ?? 0
        const b = input[Math.min(index + 1, input.length - 1)] ?? a
        out[i] = a + (b - a) * frac
    }
    return out
}

function floatToS16le(samples) {
    const out = new Uint8Array(samples.length * 2)
    const view = new DataView(out.buffer)
    for (let i = 0; i < samples.length; i++) {
        const value = Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767)))
        view.setInt16(i * 2, value, true)
    }
    return out
}

// Captured PCM is s16le mono 16 kHz. Kugou expects s16le mono 8 kHz, averaged in pairs.
function resample16kTo8k(pcm) {
    const outSamples = Math.floor(pcm.length / 4)
    const out = new Uint8Array(outSamples * 2)
    const src = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength)
    const dst = new DataView(out.buffer)
    for (let i = 0; i < outSamples; i++) {
        const a = src.getInt16(i * 4, true)
        const b = i * 4 + 2 < pcm.length ? src.getInt16(i * 4 + 2, true) : a
        dst.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round((a + b) / 2))), true)
    }
    return out
}

function getDeviceIdentity() {
    const dfid = "-"
    const mid = BigInt(`0x${md5(dfid)}`).toString()
    return { dfid, mid, uuid: md5(`${dfid}${mid}`) }
}

function signRequest(params, body) {
    const paramsString = Object.keys(params).sort().map(name => `${name}=${String(params[name])}`).join("")
    const key = new TextEncoder().encode(ANDROID_KEY)
    const paramsBytes = new TextEncoder().encode(paramsString)
    const data = new Uint8Array(key.length + paramsBytes.length + body.length + key.length)
    let offset = 0
    data.set(key, offset); offset += key.length
    data.set(paramsBytes, offset); offset += paramsBytes.length
    data.set(body, offset); offset += body.length
    data.set(key, offset)
    return md5(data)
}

async function getResponse(pcm) {
    if (!pcm.length) throw new Error("Kugou recognition found no match")
    const clienttime = Math.floor(Date.now() / 1000)
    const device = getDeviceIdentity()
    const params = {
        ...device,
        appid: APP_ID,
        clientver: CLIENT_VERSION,
        clienttime,
        fpid: Date.now(),
        area_code: 1,
        include_unpublish: 1,
        useid: 0,
        multi_result: 1
    }
    const query = new URLSearchParams({
        ...Object.fromEntries(Object.entries(params).map(([name, value]) => [name, String(value)])),
        signature: signRequest(params, pcm)
    })

    const response = await fetch(`https://gateway.kugou.com/fingerprint.service/v1/music_trackid_mulit?${query.toString()}`, {
        method: "POST",
        headers: {
            "content-type": "application/octet-stream",
            dfid: "-",
            mid: device.mid,
            clienttime: String(clienttime),
            "kg-rc": "1",
            "kg-thash": "5d816a0",
            "kg-rec": "1",
            "kg-rf": "B9EDA08A64250DEFFBCADDEE00F8F25F"
        },
        body: pcm
    })
    if (!response.ok) throw new Error(`Kugou recognition failed (${response.status})`)
    return await response.json()
}

function md5(data) {
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data
    const bitLen = bytes.length * 8
    const padZeros = ((56 - ((bytes.length + 1) % 64)) + 64) % 64
    const total = bytes.length + 1 + padZeros + 8
    const buf = new Uint8Array(total)
    buf.set(bytes)
    buf[bytes.length] = 0x80
    const view = new DataView(buf.buffer)
    view.setUint32(total - 8, bitLen >>> 0, true)
    view.setUint32(total - 4, Math.floor(bitLen / 0x100000000), true)

    let a0 = 0x67452301
    let b0 = 0xefcdab89
    let c0 = 0x98badcfe
    let d0 = 0x10325476
    const s = [
        7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
        5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
        4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
        6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
    ]
    const K = new Uint32Array(64)
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000)

    const rotl = (x, c) => (((x << c) | (x >>> (32 - c))) >>> 0)
    for (let offset = 0; offset < total; offset += 64) {
        let A = a0, B = b0, C = c0, D = d0
        for (let i = 0; i < 64; i++) {
            let F, g
            if (i < 16) {
                F = (B & C) | (~B & D)
                g = i
            } else if (i < 32) {
                F = (D & B) | (~D & C)
                g = (5 * i + 1) % 16
            } else if (i < 48) {
                F = B ^ C ^ D
                g = (3 * i + 5) % 16
            } else {
                F = C ^ (B | ~D)
                g = (7 * i) % 16
            }
            F = (F + A + K[i] + view.getUint32(offset + g * 4, true)) >>> 0
            A = D
            D = C
            C = B
            B = (B + rotl(F, s[i])) >>> 0
        }
        a0 = (a0 + A) >>> 0
        b0 = (b0 + B) >>> 0
        c0 = (c0 + C) >>> 0
        d0 = (d0 + D) >>> 0
    }

    const out = new DataView(new ArrayBuffer(16))
    out.setUint32(0, a0, true)
    out.setUint32(4, b0, true)
    out.setUint32(8, c0, true)
    out.setUint32(12, d0, true)
    return [...new Uint8Array(out.buffer)].map(b => b.toString(16).padStart(2, "0")).join("")
}
