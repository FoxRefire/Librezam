import { shazamGuess } from "/backendModules/shazamGuess.js"
import { auddGuess } from "/backendModules/auddGuess.js"
import { acrGuess } from "/backendModules/acrGuess.js"
import { tencentGuess } from "/backendModules/tencentGuess.js"
import { neteaseGuess } from "/backendModules/neteaseGuess.js"
import { kugouGuess } from "/backendModules/kugouGuess.js"
import { STREAMING_PROVIDERS } from "/common/streamingProviders.js"

export async function Recognize(audio, backend, context = {}) {
    console.log(audio)
    let backendCall = null
    switch(backend) {
        case "shazam":
            backendCall = shazamGuess
            break;
        case "audd":
            backendCall = auddGuess
            break
        case "acr":
            backendCall = acrGuess
            break
        case "tencent":
            backendCall = tencentGuess
            break
        case "netease":
            backendCall = neteaseGuess
            break
        case "kugou":
            backendCall = kugouGuess
            break
    }

    return await backendCall(audio, context).then(result => addStreamLinks(result))
}

export function addStreamLinks(result) {
    const query = encodeURIComponent(`${result.title} ${result.artist}`)

    // Generate all possible streaming links
    const streamingLinks = {}
    for (const [providerKey, provider] of Object.entries(STREAMING_PROVIDERS)) {
        streamingLinks[providerKey] = provider.url.replace('$s', query)
    }

    // Prefer an ISRC lookup over a title search when MusicBrainz is shown
    if (result.isrc) {
        streamingLinks.musicbrainz = `https://musicbrainz.org/isrc/${encodeURIComponent(result.isrc)}`
    }

    // Add streaming links to result
    for (const provider of Object.keys(streamingLinks)) {
        if (!result[provider]) {
            result[provider] = streamingLinks[provider]
        }
    }

    return result
}
