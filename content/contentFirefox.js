// Firefox-specific media capture (mozCaptureStream).

// Ensure Shadow-root is explored recursively (Fix for some websites such as reddit)
// https://stackoverflow.com/a/75787966/27020071
function findMediaElements() {
    const elements = Array.from(document.querySelectorAll("audio, video"))
    for (const { shadowRoot } of document.querySelectorAll("*")) {
        if (shadowRoot) {
            elements.push(...shadowRoot.querySelectorAll("audio, video"))
        }
    }
    return elements.filter(media => !media.paused)
}

function createStream(elem){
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
    return Promise.resolve(mediaStream)
}

function recordElem(elem, ms){
    rejectIfDrmProtected(elem)
    if(checkIfCORS(elem)) {
        return recordElemCORS(elem.currentSrc, elem.currentTime, ms)
    }
    return createStream(elem).then(stream => recordStream(stream, ms))
}