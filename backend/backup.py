"""Create or restore a consistent SQLite snapshot without overwriting any file."""
import argparse
from contextlib import closing
import os
from pathlib import Path
import sqlite3


def snapshot(source, destination):
    source = Path(source).resolve(strict=True)
    destination = Path(destination)
    with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as src:
        tables = {row[0] for row in src.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not {"income", "expenses", "gst_returns"}.issubset(tables):
            raise ValueError("Expected a GST Pro ledger")
        os.close(os.open(destination, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
        try:
            with closing(sqlite3.connect(destination)) as dst:
                src.backup(dst)
                if dst.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise ValueError("Snapshot integrity check failed")
        except BaseException:
            destination.unlink(missing_ok=True)
            raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    snapshot(args.source, args.destination)
    print("Snapshot verified")
