import { Recognize } from "/backendModules/Recognize.js"
import { getStorage, setStorage } from "../common/storageHelper.js"

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    // Ignore messages this worker does not handle, such as page-to-popup traffic
    if(!["CORSRecord", "AutoGuess"].includes(request?.action)) return false

    if(chrome.offscreen) {
        offscreenRun(request).then(d => sendResponse(d))
    } else {
        if(request.action == "CORSRecord"){
            CORSRecord(request.mediaSrc, request.currentTime, request.ms).then(d => sendResponse(d))
        }

        if(request.action == "AutoGuess"){
            AutoGuess(request.audios).then(d => sendResponse(d))
        }
    }
    return true
})

chrome.commands?.onCommand.addListener(async (command) => {
    if(command == "tab-recognize"){
        await chrome.action.openPopup()
    }

    if(command == "mic-recognize"){
        chrome.windows.create({
            url: "/popup/guess.html?mic=true",
            type: "popup",
            width: 350,
            height: 500
          })
    }
})

async function CORSRecord(mediaSrc, currentTime, ms){
    try {
        let elem = new Audio(mediaSrc)
        console.log(elem)
        elem.crossOrigin = "anonymous"
        elem.currentTime = currentTime

        await elem.play()
        return await recordElem(elem, ms)
    } catch {
        return []
    }
}

async function AutoGuess(audios) {
    audios = audios.map(arr => new Uint8Array(arr)).filter(a=> a.length)
    audios.forEach(async audio => {
        try {
            let result = await Recognize(audio, "shazam")
            await showNotification(result)
            await saveHistory(result)
        } catch(e) {
            console.log("Song was not recognized", e)
        }
    })
}

async function offscreenRun(request) {
    await chrome.offscreen.createDocument({
        url: '/background/offscreen.html',
        reasons: ['WORKERS'],
        justification: 'Workaround of using the DOM on Chromium service worker'
    })
    let result = await chrome.runtime.sendMessage(request)
    await chrome.offscreen.closeDocument()
    return result
}

function createStream(elem){
    let stream = elem.captureStream ? elem.captureStream() : elem.mozCaptureStream()

    let audioCtx = new AudioContext()
    let source = audioCtx.createMediaElementSource(elem)
    source.connect(audioCtx.createMediaStreamDestination())

    return new MediaStream(stream.getAudioTracks())
}

function recordElem(elem, ms){
    let stream = createStream(elem)
    return new Promise(resolve => {
        let data = []
        let recorder = new MediaRecorder(stream)
        recorder.ondataavailable = e => data.push(e.data)
        recorder.onstop = _ => data[0].arrayBuffer().then(ab => resolve(new Uint8Array(ab)))
        recorder.start()
        setTimeout(() => recorder.stop(), ms)
    })
}

async function showNotification(result) {
    if (!await getStorage("showAutomaticRecognitionNotifications")) {
        return
    }

    let prevResult = await getStorage("histories").then(h => h.at(-1))

    if(!(prevResult.title === result.title && prevResult.artist === result.artist)) {
        let album = result.album ? ` (${result.album})` : ""

        await chrome.notifications.create({
            type: "basic",
            iconUrl: result.art,
            title: "Song recognized!",
            message: `${result.artist} - ${result.title}${album}`,
            priority: 2
        })
    }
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
