"""In-process tests for friend groups and the group leaderboard.

Run from backend/:  pip install pytest httpx mongomock-motor && pytest tests
No real MongoDB is needed: the db handle is swapped for mongomock.
"""
import os
import sys
from pathlib import Path

import pytest

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_groups")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402
from mongomock_motor import AsyncMongoMockClient  # noqa: E402

import server  # noqa: E402


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setattr(server, "db", AsyncMongoMockClient()["test_groups"])
    with TestClient(server.app) as c:
        yield c


def _player(uid, name, level=1, total=0, completions=None):
    return {
        "userId": uid,
        "displayName": name,
        "currentLevel": level,
        "totalPuzzlesCompleted": total,
        "levelCompletions": completions or {"1": 0},
        "currentStreak": 1,
        "achievements": [],
        "lastPlayedDate": "2026-12-19T10:00:00",
    }


def _create(client, name="Cousins"):
    r = client.post("/api/groups", json={"groupName": name, "parentEmail": "mum@example.com"})
    assert r.status_code == 200, r.text
    return r.json()


def test_create_and_get_group_hides_parent_email(client):
    g = _create(client)
    assert len(g["groupId"]) == 6 and g["memberCount"] == 0
    r = client.get(f"/api/groups/{g['groupId'].lower()}")
    assert r.status_code == 200
    assert r.json()["groupName"] == "Cousins"
    assert "parentEmail" not in r.json()


def test_unknown_or_malformed_code_is_404(client):
    assert client.get("/api/groups/ZZZZZZ").status_code == 404
    assert client.get("/api/groups/abc").status_code == 404
    assert client.post("/api/groups/ZZZZZZ/join", json=_player("u1", "Ava")).status_code == 404


def test_bad_email_rejected(client):
    r = client.post("/api/groups", json={"groupName": "X", "parentEmail": "nope"})
    assert r.status_code == 400


def test_two_devices_share_one_leaderboard(client):
    code = _create(client)["groupId"]
    assert client.post(f"/api/groups/{code}/join", json=_player("dev-a", "Ava")).json()["memberCount"] == 1
    assert client.post(f"/api/groups/{code}/join", json=_player("dev-b", "Leo")).json()["memberCount"] == 2

    # Leo progresses on his own phone
    r = client.put("/api/players/dev-b", json=_player("dev-b", "Leo", level=2, total=6, completions={"1": 5, "2": 1}))
    assert r.json()["synced"] is True

    board = client.get(f"/api/groups/{code}/leaderboard").json()
    assert [e["displayName"] for e in board] == ["Leo", "Ava"]
    assert board[0]["rank"] == 1 and board[0]["levelCompletionPercentage"] == 60


def test_leave_removes_from_board_and_stops_sync(client):
    code = _create(client)["groupId"]
    client.post(f"/api/groups/{code}/join", json=_player("dev-a", "Ava"))
    assert client.post("/api/players/dev-a/leave").status_code == 200
    assert client.get(f"/api/groups/{code}/leaderboard").json() == []
    assert client.get(f"/api/groups/{code}").json()["memberCount"] == 0
    assert client.put("/api/players/dev-a", json=_player("dev-a", "Ava")).json()["synced"] is False


def test_solo_player_sync_is_not_stored(client):
    r = client.put("/api/players/solo", json=_player("solo", "Mia"))
    assert r.json()["synced"] is False


def test_sync_userid_mismatch(client):
    assert client.put("/api/players/a", json=_player("b", "Mia")).status_code == 400
