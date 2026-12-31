import { getStorage } from "./storageHelper.js"

export const ACR_DEFAULT_MIN_CLIP_MS = 7000
export const ACR_DEFAULT_MIN_PRIOR_BACKENDS = 3

export async function usesAcrDefaultCredential() {
    return Boolean(await getStorage("acrIsUseDefaultCredential"))
}

export function fallbackRulesIncludeAcr(rulesObj) {
    if (!rulesObj || typeof rulesObj !== "object") return false
    return Object.values(rulesObj).some(backends =>
        Array.isArray(backends) && backends.includes("acr")
    )
}

/** Validates recognition order when built-in ACRCloud keys are enabled. */
export function validateFallbackRulesForAcrDefault(rulesObj) {
    const durations = Object.keys(rulesObj || {})
        .map(Number)
        .filter(n => !Number.isNaN(n))
        .sort((a, b) => a - b)

    const triedDistinct = new Set()

    for (const clipMs of durations) {
        const backends = Array.isArray(rulesObj[clipMs]) ? rulesObj[clipMs] : []
        for (const backend of backends) {
            if (backend === "acr") {
                if (clipMs < ACR_DEFAULT_MIN_CLIP_MS) {
                    return { ok: false, reason: "clipTooShort" }
                }
                if (triedDistinct.size < ACR_DEFAULT_MIN_PRIOR_BACKENDS) {
                    return { ok: false, reason: "notEnoughPriorBackends" }
                }
            } else {
                triedDistinct.add(backend)
            }
        }
    }

    return { ok: true }
}

export async function acrDefaultUseBlocked(context = {}) {
    if (!(await usesAcrDefaultCredential())) return false

    const { source, clipMs, triedBackends } = context
    if (source === "file") return true

    if (clipMs == null || clipMs < ACR_DEFAULT_MIN_CLIP_MS) return true

    const tried = triedBackends instanceof Set
        ? triedBackends
        : new Set(triedBackends || [])
    if (tried.size < ACR_DEFAULT_MIN_PRIOR_BACKENDS) return true

    return false
}