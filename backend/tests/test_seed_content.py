"""Startup seeding: a fresh database gets the bundled packs once, and existing packs are left alone."""
import asyncio
import json
import sys
from pathlib import Path

from mongomock_motor import AsyncMongoMockClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import load_content  # noqa: E402


def _pack_names():
    return sorted(json.loads(f.read_text())["pack"]["name"] for f in load_content.CONTENT.glob("*.json"))


def test_load_missing_seeds_empty_db_then_skips():
    db = AsyncMongoMockClient()["seed_test"]

    async def run():
        first = await load_content.load_missing(db)
        second = await load_content.load_missing(db)
        cats = await db.categories.count_documents({})
        puzzles = await db.puzzles.count_documents({})
        return first, second, cats, puzzles

    first, second, cats, puzzles = asyncio.run(run())
    assert sorted(first) == _pack_names()
    assert second == []
    assert cats == len(_pack_names())
    assert puzzles > 0
