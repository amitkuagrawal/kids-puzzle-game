"""Admin-only routes need the X-Admin-Key header matching ADMIN_API_KEY.

Run from backend/:  pip install pytest httpx mongomock-motor && pytest tests
"""
import os
import sys
from pathlib import Path

import pytest

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_admin")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402
from mongomock_motor import AsyncMongoMockClient  # noqa: E402

import server  # noqa: E402

KEY = "test-admin-key"
ADMIN_CALLS = [
    ("post", "/api/categories", {"name": "Space"}),
    ("delete", "/api/categories/000000000000000000000000", None),
    ("post", "/api/puzzles", {"name": "Moon", "image_base64": "x"}),
    ("post", "/api/puzzles/bulk", {"category": "Space", "images": []}),
    ("delete", "/api/puzzles/000000000000000000000000", None),
    ("get", "/api/analytics/metrics", None),
]


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setattr(server, "db", AsyncMongoMockClient()["test_admin"])
    monkeypatch.setenv("ADMIN_API_KEY", KEY)
    with TestClient(server.app) as c:
        yield c


def _call(client, method, path, body, headers=None):
    kwargs = {"headers": headers or {}}
    if body is not None:
        kwargs["json"] = body
    return getattr(client, method)(path, **kwargs)


@pytest.mark.parametrize("method,path,body", ADMIN_CALLS)
def test_admin_routes_reject_missing_key(client, method, path, body):
    assert _call(client, method, path, body).status_code == 401


@pytest.mark.parametrize("method,path,body", ADMIN_CALLS)
def test_admin_routes_reject_wrong_key(client, method, path, body):
    assert _call(client, method, path, body, {"X-Admin-Key": "nope"}).status_code == 401


def test_admin_routes_closed_when_key_unset(client, monkeypatch):
    monkeypatch.delenv("ADMIN_API_KEY")
    assert _call(client, "post", "/api/categories", {"name": "Space"}, {"X-Admin-Key": ""}).status_code == 503


def test_admin_can_create_and_delete(client):
    h = {"X-Admin-Key": KEY}
    assert client.post("/api/categories", json={"name": "Space"}, headers=h).status_code == 200
    created = client.post("/api/puzzles", json={"name": "Moon", "image_base64": "x", "category": "Space"}, headers=h)
    assert created.status_code == 200
    pid = created.json()["id"]
    assert client.delete(f"/api/puzzles/{pid}", headers=h).status_code == 200
    assert client.delete(f"/api/puzzles/{pid}", headers=h).status_code == 404


def test_child_routes_stay_public(client):
    assert client.get("/api/categories").status_code == 200
    assert client.get("/api/puzzles/preloaded").status_code == 200
    assert client.post("/api/analytics/event", json={"event_type": "x", "event_data": {}}).status_code == 200
    assert client.post("/api/groups", json={"name": "Fam"}).status_code in (200, 422)
