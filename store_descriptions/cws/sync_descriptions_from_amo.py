#!/usr/bin/env python3
"""Copy store_descriptions/amo/descriptions to cws/descriptions (Chrome-specific troubleshooting omitted)."""

from __future__ import annotations

import re
from pathlib import Path

STORE_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = STORE_ROOT.parent
AMO_DIR = STORE_ROOT / "amo" / "descriptions"
CWS_DIR = STORE_ROOT / "cws" / "descriptions"

# First line of bullets omitted on Chrome (tabCapture; not media-element / AMO permission issues).
SKIP_BULLET_PREFIXES = (
    "- Netflix",
    "- Librezam does not work on some sites",
    "- Librezam funktioniert auf einigen Websites",
    "- Librezam ne fonctionne pas sur certains sites",
    "- Netflix 등",
    "- Librezam не работает на некоторых сайтах",
    "- 在 Netflix 等部分网站上",
    "- 在 Netflix 等部分網站上",
    "- 全てのウェブサイトでメディア要素が検出されない",
    "- Media elements are not detected on any website",
    "- Auf keiner Website werden Medienelemente erkannt",
    "- Aucun élément média n'est détecté sur les sites",
    "- 모든 웹사이트에서 미디어 요소가 감지되지 않음",
    "- Медиаэлементы не обнаруживаются ни на одном сайте",
    "- 所有网站都无法检测到媒体元素",
    "- 所有網站都偵測不到媒體元素",
)

TROUBLESHOOTING_HEADER = re.compile(r"^===.+===$")


def should_skip_bullet(line: str) -> bool:
    return any(line.startswith(prefix) for prefix in SKIP_BULLET_PREFIXES)


def amo_to_cws(text: str) -> str:
    lines = text.splitlines(keepends=True)
    out: list[str] = []
    in_troubleshooting = False
    skip_bullet = False

    for line in lines:
        stripped = line.rstrip("\n")
        if TROUBLESHOOTING_HEADER.match(stripped):
            in_troubleshooting = True
            out.append(line)
            skip_bullet = False
            continue

        if not in_troubleshooting:
            out.append(line)
            continue

        if stripped.startswith("- "):
            skip_bullet = should_skip_bullet(stripped)
            if not skip_bullet:
                out.append(line)
            continue

        if skip_bullet:
            continue

        out.append(line)

    return "".join(out).rstrip() + "\n"


def main() -> None:
    CWS_DIR.mkdir(parents=True, exist_ok=True)
    for amo_path in sorted(AMO_DIR.glob("*.md")):
        cws_path = CWS_DIR / amo_path.name
        cws_path.write_text(amo_to_cws(amo_path.read_text(encoding="utf-8")), encoding="utf-8")
        print(f"Wrote {cws_path.relative_to(REPO_ROOT)}")


if __name__ == "__main__":
    main()