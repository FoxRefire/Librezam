// Turn a local audio (or video) file into short clips for the recognition backends.
// The file is decoded once and cut into one clip per fallback rule, so a file is
// handled like a recording that is already finished.

const SAMPLE_RATE = 16000 // Shazam fingerprints 16 kHz mono; the other backends resample as they need
const SILENCE = 0.01 // about -40 dBFS

// Returns [{ audio, ms }] for each duration in ms: a mono 16-bit WAV clip that starts
// where the sound starts, and its actual length (shorter when the file is shorter)
export async function cutAudioFile(file, durations) {
    const context = new OfflineAudioContext(1, 1, SAMPLE_RATE)
    const buffer = await context.decodeAudioData(await file.arrayBuffer())
    if (!buffer.length) throw new Error("The file contains no audio")

    const start = soundStart(buffer)
    const longest = Math.round(Math.max(...durations) * SAMPLE_RATE / 1000)
    const samples = mixToMono(buffer, start, Math.min(start + longest, buffer.length))

    return durations.map(ms => {
        const clip = samples.subarray(0, Math.round(ms * SAMPLE_RATE / 1000))
        return { audio: encodeWav(clip), ms: Math.round(clip.length * 1000 / SAMPLE_RATE) }
    })
}

// Skip leading silence so the short clips are not wasted on it
function soundStart(buffer) {
    let start = buffer.length
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
        const index = buffer.getChannelData(ch).findIndex(sample => Math.abs(sample) > SILENCE)
        if (index !== -1) start = Math.min(start, index)
    }
    return start < buffer.length ? start : 0
}

function mixToMono(buffer, from, to) {
    const mono = new Float32Array(to - from)
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
        const data = buffer.getChannelData(ch)
        for (let i = 0; i < mono.length; i++) mono[i] += data[from + i] / buffer.numberOfChannels
    }
    return mono
}

// Every backend can decode (or upload) 16-bit PCM WAV
function encodeWav(samples) {
    const view = new DataView(new ArrayBuffer(44 + samples.length * 2))
    const writeText = (offset, text) => [...text].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)))
    writeText(0, "RIFF")
    view.setUint32(4, 36 + samples.length * 2, true)
    writeText(8, "WAVE")
    writeText(12, "fmt ")
    view.setUint32(16, 16, true) // fmt chunk size
    view.setUint16(20, 1, true) // PCM
    view.setUint16(22, 1, true) // mono
    view.setUint32(24, SAMPLE_RATE, true)
    view.setUint32(28, SAMPLE_RATE * 2, true) // bytes per second
    view.setUint16(32, 2, true) // bytes per sample frame
    view.setUint16(34, 16, true) // bits per sample
    writeText(36, "data")
    view.setUint32(40, samples.length * 2, true)
    samples.forEach((sample, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 0x7fff, true))
    return new Uint8Array(view.buffer)
}
