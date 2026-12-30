"""Authenticated SQLite snapshots and explicit per-series retention."""
import argparse
from contextlib import closing
from datetime import datetime, timezone
from getpass import getpass
import hashlib
import os
from pathlib import Path
import re
import sqlite3

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.exceptions import InvalidTag


def cipher(password, salt):
    if len(password) < 14:
        raise ValueError("Use at least 14 password characters")
    return AESGCM(hashlib.scrypt(password.encode(), salt=salt, n=2**16, r=8,
                                  p=2, dklen=32, maxmem=128 * 1024**2))


def check(db):
    names = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    if not {"income", "expenses", "gst_returns"} <= names:
        raise ValueError("Expected a GST Pro ledger")
    if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
        raise ValueError("Ledger integrity check failed")


def save(path, data):
    with os.fdopen(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_BINARY
                           if os.name == "nt" else os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "wb") as out:
        try:
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
        except BaseException:
            out.close()
            path.unlink(missing_ok=True)
            raise


def create(source, folder, series, password):
    if not re.fullmatch("[a-z0-9_-]{1,48}", series):
        raise ValueError("Invalid series")
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%f")
    path = folder / f"{series}.{stamp}.gstenc"
    with closing(sqlite3.connect(source.resolve(strict=True).as_uri() + "?mode=ro", uri=True)) as src:
        with closing(sqlite3.connect(":memory:")) as db:
            src.backup(db)
            check(db)
            data = db.serialize()
    salt, nonce = os.urandom(16), os.urandom(12)
    encrypted = cipher(password, salt).encrypt(nonce, data, path.name.encode())
    save(path, b"GST1" + salt + nonce + encrypted)
    return path


def unlock(path, password):
    data = path.read_bytes()
    if data[:4] != b"GST1" or len(data) < 48:
        raise ValueError("Invalid backup")
    plain = cipher(password, data[4:20]).decrypt(data[20:32], data[32:], path.name.encode())
    with closing(sqlite3.connect(":memory:")) as db:
        db.deserialize(plain)
        check(db)
    return plain


def prune(folder, series, keep, password, apply=False):
    if keep < 1:
        raise ValueError("Keep at least one backup")
    pattern = re.compile(re.escape(series) + r"\.[0-9]{8}T[0-9]{12}\.gstenc")
    paths = sorted((p for p in folder.iterdir() if pattern.fullmatch(p.name)
                    and not p.is_symlink() and p.is_file()), reverse=True)
    expired = paths[keep:]
    if apply and expired:
        for path in paths:
            unlock(path, password)
        for path in expired:
            path.unlink()
    return expired


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(required=True, dest="command")
    backup = commands.add_parser("create")
    backup.add_argument("source", type=Path)
    restore = commands.add_parser("restore")
    restore.add_argument("archive", type=Path)
    restore.add_argument("destination", type=Path)
    retention = commands.add_parser("prune")
    retention.add_argument("--keep", type=int, required=True)
    retention.add_argument("--apply", action="store_true")
    for cmd in (backup, retention):
        cmd.add_argument("folder", type=Path)
        cmd.add_argument("series")
    args = parser.parse_args()
    try:
        if args.command == "prune":
            password = getpass() if args.apply else None
            for path in prune(args.folder, args.series, args.keep, password, args.apply):
                print("Removed" if args.apply else "Would remove", path)
        elif args.command == "create":
            password = getpass()
            if password != getpass("Confirm password: "):
                parser.error("Passwords differ")
            print(create(args.source, args.folder, args.series, password))
        else:
            save(args.destination, unlock(args.archive, getpass()))
            print("Restored and verified")
    except InvalidTag:
        parser.error("Incorrect password, changed filename or damaged backup")
    except (OSError, ValueError, sqlite3.Error) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
