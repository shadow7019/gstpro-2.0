"""
Configuration module - centralized configuration and paths
"""

from pathlib import Path
import sys

# Get the directory where the executable or script is located
if getattr(sys, 'frozen', False):
    # Running as compiled executable
    BASE_DIR = Path(sys.executable).parent
else:
    # Running as script
    BASE_DIR = Path(__file__).parent.parent

# Database path
DB_PATH = BASE_DIR / "gst_data.db"