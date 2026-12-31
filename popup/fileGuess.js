import { Recognize } from "/backendModules/Recognize.js"
import { usesAcrDefaultCredential } from "../common/acrDefaultPolicy.js"
import { getStorage, setStorage } from "../common/storageHelper.js"
import { t } from "./i18n.js"
import { uiToast } from "./ui.js"
import {
    clampRange,
    decodeAudioFile,
    defaultRange,
    encodeWavSlice,
    formatTime,
} from "../common/fileAudio.js"
import { readFileMetadata, taggedFileName, writeRecognitionTags } from "../common/fileTags.js"
import { extraMetaLine, formatClock } from "../common/songResult.js"
import { fetchLyrics, isLyricsEnabled } from "../common/lyrics.js"
import { hideLyrics, renderLyrics, startLyricsFollow, stopLyricsFollow } from "./lyricsView.js"

const BACKEND_NAMES = {
    shazam: "Shazam",
    audd: "AudD",
    acr: "ACRCloud",
    tencent: "QQ Music",
    netease: "NetEase",
    kugou: "Kugou",
}

const items = []
let nextId = 1
let previewAudio = null
let previewTimer = null
let previewItemId = null

const backendSelect = document.getElementById("backendSelect")
const fileInput = document.getElementById("fileInput")
const dropZone = document.getElementById("dropZone")
const fileList = document.getElementById("fileList")
const recognizeAllBtn = document.getElementById("recognizeAll")
const writeAllTagsBtn = document.getElementById("writeAllTags")
const clearFilesBtn = document.getElementById("clearFiles")

init()

async function init() {
    await syncFileBackendSelect()
    const savedBackend = await getStorage("fileGuessBackend")
    if (savedBackend && BACKEND_NAMES[savedBackend] && backendSelect.querySelector(`option[value="${savedBackend}"]`)) {
        backendSelect.value = savedBackend
    }

    backendSelect.addEventListener("change", () => {
        setStorage("fileGuessBackend", backendSelect.value)
    })

    dropZone.addEventListener("click", () => fileInput.click())
    dropZone.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            fileInput.click()
        }
    })
    fileInput.addEventListener("change", () => {
        addFiles(fileInput.files)
        fileInput.value = ""
    })

    ;["dragenter", "dragover"].forEach(type => {
        dropZone.addEventListener(type, e => {
            e.preventDefault()
            dropZone.classList.add("dragover")
        })
    })
    ;["dragleave", "drop"].forEach(type => {
        dropZone.addEventListener(type, e => {
            e.preventDefault()
            dropZone.classList.remove("dragover")
        })
    })
    dropZone.addEventListener("drop", e => addFiles(e.dataTransfer.files))

    recognizeAllBtn.addEventListener("click", recognizeAll)
    writeAllTagsBtn.addEventListener("click", writeAllTags)
    clearFilesBtn.addEventListener("click", clearFiles)
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes.acrIsUseDefaultCredential) syncFileBackendSelect()
    })
    window.addEventListener("resize", () => {
        items.forEach(item => {
            const card = fileList.querySelector(`[data-id="${item.id}"]`)
            if (card) updateRangeVisual(card, item)
        })
    })
}

async function addFiles(fileListLike) {
    const files = [...(fileListLike || [])].filter(isAudioFile)
    if (!files.length) {
        uiToast(t("noAudioFilesSelected"))
        return
    }

    for (const file of files) {
        const item = createItem(file)
        items.push(item)
        renderItem(item)
        loadItemMetadata(item)
    }
    updateToolbar()
}

async function syncFileBackendSelect() {
    const acrOption = backendSelect.querySelector('option[value="acr"]')
    if (!acrOption) return
    const blockAcr = await usesAcrDefaultCredential()
    acrOption.hidden = blockAcr
    acrOption.disabled = blockAcr
    if (blockAcr && backendSelect.value === "acr") {
        backendSelect.value = "shazam"
        await setStorage("fileGuessBackend", "shazam")
    }
}

function isAudioFile(file) {
    if (file.type && file.type.startsWith("audio/")) return true
    return /\.(mp3|flac|ogg|opus|wav|m4a|aac|wma|webm|aiff|aif|ape|wv|mpc|mp4)$/i.test(file.name)
}

function createItem(file) {
    return {
        id: nextId++,
        file,
        duration: 0,
        start: 0,
        end: 12,
        existing: null,
        status: "loading",
        error: "",
        result: null,
        taggedBytes: null,
        busy: false,
        audioBuffer: null,
    }
}

async function loadItemMetadata(item) {
    try {
        const meta = await readFileMetadata(item.file)
        item.existing = meta
        item.duration = meta.duration
        if (!item.duration) {
            const buffer = await getAudioBuffer(item)
            item.duration = buffer.duration
        }
        const range = defaultRange(item.duration)
        item.start = range.start
        item.end = range.end
        item.status = "ready"
    } catch (e) {
        console.log(e)
        try {
            const buffer = await getAudioBuffer(item)
            item.duration = buffer.duration
            const range = defaultRange(item.duration)
            item.start = range.start
            item.end = range.end
            item.status = "ready"
            item.existing = { title: "", artist: "", album: "", container: "", codec: "" }
        } catch (decodeError) {
            console.log(decodeError)
            item.status = "error"
            item.error = t("decodeFailed")
        }
    }
    renderItem(item)
    updateToolbar()
}

async function getAudioBuffer(item) {
    if (!item.audioBuffer) item.audioBuffer = await decodeAudioFile(item.file)
    return item.audioBuffer
}

function renderItem(item) {
    let card = fileList.querySelector(`[data-id="${item.id}"]`)
    if (!card) {
        card = document.createElement("article")
        card.className = "file-card"
        card.dataset.id = String(item.id)
        fileList.appendChild(card)
    }

    const duration = item.duration || 0
    const existing = item.existing
    const existingText = existing && (existing.title || existing.artist || existing.album)
        ? [existing.title, existing.artist, existing.album].filter(Boolean).join(" · ")
        : t("noExistingTags")

    card.classList.toggle("has-result", Boolean(item.result))
    card.innerHTML = `
        <div class="file-card-head">
            <div class="grow">
                <div class="file-name"></div>
                <div class="file-meta"></div>
                <div class="existing-tags"></div>
                <div class="status-line"></div>
            </div>
            <button type="button" class="icon-btn remove-btn" title="${escapeAttr(t("removeFile"))}">
                <i class="material-icons">close</i>
            </button>
        </div>
        <div class="range-block">
            <div class="range-label">
                <span>${escapeHtml(t("recognitionRange"))}</span>
                <span class="range-readout"></span>
            </div>
            <div class="range-dual">
                <div class="track"></div>
                <div class="fill"></div>
                <div class="range-move"></div>
                <button type="button" class="range-thumb range-thumb-start" role="slider" aria-label="${escapeAttr(t("rangeStart"))}"></button>
                <button type="button" class="range-thumb range-thumb-end" role="slider" aria-label="${escapeAttr(t("rangeEnd"))}"></button>
            </div>
            <div class="range-inputs">
                <label>${escapeHtml(t("rangeStart"))}<input class="start-input" type="number" min="0" step="0.1"></label>
                <label>${escapeHtml(t("rangeEnd"))}<input class="end-input" type="number" min="0" step="0.1"></label>
            </div>
        </div>
        <div class="file-actions">
            <button type="button" class="btn filled icon-left preview-btn"><i class="material-icons">play_arrow</i><span>${escapeHtml(t("previewRange"))}</span></button>
            <button type="button" class="btn filled icon-left recognize-btn"><i class="material-icons">graphic_eq</i><span>${escapeHtml(t("recognizeFile"))}</span></button>
            <button type="button" class="btn filled icon-left write-btn"><i class="material-icons">sell</i><span>${escapeHtml(t("writeTags"))}</span></button>
        </div>
        <div class="result-box">
            <img alt="">
            <div class="result-fields">
                <input class="result-title" type="text" placeholder="${escapeAttr(t("title"))}">
                <input class="result-artist" type="text" placeholder="${escapeAttr(t("artist"))}">
                <input class="result-album" type="text" placeholder="${escapeAttr(t("album"))}">
                <div class="result-meta"></div>
            </div>
            <div class="lyrics-panel" hidden></div>
        </div>
    `

    card.querySelector(".file-name").textContent = item.file.name
    card.querySelector(".file-meta").textContent = duration
        ? `${formatTime(duration)}${existing?.container ? " · " + existing.container : ""}`
        : t("readingFile")
    card.querySelector(".existing-tags").textContent = `${t("existingTags")}: ${existingText}`

    const status = card.querySelector(".status-line")
    status.textContent = statusText(item)
    status.className = `status-line${item.status === "error" ? " is-error" : ""}${item.status === "recognized" || item.status === "tagged" ? " ok" : ""}`

    const max = Math.max(duration, item.end, 0.1)
    card.querySelector(".start-input").value = item.start.toFixed(1)
    card.querySelector(".end-input").value = item.end.toFixed(1)
    card.querySelector(".start-input").max = String(max)
    card.querySelector(".end-input").max = String(max)
    updateRangeVisual(card, item)

    const ready = Boolean(item.duration) && item.status !== "loading"
    card.querySelector(".preview-btn").disabled = !ready || item.busy
    card.querySelector(".recognize-btn").disabled = !ready || item.busy
    card.querySelector(".write-btn").disabled = !item.result || item.busy
    card.querySelector(".range-thumb-start").disabled = item.busy
    card.querySelector(".range-thumb-end").disabled = item.busy
    card.querySelector(".range-dual").classList.toggle("is-busy", item.busy)

    if (item.result) {
        const img = card.querySelector(".result-box img")
        img.src = item.result.art || "/images/icon.png"
        img.classList.toggle("placeholder", !item.result.art)
        card.querySelector(".result-title").value = item.result.title || ""
        card.querySelector(".result-artist").value = item.result.artist || ""
        card.querySelector(".result-album").value = item.result.album || ""
        const meta = [extraMetaLine(item.result)]
        if (item.result.matchOffsetMs != null) meta.push(t("matchedAt", [formatClock(item.result.matchOffsetMs)]))
        card.querySelector(".result-meta").textContent = meta.filter(Boolean).join(" · ")
        const lyricsPanel = card.querySelector(".lyrics-panel")
        if (item.showLyrics !== false) {
            const previewing = previewItemId === item.id && previewAudio
            renderLyrics(lyricsPanel, item.result.lyrics, {
                offsetMs: previewing ? previewAudio.currentTime * 1000 : item.result.matchOffsetMs,
                status: item.lyricsStatus,
                expanded: Boolean(item.lyricsExpanded),
                onToggle: expanded => { item.lyricsExpanded = expanded },
            })
            if (previewing && item.result.lyrics?.synced) {
                startLyricsFollow(lyricsPanel, item.result.lyrics, () => (
                    previewAudio ? previewAudio.currentTime * 1000 : item.result.matchOffsetMs
                ))
            }
        } else {
            hideLyrics(lyricsPanel)
        }
    }

    bindCard(card, item)
}

function bindCard(card, item) {
    card.querySelector(".remove-btn").onclick = () => removeItem(item.id)
    card.querySelector(".preview-btn").onclick = () => previewItem(item)
    card.querySelector(".recognize-btn").onclick = () => recognizeItem(item)
    card.querySelector(".write-btn").onclick = () => writeItemTags(item)

    const applyRange = (start, end, moved = "end") => {
        const range = clampRange(start, end, item.duration, moved)
        item.start = range.start
        item.end = range.end
        card.querySelector(".start-input").value = item.start.toFixed(1)
        card.querySelector(".end-input").value = item.end.toFixed(1)
        updateRangeVisual(card, item)
    }
    card.querySelector(".start-input").oninput = e => applyRange(e.target.value, item.end, "start")
    card.querySelector(".end-input").oninput = e => applyRange(item.start, e.target.value, "end")
    card.querySelector(".start-input").onchange = e => applyRange(e.target.value, item.end, "start")
    card.querySelector(".end-input").onchange = e => applyRange(item.start, e.target.value, "end")
    bindRangeDrag(card, item, applyRange)
    bindThumbDrag(card, item, applyRange, "start")
    bindThumbDrag(card, item, applyRange, "end")

    if (item.result) {
        card.querySelector(".result-title").onchange = e => { item.result.title = e.target.value }
        card.querySelector(".result-artist").onchange = e => { item.result.artist = e.target.value }
        card.querySelector(".result-album").onchange = e => { item.result.album = e.target.value }
    }
}

const RANGE_THUMB = 16

function rangeMetrics(card, item) {
    const slider = card.querySelector(".range-dual")
    const width = slider.clientWidth
    const duration = Math.max(item.duration, item.end, 0.1)
    const usable = Math.max(1, width - RANGE_THUMB)
    return { slider, width, duration, usable }
}

function valueFromClientX(card, item, clientX) {
    const { slider, duration, usable } = rangeMetrics(card, item)
    const rect = slider.getBoundingClientRect()
    const x = clientX - rect.left - RANGE_THUMB / 2
    return Math.min(duration, Math.max(0, (x / usable) * duration))
}

function updateRangeVisual(card, item) {
    const { duration, usable } = rangeMetrics(card, item)
    const startX = (item.start / duration) * usable
    const endX = (item.end / duration) * usable
    const startCenter = startX + RANGE_THUMB / 2
    const endCenter = endX + RANGE_THUMB / 2
    const fill = card.querySelector(".fill")
    const move = card.querySelector(".range-move")
    const startThumb = card.querySelector(".range-thumb-start")
    const endThumb = card.querySelector(".range-thumb-end")

    fill.style.left = `${startCenter}px`
    fill.style.width = `${Math.max(0, endCenter - startCenter)}px`
    // Keep the drag area between the thumbs so their edges stay clickable
    move.style.left = `${startX + RANGE_THUMB}px`
    move.style.width = `${Math.max(0, endX - startX - RANGE_THUMB)}px`
    startThumb.style.left = `${startX}px`
    endThumb.style.left = `${endX}px`
    startThumb.setAttribute("aria-valuemin", "0")
    startThumb.setAttribute("aria-valuemax", String(duration))
    startThumb.setAttribute("aria-valuenow", item.start.toFixed(1))
    endThumb.setAttribute("aria-valuemin", "0")
    endThumb.setAttribute("aria-valuemax", String(duration))
    endThumb.setAttribute("aria-valuenow", item.end.toFixed(1))
    card.querySelector(".range-readout").textContent =
        `${formatTime(item.start)} – ${formatTime(item.end)} (${(item.end - item.start).toFixed(1)}s)`
}

function bindThumbDrag(card, item, applyRange, which) {
    const thumb = card.querySelector(which === "start" ? ".range-thumb-start" : ".range-thumb-end")
    thumb.addEventListener("pointerdown", event => {
        if (event.button !== 0 || item.busy || !item.duration) return
        event.preventDefault()
        event.stopPropagation()
        thumb.classList.add("dragging")
        try { thumb.setPointerCapture(event.pointerId) } catch {}

        const move = ev => {
            const value = valueFromClientX(card, item, ev.clientX)
            if (which === "start") applyRange(value, item.end, "start")
            else applyRange(item.start, value, "end")
        }
        const stop = () => {
            thumb.classList.remove("dragging")
            window.removeEventListener("pointermove", move)
            window.removeEventListener("pointerup", stop)
            window.removeEventListener("pointercancel", stop)
        }
        window.addEventListener("pointermove", move)
        window.addEventListener("pointerup", stop)
        window.addEventListener("pointercancel", stop)
    })
    thumb.addEventListener("keydown", event => {
        if (item.busy || !item.duration) return
        const step = event.shiftKey ? 1 : 0.1
        let delta = 0
        if (event.key === "ArrowLeft" || event.key === "ArrowDown") delta = -step
        if (event.key === "ArrowRight" || event.key === "ArrowUp") delta = step
        if (!delta) return
        event.preventDefault()
        if (which === "start") applyRange(item.start + delta, item.end, "start")
        else applyRange(item.start, item.end + delta, "end")
    })
}

function bindRangeDrag(card, item, applyRange) {
    const handle = card.querySelector(".range-move")
    handle.addEventListener("pointerdown", event => {
        if (event.button !== 0 || item.busy || !item.duration) return
        event.preventDefault()
        const { usable, duration } = rangeMetrics(card, item)
        if (!usable) return

        const length = item.end - item.start
        const originX = event.clientX
        const originStart = item.start
        handle.classList.add("dragging")
        try { handle.setPointerCapture(event.pointerId) } catch {}

        const move = ev => {
            const delta = ((ev.clientX - originX) / usable) * duration
            const maxStart = Math.max(0, item.duration - length)
            const start = Math.min(Math.max(0, originStart + delta), maxStart)
            applyRange(start, start + length, "end")
        }
        const stop = () => {
            handle.classList.remove("dragging")
            window.removeEventListener("pointermove", move)
            window.removeEventListener("pointerup", stop)
            window.removeEventListener("pointercancel", stop)
        }
        window.addEventListener("pointermove", move)
        window.addEventListener("pointerup", stop)
        window.addEventListener("pointercancel", stop)
    })
}

function statusText(item) {
    if (item.status === "loading") return t("readingFile")
    if (item.status === "recognizing") return t("queryingWith", [BACKEND_NAMES[backendSelect.value] || backendSelect.value])
    if (item.status === "tagging") return t("writingTags")
    if (item.status === "recognized") return t("recognized")
    if (item.status === "tagged") return t("tagsWritten")
    if (item.status === "error") return item.error || t("fileNotRecognized")
    return t("readyToRecognize")
}

async function recognizeAll() {
    const targets = items.filter(item => item.duration && item.status !== "loading")
    await Promise.all(targets.map(item => recognizeItem(item)))
}

async function recognizeItem(item) {
    if (item.busy || item.status === "loading" || !item.duration) return
    item.busy = true
    item.status = "recognizing"
    item.error = ""
    renderItem(item)
    updateToolbar()

    try {
        if (backendSelect.value === "acr" && await usesAcrDefaultCredential()) {
            item.status = "error"
            item.error = t("acrDefaultFileRecognitionBlocked")
            return
        }
        const buffer = await getAudioBuffer(item)
        if (!item.duration) item.duration = buffer.duration
        const range = clampRange(item.start, item.end, buffer.duration)
        item.start = range.start
        item.end = range.end
        const wav = encodeWavSlice(buffer, item.start, item.end)
        const result = await Recognize(wav, backendSelect.value, { source: "file" })
        if (!result.isrc) {
            const fileIsrc = item.existing?.common?.isrc || item.existing?.common?.isrcs?.[0]
            if (fileIsrc) result.isrc = String(fileIsrc)
        }
        item.result = result
        item.taggedBytes = null
        item.status = "recognized"
        item.lyricsExpanded = false
        item.showLyrics = await isLyricsEnabled()
        if (item.showLyrics) item.lyricsStatus = "loading"
        await saveHistory(result)
        if (item.showLyrics) await attachLyrics(item)
    } catch (e) {
        console.log(e)
        item.status = "error"
        item.error = t("fileNotRecognized")
    } finally {
        item.busy = false
        renderItem(item)
        updateToolbar()
    }
}

async function writeAllTags() {
    const targets = items.filter(item => item.result)
    for (const item of targets) await writeItemTags(item)
}

async function writeItemTags(item) {
    if (!item.result || item.busy) return
    item.busy = true
    item.status = "tagging"
    renderItem(item)
    updateToolbar()

    try {
        const lyricsEnabled = await isLyricsEnabled()
        if (lyricsEnabled && !item.result.lyrics && item.lyricsStatus !== "missing") await attachLyrics(item)
        item.taggedBytes = await writeRecognitionTags(item.file, {
            ...item.result,
            lyrics: lyricsEnabled ? item.result.lyrics?.plain : undefined,
        })
        item.status = "tagged"
        downloadTagged(item)
        uiToast(t("tagsWritten"))
    } catch (e) {
        console.log(e)
        item.status = "error"
        item.error = t("tagsWriteFailed")
        uiToast(t("tagsWriteFailed"))
    } finally {
        item.busy = false
        renderItem(item)
        updateToolbar()
    }
}

function downloadTagged(item) {
    if (!item.taggedBytes) return
    const blob = new Blob([item.taggedBytes], { type: item.file.type || "application/octet-stream" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = taggedFileName(item.file.name)
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function previewItem(item) {
    stopPreview()
    const url = URL.createObjectURL(item.file)
    previewAudio = new Audio(url)
    previewAudio.currentTime = item.start
    previewItemId = item.id
    try {
        await previewAudio.play()
        previewTimer = setTimeout(stopPreview, Math.max(0, (item.end - item.start) * 1000))
        renderItem(item)
    } catch (e) {
        console.log(e)
        stopPreview()
    }
}

function stopPreview() {
    const stoppedId = previewItemId
    clearTimeout(previewTimer)
    previewTimer = null
    previewItemId = null
    if (stoppedId != null) {
        const panel = fileList.querySelector(`[data-id="${stoppedId}"] .lyrics-panel`)
        stopLyricsFollow(panel)
    }
    if (previewAudio) {
        previewAudio.pause()
        URL.revokeObjectURL(previewAudio.src)
        previewAudio = null
    }
    if (stoppedId != null) {
        const item = items.find(entry => entry.id === stoppedId)
        if (item) renderItem(item)
    }
}

function removeItem(id) {
    const index = items.findIndex(item => item.id === id)
    if (index < 0) return
    items.splice(index, 1)
    fileList.querySelector(`[data-id="${id}"]`)?.remove()
    updateToolbar()
}

function clearFiles() {
    stopPreview()
    items.splice(0, items.length)
    fileList.innerHTML = ""
    updateToolbar()
}

function updateToolbar() {
    const hasReady = items.some(item => item.duration && item.status !== "loading")
    recognizeAllBtn.disabled = !hasReady || items.some(item => item.busy)
    writeAllTagsBtn.disabled = !items.some(item => item.result) || items.some(item => item.busy)
    clearFilesBtn.disabled = !items.length
}

async function attachLyrics(item) {
    if (!item.result) return
    item.showLyrics = await isLyricsEnabled()
    if (!item.showLyrics) {
        item.lyricsStatus = null
        return
    }
    if (item.result.lyrics?.lines) {
        item.lyricsStatus = "ready"
        return
    }
    item.lyricsStatus = "loading"
    renderItem(item)
    const lyrics = await fetchLyrics(item.result)
    if (lyrics) item.result.lyrics = lyrics
    item.lyricsStatus = lyrics ? "ready" : "missing"
    if (lyrics) await saveHistory(item.result)
}

async function saveHistory(result) {
    const newItem = { ...result, timestamp: Date.now() }
    let histories = await getStorage("histories") || []
    histories = histories.filter(entry => !(entry.title === newItem.title && entry.artist === newItem.artist))
    histories.push(newItem)
    await setStorage("histories", histories)
}

function escapeHtml(text) {
    return String(text ?? "").replace(/[&<>"']/g, ch => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[ch]))
}

function escapeAttr(text) {
    return escapeHtml(text)
}
