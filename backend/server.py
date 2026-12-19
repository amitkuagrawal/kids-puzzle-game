from fastapi import FastAPI, APIRouter, Depends, Header, HTTPException
from fastapi.responses import HTMLResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import secrets
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional, Dict
from datetime import datetime, timedelta
from bson import ObjectId


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI()

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


# Admin auth: content uploads, deletes and analytics need the X-Admin-Key header.
# Set ADMIN_API_KEY on the server. If it is unset, admin routes are closed (503).
async def require_admin(x_admin_key: Optional[str] = Header(default=None)):
    expected = os.environ.get("ADMIN_API_KEY", "")
    if not expected:
        raise HTTPException(status_code=503, detail="Admin access is not configured on this server")
    if not x_admin_key or not secrets.compare_digest(x_admin_key, expected):
        raise HTTPException(status_code=401, detail="Admin key missing or wrong")


admin_only = [Depends(require_admin)]


# Define Models
class PuzzleImage(BaseModel):
    id: Optional[str] = None
    name: str
    image_base64: str
    created_at: datetime = Field(default_factory=datetime.utcnow)

class StructuredFact(BaseModel):
    label: str          # e.g. "Capital"
    value: str          # e.g. "Brasília"

class LearnPayload(BaseModel):
    structured: List[StructuredFact] = []
    shortText: str = ""        # ~2 kid-friendly sentences
    detailText: str = ""       # ~1 paragraph "read more"
    emoji: Optional[str] = None

class PuzzleImageCreate(BaseModel):
    name: str
    image_base64: str
    category: Optional[str] = None
    learn: Optional[LearnPayload] = None

class PuzzleImageResponse(BaseModel):
    id: str
    name: str
    image_base64: str
    created_at: datetime
    category: Optional[str] = None
    is_preloaded: bool = False

class ItemLearnResponse(BaseModel):
    id: str
    name: str
    image_base64: str
    category: Optional[str] = None
    learn: Optional[LearnPayload] = None

class PackResponse(BaseModel):
    name: str
    icon: str = "📁"
    color: str = "#667eea"
    ageBand: str = "all-ages"          # "3-5" | "5-8" | "8-12" | "all-ages"
    isFree: bool = False
    freeSampleCount: int = 0
    productId: Optional[str] = None
    order: int = 0
    item_count: int = 0

# Category Models
class CategoryCreate(BaseModel):
    name: str
    icon: Optional[str] = "📁"
    color: Optional[str] = "#667eea"
    ageBand: str = "all-ages"
    isFree: bool = False
    freeSampleCount: int = 0
    productId: Optional[str] = None
    order: int = 0

class CategoryResponse(BaseModel):
    id: str
    name: str
    icon: str
    color: str
    image_count: int = 0
    created_at: datetime

class BulkUploadItem(BaseModel):
    name: str
    image_base64: str

class BulkUploadRequest(BaseModel):
    category: str
    images: List[BulkUploadItem]

class Score(BaseModel):
    id: Optional[str] = None
    puzzle_id: str
    difficulty: str
    time_seconds: int
    moves: int
    score: int
    created_at: datetime = Field(default_factory=datetime.utcnow)

class ScoreCreate(BaseModel):
    puzzle_id: str
    difficulty: str
    time_seconds: int
    moves: int
    score: int

class ScoreResponse(BaseModel):
    id: str
    puzzle_id: str
    difficulty: str
    time_seconds: int
    moves: int
    score: int
    created_at: datetime

class AnalyticsEvent(BaseModel):
    id: Optional[str] = None
    event_type: str
    event_data: dict
    session_id: Optional[str] = None
    user_id: Optional[str] = None
    device_type: Optional[str] = None
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class AnalyticsEventCreate(BaseModel):
    event_type: str
    event_data: dict
    session_id: Optional[str] = None
    user_id: Optional[str] = None
    device_type: Optional[str] = None

# Category Routes
@api_router.post("/categories", response_model=CategoryResponse, dependencies=admin_only)
async def create_category(category: CategoryCreate):
    """Create a new category"""
    try:
        # Check if category already exists
        existing = await db.categories.find_one({'name': category.name})
        if existing:
            raise HTTPException(status_code=400, detail="Category already exists")
        
        category_dict = category.dict()
        category_dict['created_at'] = datetime.utcnow()
        
        result = await db.categories.insert_one(category_dict)
        
        return CategoryResponse(
            id=str(result.inserted_id),
            name=category_dict['name'],
            icon=category_dict.get('icon', '📁'),
            color=category_dict.get('color', '#667eea'),
            image_count=0,
            created_at=category_dict['created_at']
        )
    except HTTPException:
        raise
    except Exception as e:
        logging.error(f"Error creating category: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/categories", response_model=List[CategoryResponse])
async def get_all_categories():
    """Get all categories with image counts"""
    try:
        categories = await db.categories.find().sort('created_at', -1).to_list(100)
        result = []
        
        for cat in categories:
            # Count images in this category
            image_count = await db.puzzles.count_documents({'category': cat['name']})
            result.append(CategoryResponse(
                id=str(cat['_id']),
                name=cat['name'],
                icon=cat.get('icon', '📁'),
                color=cat.get('color', '#667eea'),
                image_count=image_count,
                created_at=cat['created_at']
            ))
        
        return result
    except Exception as e:
        logging.error(f"Error fetching categories: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.delete("/categories/{category_id}", dependencies=admin_only)
async def delete_category(category_id: str):
    """Delete a category (images in category remain but become uncategorized)"""
    try:
        category = await db.categories.find_one({'_id': ObjectId(category_id)})
        if not category:
            raise HTTPException(status_code=404, detail="Category not found")
        
        # Update images in this category to be uncategorized
        await db.puzzles.update_many(
            {'category': category['name']},
            {'$set': {'category': None}}
        )
        
        result = await db.categories.delete_one({'_id': ObjectId(category_id)})
        return {"message": "Category deleted successfully"}
    except HTTPException:
        raise
    except Exception as e:
        logging.error(f"Error deleting category: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# Puzzle Image Routes
@api_router.post("/puzzles", response_model=PuzzleImageResponse, dependencies=admin_only)
async def create_puzzle(puzzle: PuzzleImageCreate):
    """Admin endpoint to upload a new puzzle image"""
    try:
        puzzle_dict = puzzle.dict()
        puzzle_dict['created_at'] = datetime.utcnow()
        puzzle_dict['is_preloaded'] = True  # Images uploaded via admin are preloaded
        
        result = await db.puzzles.insert_one(puzzle_dict)
        puzzle_dict['id'] = str(result.inserted_id)
        puzzle_dict['_id'] = result.inserted_id
        
        return PuzzleImageResponse(
            id=str(result.inserted_id),
            name=puzzle_dict['name'],
            image_base64=puzzle_dict['image_base64'],
            created_at=puzzle_dict['created_at'],
            category=puzzle_dict.get('category'),
            is_preloaded=True
        )
    except Exception as e:
        logging.error(f"Error creating puzzle: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/puzzles/bulk", dependencies=admin_only)
async def bulk_upload_puzzles(request: BulkUploadRequest):
    """Bulk upload multiple puzzle images to a category"""
    try:
        uploaded = []
        for img in request.images:
            puzzle_dict = {
                'name': img.name,
                'image_base64': img.image_base64,
                'category': request.category,
                'is_preloaded': True,
                'created_at': datetime.utcnow()
            }
            result = await db.puzzles.insert_one(puzzle_dict)
            uploaded.append({
                'id': str(result.inserted_id),
                'name': img.name
            })
        
        return {
            "message": f"Successfully uploaded {len(uploaded)} images",
            "uploaded": uploaded
        }
    except Exception as e:
        logging.error(f"Error bulk uploading puzzles: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/puzzles", response_model=List[PuzzleImageResponse])
async def get_all_puzzles():
    """Get all available puzzle images"""
    try:
        puzzles = await db.puzzles.find().sort('created_at', -1).to_list(100)
        return [
            PuzzleImageResponse(
                id=str(puzzle['_id']),
                name=puzzle['name'],
                image_base64=puzzle['image_base64'],
                created_at=puzzle['created_at'],
                category=puzzle.get('category'),
                is_preloaded=puzzle.get('is_preloaded', False)
            )
            for puzzle in puzzles
        ]
    except Exception as e:
        logging.error(f"Error fetching puzzles: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/puzzles/preloaded")
async def get_preloaded_puzzles():
    """Get all preloaded puzzle images organized by category"""
    try:
        # Get all preloaded puzzles
        puzzles = await db.puzzles.find({'is_preloaded': True}).sort('created_at', -1).to_list(500)
        
        # Organize by category
        categorized: Dict[str, List] = {}
        uncategorized = []
        
        for puzzle in puzzles:
            category = puzzle.get('category')
            puzzle_data = {
                'id': str(puzzle['_id']),
                'name': puzzle['name'],
                'image_base64': puzzle['image_base64'],
                'created_at': puzzle['created_at'].isoformat(),
            }
            
            if category:
                if category not in categorized:
                    categorized[category] = []
                categorized[category].append(puzzle_data)
            else:
                uncategorized.append(puzzle_data)
        
        # Get category metadata
        categories = await db.categories.find().to_list(100)
        category_meta = {cat['name']: {'icon': cat.get('icon', '📁'), 'color': cat.get('color', '#667eea')} for cat in categories}
        
        result = []
        for cat_name, puzzles_list in categorized.items():
            meta = category_meta.get(cat_name, {'icon': '📁', 'color': '#667eea'})
            result.append({
                'category': cat_name,
                'icon': meta['icon'],
                'color': meta['color'],
                'puzzles': puzzles_list
            })
        
        if uncategorized:
            result.append({
                'category': 'Uncategorized',
                'icon': '📁',
                'color': '#999999',
                'puzzles': uncategorized
            })
        
        return result
    except Exception as e:
        logging.error(f"Error fetching preloaded puzzles: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/packs", response_model=List[PackResponse])
async def get_packs():
    """List packs (categories) with learning/pricing metadata and item counts."""
    try:
        categories = await db.categories.find().sort('order', 1).to_list(100)
        result = []
        for cat in categories:
            count = await db.puzzles.count_documents({'category': cat['name']})
            result.append(PackResponse(
                name=cat['name'],
                icon=cat.get('icon', '📁'),
                color=cat.get('color', '#667eea'),
                ageBand=cat.get('ageBand', 'all-ages'),
                isFree=cat.get('isFree', False),
                freeSampleCount=cat.get('freeSampleCount', 0),
                productId=cat.get('productId'),
                order=cat.get('order', 0),
                item_count=count,
            ))
        return result
    except Exception as e:
        logging.error(f"Error fetching packs: {e}")
        raise HTTPException(status_code=500, detail=str(e))

def _item_learn_response(doc) -> ItemLearnResponse:
    learn = doc.get('learn')
    return ItemLearnResponse(
        id=str(doc['_id']),
        name=doc['name'],
        image_base64=doc['image_base64'],
        category=doc.get('category'),
        learn=LearnPayload(**learn) if learn else None,
    )

@api_router.get("/packs/{pack_name}/items", response_model=List[ItemLearnResponse])
async def get_pack_items(pack_name: str):
    """Items in a pack, including the learn payload. (Phase 2 adds entitlement gating.)"""
    try:
        docs = await db.puzzles.find({'category': pack_name}).sort('created_at', 1).to_list(500)
        return [_item_learn_response(d) for d in docs]
    except Exception as e:
        logging.error(f"Error fetching pack items: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/items/{item_id}", response_model=ItemLearnResponse)
async def get_item(item_id: str):
    """Single item with its learn payload, by Mongo id."""
    try:
        doc = await db.puzzles.find_one({'_id': ObjectId(item_id)})
        if not doc:
            raise HTTPException(status_code=404, detail="Item not found")
        return _item_learn_response(doc)
    except HTTPException:
        raise
    except Exception as e:
        logging.error(f"Error fetching item: {e}")
        raise HTTPException(status_code=400, detail=str(e))

@api_router.get("/puzzles/category/{category_name}")
async def get_puzzles_by_category(category_name: str):
    """Get all puzzles in a specific category"""
    try:
        puzzles = await db.puzzles.find({'category': category_name}).sort('created_at', -1).to_list(100)
        return [
            PuzzleImageResponse(
                id=str(puzzle['_id']),
                name=puzzle['name'],
                image_base64=puzzle['image_base64'],
                created_at=puzzle['created_at'],
                category=puzzle.get('category'),
                is_preloaded=puzzle.get('is_preloaded', False)
            )
            for puzzle in puzzles
        ]
    except Exception as e:
        logging.error(f"Error fetching puzzles by category: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.delete("/puzzles/{puzzle_id}", dependencies=admin_only)
async def delete_puzzle(puzzle_id: str):
    """Admin endpoint to delete a puzzle image"""
    try:
        result = await db.puzzles.delete_one({'_id': ObjectId(puzzle_id)})
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Puzzle not found")
        return {"message": "Puzzle deleted successfully"}
    except HTTPException:
        raise
    except Exception as e:
        logging.error(f"Error deleting puzzle: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# Score Routes
@api_router.post("/scores", response_model=ScoreResponse)
async def create_score(score: ScoreCreate):
    """Save a puzzle completion score"""
    try:
        score_dict = score.dict()
        score_dict['created_at'] = datetime.utcnow()
        
        result = await db.scores.insert_one(score_dict)
        score_dict['id'] = str(result.inserted_id)
        
        return ScoreResponse(
            id=str(result.inserted_id),
            puzzle_id=score_dict['puzzle_id'],
            difficulty=score_dict['difficulty'],
            time_seconds=score_dict['time_seconds'],
            moves=score_dict['moves'],
            score=score_dict['score'],
            created_at=score_dict['created_at']
        )
    except Exception as e:
        logging.error(f"Error creating score: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/scores/{puzzle_id}/{difficulty}", response_model=List[ScoreResponse])
async def get_scores(puzzle_id: str, difficulty: str):
    """Get last 10 scores for a specific puzzle and difficulty"""
    try:
        scores = await db.scores.find({
            'puzzle_id': puzzle_id,
            'difficulty': difficulty
        }).sort('score', -1).limit(10).to_list(10)
        
        return [
            ScoreResponse(
                id=str(score['_id']),
                puzzle_id=score['puzzle_id'],
                difficulty=score['difficulty'],
                time_seconds=score['time_seconds'],
                moves=score['moves'],
                score=score['score'],
                created_at=score['created_at']
            )
            for score in scores
        ]
    except Exception as e:
        logging.error(f"Error fetching scores: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/scores/solved")
async def get_solved_puzzles():
    """Get list of all solved puzzle IDs (puzzles that have at least one score)"""
    try:
        # Get distinct puzzle IDs from scores collection
        solved_puzzles = await db.scores.distinct("puzzle_id")
        return {"solved_puzzles": solved_puzzles}
    except Exception as e:
        logging.error(f"Error fetching solved puzzles: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# Analytics Routes
@api_router.post("/analytics/event")
async def log_analytics_event(event: AnalyticsEventCreate):
    """Log an analytics event"""
    try:
        event_dict = event.dict()
        event_dict['timestamp'] = datetime.utcnow()
        
        await db.analytics.insert_one(event_dict)
        return {"message": "Event logged successfully"}
    except Exception as e:
        logging.error(f"Error logging analytics event: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/analytics/metrics", dependencies=admin_only)
async def get_analytics_metrics(days: int = 7):
    """Get analytics metrics for the specified number of days"""
    try:
        cutoff_date = datetime.utcnow() - timedelta(days=days)
        
        # Get all events in time range
        events = await db.analytics.find({
            'timestamp': {'$gte': cutoff_date}
        }).to_list(10000)
        
        # Calculate metrics
        metrics = {
            'total_sessions': len(set(e.get('session_id') for e in events if e.get('session_id'))),
            'total_events': len(events),
            'puzzles_completed': len([e for e in events if e['event_type'] == 'puzzle_completed']),
            'puzzles_abandoned': len([e for e in events if e['event_type'] == 'puzzle_abandoned']),
            'uploads': len([e for e in events if e['event_type'] == 'puzzle_uploaded']),
            'hint_usage': len([e for e in events if e['event_type'] == 'hint_used']),
            'event_breakdown': {},
            'difficulty_breakdown': {},
            'avg_completion_time': {},
            'return_visits': 0,
        }
        
        # Event type breakdown
        for event in events:
            event_type = event['event_type']
            metrics['event_breakdown'][event_type] = metrics['event_breakdown'].get(event_type, 0) + 1
        
        # Difficulty breakdown
        for event in events:
            if event['event_type'] in ['puzzle_started', 'puzzle_completed']:
                difficulty = event.get('event_data', {}).get('difficulty', 'unknown')
                metrics['difficulty_breakdown'][difficulty] = metrics['difficulty_breakdown'].get(difficulty, 0) + 1
        
        # Average completion time by difficulty
        completion_times = {}
        for event in events:
            if event['event_type'] == 'puzzle_completed':
                difficulty = event.get('event_data', {}).get('difficulty', 'unknown')
                time = event.get('event_data', {}).get('time_seconds', 0)
                if difficulty not in completion_times:
                    completion_times[difficulty] = []
                completion_times[difficulty].append(time)
        
        for diff, times in completion_times.items():
            metrics['avg_completion_time'][diff] = sum(times) / len(times) if times else 0
        
        return metrics
    except Exception as e:
        logging.error(f"Error fetching analytics: {e}")
        raise HTTPException(status_code=500, detail=str(e))

# ==================== FRIEND GROUPS & LEADERBOARD ====================
# Groups and player stats are stored on the server so a group code made on a
# parent's phone works on every child's device. Only a first name and game
# stats are kept for each player; the parent email is never sent back out.

GROUP_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O, 1/I lookalikes
GROUP_CODE_LEN = 6


def _new_group_code() -> str:
    return "".join(secrets.choice(GROUP_CODE_CHARS) for _ in range(GROUP_CODE_LEN))


def _normalize_code(code: str) -> str:
    code = (code or "").strip().upper()
    if len(code) != GROUP_CODE_LEN or any(c not in GROUP_CODE_CHARS for c in code):
        raise HTTPException(status_code=404, detail="Group not found")
    return code


class GroupCreate(BaseModel):
    groupName: str = Field(..., min_length=1, max_length=40)
    parentEmail: str = Field(..., min_length=3, max_length=120)


class GroupResponse(BaseModel):
    groupId: str
    groupName: str
    createdAt: str
    memberCount: int
    isActive: bool


class PlayerStats(BaseModel):
    userId: str = Field(..., min_length=1, max_length=80)
    displayName: str = Field(..., min_length=1, max_length=20)
    currentLevel: int = Field(1, ge=1, le=6)
    totalPuzzlesCompleted: int = Field(0, ge=0)
    levelCompletions: Dict[str, int] = Field(default_factory=dict)
    currentStreak: int = Field(0, ge=0)
    achievements: List[str] = Field(default_factory=list)
    lastPlayedDate: Optional[str] = None


class LeaderboardEntryResponse(BaseModel):
    userId: str
    displayName: str
    currentLevel: int
    totalPuzzlesCompleted: int
    levelCompletionPercentage: int
    currentStreak: int
    achievements: List[str]
    lastPlayedDate: Optional[str] = None
    rank: int


async def _group_response(doc) -> GroupResponse:
    members = await db.players.count_documents({"groupId": doc["_id"]})
    return GroupResponse(
        groupId=doc["_id"],
        groupName=doc["groupName"],
        createdAt=doc["createdAt"],
        memberCount=members,
        isActive=doc.get("isActive", True),
    )


def _player_fields(stats: PlayerStats) -> dict:
    data = stats.model_dump(exclude={"userId"})
    data["displayName"] = data["displayName"].strip()
    data["updatedAt"] = datetime.utcnow().isoformat()
    return data


@api_router.post("/groups", response_model=GroupResponse)
async def create_group(group: GroupCreate):
    if "@" not in group.parentEmail:
        raise HTTPException(status_code=400, detail="A valid parent email is needed")
    for _ in range(20):
        code = _new_group_code()
        if not await db.groups.find_one({"_id": code}):
            break
    else:
        raise HTTPException(status_code=503, detail="Could not make a group code, try again")
    doc = {
        "_id": code,
        "groupName": group.groupName.strip(),
        "parentEmail": group.parentEmail.strip().lower(),
        "createdAt": datetime.utcnow().isoformat(),
        "isActive": True,
    }
    await db.groups.insert_one(doc)
    return await _group_response(doc)


@api_router.get("/groups/{code}", response_model=GroupResponse)
async def get_group(code: str):
    doc = await db.groups.find_one({"_id": _normalize_code(code)})
    if not doc:
        raise HTTPException(status_code=404, detail="Group not found")
    return await _group_response(doc)


@api_router.post("/groups/{code}/join", response_model=GroupResponse)
async def join_group(code: str, stats: PlayerStats):
    doc = await db.groups.find_one({"_id": _normalize_code(code)})
    if not doc or not doc.get("isActive", True):
        raise HTTPException(status_code=404, detail="Group not found")
    fields = _player_fields(stats)
    fields["groupId"] = doc["_id"]
    await db.players.update_one({"_id": stats.userId}, {"$set": fields}, upsert=True)
    return await _group_response(doc)


@api_router.post("/players/{user_id}/leave")
async def leave_group(user_id: str):
    await db.players.update_one({"_id": user_id}, {"$set": {"groupId": None}})
    return {"ok": True}


@api_router.put("/players/{user_id}")
async def sync_player(user_id: str, stats: PlayerStats):
    if stats.userId != user_id:
        raise HTTPException(status_code=400, detail="userId does not match")
    # Only players who are already in a group are stored; playing alone
    # keeps everything on the device.
    result = await db.players.update_one(
        {"_id": user_id, "groupId": {"$ne": None}}, {"$set": _player_fields(stats)}
    )
    return {"ok": True, "synced": result.matched_count > 0}


@api_router.get("/groups/{code}/leaderboard", response_model=List[LeaderboardEntryResponse])
async def get_group_leaderboard(code: str):
    code = _normalize_code(code)
    if not await db.groups.find_one({"_id": code}):
        raise HTTPException(status_code=404, detail="Group not found")
    players = await db.players.find({"groupId": code}).to_list(500)
    players.sort(key=lambda p: (-p.get("currentLevel", 1), -p.get("totalPuzzlesCompleted", 0)))
    entries = []
    for i, p in enumerate(players[:50]):
        level = min(p.get("currentLevel", 1), 5)
        done = sum(int(v) for v in (p.get("levelCompletions") or {}).values())
        entries.append(LeaderboardEntryResponse(
            userId=p["_id"],
            displayName=p.get("displayName", "Player"),
            currentLevel=p.get("currentLevel", 1),
            totalPuzzlesCompleted=p.get("totalPuzzlesCompleted", 0),
            levelCompletionPercentage=min(100, round(done / (level * 5) * 100)),
            currentStreak=p.get("currentStreak", 0),
            achievements=p.get("achievements", []),
            lastPlayedDate=p.get("lastPlayedDate"),
            rank=i + 1,
        ))
    return entries


@api_router.get("/")
async def root():
    return {"message": "Puzzle API is running"}


@api_router.get("/health")
async def health():
    """Liveness + database check, used by the host's health checks."""
    try:
        await db.command("ping")
    except Exception as e:
        logging.error(f"Health check: database unreachable: {e}")
        raise HTTPException(status_code=503, detail="database unreachable")
    return {"status": "ok"}

# Web Admin Dashboard (Analytics + Image Management)
@api_router.get("/admin-dashboard", response_class=HTMLResponse)
async def admin_dashboard():
    """Serve the web admin dashboard for app creators"""
    try:
        dashboard_path = Path(__file__).parent / "admin_dashboard.html"
        with open(dashboard_path, 'r') as f:
            return HTMLResponse(content=f.read())
    except Exception as e:
        logging.error(f"Error serving admin dashboard: {e}")
        return HTMLResponse(content="<h1>Admin Dashboard Not Found</h1>", status_code=500)

# Keep old analytics-dashboard URL for backwards compatibility
@api_router.get("/analytics-dashboard", response_class=HTMLResponse)
async def analytics_dashboard():
    """Redirect to admin dashboard for backwards compatibility"""
    try:
        dashboard_path = Path(__file__).parent / "admin_dashboard.html"
        with open(dashboard_path, 'r') as f:
            return HTMLResponse(content=f.read())
    except Exception as e:
        logging.error(f"Error serving analytics dashboard: {e}")
        return HTMLResponse(content="<h1>Analytics Dashboard Not Found</h1>", status_code=500)

# Include the router in the main app
app.include_router(api_router)

# The mobile app does not need CORS; this only matters for browsers.
# CORS_ORIGINS is a comma-separated list, "*" by default. No cookies are used.
_cors_origins = [o.strip() for o in os.environ.get("CORS_ORIGINS", "*").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_credentials=False,
    allow_origins=_cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("startup")
async def seed_content():
    # A fresh database (for example a new Atlas cluster) gets the bundled puzzle packs.
    # Packs that already exist are left alone; run load_content.py to refresh them.
    if os.environ.get("SEED_CONTENT_ON_STARTUP", "1") != "1":
        return
    try:
        from load_content import load_missing
        loaded = await load_missing(db)
        if loaded:
            logger.info("Seeded content packs: %s", ", ".join(loaded))
    except Exception:
        logger.exception("Content seeding failed; the API still starts")


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
