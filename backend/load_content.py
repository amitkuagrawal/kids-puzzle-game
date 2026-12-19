"""One-shot loader: upserts packs (categories) and items (puzzles) from content/*.json.
Usage: cd backend && python load_content.py
Idempotent: re-running updates existing packs and re-upserts items by (name, category).
"""
import asyncio, json, os
from pathlib import Path
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv
from datetime import datetime

ROOT = Path(__file__).parent
CONTENT = ROOT / "content"

async def load_file(db, path: Path):
    data = json.loads(path.read_text())
    pack = data["pack"]
    await db.categories.update_one(
        {"name": pack["name"]},
        {"$set": {**pack, "created_at": datetime.utcnow()}},
        upsert=True,
    )
    for item in data["items"]:
        await db.puzzles.update_one(
            {"name": item["name"], "category": pack["name"]},
            {"$set": {
                "name": item["name"],
                "image_base64": item["image_base64"],
                "category": pack["name"],
                "learn": item.get("learn"),
                "is_preloaded": True,
                "created_at": datetime.utcnow(),
            }},
            upsert=True,
        )
    print(f"Loaded {pack['name']}: {len(data['items'])} items")

async def load_all(db):
    for f in sorted(CONTENT.glob("*.json")):
        await load_file(db, f)


async def load_missing(db):
    """Load only the packs whose category is not in the database yet.
    The server runs this at startup, so a fresh database gets the puzzles
    without anyone running this script by hand."""
    loaded = []
    for f in sorted(CONTENT.glob("*.json")):
        name = json.loads(f.read_text())["pack"]["name"]
        if not await db.categories.find_one({"name": name}):
            await load_file(db, f)
            loaded.append(name)
    return loaded


async def main():
    load_dotenv(ROOT / ".env")
    db = AsyncIOMotorClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
    await load_all(db)

if __name__ == "__main__":
    asyncio.run(main())
