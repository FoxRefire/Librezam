import { activeLyricIndex } from "../common/lyrics.js"
import { t } from "./i18n.js"

const followState = new WeakMap()
const FOLLOW_INTERVAL_MS = 160
const USER_SCROLL_HOLD_MS = 2500

export function renderLyrics(container, lyrics, { offsetMs, status, expanded = false, onToggle } = {}) {
    if (!container) return
    stopLyricsFollow(container)
    container.hidden = false
    container.innerHTML = ""
    container.classList.toggle("is-expanded", Boolean(expanded))

    const header = document.createElement("div")
    header.className = "lyrics-header"

    const toggle = document.createElement("button")
    toggle.type = "button"
    toggle.className = "lyrics-toggle-btn"
    toggle.setAttribute("aria-expanded", String(Boolean(expanded)))

    const title = document.createElement("span")
    title.className = "lyrics-title"
    title.textContent = t("lyrics")
    toggle.appendChild(title)

    const meta = document.createElement("span")
    meta.className = "lyrics-header-meta"
    if (lyrics?.provider) {
        const source = document.createElement("span")
        source.className = "lyrics-source"
        source.textContent = lyrics.provider
        meta.appendChild(source)
    }
    const icon = document.createElement("i")
    icon.className = "material-icons lyrics-toggle"
    icon.textContent = expanded ? "expand_less" : "expand_more"
    meta.appendChild(icon)
    toggle.appendChild(meta)
    header.appendChild(toggle)

    const plainText = lyricsPlainText(lyrics)
    if (plainText && status !== "loading") {
        header.appendChild(createCopyButton(plainText))
    }
    container.appendChild(header)

    const body = document.createElement("div")
    body.className = "lyrics-body"
    container.appendChild(body)

    toggle.addEventListener("click", () => {
        const next = !container.classList.contains("is-expanded")
        setLyricsExpanded(container, next)
        onToggle?.(next)
    })

    if (status === "loading") {
        body.classList.add("is-muted")
        body.textContent = t("loadingLyrics")
        return
    }
    if (!lyrics?.lines?.length) {
        body.classList.add("is-muted")
        body.textContent = t("lyricsNotFound")
        return
    }

    const activeIndex = lyrics.synced ? activeLyricIndex(lyrics.lines, offsetMs) : -1
    lyrics.lines.forEach((line, index) => {
        const row = document.createElement("div")
        row.className = "lyrics-line"
        if (!line.text) row.classList.add("is-blank")
        if (index === activeIndex) row.classList.add("is-active")
        row.textContent = line.text || " "
        body.appendChild(row)
    })

    if (expanded) scrollActiveLyricIntoBody(body)
}

export function hideLyrics(container) {
    if (!container) return
    stopLyricsFollow(container)
    container.hidden = true
    container.classList.remove("is-expanded")
    container.innerHTML = ""
}

export function syncLyricsPosition(container, lyrics, offsetMs, { scroll = true } = {}) {
    if (!container || !lyrics?.synced || !lyrics.lines?.length) return -1
    const body = container.querySelector(".lyrics-body")
    if (!body || body.classList.contains("is-muted")) return -1

    const activeIndex = activeLyricIndex(lyrics.lines, offsetMs)
    const rows = body.querySelectorAll(".lyrics-line")
    rows.forEach((row, index) => {
        row.classList.toggle("is-active", index === activeIndex)
    })

    const state = followState.get(container)
    if (state) state.lastIndex = activeIndex
    if (scroll && container.classList.contains("is-expanded") && !isUserHoldingScroll(state)) {
        scrollActiveLyricIntoBody(body)
    }
    return activeIndex
}

export function startLyricsFollow(container, lyrics, getOffsetMs) {
    if (!container || !lyrics?.synced || !lyrics.lines?.length || typeof getOffsetMs !== "function") return
    stopLyricsFollow(container)

    const body = container.querySelector(".lyrics-body")
    const state = {
        lyrics,
        getOffsetMs,
        timer: null,
        lastIndex: null,
        userHoldUntil: 0,
        ticking: false,
        onUserScroll: () => {
            state.userHoldUntil = Date.now() + USER_SCROLL_HOLD_MS
        },
    }
    followState.set(container, state)
    body?.addEventListener("wheel", state.onUserScroll, { passive: true })
    body?.addEventListener("touchmove", state.onUserScroll, { passive: true })
    body?.addEventListener("pointerdown", state.onUserScroll, { passive: true })

    const tick = async () => {
        if (state.ticking) return
        state.ticking = true
        try {
            const offsetMs = await state.getOffsetMs()
            if (followState.get(container) !== state) return
            const activeIndex = lyrics.synced ? activeLyricIndex(lyrics.lines, offsetMs) : -1
            if (activeIndex === state.lastIndex) return
            syncLyricsPosition(container, lyrics, offsetMs)
        } catch (error) {
            console.log("Failed to follow lyrics position:", error)
        } finally {
            state.ticking = false
        }
    }

    tick()
    state.timer = setInterval(tick, FOLLOW_INTERVAL_MS)
}

export function stopLyricsFollow(container) {
    const state = followState.get(container)
    if (!state) return
    clearInterval(state.timer)
    const body = container?.querySelector?.(".lyrics-body")
    if (body && state.onUserScroll) {
        body.removeEventListener("wheel", state.onUserScroll)
        body.removeEventListener("touchmove", state.onUserScroll)
        body.removeEventListener("pointerdown", state.onUserScroll)
    }
    followState.delete(container)
}

function lyricsPlainText(lyrics) {
    if (lyrics?.plain?.trim()) return lyrics.plain.trim()
    return (lyrics?.lines || []).map(line => line.text).filter(Boolean).join("\n")
}

function createCopyButton(plainText) {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "lyrics-copy"
    button.title = t("copyLyrics")
    button.setAttribute("aria-label", t("copyLyrics"))

    const icon = document.createElement("i")
    icon.className = "material-icons"
    icon.textContent = "content_copy"
    button.appendChild(icon)

    let resetTimer = null
    button.addEventListener("click", async event => {
        event.preventDefault()
        event.stopPropagation()
        const copied = await copyText(plainText)
        icon.textContent = copied ? "check" : "content_copy"
        button.title = copied ? t("lyricsCopied") : t("copyLyricsFailed")
        button.setAttribute("aria-label", button.title)
        button.classList.toggle("is-copied", copied)
        clearTimeout(resetTimer)
        resetTimer = setTimeout(() => {
            icon.textContent = "content_copy"
            button.title = t("copyLyrics")
            button.setAttribute("aria-label", t("copyLyrics"))
            button.classList.remove("is-copied")
        }, 1600)
    })
    return button
}

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text)
        return true
    } catch (error) {
        console.log("Failed to copy lyrics:", error)
        return false
    }
}

function setLyricsExpanded(container, expanded) {
    container.classList.toggle("is-expanded", expanded)
    const toggle = container.querySelector(".lyrics-toggle-btn")
    const icon = container.querySelector(".lyrics-toggle")
    if (toggle) toggle.setAttribute("aria-expanded", String(expanded))
    if (icon) icon.textContent = expanded ? "expand_less" : "expand_more"
    if (!expanded) return

    const state = followState.get(container)
    if (state) state.userHoldUntil = 0
    scrollActiveLyricIntoBody(container.querySelector(".lyrics-body"))
}

function isUserHoldingScroll(state) {
    return Boolean(state && Date.now() < state.userHoldUntil)
}

function scrollActiveLyricIntoBody(body) {
    const active = body?.querySelector(".lyrics-line.is-active")
    if (!body || !active) return
    // Keep the popup header in place: scroll only the lyrics pane.
    const bodyRect = body.getBoundingClientRect()
    const activeRect = active.getBoundingClientRect()
    body.scrollTop += (activeRect.top - bodyRect.top) - (body.clientHeight / 2) + (active.clientHeight / 2)
}
