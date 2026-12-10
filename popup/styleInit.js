// Apply the chosen UI style (popup/styles.css) before the page paints.
// The choice lives in extension storage ("uiStyle"); a copy is cached in
// localStorage because only that can be read synchronously, avoiding a flash.
(() => {
    const STYLES = ["midnight", "stage", "daylight", "classic"]
    const DEFAULT_STYLE = "midnight"
    const root = document.documentElement

    const apply = style => {
        root.dataset.style = STYLES.includes(style) ? style : DEFAULT_STYLE
        try { localStorage.setItem("uiStyle", root.dataset.style) } catch {}
    }

    let cached = null
    try { cached = localStorage.getItem("uiStyle") } catch {}
    apply(cached)

    const storage = globalThis.chrome?.storage
    storage?.local.get("uiStyle").then(o => apply(o.uiStyle ?? DEFAULT_STYLE)).catch(() => {})
    storage?.onChanged?.addListener((changes, area) => {
        if (area === "local" && changes.uiStyle) apply(changes.uiStyle.newValue)
    })
})()
