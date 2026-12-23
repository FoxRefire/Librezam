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
    if(elem.classList.contains("librezamCORS")) return true
    if(new URL(elem.currentSrc).origin != document.location.origin) return true
}

function recordStream(stream, ms){
    if(!stream || !stream.getAudioTracks().length) return Promise.resolve(null)
    return new Promise(resolve => {
        let data = []
        let recorder
        let settled = false
        let finish = audio => {
            if(settled) return
            settled = true
            resolve(audio)
        }
        try {
            recorder = new MediaRecorder(stream)
        } catch(e) {
            finish(null)
            return
        }
        recorder.ondataavailable = e => data.push(e.data)
        recorder.onerror = () => {
            try {
                if(recorder.state === "recording") recorder.stop()
                else finish(null)
            } catch(e) {
                finish(null)
            }
        }
        recorder.onstop = () => {
            if(!data[0] || !data[0].size) {
                finish(null)
                return
            }
            data[0].arrayBuffer().then(ab => finish(new Uint8Array(ab)), () => finish(null))
        }
        try {
            recorder.start()
        } catch(e) {
            finish(null)
            return
        }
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