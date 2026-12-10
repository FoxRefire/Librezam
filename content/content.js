// When a message is received on clicking an icon, the audio in the DOM element is retrieved and responds to the pop-up script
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
    return true
})
let audioPromisesMap = []


function mainRecorder(times) {
    let elements = findMediaElements()
    audioPromisesMap = times.map(time => 
        elements.map(elem => 
            recordElem(elem, time)
        )
    )
}

function getNextRecorded() {
    if (audioPromisesMap.length === 0) {
        return Promise.resolve([]);
    }
    const promises = audioPromisesMap.shift();
    return Promise.allSettled(promises).then(results =>
        results.flatMap(result =>
            result.status === "fulfilled" && result.value != null
                ? [Array.from(result.value)]
                : []
        )
    );
}

function checkIfCORS(elem) {
    if(!elem.currentSrc) return false
    if(elem.classList.contains("librezamCORS")) return true
    if(new URL(elem.currentSrc).origin != document.location.origin) return true
}

// Ensure Shadow-root is explored recursively (Fix for some websites such as reddit)
// https://stackoverflow.com/a/75787966/27020071
function findMediaElements() {
    const elements = Array.from(document.querySelectorAll('audio, video'))
    for (const {shadowRoot} of document.querySelectorAll("*")) {
        if (shadowRoot) {
            elements.push(...shadowRoot.querySelectorAll("audio, video"));
        }
    }
    return elements.filter(media => !media.paused);
}

function createStream(elem){
    // Firefox mozCaptureStream() yields a new usable stream after a source change.
    if(!elem.captureStream) return Promise.resolve(createFirefoxStream(elem))

    // Chrome caches the MediaStream from captureStream() on the element. After a
    // YouTube SPA navigation that track is muted or ended, and a later
    // captureStream() returns the same track, so MediaRecorder fails.
    if(captureStillUsable(elem)) return Promise.resolve(elem.mediaStream)
    if(liveAudioTrack(elem.librezamWebAudioStream)) {
        return resumeAudioContext(elem.librezamAudioContext).then(() => elem.librezamWebAudioStream)
    }
    if(!elem.librezamStreamPromise) {
        elem.librezamStreamPromise = createChromeStream(elem).finally(() => {
            elem.librezamStreamPromise = null
        })
    }
    return elem.librezamStreamPromise
}

function createFirefoxStream(elem){
    let mediaStream
    if(!elem.mediaStream?.active) {
        let stream = elem.mozCaptureStream()
        mediaStream = new MediaStream(stream.getAudioTracks())
        elem.mediaStream = mediaStream
    } else {
        mediaStream = elem.mediaStream
    }

    if (!elem.classList.contains("librezamFlag")){
        let audioCtx = new AudioContext()
        let source = audioCtx.createMediaElementSource(elem)
        source.connect(audioCtx.destination)
        elem.classList.add("librezamFlag")
    }
    return mediaStream
}

function createChromeStream(elem){
    let captured = captureElementStream(elem)
    let track = pickCaptureTrack(captured, elem)
    if(track) {
        elem.mediaStream = new MediaStream([track])
        watchCaptureTrack(elem, track)
        return Promise.resolve(elem.mediaStream)
    }
    return setupWebAudioStream(elem)
}

function captureElementStream(elem){
    try {
        return elem.captureStream()
    } catch(e) {
        console.error("Librezam captureStream failed", e)
        return null
    }
}

function liveAudioTrack(stream){
    if(!stream) return null
    return stream.getAudioTracks().find(track => track.readyState === "live") || null
}

function pickCaptureTrack(stream, elem){
    if(!stream) return null
    let live = stream.getAudioTracks().filter(track => track.readyState === "live" && !track.muted)
    // The track Chrome cached has since muted or ended. Only a different live
    // track is usable; otherwise the caller falls back to Web Audio.
    if(elem.librezamCaptureStale) {
        return live.find(track => track !== elem.librezamCaptureTrack) || null
    }
    if(live[0]) return live[0]
    if(elem.librezamCaptureTrack) return null
    return stream.getAudioTracks().find(track => track.readyState === "live") || null
}

function captureStillUsable(elem){
    let track = elem.mediaStream?.getAudioTracks()[0]
    return !!track && track.readyState === "live" && !elem.librezamCaptureStale
}

function watchCaptureTrack(elem, track){
    elem.librezamCaptureTrack = track
    elem.librezamCaptureStale = false
    let markStale = () => {
        elem.librezamCaptureStale = true
    }
    track.addEventListener("mute", markStale)
    track.addEventListener("ended", markStale)
    track.addEventListener("unmute", () => {
        if(track.readyState === "live") elem.librezamCaptureStale = false
    })
}

// Tap the element output. This keeps producing audio across source changes,
// unlike the MediaStream cached by captureStream().
function setupWebAudioStream(elem){
    if(elem.librezamWebAudioPromise) return elem.librezamWebAudioPromise
    elem.librezamWebAudioPromise = Promise.resolve().then(() => {
        let audioCtx = elem.librezamAudioContext || new AudioContext()
        elem.librezamAudioContext = audioCtx
        if(!elem.librezamMediaSource) {
            let source = audioCtx.createMediaElementSource(elem)
            elem.librezamMediaSource = source
            source.connect(audioCtx.destination)
            elem.classList.add("librezamFlag")
        }
        if(!elem.librezamWebAudioStream) {
            let dest = audioCtx.createMediaStreamDestination()
            elem.librezamMediaSource.connect(dest)
            elem.librezamWebAudioStream = dest.stream
        }
        return resumeAudioContext(audioCtx).then(() => elem.librezamWebAudioStream)
    }).catch(e => {
        console.error("Librezam web audio capture failed", e)
        elem.librezamWebAudioPromise = null
        return null
    })
    return elem.librezamWebAudioPromise
}

function resumeAudioContext(audioCtx){
    if(audioCtx && audioCtx.state === "suspended") return audioCtx.resume().catch(() => {})
    return Promise.resolve()
}

function recordElem(elem, ms){
    if(checkIfCORS(elem)) {
        return recordElemCORS(elem.currentSrc, elem.currentTime, ms)
    }
    return createStream(elem).then(stream => {
        return recordStream(stream, ms).then(audio => {
            if(audio || !elem.captureStream) return audio
            if(stream && stream === elem.librezamWebAudioStream) return audio
            return setupWebAudioStream(elem).then(webStream => {
                if(!webStream || webStream === stream) return audio
                return recordStream(webStream, ms)
            })
        })
    })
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