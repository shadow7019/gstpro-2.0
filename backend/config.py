"""One database per source checkout or installed desktop user."""
import os
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
if getattr(sys, "frozen", False):
    data_dir = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "GSTPro"
    data_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
else:
    data_dir = BASE_DIR

DB_PATH = Path(os.getenv("GST_DB_PATH") or data_dir / "gst_data.db").expanduser().resolve()
