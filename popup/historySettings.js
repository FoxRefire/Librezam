import { getStorage, setStorage, Defaults } from "../common/storageHelper.js"
import { t } from "./i18n.js"
import { uiAlert, uiConfirm } from "./ui.js"

// Clear History
clearHistories.addEventListener("click", async () => {
    if (await uiConfirm(t("areYouSureToClearHistories"), { danger: true })) {
        await setStorage("histories", [])
    }
});

// Export CSV
exportHistories.addEventListener("click", async () => {
    let histories = await getStorage("histories") || []
    let csvContents = "Title,Artist,Album,Timestamp\n"
    histories.forEach(history => {
        const timestamp = history.timestamp ? new Date(history.timestamp).toISOString() : ""
        csvContents += `"${history.title}","${history.artist}","${history.album || ""}","${timestamp}"\n`
    })
    let a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csvContents], {type: "text/plain"}))
    a.download = "Librezam_histories.csv"
    a.click()
});

// Export all settings and histories as JSON
exportAllData.addEventListener("click", async () => {
    try {
        const allData = {}
        
        // Get all settings from Defaults keys
        for (const key of Object.keys(Defaults)) {
            allData[key] = await getStorage(key)
        }
        
        // Add metadata
        allData._metadata = {
            exportDate: new Date().toISOString(),
            version: "1.0",
            description: "Librezam settings and recognition history export"
        }
        
        const jsonString = JSON.stringify(allData, null, 2)
        const blob = new Blob([jsonString], { type: "application/json" })
        const url = URL.createObjectURL(blob)
        
        const a = document.createElement('a')
        a.href = url
        a.download = `Librezam_backup_${new Date().toISOString().split('T')[0]}.json`
        a.click()
        
        URL.revokeObjectURL(url)
    } catch (error) {
        console.error("Export failed:", error)
        await uiAlert(t('settingsExportFailed') + error.message)
    }
});

// Import runs in its own tab. A file dialog closes the Firefox popup and
// drops the selection, so the picker has to live on a real tab.
importAllData.addEventListener("click", () => {
    window.open("/popup/importData.html", "_blank")
});