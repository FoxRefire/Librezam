import { Recognize, addStreamLinks } from "/backendModules/Recognize.js"
import { acrDefaultUseBlocked } from "../common/acrDefaultPolicy.js"
import { getStorage, setStorage } from "../common/storageHelper.js"
import { t } from "./i18n.js"
import { STREAMING_PROVIDERS } from "../common/streamingProviders.js"
import { extraMetaLine, formatClock } from "../common/songResult.js"
import { fetchLyrics, isLyricsEnabled } from "../common/lyrics.js"
import { region } from "../common/region.js"
import { hideLyrics, renderLyrics, startLyricsFollow } from "./lyricsView.js"

// Trust Media Session metadata only on major music services (not arbitrary video titles).
const MUSIC_SERVICES = /^(open\.spotify\.com|music\.apple\.com|music\.amazon\.[a-z.]+|(listen\.)?tidal\.com|www\.deezer\.com)$/

let isBusy = false
let lyricsRequest = 0
let recognitionClipStartedAt = 0
let lyricsClock = { mode: "static" }
let lastLyricsOffsetMs = null
let cachedTabPlayback = null
let cachedTabPlaybackAt = 0

function tabHostname(tab) {
    try {
        return new URL(tab?.url || "").hostname
    } catch {
        return ""
    }
}

async function readMediaSessionFromTab() {
    const responses = await sendMessagePromises({ action: "ReadMediaSession" })
    return responses.find(Boolean)
}

async function finishFromMediaSession(tab) {
    if (!tab?.id || !MUSIC_SERVICES.test(tabHostname(tab))) return false
    let found
    try {
        found = await readMediaSessionFromTab()
    } catch (e) {
        console.log(e)
        return false
    }
    if (!found || !(tab.audible || found.state === "playing")) return false
    const { state, ...song } = found
    addStreamLinks(song)
    setLiveLyricsClock(song, { mode: "tab" })
    await writeResult(song)
    showMatchInfo("mediaSession")
    await saveHistory(song)
    await writeHistory()
    return true
}

init()

function init() {
    menuController()
    listenController()
    autoModeController()
    micRecognitionController()
    scheduleHistoryRender()

    if (window.location.search.includes("mic=true")) {
        startMicRecognition()
    } else {
        startTabRecognition()
    }
}

// UI state: "idle" | "listening" | "result" | "error"
function setState(state) {
    document.body.dataset.state = state
    if (state !== "result") {
        lyricsRequest += 1
        hideLyrics(document.getElementById("lyricsPanel"))
    }
}

function menuController() {
    const button = document.getElementById("menuButton")
    const menu = document.getElementById("dropdownMenu")
    const close = () => {
        menu.classList.remove("open")
        button.setAttribute("aria-expanded", "false")
    }
    button.addEventListener("click", e => {
        e.stopPropagation()
        const open = menu.classList.toggle("open")
        button.setAttribute("aria-expanded", String(open))
    })
    document.addEventListener("click", e => {
        if (!menu.contains(e.target) || e.target.closest("a")) close()
    })
    document.addEventListener("keydown", e => {
        if (e.key === "Escape") close()
    })
}

function listenController() {
    document.getElementById("listenButton").addEventListener("click", () => {
        if (!isBusy) startTabRecognition()
    })
    document.getElementById("listenAgain").addEventListener("click", () => {
        if (!isBusy) startTabRecognition()
    })
    document.getElementById("micButton").addEventListener("click", () => {
        if (!isBusy) startMicRecognition()
    })
}

async function startTabRecognition() {
    isBusy = true
    try {
        await runTabRecognition()
    } finally {
        isBusy = false
    }
}

async function runTabRecognition() {
    getTabId.tabId = null
    showStatus(t("listening"))
    recognitionClipStartedAt = Date.now()

    let fallbackRules = await getStorage("fallbackRules")
    let times = Object.keys(fallbackRules).map(t => Number(t)).sort((a, b) => a - b)
    let backendsMap = times.map(t => fallbackRules[t])
    const triedBackends = new Set()

    // chrome.tabCapture only hears the active tab. Recording another audible tab,
    // and Firefox (no tabCapture), stay on the content script. Auto recognition
    // in content/autoGuess.js also stays on the content script.
    const activeTab = await chrome.tabs.query({ active: true, currentWindow: true }).then(tabs => tabs[0])
    const targetTabId = await getTabId()
    const targetTab = await chrome.tabs.get(targetTabId).catch(() => activeTab)
    const recordingAnotherTab = Boolean(activeTab) && targetTabId !== activeTab.id
    const useTabCapture = !recordingAnotherTab && typeof chrome !== "undefined" && Boolean(chrome.tabCapture)

    if (!useTabCapture && await finishFromMediaSession(targetTab)) return

    let tabCaptureAudios = null
    showAttempts(times)

    if (useTabCapture) {
        try {
            tabCaptureAudios = await recordFromTabCapture(times)
        } catch(e) {
            console.error("Tab capture failed:", e)
            // If error is about tab not playing audio, show noAudioElementsDetected
            if (e.message && e.message.includes("not playing audio")) {
                showError(t("noAudioElementsDetected"))
            } else {
                showError(t("songNotRecognized"))
            }
            return
        }
    } else {
        await recordAudiosInTab(times)
    }

        for(let [i, backends] of backendsMap.entries()) {
            showStatus(t("listening"))
            let audios
            
            if (tabCaptureAudios) {
                try {
                    let audio = await tabCaptureAudios.shift()
                    audios = audio ? [audio] : []
                } catch(e) {
                    audios = []
                }
            } else {
                const batch = await getNextRecorded()
                audios = batch.audios.filter(a => a.length)
                if (!audios.length) {
                    if (batch.errors.includes("DRM")) {
                        showError(t("cantRecord"), t("drmHint"))
                    } else if (batch.errors.length) {
                        showError(t("cantRecord"), t("recordErrorHint", [batch.errors[0]]))
                    } else {
                        showError(t("noAudioElementsDetected"))
                    }
                    return
                }
            }
            
            if(!audios.length) {
                showError(t("noAudioElementsDetected"))
                return
            }

            for(let backend of backends) {
                const recognitionSource = "tab"
                if (backend === "acr" && await acrDefaultUseBlocked({
                    source: recognitionSource,
                    clipMs: times[i],
                    triedBackends,
                })) {
                    continue
                }
                let isFound = await getResult(audios, backend, times[i], triedBackends, recognitionSource)
                if(isFound) {
                    return
                }
            }
        }
        if (await finishFromMediaSession(targetTab)) return
        showError(t("songNotRecognized"))
}

async function recordFromTabCapture(times) {
    return new Promise((resolve, reject) => {
        // Check if tab is audible before capturing
        chrome.tabs.query({active: true, currentWindow: true}, async (tabs) => {
            const tab = tabs[0]
            
            // Check if tab is audible - if not, reject immediately
            if (!tab || !tab.audible) {
                return reject(new Error("Tab is not playing audio"))
            }
            
            chrome.tabCapture.capture({ audio: true, video: false }, async (stream) => {
                
                if (chrome.runtime.lastError || !stream) {
                    return reject(chrome.runtime.lastError || new Error("Stream capture failed"))
                }
                
                // To prevent muting the tab, play the audio through a new AudioContext
                const audioContext = new AudioContext()
                const source = audioContext.createMediaStreamSource(stream)
                source.connect(audioContext.destination)

                const recorder = new MediaRecorder(stream)
                const data = []

                recorder.ondataavailable = e => {
                    data.push(e.data)
                }
                recorder.start(10)

                const maxTime = Math.max(...times)
                setTimeout(() => {
                    recorder.stop()
                    stream.getTracks().forEach(track => track.stop())
                    audioContext.close()
                }, maxTime)

                let audioPromises = []
                for (let time of times) {
                    let audioPromise = new Promise(resolveData => {
                        setTimeout(() => {
                            const blob = new Blob(data, { type: 'audio/webm' })
                            blob.arrayBuffer().then(buffer => {
                                const uint8Array = new Uint8Array(buffer)
                                resolveData(uint8Array)
                            })
                        }, time)
                    })
                    audioPromises.push(audioPromise)
                }
                resolve(audioPromises)
            })
        })
    })
}

async function getResult(audios, backend, clipMs, triedBackends, source) {
    for(let audio of audios) {
        try{
            showStatus(t("queryingWith", [backend]))
            let result = await Recognize(audio, backend, { clipMs, triedBackends, source })
            if (backend !== "acr") triedBackends.add(backend)
            setLiveLyricsClock(result, { mode: source === "mic" ? "mic" : "tab", backend, clipMs })
            await writeResult(result)
            showMatchInfo(backend, clipMs, result)
            await saveHistory(result)
            await writeHistory() // Update history display immediately
            return true
        } catch(e) {
            console.log(e)
        }
    }
    if (backend !== "acr") triedBackends.add(backend)
    return false
}

let currentHistories = []
let currentSort = { field: 'date', ascending: false } // Default: date descending
let historyControlsReady = false
let historyRenderGen = 0
const HISTORY_RENDER_CHUNK = 16

function scheduleHistoryRender() {
    const run = () => { writeHistory() }
    if (typeof requestIdleCallback === "function") {
        requestIdleCallback(run, { timeout: 1200 })
    } else {
        setTimeout(run, 0)
    }
}

async function writeHistory(){
    currentHistories = await getStorage("histories") || []
    // Sort by date descending by default
    currentHistories.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    renderHistoryTable()
    if (!historyControlsReady) {
        setupHistoryControls()
        historyControlsReady = true
    }
}

function createHistoryCard(history, index) {
    const card = document.createElement("div")
    card.className = "history-card detail-btn"
    card.dataset.index = index
    card.title = [history.title, history.artist, history.album].filter(Boolean).join(" · ")

    const dateStr = history.timestamp ? new Date(history.timestamp).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : ""

    const info = document.createElement("div")
    info.className = "history-card-main-info"
    const titleEl = document.createElement("div")
    titleEl.className = "history-card-title"
    titleEl.textContent = history.title
    const artistEl = document.createElement("div")
    artistEl.className = "history-card-artist"
    artistEl.textContent = history.artist
    info.append(titleEl, artistEl)
    card.appendChild(info)

    if (dateStr) {
        const dateEl = document.createElement("div")
        dateEl.className = "history-card-date"
        dateEl.textContent = dateStr
        card.appendChild(dateEl)
    }

    const del = document.createElement("button")
    del.className = "iconButton delete-btn"
    del.dataset.index = index
    const delIcon = document.createElement("i")
    delIcon.className = "material-icons"
    delIcon.textContent = "delete_outline"
    del.appendChild(delIcon)
    card.appendChild(del)

    const cover = document.createElement("img")
    cover.className = "history-card-cover"
    cover.alt = ""
    cover.loading = "lazy"
    bindHistoryCover(cover, history)
    card.prepend(cover)

    return card
}

function renderHistoryTable(histories = currentHistories) {
    const gen = ++historyRenderGen
    const container = document.getElementById("historyCards")
    container.innerHTML = ""
    if (!histories.length) {
        container.innerHTML = `<div class="history-empty">—</div>`
        return
    }

    let index = 0
    const renderChunk = () => {
        if (gen !== historyRenderGen) return
        const fragment = document.createDocumentFragment()
        const end = Math.min(index + HISTORY_RENDER_CHUNK, histories.length)
        for (; index < end; index++) {
            fragment.appendChild(createHistoryCard(histories[index], index))
        }
        container.appendChild(fragment)
        if (index < histories.length) {
            requestAnimationFrame(renderChunk)
        }
    }
    requestAnimationFrame(renderChunk)
}

function setupHistoryControls() {
    const sortButtons = ['sortByTitle', 'sortByArtist', 'sortByDate']
    sortButtons.forEach(id => {
        const button = document.getElementById(id)
        const newButton = button.cloneNode(true)
        button.parentNode.replaceChild(newButton, button)
    })

    // Sort controls
    document.getElementById("sortByTitle").addEventListener("click", () => {
        toggleSort('title')
    })
    
    document.getElementById("sortByArtist").addEventListener("click", () => {
        toggleSort('artist')
    })
    
    document.getElementById("sortByDate").addEventListener("click", () => {
        toggleSort('date')
    })

    // Detail and delete buttons - use event delegation to avoid duplicates
    if (!document.hasHistoryControlsListener) {
        document.addEventListener("click", async (e) => {
            if (e.target.closest(".delete-btn")) {
                e.stopPropagation()
                const index = parseInt(e.target.closest(".delete-btn").dataset.index)
                await deleteHistoryItem(index)
            } else if (e.target.closest(".detail-btn")) {
                if (isBusy) return
                const index = parseInt(e.target.closest(".detail-btn").dataset.index)
                lyricsClock = { mode: "static", matchOffsetMs: currentHistories[index]?.matchOffsetMs }
                lastLyricsOffsetMs = null
                cachedTabPlayback = null
                cachedTabPlaybackAt = 0
                await writeResult(currentHistories[index])
                document.getElementById("surfaceContainer").scrollIntoView({ behavior: "smooth" })
            }
        })
        document.hasHistoryControlsListener = true
    }
}

function toggleSort(field) {
    // If clicking the same field, toggle ascending/descending
    if (currentSort.field === field) {
        currentSort.ascending = !currentSort.ascending
    } else {
        // If clicking a different field, start with ascending
        currentSort.field = field
        currentSort.ascending = true
    }
    
    // Sort the histories
    currentHistories.sort((a, b) => {
        let comparison = 0
        
        switch (field) {
            case 'title':
                comparison = a.title.localeCompare(b.title)
                break
            case 'artist':
                comparison = a.artist.localeCompare(b.artist)
                break
            case 'date':
                comparison = (a.timestamp || 0) - (b.timestamp || 0)
                break
        }
        
        return currentSort.ascending ? comparison : -comparison
    })
    
    // Update sort indicators
    updateSortIndicators()
    
    // Re-render table
    renderHistoryTable()
}

function updateSortIndicators() {
    // Reset all icons to unfold_more
    document.querySelectorAll('.sort-icon').forEach(icon => {
        icon.textContent = 'unfold_more'
    })
    document.querySelectorAll('#historyControls .chip').forEach(chip => chip.classList.remove('active'))

    // Set the active sort icon
    const activeButton = document.getElementById(`sortBy${currentSort.field.charAt(0).toUpperCase() + currentSort.field.slice(1)}`)
    activeButton.classList.add('active')
    const activeIcon = activeButton.querySelector('.sort-icon')
    
    if (currentSort.ascending) {
        activeIcon.textContent = 'keyboard_arrow_up'
    } else {
        activeIcon.textContent = 'keyboard_arrow_down'
    }
}

async function deleteHistoryItem(index) {
    currentHistories.splice(index, 1)
    await setStorage("histories", currentHistories)
    renderHistoryTable()
}

async function recordAudiosInTab(times){
    return await sendMessagePromises({action: "Record", times: times})
}

async function getNextRecorded() {
    const responses = await sendMessagePromises({ action: "GetNextRecorded" })
    const audios = []
    const errors = []
    for (const response of responses) {
        if (!response) continue
        if (Array.isArray(response)) {
            for (const bytes of response) {
                if (Array.isArray(bytes)) audios.push(new Uint8Array(bytes))
            }
            continue
        }
        for (const bytes of response.audios || []) {
            audios.push(new Uint8Array(bytes))
        }
        errors.push(...(response.errors || []))
    }
    return { audios, errors }
}

async function getTabId() {
    if(getTabId.tabId) {
        return getTabId.tabId
    }
    let tab = await chrome.tabs.query({active:true, currentWindow:true}).then(t => t[0])
    let tabId = tab.id
    let isRecordAnotherTab = await getStorage("isRecordAnotherTab")
    if(!tab.audible && isRecordAnotherTab){
        let anotherTab = await chrome.tabs.query({audible:true, currentWindow:true}).then(t => t[0])
        if(anotherTab){
            tabId = anotherTab.id
        }
    }
    getTabId.tabId = tabId
    return tabId
}

async function sendMessagePromises(request) {
    let promises = []
    let tabId = await getTabId()

    let frames = await chrome.webNavigation.getAllFrames({tabId:tabId})
    frames.forEach(f => {
        let promise = chrome.tabs.sendMessage(tabId, request, {frameId:f.frameId})
        promises.push(promise)
    })
    return Promise.allSettled(promises).then(arr => arr.map(r => r.value))
}

async function writeResult(result){
    showMatchInfo(null)

    // Cover art + blurred backdrop
    setCover(document.getElementById("coverArt"), result, art => {
        if (art) {
            surfaceContainer.style.setProperty("--art", `url("${art.replace(/["\\\n]/g, encodeURIComponent)}")`)
        } else {
            surfaceContainer.style.removeProperty("--art")
        }
    })

    // Update basic info
    let elms = ["title", "artist", "album"]
    elms.forEach(out => {
        let outElm = document.querySelector(`.result.${out}`)
        outElm.innerText = result[out] || ""
    })
    document.getElementById("resultMeta").textContent = extraMetaLine(result)

    // Update streaming providers
    await updateStreamingProviders(result)
    setState("result")
    document.getElementById("lyricsPanel").classList.remove("is-expanded")
    loadLyrics(result)
}

async function loadLyrics(result) {
    const request = ++lyricsRequest
    const panel = document.getElementById("lyricsPanel")
    if (!(await isLyricsEnabled())) {
        hideLyrics(panel)
        return
    }
    const lyricsOptions = offsetMs => ({
        offsetMs,
        expanded: panel.classList.contains("is-expanded"),
    })
    const showLyrics = async lyrics => {
        const offsetMs = await currentLyricsOffsetMs(result)
        if (request !== lyricsRequest) return
        renderLyrics(panel, lyrics, lyricsOptions(offsetMs))
        if (lyrics?.synced) startLyricsFollow(panel, lyrics, () => currentLyricsOffsetMs(result))
    }
    if (result.lyrics?.lines) {
        await showLyrics(result.lyrics)
        return
    }

    renderLyrics(panel, null, { ...lyricsOptions(result.matchOffsetMs), status: "loading" })
    const lyrics = await fetchLyrics(result)
    if (request !== lyricsRequest) return
    if (lyrics) result.lyrics = lyrics
    await showLyrics(lyrics)
    if (lyrics) await updateStoredSong(result, { lyrics })
}

function setLiveLyricsClock(result, { mode, backend, clipMs } = {}) {
    lyricsClock = {
        mode,
        backend,
        clipMs,
        matchOffsetMs: result?.matchOffsetMs,
        durationMs: result?.durationMs,
        clipStartedAt: recognitionClipStartedAt || Date.now(),
        matchedAt: Date.now(),
    }
    lastLyricsOffsetMs = null
    cachedTabPlayback = null
    cachedTabPlaybackAt = 0
}

async function currentLyricsOffsetMs(result) {
    const matchOffsetMs = result?.matchOffsetMs ?? lyricsClock.matchOffsetMs
    if (lyricsClock.mode === "static") return matchOffsetMs ?? null

    if (lyricsClock.mode === "tab") {
        const playback = await readTabPlaybackCached()
        if (playback && timelinesAlign(result, playback, matchOffsetMs)) {
            lastLyricsOffsetMs = Math.max(0, playback.currentTime * 1000)
            return lastLyricsOffsetMs
        }
        if (playback?.paused && lastLyricsOffsetMs != null) return lastLyricsOffsetMs
    }

    const estimated = estimateWallClockOffset(matchOffsetMs)
    lastLyricsOffsetMs = estimated
    return estimated
}

function estimateWallClockOffset(matchOffsetMs) {
    if (matchOffsetMs == null || !Number.isFinite(Number(matchOffsetMs))) return null
    const now = Date.now()
    // ACRCloud reports the play position; Shazam-style offsets mark the start of the query.
    if (lyricsClock.backend === "acr") {
        return Number(matchOffsetMs) + Math.max(0, now - (lyricsClock.matchedAt || now))
    }
    const startedAt = lyricsClock.clipStartedAt || lyricsClock.matchedAt || now
    return Number(matchOffsetMs) + Math.max(0, now - startedAt)
}

function timelinesAlign(result, playback, matchOffsetMs) {
    const playerMs = playback.currentTime * 1000
    const songDurationMs = result?.durationMs ?? lyricsClock.durationMs
    const playerDurationMs = Number.isFinite(playback.duration) ? playback.duration * 1000 : null
    if (songDurationMs && playerDurationMs) {
        return Math.abs(playerDurationMs - songDurationMs) <= Math.max(15000, songDurationMs * 0.08)
    }
    if (matchOffsetMs == null) return true
    const estimated = estimateWallClockOffset(matchOffsetMs)
    const windowMs = (lyricsClock.clipMs || 0) + 30000
    return Math.abs(playerMs - matchOffsetMs) <= windowMs
        || (estimated != null && Math.abs(playerMs - estimated) <= 20000)
}

async function readTabPlaybackCached() {
    const now = Date.now()
    if (cachedTabPlayback && now - cachedTabPlaybackAt < 400) {
        if (cachedTabPlayback.paused) return cachedTabPlayback
        const elapsedSec = (now - cachedTabPlaybackAt) / 1000 * (cachedTabPlayback.playbackRate || 1)
        return { ...cachedTabPlayback, currentTime: cachedTabPlayback.currentTime + elapsedSec }
    }
    const playback = await readTabPlayback()
    cachedTabPlayback = playback
    cachedTabPlaybackAt = now
    return playback
}

async function readTabPlayback() {
    try {
        const responses = await sendMessagePromises({ action: "ReadPlayback" })
        const hits = responses.filter(item => item && Number.isFinite(item.currentTime))
        return hits.find(item => !item.paused) || hits[0] || null
    } catch (error) {
        console.log(error)
        return null
    }
}

async function updateStreamingProviders(result) {
    const selectedProviders = await getStorage("selectedStreamingProviders")
    const spotifyOpenMode = await getStorage("spotifyOpenMode")
    
    // Provider icons mapping
    // Clear existing providers
    streamProviders.innerHTML = ''
    
    // Add selected providers
    selectedProviders.forEach(providerId => {
        if (result[providerId]) {
            const providerElement = document.createElement('a')
            providerElement.className = `result stream ${providerId}`
            providerElement.href = result[providerId]
            providerElement.target = '_blank'
            
            const img = document.createElement('img')
            img.src = STREAMING_PROVIDERS[providerId]?.icon
            img.className = 'circle responsive-img'
            img.title = `Search on ${STREAMING_PROVIDERS[providerId]?.name}`
            
            // Spotify: try the desktop app first, fall back to the browser
            const spotifyUri = providerId === "spotify" && spotifyOpenMode === "app" ? toSpotifyUri(result[providerId]) : null
            if (spotifyUri) {
                img.title = t("openInSpotifyApp") || img.title
                providerElement.addEventListener("click", e => {
                    e.preventDefault()
                    openInAppOrBrowser(spotifyUri, result[providerId])
                })
            }

            const name = document.createElement('span')
            name.className = 'stream-name'
            name.textContent = STREAMING_PROVIDERS[providerId]?.name ?? providerId

            providerElement.append(img, name)
            streamProviders.appendChild(providerElement)
        }
    })
}

async function saveHistory(result){
    let newItem = {
        ...result,
        timestamp: Date.now() // Add timestamp for sorting
    }

    let histories = await getStorage("histories")
    // Remove duplicates based on title and artist
    histories = histories.filter(item => !(item.title === newItem.title && item.artist === newItem.artist))
    histories.push(newItem)

    await setStorage("histories", histories)
}

const BACKEND_NAMES = {
    shazam: "Shazam",
    audd: "AudD",
    acr: "ACRCloud",
    tencent: "QQ Music",
    netease: "NetEase",
    kugou: "Kugou",
}

// "Shazam · 3.5s" under a fresh result (hidden for songs opened from history)
function showMatchInfo(backend, clipMs, result) {
    const el = document.getElementById("matchInfo")
    if (!backend) {
        el.textContent = ""
        return
    }
    const name = backend === "mediaSession" ? t("mediaSession") : (BACKEND_NAMES[backend] ?? backend)
    const parts = [name]
    if (clipMs) parts.push(`${+(clipMs / 1000).toFixed(1)}s`)
    if (result?.matchOffsetMs != null) parts.push(t("matchedAt", [formatClock(result.matchOffsetMs)]))
    el.textContent = parts.join(" · ")
}

// One bar segment per clip length; each fills while that clip is being recorded
function showAttempts(times) {
    const el = document.getElementById("attempts")
    el.innerHTML = ""
    let previous = 0
    for (const time of times) {
        const length = Math.max(time - previous, 1)
        const segment = document.createElement("div")
        segment.className = "attempt"
        segment.style.flexGrow = String(length)
        const bar = document.createElement("span")
        bar.style.animationDuration = `${length}ms`
        bar.style.animationDelay = `${previous}ms`
        const label = document.createElement("small")
        label.textContent = `${+(time / 1000).toFixed(1)}s`
        segment.append(bar, label)
        el.appendChild(segment)
        previous = time
    }
}

function showError(msg, hintText) {
    notification.textContent = msg
    const hint = document.createElement("span")
    hint.className = "hint"
    hint.textContent = hintText ?? t("tapToRetry")
    notification.appendChild(hint)
    setState("error")
}

function showStatus(msg) {
    if (!msg) {
        notification.textContent = ""
        return
    }
    // Animate trailing dots ("Listening...")
    const baseMessage = msg.replace(/(\.+|…)$/, '')
    const hasDots = baseMessage !== msg
    notification.textContent = baseMessage
    if (hasDots) {
        const dots = document.createElement("span")
        dots.className = "dots"
        dots.innerHTML = '<span class="dot">.</span><span class="dot">.</span><span class="dot">.</span>'
        notification.appendChild(dots)
    }
    setState("listening")
}

async function autoModeController() {
    isAutoMode.checked = await sendMessagePromises({action: "QueryAutoMode"}).then(r => Boolean(r?.[0]))
    isAutoMode.addEventListener("change", async evt => {
        await sendMessagePromises({action: "SetAutoMode", checked: evt.target.checked})
    })
}

async function micRecognitionController() {
    document.getElementById("micRecognition").addEventListener("click", async (e) => {
        e.preventDefault()
        if (!isBusy) await startMicRecognition()
    })
}

async function startMicRecognition() {
    if (isBusy) return
    isBusy = true
    try {
        showStatus(t("listening"))
        recognitionClipStartedAt = Date.now()

        // Get fallback rules
        let fallbackRules = await getStorage("fallbackRules")
        let times = Object.keys(fallbackRules).map(t => Number(t)).sort((a, b) => a - b)
        let backendsMap = times.map(t => fallbackRules[t])
        const triedBackends = new Set()

        // Record from microphone
        let micAudios = await recordFromMicrophone(times)
        showAttempts(times)
        
        // Try recognition with fallback
        for(let [i, backends] of backendsMap.entries()) {
            showStatus(t("listening"))
            let audio = await micAudios.shift()
            if(!audio) {
                showError(t("noAudioRecordedFromMicrophone"))
                return
            }

            for(let backend of backends) {
                if (backend === "acr" && await acrDefaultUseBlocked({
                    source: "mic",
                    clipMs: times[i],
                    triedBackends,
                })) {
                    continue
                }
                let isFound = await getResult([audio], backend, times[i], triedBackends, "mic")
                if(isFound) {
                    return
                }
            }
        }
        showError(t("songNotRecognizedFromMicrophone"))
    } catch(e) {
        console.error("Microphone recognition error:", e)
        showError(t("failedToAccessMicrophone"))
    } finally {
        isBusy = false
    }
}

async function recordFromMicrophone(times) {
    try {
        if(await navigator.permissions.query({ name: 'microphone' }).then(r => r.state !== "granted")) {
            window.open("/popup/grantMicrophone.html", "_blank")
            throw new Error("Microphone access denied")
        }
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        const recorder = new MediaRecorder(stream)
        const data = []

        recorder.ondataavailable = e => data.push(e.data)
        recorder.start(10)

        setTimeout(() => {
            recorder.stop()
            stream.getTracks().forEach(track => track.stop()) // release the microphone
        }, Math.max(...times))
        let audioPromises = []
        for(let time of times) {
            let audioPromise = new Promise(resolve => setTimeout(_ => new Blob([new Blob([])].concat(data)).arrayBuffer().then(r => resolve(new Uint8Array(r))), time))
            audioPromises.push(audioPromise)
        }
        return audioPromises
    } catch(error) {
        throw new Error(`Microphone access failed: ${error.message}`)
    }
}

// ---------- Cover art: placeholder + repair ----------

const PLACEHOLDER_COVER = "/images/icon.png"
const artLookups = new Map() // "title|artist" -> Promise<string|null>

// Show a song's cover in <img>, falling back to a dimmed Librezam logo.
// If the cover is missing or broken, look it up once and save it to history.
function setCover(img, song, onArt = () => {}, { repair = true } = {}) {
    img.dataset.song = songKey(song)
    const showPlaceholder = () => {
        img.onerror = null
        img.src = PLACEHOLDER_COVER
        img.classList.add("placeholder")
        onArt(null)
    }
    const showArt = url => {
        img.classList.remove("placeholder")
        img.onerror = () => {
            showPlaceholder()
            if (repair) repairCover(song, url)
        }
        img.src = url
        onArt(url)
    }

    if (song.art) {
        showArt(song.art)
    } else {
        showPlaceholder()
        if (repair) repairCover(song, null)
    }

    // When a repaired cover arrives, swap it in (if this <img> still shows that song)
    function repairCover(song, brokenUrl) {
        findCover(song, brokenUrl).then(url => {
            if (url && url !== brokenUrl && img.isConnected && img.dataset.song === songKey(song)) showArt(url)
        })
    }
}

let historyCoverObserver
function bindHistoryCover(img, history) {
    const needsLookup = !history.art && !history.artLookupFailed
    if (!needsLookup || !("IntersectionObserver" in window)) {
        setCover(img, history, () => {}, { repair: needsLookup })
        return
    }
    setCover(img, history, () => {}, { repair: false })
    if (!historyCoverObserver) {
        historyCoverObserver = new IntersectionObserver(entries => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue
                const target = entry.target
                historyCoverObserver.unobserve(target)
                const song = target._historySong
                if (song) setCover(target, song)
            }
        }, { rootMargin: "120px" })
    }
    img._historySong = history
    historyCoverObserver.observe(img)
}

function songKey(song) {
    return `${song.title}|${song.artist}`
}

function findCover(song, brokenUrl) {
    if (song.artLookupFailed && (song.art || null) === brokenUrl) return Promise.resolve(null)
    const key = songKey(song)
    if (!artLookups.has(key)) {
        artLookups.set(key, queued(() => lookupCover(song)).then(async url => {
            await updateStoredSong(song, url ? { art: url, artLookupFailed: false } : { artLookupFailed: true })
            return url
        }).catch(e => {
            console.log("Cover lookup failed:", e)
            return null
        }))
    }
    return artLookups.get(key)
}

// Search the iTunes catalogue for a cover (no API key needed)
async function lookupCover(song) {
    if (!song.title) return null
    const clean = str => (str || "").replace(/\s*[\(\[].*?[\)\]]/g, "").trim()
    const queries = [`${song.title} ${song.artist || ""}`, `${clean(song.title)} ${clean(song.artist)}`]
    for (const term of [...new Set(queries.map(q => q.trim()))]) {
        const url = `https://itunes.apple.com/search?media=music&entity=song&limit=1&country=${encodeURIComponent(region())}&term=${encodeURIComponent(term)}`
        const res = await fetch(url)
        if (!res.ok) continue
        const art = (await res.json()).results?.[0]?.artworkUrl100
        if (art) return art.replace(/\/\d+x\d+bb\./, "/600x600bb.")
    }
    return null
}

// Run lookups one at a time, spaced out, to stay polite with the iTunes API
let lookupQueue = Promise.resolve()
function queued(task) {
    const run = lookupQueue.then(task)
    lookupQueue = run.catch(() => {}).then(() => new Promise(r => setTimeout(r, 250)))
    return run
}

// Serialise history writes so parallel updates don't overwrite each other
let storageQueue = Promise.resolve()
function updateStoredSong(song, changes) {
    Object.assign(song, changes)
    storageQueue = storageQueue.then(() => writeStoredSong(song, changes)).catch(e => console.log(e))
    return storageQueue
}

async function writeStoredSong(song, changes) {
    const histories = await getStorage("histories") || []
    const stored = histories.find(h => h.title === song.title && h.artist === song.artist)
    if (!stored) return
    Object.assign(stored, changes)
    await setStorage("histories", histories)
    // keep in-memory copies in sync
    currentHistories.forEach(h => {
        if (h.title === song.title && h.artist === song.artist) Object.assign(h, changes)
    })
}

// ---------- Open links in desktop apps ----------

// https://open.spotify.com/track/ID      -> spotify:track:ID
// https://open.spotify.com/search/QUERY  -> spotify:search:QUERY
function toSpotifyUri(link) {
    try {
        const url = new URL(link)
        if (url.hostname !== "open.spotify.com") return null
        const [type, ...rest] = url.pathname.split("/").filter(Boolean)
        if (!type || !rest.length) return null
        if (type === "search") return `spotify:search:${rest.join("/")}`
        if (/^(track|album|artist|playlist|episode|show)$/.test(type)) return `spotify:${type}:${rest[0]}`
        return null
    } catch {
        return null
    }
}

// Launch an app link. If the app takes it, the popup loses focus (and usually
// closes). If nothing happens within the timeout, open the web link instead.
function openInAppOrBrowser(appUrl, webUrl, timeout = 1200) {
    let handled = false
    const markHandled = () => { handled = true }
    window.addEventListener("blur", markHandled)
    document.addEventListener("visibilitychange", markHandled)
    window.addEventListener("pagehide", markHandled)

    // A hidden iframe keeps the popup intact if the protocol isn't registered
    const frame = document.createElement("iframe")
    frame.style.display = "none"
    frame.src = appUrl
    document.body.appendChild(frame)

    setTimeout(() => {
        window.removeEventListener("blur", markHandled)
        document.removeEventListener("visibilitychange", markHandled)
        window.removeEventListener("pagehide", markHandled)
        frame.remove()
        if (!handled) chrome.tabs.create({ url: webUrl })
    }, timeout)
}
