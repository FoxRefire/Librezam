import { getStorage, setStorage, Defaults } from "../common/storageHelper.js"
import { t, translatePage } from "./i18n.js"
import { uiAlert, uiConfirm } from "./ui.js"

const input = document.getElementById("backupFile")
const modeButtons = [...document.querySelectorAll("[data-import-mode]")]
let importing = false
let pendingMode = null

modeButtons.forEach(button => {
    button.addEventListener("click", () => {
        if (importing) return
        pendingMode = button.dataset.importMode
        // click() stays in this user gesture. showPicker() does not, once the tab has loaded.
        input.click()
    })
})

input.addEventListener("change", async () => {
    const file = input.files?.[0]
    // Clear the value so choosing the same file again still fires change
    input.value = ""
    if (!file || importing || !pendingMode) return
    importing = true
    try {
        await importBackup(file, pendingMode)
    } finally {
        importing = false
        pendingMode = null
    }
})

async function importBackup(file, mode) {
    try {
        await translatePage()
        const text = await file.text()
        const data = JSON.parse(text)

        if (!data._metadata || !data._metadata.version) {
            throw new Error(t("importedBackupFileFormatIsInvalid"))
        }

        const importedHistories = Array.isArray(data.histories) ? data.histories : null
        if (mode !== "settings" && !importedHistories) {
            throw new Error(t("importedBackupHasNoHistories"))
        }

        const confirmed = await uiConfirm(confirmMessage(mode, data, importedHistories))
        if (!confirmed) return

        if (mode !== "histories") {
            await importSettings(data)
        }
        if (mode !== "settings") {
            await appendHistories(importedHistories)
        }

        await uiAlert(t("settingsImportCompleted"))
        window.close()
    } catch (error) {
        console.error("Import failed:", error)
        await uiAlert(t("settingsImportFailed") + error.message)
    }
}

function confirmMessage(mode, data, importedHistories) {
    const date = data._metadata.exportDate
    const count = importedHistories ? importedHistories.length : 0
    if (mode === "settings") return t("confirmImportSettings", [date])
    if (mode === "histories") return t("confirmImportHistories", [date, count])
    return t("confirmImportSettingsAndHistories", [date, count])
}

async function importSettings(data) {
    for (const [key, value] of Object.entries(data)) {
        if (key === "_metadata" || key === "histories") continue
        if (Object.prototype.hasOwnProperty.call(Defaults, key)) {
            await setStorage(key, value)
        }
    }
}

async function appendHistories(importedHistories) {
    const existing = await getStorage("histories") || []
    await setStorage("histories", mergeHistories(existing, importedHistories))
}

function mergeHistories(existing, imported) {
    const seen = new Set(existing.map(historyKey))
    const merged = [...existing]
    for (const item of imported) {
        if (!item || typeof item !== "object") continue
        const key = historyKey(item)
        if (seen.has(key)) continue
        seen.add(key)
        merged.push(item)
    }
    return merged
}

function historyKey(item) {
    return `${item.title || ""}\0${item.artist || ""}`
}
