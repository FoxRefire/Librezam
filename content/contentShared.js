// Shared content-script logic for Chrome and Firefox.
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if(request.action == "Record") {
        mainRecorder(request.times)
        sendResponse(true)
    }
    if(request.action == "QueryAutoMode") {
        sendResponse(window.isAutoMode)
    }
    if(request.action == "SetAutoMode") {
        window.isAutoMode = Boolean(request.checked)
        sendResponse(window.isAutoMode)
    }
    if(request.action == "GetNextRecorded") {
        getNextRecorded().then(r => sendResponse(r))
    }
    if(request.action == "ReadMediaSession") {
        sendResponse(readMediaSessionMetadata())
    }
    if(request.action == "ReadPlayback") {
        sendResponse(readPlaybackState())
    }
    return true
})

function readMediaSessionMetadata() {
    const data = navigator.mediaSession?.metadata
    if (!data?.title || !data.artist) return null
    const size = image => parseInt(image.sizes, 10) || 0
    const art = [...data.artwork].sort((a, b) => size(b) - size(a))[0]
    return {
        title: data.title,
        artist: data.artist,
        album: data.album || "",
        art: art?.src || "",
        state: navigator.mediaSession.playbackState,
    }
}

function collectShadowMediaElements(root, out) {
    for (const node of root.querySelectorAll("*")) {
        if (!node.shadowRoot) continue
        out.push(...node.shadowRoot.querySelectorAll("audio, video"))
        collectShadowMediaElements(node.shadowRoot, out)
    }
}

function readPlaybackState() {
    const elements = [...document.querySelectorAll("audio, video")]
    if (!elements.some(elem => elem instanceof HTMLMediaElement && !elem.paused && !elem.ended)) {
        collectShadowMediaElements(document, elements)
    }
    const media = elements.filter(elem => elem instanceof HTMLMediaElement && elem.isConnected)
    if (!media.length) return null

    const playing = media.filter(elem => !elem.paused && !elem.ended)
    const candidates = playing.length ? playing : media.filter(elem => elem.currentSrc || elem.src)
    candidates.sort((a, b) => (Number(b.duration) || 0) - (Number(a.duration) || 0))
    const current = candidates[0]
    if (!current || !Number.isFinite(current.currentTime)) return null
    return {
        currentTime: current.currentTime,
        duration: Number.isFinite(current.duration) ? current.duration : null,
        paused: Boolean(current.paused || current.ended),
        playbackRate: current.playbackRate || 1,
    }
}

let audioPromisesMap = []

function mainRecorder(times) {
    const elements = findMediaElements()
    audioPromisesMap = times.map(time =>
        elements.map(elem => {
            const recording = Promise.resolve().then(() => recordElem(elem, time))
            recording.catch(() => {})
            return recording
        })
    )
}

function getNextRecorded() {
    if (audioPromisesMap.length === 0) {
        return Promise.resolve({ audios: [], errors: [] })
    }
    const promises = audioPromisesMap.shift()
    return Promise.allSettled(promises).then(results => {
        const audios = [], errors = []
        for (const result of results) {
            if (result.status === "rejected") {
                const reason = result.reason
                errors.push(reason?.message === "DRM" ? "DRM" : `${reason?.name || "Error"}: ${reason?.message || ""}`)
            } else if (result.value != null) {
                audios.push(Array.from(result.value))
            } else {
                errors.push("EmptyRecording")
            }
        }
        return { audios, errors }
    })
}

function rejectIfDrmProtected(elem) {
    if (elem.mediaKeys) throw new Error("DRM")
}

function checkIfCORS(elem) {
    if(!elem.currentSrc) return false
    return new URL(elem.currentSrc).origin != document.location.origin
}

function isCORSError(error) {
    if (error?.name !== "SecurityError") return false
    return /isolation properties disallow access from MediaRecorder/i.test(error?.message || "")
}

function withCORSFallback(promise, elem, ms) {
    return promise.catch(err => {
        if (!isCORSError(err)) throw err
        return recordElemCORS(elem.currentSrc, elem.currentTime, ms)
    })
}

function recordStream(stream, ms){
    return new Promise((resolve, reject) => {
        let data = []
        let recorder = new MediaRecorder(stream)

        recorder.ondataavailable = e => data.push(e.data)
        recorder.onerror = () => {
            reject(e.error || new Error("RecorderError"))
        }
        recorder.onstop = () => {
            if(!data[0] || !data[0].size) {
                resolve(null)
                return
            }
            data[0].arrayBuffer().then(ab => resolve(new Uint8Array(ab)))
        }
        recorder.start()
        setTimeout(() => {
            if(recorder.state === "recording") recorder.stop()
        }, ms)
    })
}

function recordElemCORS(mediaSrc, currentTime, ms){
    if(mediaSrc.includes("v16-webapp-prime.tiktok.com")){
        mediaSrc = mediaSrc.replace("v16-webapp-prime.tiktok.com", "v19-webapp-prime.tiktok.com")
    }
    return chrome.runtime.sendMessage({
        action:"CORSRecord",
        mediaSrc,
        currentTime,
        ms
    })
}
