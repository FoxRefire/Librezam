#!/usr/bin/env python3
"""Upload AMO listing text (summary and/or full description) via addons.mozilla.org API v5."""

from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import json
import os
import random
import time
import urllib.error
import urllib.request
from pathlib import Path

AMO_DIR = Path(__file__).resolve().parent
DESCRIPTIONS_DIR = AMO_DIR / "descriptions"
SUMMARIES_DIR = AMO_DIR / "summaries"
AMO_ADDON_URL = "https://addons.mozilla.org/api/v5/addons/addon/librezam/"
SUMMARY_MAX_LENGTH = 250


def make_jwt(issuer: str, secret: str) -> str:
    iat = int(time.time())
    header = base64.urlsafe_b64encode(
        json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode()
    ).rstrip(b"=").decode()
    payload = base64.urlsafe_b64encode(
        json.dumps(
            {
                "iss": issuer,
                "jti": str(random.random()),
                "iat": iat,
                "exp": iat + 60,
            },
            separators=(",", ":"),
        ).encode()
    ).rstrip(b"=").decode()
    sig = base64.urlsafe_b64encode(
        hmac.new(secret.encode(), f"{header}.{payload}".encode(), hashlib.sha256).digest()
    ).rstrip(b"=").decode()
    return f"{header}.{payload}.{sig}"


def load_locale_texts(directory: Path, pattern: str, label: str) -> dict[str, str]:
    texts: dict[str, str] = {}
    for path in sorted(directory.glob(pattern)):
        locale = path.stem
        text = path.read_text(encoding="utf-8").strip()
        if not text:
            raise SystemExit(f"{label} file is empty: {path}")
        texts[locale] = text
    return texts


def load_descriptions() -> dict[str, str]:
    if not DESCRIPTIONS_DIR.is_dir():
        return {}
    descriptions = load_locale_texts(DESCRIPTIONS_DIR, "*.md", "Description")
    return {loc: body + "\n" for loc, body in descriptions.items()}


def load_summaries() -> dict[str, str]:
    if not SUMMARIES_DIR.is_dir():
        return {}
    summaries = load_locale_texts(SUMMARIES_DIR, "*.txt", "Summary")
    for locale, text in summaries.items():
        if len(text) > SUMMARY_MAX_LENGTH:
            raise SystemExit(
                f"Summary for {locale} is {len(text)} chars (max {SUMMARY_MAX_LENGTH}): "
                f"{SUMMARIES_DIR / f'{locale}.txt'}"
            )
    return summaries


def patch_listing(
    issuer: str,
    secret: str,
    payload: dict[str, dict[str, str]],
    dry_run: bool,
) -> dict:
    if dry_run:
        return payload
    token = make_jwt(issuer, secret)
    body = json.dumps(payload).encode()
    req = urllib.request.Request(
        AMO_ADDON_URL,
        data=body,
        headers={
            "Authorization": f"JWT {token}",
            "Content-Type": "application/json",
        },
        method="PATCH",
    )
    try:
        with urllib.request.urlopen(req) as response:
            return json.loads(response.read().decode())
    except urllib.error.HTTPError as error:
        raise SystemExit(f"AMO API error {error.code}: {error.read().decode()}") from error


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Validate files only")
    parser.add_argument(
        "--descriptions-only",
        action="store_true",
        help="Upload only store_descriptions/amo/descriptions/*.md",
    )
    parser.add_argument(
        "--summaries-only",
        action="store_true",
        help="Upload only store_descriptions/amo/summaries/*.txt",
    )
    args = parser.parse_args()

    if args.descriptions_only and args.summaries_only:
        raise SystemExit("Use at most one of --descriptions-only and --summaries-only")

    upload_descriptions = not args.summaries_only
    upload_summaries = not args.descriptions_only

    descriptions = load_descriptions() if upload_descriptions else {}
    summaries = load_summaries() if upload_summaries else {}

    if not descriptions and not summaries:
        raise SystemExit("Nothing to upload (check store_descriptions/amo/descriptions and summaries)")

    payload: dict[str, dict[str, str]] = {}
    if descriptions:
        payload["description"] = descriptions
        print("Descriptions:", ", ".join(sorted(descriptions)))
    if summaries:
        payload["summary"] = summaries
        print("Summaries:", ", ".join(sorted(summaries)))
        for locale in sorted(summaries):
            print(f"  {locale}: {len(summaries[locale])} chars")

    issuer = os.environ.get("AMO_JWT_ISSUER")
    secret = os.environ.get("AMO_JWT_SECRET")
    if not args.dry_run and (not issuer or not secret):
        raise SystemExit("Set AMO_JWT_ISSUER and AMO_JWT_SECRET (or use --dry-run)")

    result = patch_listing(issuer or "", secret or "", payload, args.dry_run)
    if args.dry_run:
        print("Dry run OK.")
        return

    if descriptions:
        lengths = {loc: len(result.get("description", {}).get(loc, "")) for loc in descriptions}
        print("Updated description lengths:", lengths)
    if summaries:
        lengths = {loc: len(result.get("summary", {}).get(loc, "")) for loc in summaries}
        print("Updated summary lengths:", lengths)


if __name__ == "__main__":
    main()