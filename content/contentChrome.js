// Chrome-specific media capture (captureStream cache / YouTube SPA workarounds).

function watchMediaSourceChange(elem) {
    if (!(elem instanceof HTMLMediaElement) || elem.librezamSourceWatch) return
    elem.librezamSourceWatch = true
    const invalidateCaptureCache = () => invalidateElementCapture(elem)
    elem.addEventListener("emptied", invalidateCaptureCache)
    elem.addEventListener("loadstart", invalidateCaptureCache)
}

function invalidateElementCapture(elem) {
    elem.librezamCaptureStale = true
    elem.mediaStream = null
}

// Ensure Shadow-root is explored recursively (Fix for some websites such as reddit)
// https://stackoverflow.com/a/75787966/27020071
function findMediaElements() {
    const playing = new Set()
    const elements = Array.from(document.querySelectorAll("audio, video"))
    for (const { shadowRoot } of document.querySelectorAll("*")) {
        if (shadowRoot) {
            elements.push(...shadowRoot.querySelectorAll("audio, video"))
        }
    }
    for (const media of elements) {
        if (!(media instanceof HTMLMediaElement) || media.paused || !media.isConnected) continue
        watchMediaSourceChange(media)
        playing.add(media)
    }
    return [...playing]
}

function createStream(elem){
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
    if(elem.librezamCaptureStale) {
        return live.find(track => track !== elem.librezamCaptureTrack) || null
    }
    if(live[0]) return live[0]
    if(elem.librezamCaptureTrack) return null
    return stream.getAudioTracks().find(track => track.readyState === "live") || null
}

function captureStillUsable(elem){
    let track = elem.mediaStream?.getAudioTracks()[0]
    return !!track && track.readyState === "live" && !track.muted && !elem.librezamCaptureStale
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
    rejectIfDrmProtected(elem)
    if(checkIfCORS(elem)) {
        return recordElemCORS(elem.currentSrc, elem.currentTime, ms)
    }
    return createStream(elem).then(stream => {
        return recordStream(stream, ms).then(audio => {
            if(audio) return audio
            if(stream && stream === elem.librezamWebAudioStream) return audio
            return setupWebAudioStream(elem).then(webStream => {
                if(!webStream || webStream === stream) return audio
                return recordStream(webStream, ms)
            })
        })
    })
}