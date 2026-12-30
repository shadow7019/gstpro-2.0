"""Bundle a prebuilt frontend and local API using the active interpreter."""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def build_executable():
    if not (ROOT / "frontend/dist/index.html").is_file():
        raise SystemExit("Run yarn --cwd frontend build first")
    subprocess.run([
        sys.executable, "-m", "PyInstaller", "--onefile", "--name", "GSTPro",
        "--paths", str(ROOT), "--distpath", "backend/dist",
        "--workpath", "backend/build/temp", "--specpath", "backend/build",
        "--collect-data", "tzdata", "--copy-metadata", "apscheduler",
        "--add-data", f"{ROOT / 'frontend/dist'}:frontend/dist",
        "backend/desktop.py",
    ], cwd=ROOT, check=True)


if __name__ == "__main__":
    build_executable()
