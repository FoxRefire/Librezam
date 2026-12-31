import { getStorage, setStorage } from "../common/storageHelper.js"
auddToken.value = await getStorage("auddToken")
auddToken.addEventListener("change", async () => {
    await setStorage("auddToken", auddToken.value)
})


// ACRCloud default credential checkbox
acrIsUseDefaultCredential.checked = await getStorage("acrIsUseDefaultCredential") || false
acrIsUseDefaultCredential.addEventListener("change", async () => {
    await setStorage("acrIsUseDefaultCredential", acrIsUseDefaultCredential.checked)
    updateAcrTextboxStates()
})

// Function to update textbox states based on checkbox
function updateAcrTextboxStates() {
    const isDisabled = acrIsUseDefaultCredential.checked
    acrHost.disabled = isDisabled
    acrKey.disabled = isDisabled
    acrSecret.disabled = isDisabled
}

acrHost.value = await getStorage("acrHost")
acrHost.addEventListener("change", async () => {
    await setStorage("acrHost", acrHost.value)
})
acrKey.value = await getStorage("acrKey")
acrKey.addEventListener("change", async () => {
    await setStorage("acrKey", acrKey.value)
})
acrSecret.value = await getStorage("acrSecret")
acrSecret.addEventListener("change", async () => {
    await setStorage("acrSecret", acrSecret.value)
})

// Initialize textbox states
updateAcrTextboxStates()