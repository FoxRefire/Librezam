export function compactResult(result) {
    const compacted = {}
    for (const [key, value] of Object.entries(result)) {
        if (value == null || value === "") continue
        if (Array.isArray(value)) {
            const items = value.filter(item => item != null && item !== "")
            if (!items.length) continue
            compacted[key] = items
            continue
        }
        if (typeof value === "number" && !Number.isFinite(value)) continue
        compacted[key] = value
    }
    return compacted
}

export function uniqueNames(names) {
    const seen = new Set()
    const out = []
    for (const name of names || []) {
        const trimmed = String(name || "").trim()
        if (!trimmed) continue
        const key = trimmed.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        out.push(trimmed)
    }
    return out
}

export function artistFields(names, fallback = "") {
    const artists = uniqueNames(names)
    if (!artists.length && fallback) artists.push(String(fallback).trim())
    return {
        artist: artists.join(", "),
        artists,
    }
}

export function yearFromDate(value) {
    const match = String(value || "").match(/^(\d{4})/)
    return match ? Number(match[1]) : undefined
}

export function secondsToMs(value) {
    const seconds = Number(value)
    return Number.isFinite(seconds) ? Math.round(seconds * 1000) : undefined
}

export function timecodeToMs(value) {
    if (value == null || value === "") return undefined
    if (typeof value === "number" && Number.isFinite(value)) {
        return value >= 1000 ? Math.round(value) : Math.round(value * 1000)
    }

    const text = String(value).trim()
    if (/^\d+(\.\d+)?$/.test(text)) {
        const amount = Number(text)
        return amount >= 1000 ? Math.round(amount) : Math.round(amount * 1000)
    }

    const parts = text.split(":").map(Number)
    if (!parts.length || parts.some(part => !Number.isFinite(part))) return undefined
    const seconds = parts.reduce((total, part) => total * 60 + part, 0)
    return Math.round(seconds * 1000)
}

export function dateFromTimestamp(value, offsetMs = 0) {
    const ms = Number(value)
    if (!Number.isFinite(ms) || ms <= 0) return undefined
    const date = new Date(ms + offsetMs)
    if (Number.isNaN(date.getTime())) return undefined
    const month = String(date.getUTCMonth() + 1).padStart(2, "0")
    const day = String(date.getUTCDate()).padStart(2, "0")
    return `${date.getUTCFullYear()}-${month}-${day}`
}

export function formatClock(ms) {
    if (!Number.isFinite(ms) || ms < 0) return ""
    const total = Math.round(ms / 1000)
    const minutes = Math.floor(total / 60)
    const seconds = String(total % 60).padStart(2, "0")
    return `${minutes}:${seconds}`
}

export function extraMetaLine(result = {}) {
    return [
        result.genre || result.genres?.[0],
        result.releaseDate || result.year,
        result.durationMs != null ? formatClock(result.durationMs) : "",
        result.label,
        result.isrc,
    ].filter(Boolean).join(" · ")
}
