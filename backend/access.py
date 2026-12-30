"""Local accounts, configured by the OS administrator while the server is stopped."""
import argparse
import asyncio
from collections import deque
from getpass import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import time

from fastapi import HTTPException
from pydantic import BaseModel, Field, SecretStr


class Login(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: SecretStr = Field(max_length=256)


def derive(password, salt):
    return hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**15,
                          r=8, p=3, maxmem=64 * 1024**2).hex()


def provision(path, username, workspace, role, password):
    if not 14 <= len(password) <= 256:
        raise ValueError("Use 14 to 256 characters")
    if not all(re.fullmatch("[a-z0-9][a-z0-9_-]{0,47}", s) for s in (username, workspace)):
        raise ValueError("Use lowercase account and workspace names")
    accounts = json.loads(path.read_text()) if path.exists() else {}
    salt = secrets.token_hex(16)
    accounts[username] = dict(workspace=workspace, role=role, salt=salt, digest=derive(password, salt))
    temp = path.with_suffix(".tmp-" + secrets.token_hex(8))
    with os.fdopen(os.open(temp, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as stream:
        json.dump(accounts, stream)
    os.replace(temp, path)


class Accounts:
    def __init__(self, default_db):
        self.sessions = {}
        self.attempts = deque()
        path = os.environ.get("GST_ACCOUNTS")
        self.enabled = path is not None
        self.users = {}
        if not self.enabled:
            self.databases = {"local": default_db}
            return
        registry = Path(path).resolve(strict=True)
        self.users = json.loads(registry.read_text())
        if not isinstance(self.users, dict) or not self.users:
            raise ValueError("Empty account registry")
        self.databases = {}
        for user in self.users.values():
            name = user["workspace"]
            if not re.fullmatch("[a-z0-9][a-z0-9_-]{0,47}", name) or user["role"] not in ("owner", "viewer"):
                raise ValueError("Invalid workspace or role")
            self.databases[name] = registry.parent / ("ledger-" + name + ".db")

    async def login(self, form):
        if not self.enabled:
            raise HTTPException(404)
        now = time.monotonic()
        while self.attempts and self.attempts[0] < now - 60:
            self.attempts.popleft()
        if len(self.attempts) >= 10:
            raise HTTPException(429, "Please wait before signing in again")
        self.attempts.append(now)
        record = self.users.get(form.username)
        salt = record["salt"] if record else "00" * 16
        candidate = await asyncio.to_thread(derive, form.password.get_secret_value(), salt)
        if not record or not secrets.compare_digest(record["digest"], candidate):
            raise HTTPException(401, "Invalid account or password")
        token = secrets.token_urlsafe(32)
        self.sessions = {k: v for k, v in self.sessions.items() if v[0] > now}
        self.sessions[token] = (now + 3600, form.username)
        return {"token": token}

    def identity(self, token):
        if not self.enabled:
            return {"workspace": "local", "role": "owner", "username": "local"}
        expiry, username = self.sessions.get(token, (0, None))
        if expiry <= time.monotonic():
            self.sessions.pop(token, None)
            return None
        account = self.users[username]
        return {"username": username, "workspace": account["workspace"], "role": account["role"]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("registry", type=Path)
    parser.add_argument("username")
    parser.add_argument("workspace")
    parser.add_argument("role", choices=("owner", "viewer"))
    args = parser.parse_args()
    password = getpass("New password: ")
    if password != getpass("Confirm password: "):
        parser.error("Passwords differ")
    provision(args.registry, args.username, args.workspace, args.role, password)
