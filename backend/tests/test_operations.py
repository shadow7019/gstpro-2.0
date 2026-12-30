"""End-to-end persistence and encrypted mail transport tests with synthetic data."""
from contextlib import closing
import shutil
import socketserver
import sqlite3
import ssl
import subprocess
from threading import Thread

from fastapi.testclient import TestClient
import pytest

from backend import server_standalone as api
from backend.access import provision
from backend.backup import snapshot


def test_backup_restore(tmp_path, monkeypatch):
    source = tmp_path / "live.db"
    copy = tmp_path / "snapshot.db"
    target = tmp_path / "restored.db"
    monkeypatch.delenv("GST_ACCOUNTS", raising=False)
    monkeypatch.setattr(api, "DB_PATH", source)
    with TestClient(api.app) as client:
        data = dict(date="2025-05-01", description="Before backup", base_amount=100)
        original = client.post("/api/income", json=data).json()
        snapshot(source, copy)
        with pytest.raises(FileExistsError):
            snapshot(source, copy)
        client.delete("/api/income/" + original["id"]).raise_for_status()
        assert client.get("/api/income").json() == []
    snapshot(copy, target)
    monkeypatch.setattr(api, "DB_PATH", target)
    with TestClient(api.app) as client:
        assert client.get("/api/income").json() == [original]
    with closing(sqlite3.connect(target)) as db:
        assert db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"


def test_mail_delivery(tmp_path, monkeypatch):
    openssl = shutil.which("openssl")
    if not openssl:
        pytest.skip("OpenSSL CLI required for temporary local test certificate")
    key, cert = tmp_path / "test.key", tmp_path / "test.pem"
    subprocess.run([openssl, "req", "-x509", "-nodes", "-newkey", "rsa:2048",
                    "-keyout", str(key), "-out", str(cert), "-days", "1",
                    "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1"],
                   check=True, capture_output=True)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(cert, key)
    messages = []

    class Relay(socketserver.StreamRequestHandler):
        def handle(self):
            self.wfile.write(b"220 localhost ready\r\n")
            while line := self.rfile.readline():
                command = line.split()[0].upper()
                if command == b"EHLO":
                    self.wfile.write(b"250-localhost\r\n250 AUTH PLAIN\r\n")
                elif command == b"AUTH":
                    self.wfile.write(b"235 authenticated\r\n")
                elif command == b"DATA":
                    self.wfile.write(b"354 send message\r\n")
                    lines = []
                    while (part := self.rfile.readline()) not in (b".\r\n", b""):
                        lines.append(part)
                    messages.append(b"".join(lines))
                    self.wfile.write(b"250 accepted\r\n")
                elif command == b"QUIT":
                    self.wfile.write(b"221 bye\r\n")
                    return
                else:
                    self.wfile.write(b"250 OK\r\n")

    registry = tmp_path / "accounts.json"
    provision(registry, "owner", "sample", "owner", "local-test-only")
    monkeypatch.setenv("GST_ACCOUNTS", str(registry))
    with socketserver.TCPServer(("127.0.0.1", 0), Relay) as server:
        server.socket = tls.wrap_socket(server.socket, server_side=True)
        Thread(target=server.serve_forever, daemon=True).start()
        for key, value in {"HOST": "127.0.0.1", "PORT": str(server.server_address[1]),
                           "USER": "sample", "PASSWORD": "local-transport-test",
                           "FROM": "sender@example.invalid", "CA_FILE": str(cert)}.items():
            monkeypatch.setenv("GST_SMTP_" + key, value)
        try:
            with TestClient(api.app) as client:
                login = client.post("/api/session", json={"username":"owner","password":"local-test-only"})
                client.headers["Authorization"] = "Bearer " + login.json()["token"]
                row = dict(ca_name="A", ca_user_id="A", ca_email="a@example.invalid", entity_id="test")
                url = "/api/compliance/ca/"
                item = client.post(url + "invite", json=row).json()
                assert not messages
                send = url + "access/" + item["id"] + "/notify"
                client.post(send).raise_for_status()
                assert client.post(send).status_code == 409
                assert client.get(url + "access").json()[0]["delivery"] == "accepted"
                assert len(messages) == 1 and b"To: a@example.invalid" in messages[0]
                assert b"local-transport-test" not in messages[0]
        finally:
            server.shutdown()
