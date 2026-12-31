import { activeLyricIndex } from "../common/lyrics.js"
import { t } from "./i18n.js"

export function renderLyrics(container, lyrics, { offsetMs, status, expanded = false, onToggle } = {}) {
    if (!container) return
    container.hidden = false
    container.innerHTML = ""
    container.classList.toggle("is-expanded", Boolean(expanded))

    const header = document.createElement("button")
    header.type = "button"
    header.className = "lyrics-header"
    header.setAttribute("aria-expanded", String(Boolean(expanded)))

    const title = document.createElement("span")
    title.className = "lyrics-title"
    title.textContent = t("lyrics")
    header.appendChild(title)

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
    header.appendChild(meta)
    container.appendChild(header)

    const body = document.createElement("div")
    body.className = "lyrics-body"
    container.appendChild(body)

    header.addEventListener("click", () => {
        const next = !container.classList.contains("is-expanded")
        setLyricsExpanded(container, next, offsetMs)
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
    container.hidden = true
    container.classList.remove("is-expanded")
    container.innerHTML = ""
}

function setLyricsExpanded(container, expanded, offsetMs) {
    container.classList.toggle("is-expanded", expanded)
    const header = container.querySelector(".lyrics-header")
    const icon = container.querySelector(".lyrics-toggle")
    if (header) header.setAttribute("aria-expanded", String(expanded))
    if (icon) icon.textContent = expanded ? "expand_less" : "expand_more"
    if (expanded) scrollActiveLyricIntoBody(container.querySelector(".lyrics-body"))
}

function scrollActiveLyricIntoBody(body) {
    const active = body?.querySelector(".lyrics-line.is-active")
    if (!body || !active) return
    // Keep the popup header in place: scroll only the lyrics pane.
    const bodyRect = body.getBoundingClientRect()
    const activeRect = active.getBoundingClientRect()
    body.scrollTop += (activeRect.top - bodyRect.top) - (body.clientHeight / 2) + (active.clientHeight / 2)
}
