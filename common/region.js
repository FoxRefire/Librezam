const ZONES = {
    "Europe/Berlin": "de", "Europe/Busingen": "de", "Europe/Vienna": "at", "Europe/Zurich": "ch",
    "Europe/London": "gb", "Europe/Dublin": "ie", "Europe/Paris": "fr", "Europe/Brussels": "be",
    "Europe/Amsterdam": "nl", "Europe/Madrid": "es", "Europe/Lisbon": "pt", "Europe/Rome": "it",
    "Europe/Warsaw": "pl", "Europe/Stockholm": "se", "Europe/Oslo": "no", "Europe/Copenhagen": "dk",
    "Europe/Helsinki": "fi", "Asia/Tokyo": "jp", "Asia/Seoul": "kr"
}

export function region() {
    const zone = ZONES[Intl.DateTimeFormat().resolvedOptions().timeZone]
    if (zone) return zone
    const tagged = navigator.languages.map(l => l.split("-")[1]).find(r => /^[A-Za-z]{2}$/.test(r || ""))
    return (tagged || "us").toLowerCase()
}
