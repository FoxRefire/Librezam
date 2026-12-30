export const DEFAULT_CLIP_SECONDS = 12
export const MIN_CLIP_SECONDS = 1
export const MAX_CLIP_SECONDS = 18

export function defaultRange(duration) {
    const length = Number(duration) || 0
    if (length <= 0) return { start: 0, end: DEFAULT_CLIP_SECONDS }
    if (length <= DEFAULT_CLIP_SECONDS) return { start: 0, end: length }

    // Centre a 12-second window on the midpoint of the track
    const start = Math.max(0, (length - DEFAULT_CLIP_SECONDS) / 2)
    return { start, end: Math.min(length, start + DEFAULT_CLIP_SECONDS) }
}

export function clampRange(start, end, duration, moved = "end") {
    const length = Math.max(0, Number(duration) || 0)
    let from = Number(start)
    let to = Number(end)
    if (!Number.isFinite(from)) from = 0
    if (!Number.isFinite(to)) to = from + DEFAULT_CLIP_SECONDS

    from = Math.min(Math.max(0, from), Math.max(0, length - MIN_CLIP_SECONDS))
    to = Math.min(Math.max(from + MIN_CLIP_SECONDS, to), length || to)
    if (length > 0 && to > length) to = length
    if (to - from < MIN_CLIP_SECONDS && length >= MIN_CLIP_SECONDS) {
        from = Math.max(0, to - MIN_CLIP_SECONDS)
    }

    const maxLen = length > 0 ? Math.min(MAX_CLIP_SECONDS, length) : MAX_CLIP_SECONDS
    if (to - from > maxLen) {
        if (moved === "start") from = Math.max(0, to - maxLen)
        else to = Math.min(length || from + maxLen, from + maxLen)
    }
    return { start: from, end: to }
}

export function formatTime(seconds) {
    const value = Math.max(0, Number(seconds) || 0)
    const mins = Math.floor(value / 60)
    const secs = value - mins * 60
    return `${mins}:${secs.toFixed(1).padStart(4, "0")}`
}

export async function decodeAudioFile(file) {
    const context = new AudioContext()
    try {
        const buffer = await file.arrayBuffer()
        return await context.decodeAudioData(buffer.slice(0))
    } finally {
        await context.close()
    }
}

export function encodeWavSlice(audioBuffer, startSec, endSec) {
    const sampleRate = audioBuffer.sampleRate
    const channels = audioBuffer.numberOfChannels
    const start = Math.max(0, Math.floor(startSec * sampleRate))
    const end = Math.min(audioBuffer.length, Math.ceil(endSec * sampleRate))
    const frameCount = Math.max(0, end - start)
    const bytesPerSample = 2
    const blockAlign = channels * bytesPerSample
    const dataSize = frameCount * blockAlign
    const buffer = new ArrayBuffer(44 + dataSize)
    const view = new DataView(buffer)

    writeString(view, 0, "RIFF")
    view.setUint32(4, 36 + dataSize, true)
    writeString(view, 8, "WAVE")
    writeString(view, 12, "fmt ")
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true)
    view.setUint16(22, channels, true)
    view.setUint32(24, sampleRate, true)
    view.setUint32(28, sampleRate * blockAlign, true)
    view.setUint16(32, blockAlign, true)
    view.setUint16(34, 16, true)
    writeString(view, 36, "data")
    view.setUint32(40, dataSize, true)

    let offset = 44
    for (let i = 0; i < frameCount; i++) {
        for (let ch = 0; ch < channels; ch++) {
            const sample = audioBuffer.getChannelData(ch)[start + i] || 0
            const clipped = Math.max(-1, Math.min(1, sample))
            view.setInt16(offset, clipped < 0 ? clipped * 0x8000 : clipped * 0x7fff, true)
            offset += 2
        }
    }

    return new Uint8Array(buffer)
}

function writeString(view, offset, text) {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
}
