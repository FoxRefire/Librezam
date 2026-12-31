#!/usr/bin/env python3
"""Backward-compatible entry point; use upload_listing.py for full options."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from upload_listing import main

if __name__ == "__main__":
    main()