import pytest
from fastapi.testclient import TestClient
from backend.server_standalone import app
from backend.access import provision


def test_workspace_boundaries(tmp_path, monkeypatch):
    registry = tmp_path / "accounts.json"
    monkeypatch.setenv("GST_ACCOUNTS", str(registry))
    password = "temporary-test-only"
    for name, space, role in [("alice", "a", "owner"), ("bob", "b", "owner"), ("reader", "a", "viewer")]:
        provision(registry, name, space, role, password)

    with TestClient(app) as client:
        def login(name):
            response = client.post("/api/session", json={"username": name, "password": password})
            return {"Authorization": "Bearer " + response.json()["token"]}

        assert client.get("/api/expenses").status_code == 401
        assert client.post("/api/session", json={"username": "alice", "password": "wrong"}).status_code == 401
        a, b, viewer = login("alice"), login("bob"), login("reader")
        data = {"base_amount": 150, "description": "Workspace A", "date": "2026-04-01"}
        row = client.post("/api/income", headers=a, json=data).json()
        assert client.get("/api/income", headers=b).json() == []
        assert client.delete("/api/income/" + row["id"], headers=b).status_code == 404
        assert client.post("/api/income", headers=viewer, json=data).status_code == 403
        assert client.get("/api/income", headers=viewer).json() == [row]
        log = client.get("/api/compliance/audit-logs?entity_id=local", headers=a).json()[0]
        assert log["user_id"] == "alice" and log["new_values"]["base_amount"] == 150
        assert "description" not in log["new_values"]
        assert client.delete("/api/session", headers=a).is_success
        assert client.get("/api/income", headers=a).status_code == 401
    with TestClient(app) as client:
        assert client.get("/api/income", headers=viewer).status_code == 401
        assert client.get("/api/income", headers=login("alice")).json() == [row]


def test_missing_registry_fails_closed(tmp_path, monkeypatch):
    monkeypatch.setenv("GST_ACCOUNTS", str(tmp_path / "missing.json"))
    with pytest.raises(FileNotFoundError):
        with TestClient(app):
            pass
