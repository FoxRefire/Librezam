import { setStorage, Defaults } from "../common/storageHelper.js"
import { t, translatePage } from "./i18n.js"
import { uiAlert, uiConfirm } from "./ui.js"

const input = document.getElementById("backupFile")
const chooseButton = document.getElementById("chooseBackupFile")
let importing = false

chooseButton.addEventListener("click", () => {
    // click() stays in this user gesture. showPicker() does not, once the tab has loaded.
    input.click()
})

input.addEventListener("change", async () => {
    const file = input.files?.[0]
    // Clear the value so choosing the same file again still fires change
    input.value = ""
    if (!file || importing) return
    importing = true
    try {
        await importBackup(file)
    } finally {
        importing = false
    }
})

// Open the picker as soon as the tab loads, the same way the microphone
// page requests permission. Browsers may block that without a gesture on
// this document; the button above opens the dialog in that case.
openFileDialog()

function openFileDialog() {
    try {
        if (typeof input.showPicker === "function") {
            input.showPicker().catch(() => {})
        } else {
            input.click()
        }
    } catch {
        // No user activation yet. The button on this page opens the dialog.
    }
}

async function importBackup(file) {
    try {
        await translatePage()
        const text = await file.text()
        const data = JSON.parse(text)

        if (!data._metadata || !data._metadata.version) {
            throw new Error(t("importedBackupFileFormatIsInvalid"))
        }

        const confirmed = await uiConfirm(t("confirmOverwritingSettings", [
            data._metadata.exportDate,
            data.histories ? data.histories.length : 0,
        ]))
        if (!confirmed) return

        for (const [key, value] of Object.entries(data)) {
            if (key !== "_metadata" && Object.prototype.hasOwnProperty.call(Defaults, key)) {
                await setStorage(key, value)
            }
        }

        await uiAlert(t("settingsImportCompleted"))
        window.close()
    } catch (error) {
        console.error("Import failed:", error)
        await uiAlert(t("settingsImportFailed") + error.message)
    }
}
