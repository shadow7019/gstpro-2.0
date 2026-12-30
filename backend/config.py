"""
Configuration module - centralized configuration and paths
"""

from pathlib import Path
import sys
import os

# Get the directory where the executable or script is located
if getattr(sys, 'frozen', False):
    # Running as compiled executable
    BASE_DIR = Path(sys.executable).parent
else:
    # Running as script
    BASE_DIR = Path(__file__).parent.parent

# Database path
DB_PATH = Path(os.getenv("GST_DB_PATH") or BASE_DIR / "gst_data.db").expanduser().resolve()