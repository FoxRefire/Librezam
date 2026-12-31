import { getStorage, setStorage, Defaults } from "../common/storageHelper.js"
import { DEFAULT_LYRICS_FALLBACK, LYRICS_PROVIDERS, normalizeLyricsFallback } from "../common/lyrics.js"
import { t, translatePage } from "./i18n.js"
import { uiToast } from "./ui.js"

const providerById = Object.fromEntries(LYRICS_PROVIDERS.map(provider => [provider.id, provider]))

let enabledProviders = []
let draggedId = null

init()

async function init() {
    await translatePage()
    const showLyrics = document.getElementById("showLyrics")
    showLyrics.checked = await getStorage("showLyrics")
    setFallbackVisible(showLyrics.checked)
    showLyrics.addEventListener("change", async () => {
        await setStorage("showLyrics", showLyrics.checked)
        setFallbackVisible(showLyrics.checked)
    })
    enabledProviders = normalizeLyricsFallback(await getStorage("lyricsFallback"))
    render()
    document.getElementById("resetLyricsFallback").addEventListener("click", resetToDefault)
}

function setFallbackVisible(visible) {
    document.getElementById("lyricsFallbackControls").hidden = !visible
}

function render() {
    renderEnabled()
    renderDisabled()
}

function renderEnabled() {
    const list = document.getElementById("enabledLyricsList")
    list.innerHTML = ""
    enabledProviders.forEach((id, index) => {
        list.appendChild(createProviderRow(id, index, true))
    })
}

function renderDisabled() {
    const list = document.getElementById("disabledLyricsList")
    list.innerHTML = ""
    const disabled = DEFAULT_LYRICS_FALLBACK.filter(id => !enabledProviders.includes(id))
    if (!disabled.length) {
        const empty = document.createElement("div")
        empty.className = "lyrics-provider-empty"
        empty.textContent = t("noDisabledLyricsProviders")
        list.appendChild(empty)
        return
    }
    disabled.forEach(id => list.appendChild(createProviderRow(id, -1, false)))
}

function createProviderRow(id, index, enabled) {
    const provider = providerById[id]
    const row = document.createElement("div")
    row.className = `lyrics-provider-item ${enabled ? "enabled" : "disabled"}`
    row.dataset.providerId = id
    row.draggable = enabled

    if (enabled) {
        const rank = document.createElement("span")
        rank.className = "lyrics-provider-rank"
        rank.textContent = String(index + 1)
        row.appendChild(rank)
    }

    const name = document.createElement("span")
    name.className = "lyrics-provider-name"
    name.textContent = provider?.name || id
    row.appendChild(name)

    const actions = document.createElement("div")
    actions.className = "lyrics-provider-actions"

    if (enabled) {
        actions.append(
            iconButton("arrow_upward", t("moveLyricsProviderUp"), () => moveProvider(index, index - 1)),
            iconButton("arrow_downward", t("moveLyricsProviderDown"), () => moveProvider(index, index + 1)),
            iconButton("close", t("disableLyricsProvider"), () => disableProvider(id)),
        )
        bindDrag(row)
    } else {
        actions.append(iconButton("add", t("enableLyricsProvider"), () => enableProvider(id)))
        row.addEventListener("click", event => {
            if (event.target.closest("button")) return
            enableProvider(id)
        })
    }

    row.appendChild(actions)
    return row
}

function iconButton(icon, title, onClick) {
    const button = document.createElement("button")
    button.type = "button"
    button.title = title
    button.innerHTML = `<i class="material-icons">${icon}</i>`
    button.addEventListener("click", event => {
        event.stopPropagation()
        onClick()
    })
    return button
}

function bindDrag(row) {
    row.addEventListener("dragstart", event => {
        draggedId = row.dataset.providerId
        row.classList.add("dragging")
        event.dataTransfer.effectAllowed = "move"
        event.dataTransfer.setData("text/plain", draggedId)
    })
    row.addEventListener("dragend", () => {
        draggedId = null
        row.classList.remove("dragging")
        document.querySelectorAll(".lyrics-provider-item").forEach(item => item.classList.remove("drag-over"))
    })
    row.addEventListener("dragover", event => {
        if (!draggedId) return
        event.preventDefault()
        row.classList.add("drag-over")
    })
    row.addEventListener("dragleave", () => row.classList.remove("drag-over"))
    row.addEventListener("drop", event => {
        event.preventDefault()
        row.classList.remove("drag-over")
        const from = enabledProviders.indexOf(draggedId)
        const to = enabledProviders.indexOf(row.dataset.providerId)
        moveProvider(from, to)
    })
}

async function moveProvider(from, to) {
    if (from < 0 || to < 0 || from >= enabledProviders.length || to >= enabledProviders.length || from === to) return
    const [moved] = enabledProviders.splice(from, 1)
    enabledProviders.splice(to, 0, moved)
    await save()
    render()
}

async function disableProvider(id) {
    if (enabledProviders.length <= 1) {
        uiToast(t("atLeastOneLyricsProviderMustBeEnabled"))
        return
    }
    enabledProviders = enabledProviders.filter(providerId => providerId !== id)
    await save()
    render()
}

async function enableProvider(id) {
    if (enabledProviders.includes(id)) return
    enabledProviders.push(id)
    await save()
    render()
}

async function resetToDefault() {
    const showLyrics = document.getElementById("showLyrics")
    showLyrics.checked = Defaults.showLyrics
    await setStorage("showLyrics", Defaults.showLyrics)
    setFallbackVisible(Defaults.showLyrics)
    enabledProviders = [...Defaults.lyricsFallback]
    await save()
    render()
    uiToast(t("settingsResetToDefault"))
}

async function save() {
    await setStorage("lyricsFallback", enabledProviders)
}
