# Store listing copy (not shipped in the extension)

Localized text for [AMO](https://addons.mozilla.org/) and the [Chrome Web Store](https://chrome.google.com/webstore/devconsole).  
This directory is excluded from `build.py` ZIP / unpacked outputs.

## Layout

| Path | Use |
|------|-----|
| `amo/descriptions/{locale}.md` | AMO full description (Markdown) |
| `amo/summaries/{locale}.txt` | AMO short summary (plain text, max 250 chars) |
| `cws/descriptions/{locale}.md` | CWS long description (paste into dashboard) |
| `cws/summaries/{locale}.txt` | CWS short description (max 132 chars on Chrome) |
| `cws/screenshots/*.png` | CWS screenshots (1280x800, full bleed, square corners) |

Locales: `en-US`, `ja`, `de`, `fr`, `ko`, `ru`, `zh-CN`, `zh-TW`.

## AMO upload (API)

```bash
export AMO_JWT_ISSUER='user:…'
export AMO_JWT_SECRET='…'

python3 store_descriptions/amo/upload_listing.py
python3 store_descriptions/amo/upload_listing.py --summaries-only
python3 store_descriptions/amo/upload_listing.py --descriptions-only
python3 store_descriptions/amo/upload_listing.py --dry-run
```

JWT: Developer Hub → Tools → Manage API credentials.  
[AMO API authentication](https://mozilla.github.io/addons-server/topics/api/auth.html)

## Chrome listings

CWS has no public API for store listing text. After editing AMO long descriptions, regenerate Chrome copies:

```bash
python3 store_descriptions/cws/sync_descriptions_from_amo.py
```

`cws/descriptions/` drops two Firefox-only troubleshooting bullets (Netflix/DRM, media-element permissions).  
It also removes long brand/site lists from the feature bullets. Chrome Web Store policy allows listing at most five supported websites or brands in the description; the full lists stay on the CWS screenshots (`03-backends.png`, `04-providers.png`) and in the AMO descriptions.  
Summaries are usually copied from `amo/summaries/` into `cws/summaries/` when they change.

Chrome Web Store screenshots must be **1280x800** or **640x400**, with square corners and no padding. Upload the PNGs in `cws/screenshots/` from the dashboard (up to 5).