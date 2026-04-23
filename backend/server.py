from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

import os
import json
import logging
import uuid
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Dict, Any

import bcrypt
import jwt
from bson import ObjectId
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Header
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr

from emergentintegrations.payments.stripe.checkout import (
    StripeCheckout,
    CheckoutSessionRequest,
)
from emergentintegrations.llm.chat import LlmChat, UserMessage

# ---------- Config ----------
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = "HS256"
EMERGENT_LLM_KEY = os.environ["EMERGENT_LLM_KEY"]
STRIPE_API_KEY = os.environ["STRIPE_API_KEY"]

PREMIUM_PRICE_GBP = 10.00  # £10 lifetime
PREMIUM_CURRENCY = "gbp"

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

app = FastAPI(title="LMSDN Fitness Tracker")
api = APIRouter(prefix="/api")
security = HTTPBearer(auto_error=False)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


# ---------- Helpers ----------
def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))


def create_access_token(user_id: str, email: str) -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "exp": datetime.now(timezone.utc) + timedelta(days=30),
        "type": "access",
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def serialize_user(u: dict) -> dict:
    return {
        "id": str(u["_id"]),
        "email": u["email"],
        "name": u.get("name", ""),
        "is_premium": bool(u.get("is_premium", False)),
        "created_at": u.get("created_at").isoformat() if u.get("created_at") else None,
        "profile_complete": bool(u.get("profile_complete", False)),
        "profile": u.get("profile"),
        "targets": u.get("targets"),
    }


ACTIVITY_MULT = {
    "sedentary": 1.2,
    "light": 1.375,
    "moderate": 1.55,
    "active": 1.725,
    "very_active": 1.9,
}


def compute_targets(profile: dict) -> dict:
    sex = profile.get("sex", "male")
    age = int(profile.get("age", 25))
    height_cm = float(profile.get("height_cm", 175))
    current_kg = float(profile.get("current_weight_kg", 75))
    goal_kg = float(profile.get("goal_weight_kg", current_kg))
    goal_type = profile.get("goal_type", "maintain")
    weeks = max(1, int(profile.get("timeline_weeks", 12)))
    activity = profile.get("activity_level", "moderate")

    base = 10 * current_kg + 6.25 * height_cm - 5 * age
    bmr = base + 5 if sex == "male" else base - 161
    tdee = bmr * ACTIVITY_MULT.get(activity, 1.55)

    if goal_type == "maintain" or goal_kg == current_kg:
        daily_adjust = 0.0
    else:
        diff_kg = current_kg - goal_kg
        daily_adjust = -(diff_kg * 7700) / (weeks * 7)
        if daily_adjust < -1000: daily_adjust = -1000
        if daily_adjust > 600: daily_adjust = 600
        if goal_type == "cut" and daily_adjust > 0: daily_adjust = -300
        if goal_type == "bulk" and daily_adjust < 0: daily_adjust = 300

    calorie_target = max(1200, round(tdee + daily_adjust))
    protein_per_kg = 2.0 if goal_type != "maintain" else 1.6
    protein_g = round(current_kg * protein_per_kg)
    fat_g = round((calorie_target * 0.25) / 9)
    carb_kcal = calorie_target - (protein_g * 4) - (fat_g * 9)
    carbs_g = max(50, round(carb_kcal / 4))

    return {
        "bmr": round(bmr),
        "tdee": round(tdee),
        "calorie_target": calorie_target,
        "protein_g": protein_g,
        "carbs_g": carbs_g,
        "fat_g": fat_g,
        "daily_adjust": round(daily_adjust),
        "weekly_change_kg": round((daily_adjust * 7) / 7700, 2),
    }


async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)) -> dict:
    if not credentials:
        raise HTTPException(status_code=401, detail="Not authenticated")
    token = credentials.credentials
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Invalid token type")
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid token")


async def require_premium(user: dict = Depends(get_current_user)) -> dict:
    if not user.get("is_premium"):
        raise HTTPException(status_code=402, detail="Premium subscription required")
    return user


# ---------- Models ----------
class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: str = Field(min_length=1, max_length=60)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class AuthResponse(BaseModel):
    token: str
    user: dict


class ExerciseSet(BaseModel):
    reps: int
    weight: float  # kg


class ExerciseEntry(BaseModel):
    name: str
    sets: List[ExerciseSet]


class WorkoutCreate(BaseModel):
    title: str
    notes: Optional[str] = ""
    exercises: List[ExerciseEntry]


class FoodCreate(BaseModel):
    name: str
    meal: str  # breakfast | lunch | dinner | snack
    calories: float
    protein_g: float = 0
    carbs_g: float = 0
    fat_g: float = 0
    date: Optional[str] = None  # YYYY-MM-DD


class WeightEntry(BaseModel):
    weight_kg: float
    date: Optional[str] = None


class WaterEntry(BaseModel):
    glasses: int  # total glasses today
    date: Optional[str] = None


class AIFoodRequest(BaseModel):
    query: str


class ProfileBody(BaseModel):
    sex: str  # male | female
    age: int = Field(ge=13, le=100)
    height_cm: float = Field(ge=100, le=230)
    current_weight_kg: float = Field(ge=30, le=300)
    goal_type: str  # cut | bulk | maintain
    goal_weight_kg: float = Field(ge=30, le=300)
    timeline_weeks: int = Field(ge=1, le=104)
    activity_level: str  # sedentary | light | moderate | active | very_active


class CheckoutRequest(BaseModel):
    origin_url: str


# ---------- Auth Routes ----------
@api.post("/auth/register", response_model=AuthResponse)
async def register(body: RegisterRequest):
    email = body.email.lower()
    existing = await db.users.find_one({"email": email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    doc = {
        "email": email,
        "password_hash": hash_password(body.password),
        "name": body.name,
        "is_premium": False,
        "created_at": datetime.now(timezone.utc),
    }
    res = await db.users.insert_one(doc)
    doc["_id"] = res.inserted_id
    token = create_access_token(str(res.inserted_id), email)
    return {"token": token, "user": serialize_user(doc)}


@api.post("/auth/login", response_model=AuthResponse)
async def login(body: LoginRequest):
    email = body.email.lower()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token(str(user["_id"]), email)
    return {"token": token, "user": serialize_user(user)}


@api.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return serialize_user(user)


# ---------- Profile / Onboarding ----------
@api.post("/profile/onboarding")
async def save_profile(body: ProfileBody, user: dict = Depends(get_current_user)):
    profile = body.dict()
    targets = compute_targets(profile)
    await db.users.update_one(
        {"_id": ObjectId(user["_id"])},
        {"$set": {
            "profile": profile,
            "targets": targets,
            "profile_complete": True,
            "profile_updated_at": datetime.now(timezone.utc),
        }},
    )
    # Also add current weight to weights collection for chart tracking
    await db.weights.update_one(
        {"user_id": str(user["_id"]), "date": _today_str()},
        {"$set": {
            "user_id": str(user["_id"]),
            "date": _today_str(),
            "weight_kg": profile["current_weight_kg"],
        }},
        upsert=True,
    )
    updated = await db.users.find_one({"_id": ObjectId(user["_id"])})
    return {"user": serialize_user(updated)}


@api.get("/profile")
async def get_profile(user: dict = Depends(get_current_user)):
    return {
        "profile": user.get("profile"),
        "targets": user.get("targets"),
        "profile_complete": bool(user.get("profile_complete", False)),
    }


@api.post("/profile/preview")
async def preview_targets(body: ProfileBody, user: dict = Depends(get_current_user)):
    return {"targets": compute_targets(body.dict())}


# ---------- Workouts ----------
@api.post("/workouts")
async def add_workout(body: WorkoutCreate, user: dict = Depends(get_current_user)):
    doc = {
        "user_id": str(user["_id"]),
        "title": body.title,
        "notes": body.notes,
        "exercises": [e.dict() for e in body.exercises],
        "created_at": datetime.now(timezone.utc),
    }
    res = await db.workouts.insert_one(doc)
    doc["_id"] = str(res.inserted_id)
    doc["created_at"] = doc["created_at"].isoformat()
    return doc


@api.get("/workouts")
async def list_workouts(user: dict = Depends(get_current_user)):
    is_premium = bool(user.get("is_premium"))
    cursor = db.workouts.find({"user_id": str(user["_id"])}).sort("created_at", -1)
    limit = 10000 if is_premium else 10
    items = await cursor.to_list(limit)
    for w in items:
        w["_id"] = str(w["_id"])
        w["id"] = w["_id"]
        del w["_id"]
        if isinstance(w.get("created_at"), datetime):
            w["created_at"] = w["created_at"].isoformat()
    total = await db.workouts.count_documents({"user_id": str(user["_id"])})
    return {"items": items, "total": total, "limit": limit, "is_premium": is_premium}


@api.delete("/workouts/{workout_id}")
async def delete_workout(workout_id: str, user: dict = Depends(get_current_user)):
    await db.workouts.delete_one({"_id": ObjectId(workout_id), "user_id": str(user["_id"])})
    return {"ok": True}


# ---------- Food ----------
def _today_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


@api.post("/food")
async def add_food(body: FoodCreate, user: dict = Depends(get_current_user)):
    date = body.date or _today_str()
    doc = {
        "user_id": str(user["_id"]),
        "name": body.name,
        "meal": body.meal,
        "calories": body.calories,
        "protein_g": body.protein_g,
        "carbs_g": body.carbs_g,
        "fat_g": body.fat_g,
        "date": date,
        "created_at": datetime.now(timezone.utc),
    }
    res = await db.food_entries.insert_one(doc)
    doc["_id"] = str(res.inserted_id)
    doc["id"] = doc["_id"]
    del doc["_id"]
    doc["created_at"] = doc["created_at"].isoformat()
    return doc


@api.get("/food")
async def list_food(date: Optional[str] = None, user: dict = Depends(get_current_user)):
    date = date or _today_str()
    cursor = db.food_entries.find({"user_id": str(user["_id"]), "date": date}).sort("created_at", 1)
    items = await cursor.to_list(500)
    totals = {"calories": 0.0, "protein_g": 0.0, "carbs_g": 0.0, "fat_g": 0.0}
    for it in items:
        it["id"] = str(it["_id"])
        del it["_id"]
        if isinstance(it.get("created_at"), datetime):
            it["created_at"] = it["created_at"].isoformat()
        totals["calories"] += it.get("calories", 0)
        totals["protein_g"] += it.get("protein_g", 0)
        totals["carbs_g"] += it.get("carbs_g", 0)
        totals["fat_g"] += it.get("fat_g", 0)
    return {"items": items, "totals": totals, "date": date}


@api.delete("/food/{food_id}")
async def delete_food(food_id: str, user: dict = Depends(get_current_user)):
    await db.food_entries.delete_one({"_id": ObjectId(food_id), "user_id": str(user["_id"])})
    return {"ok": True}


# ---------- AI Food Search (Premium) ----------
@api.post("/food/ai-search")
async def ai_food_search(body: AIFoodRequest, user: dict = Depends(require_premium)):
    system = (
        "You are a nutrition expert. Given a food description, estimate its nutrition. "
        "Always respond with ONLY a single valid JSON object matching this exact schema: "
        '{"name": string, "calories": number, "protein_g": number, "carbs_g": number, "fat_g": number}. '
        "No markdown, no code fences, no extra text."
    )
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"ai-food-{user['_id']}-{uuid.uuid4().hex[:8]}",
        system_message=system,
    ).with_model("gemini", "gemini-2.5-flash")

    msg = UserMessage(text=f"Food: {body.query}")
    try:
        resp = await chat.send_message(msg)
        text = resp if isinstance(resp, str) else str(resp)
        # strip code fences if present
        text = text.strip()
        if text.startswith("```"):
            text = text.strip("`")
            if text.lower().startswith("json"):
                text = text[4:]
            text = text.strip()
        data = json.loads(text)
        return {
            "name": str(data.get("name") or body.query),
            "calories": float(data.get("calories") or 0),
            "protein_g": float(data.get("protein_g") or 0),
            "carbs_g": float(data.get("carbs_g") or 0),
            "fat_g": float(data.get("fat_g") or 0),
        }
    except Exception as e:
        logger.exception("AI food search failed")
        raise HTTPException(status_code=500, detail=f"AI error: {e}")


# ---------- Body Weight ----------
@api.post("/weight")
async def add_weight(body: WeightEntry, user: dict = Depends(get_current_user)):
    date = body.date or _today_str()
    doc = {
        "user_id": str(user["_id"]),
        "weight_kg": body.weight_kg,
        "date": date,
        "created_at": datetime.now(timezone.utc),
    }
    await db.weights.update_one(
        {"user_id": doc["user_id"], "date": date},
        {"$set": doc},
        upsert=True,
    )
    return {"ok": True, "date": date, "weight_kg": body.weight_kg}


@api.get("/weight")
async def list_weight(user: dict = Depends(get_current_user)):
    cursor = db.weights.find({"user_id": str(user["_id"])}).sort("date", 1)
    items = await cursor.to_list(1000)
    out = [{"date": i["date"], "weight_kg": i["weight_kg"]} for i in items]
    return {"items": out}


# ---------- Water (Premium) ----------
@api.post("/water")
async def set_water(body: WaterEntry, user: dict = Depends(require_premium)):
    date = body.date or _today_str()
    await db.water.update_one(
        {"user_id": str(user["_id"]), "date": date},
        {"$set": {"user_id": str(user["_id"]), "date": date, "glasses": body.glasses}},
        upsert=True,
    )
    return {"ok": True, "date": date, "glasses": body.glasses}


@api.get("/water")
async def get_water(date: Optional[str] = None, user: dict = Depends(require_premium)):
    date = date or _today_str()
    doc = await db.water.find_one({"user_id": str(user["_id"]), "date": date})
    return {"date": date, "glasses": doc.get("glasses", 0) if doc else 0}


# ---------- Workout Plans (Premium) ----------
WORKOUT_PLANS = [
    {
        "id": "push-day",
        "title": "Push Day – Chest/Shoulders/Triceps",
        "duration_min": 60,
        "level": "Intermediate",
        "exercises": [
            {"name": "Bench Press", "sets": 4, "reps": "6-8"},
            {"name": "Overhead Press", "sets": 4, "reps": "8"},
            {"name": "Incline DB Press", "sets": 3, "reps": "10"},
            {"name": "Lateral Raises", "sets": 3, "reps": "12-15"},
            {"name": "Tricep Pushdowns", "sets": 3, "reps": "12"},
            {"name": "Overhead Tricep Ext.", "sets": 3, "reps": "12"},
        ],
    },
    {
        "id": "pull-day",
        "title": "Pull Day – Back/Biceps",
        "duration_min": 55,
        "level": "Intermediate",
        "exercises": [
            {"name": "Deadlifts", "sets": 4, "reps": "5"},
            {"name": "Pull-ups", "sets": 4, "reps": "AMRAP"},
            {"name": "Barbell Rows", "sets": 4, "reps": "8"},
            {"name": "Face Pulls", "sets": 3, "reps": "15"},
            {"name": "Barbell Curls", "sets": 3, "reps": "10"},
            {"name": "Hammer Curls", "sets": 3, "reps": "12"},
        ],
    },
    {
        "id": "leg-day",
        "title": "Leg Day – Quads/Hamstrings/Glutes",
        "duration_min": 70,
        "level": "Advanced",
        "exercises": [
            {"name": "Back Squat", "sets": 5, "reps": "5"},
            {"name": "Romanian Deadlift", "sets": 4, "reps": "8"},
            {"name": "Leg Press", "sets": 4, "reps": "10"},
            {"name": "Leg Curls", "sets": 3, "reps": "12"},
            {"name": "Standing Calf Raises", "sets": 4, "reps": "15"},
        ],
    },
    {
        "id": "upper-body",
        "title": "Upper Body Power",
        "duration_min": 50,
        "level": "Beginner",
        "exercises": [
            {"name": "DB Chest Press", "sets": 3, "reps": "10"},
            {"name": "Lat Pulldowns", "sets": 3, "reps": "10"},
            {"name": "Seated Row", "sets": 3, "reps": "10"},
            {"name": "DB Shoulder Press", "sets": 3, "reps": "10"},
            {"name": "Bicep Curls", "sets": 3, "reps": "12"},
            {"name": "Tricep Extensions", "sets": 3, "reps": "12"},
        ],
    },
    {
        "id": "full-body-hiit",
        "title": "Full Body HIIT Burn",
        "duration_min": 30,
        "level": "Intermediate",
        "exercises": [
            {"name": "Burpees", "sets": 4, "reps": "12"},
            {"name": "Kettlebell Swings", "sets": 4, "reps": "15"},
            {"name": "Box Jumps", "sets": 4, "reps": "10"},
            {"name": "Push-ups", "sets": 4, "reps": "15"},
            {"name": "Mountain Climbers", "sets": 4, "reps": "30s"},
        ],
    },
]


@api.get("/plans")
async def list_plans(user: dict = Depends(require_premium)):
    return {"items": WORKOUT_PLANS}


# ---------- Stripe Payments ----------
@api.post("/payments/checkout")
async def create_checkout(body: CheckoutRequest, request: Request, user: dict = Depends(get_current_user)):
    if user.get("is_premium"):
        raise HTTPException(status_code=400, detail="Already premium")

    host_url = str(request.base_url).rstrip("/")
    webhook_url = f"{host_url}/api/webhook/stripe"
    stripe_checkout = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=webhook_url)

    origin = body.origin_url.rstrip("/")
    success_url = f"{origin}/payment-success?session_id={{CHECKOUT_SESSION_ID}}"
    cancel_url = f"{origin}/premium"

    req = CheckoutSessionRequest(
        amount=float(PREMIUM_PRICE_GBP),
        currency=PREMIUM_CURRENCY,
        success_url=success_url,
        cancel_url=cancel_url,
        metadata={"user_id": str(user["_id"]), "product": "lifetime_premium"},
    )
    session = await stripe_checkout.create_checkout_session(req)

    await db.payment_transactions.insert_one({
        "session_id": session.session_id,
        "user_id": str(user["_id"]),
        "amount": float(PREMIUM_PRICE_GBP),
        "currency": PREMIUM_CURRENCY,
        "payment_status": "pending",
        "metadata": {"user_id": str(user["_id"]), "product": "lifetime_premium"},
        "created_at": datetime.now(timezone.utc),
    })

    return {"url": session.url, "session_id": session.session_id}


@api.get("/payments/status/{session_id}")
async def payment_status(session_id: str, request: Request, user: dict = Depends(get_current_user)):
    tx = await db.payment_transactions.find_one({"session_id": session_id})
    if not tx:
        raise HTTPException(status_code=404, detail="Session not found")
    if tx["user_id"] != str(user["_id"]):
        raise HTTPException(status_code=403, detail="Forbidden")

    host_url = str(request.base_url).rstrip("/")
    stripe_checkout = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=f"{host_url}/api/webhook/stripe")
    try:
        status = await stripe_checkout.get_checkout_status(session_id)
        status_str = status.status
        payment_status_str = status.payment_status
        amount_total = status.amount_total
        currency = status.currency
    except Exception as e:
        logger.warning(f"get_checkout_status failed for {session_id}: {e}. Falling back to DB state.")
        status_str = "open" if tx["payment_status"] == "pending" else tx["payment_status"]
        payment_status_str = tx["payment_status"]
        amount_total = int(tx.get("amount", 0) * 100)
        currency = tx.get("currency", PREMIUM_CURRENCY)

    if tx["payment_status"] != "paid" and payment_status_str == "paid":
        await db.payment_transactions.update_one(
            {"session_id": session_id},
            {"$set": {"payment_status": "paid", "updated_at": datetime.now(timezone.utc)}},
        )
        await db.users.update_one(
            {"_id": ObjectId(user["_id"])},
            {"$set": {"is_premium": True, "premium_since": datetime.now(timezone.utc)}},
        )

    return {
        "status": status_str,
        "payment_status": payment_status_str,
        "amount_total": amount_total,
        "currency": currency,
    }


@api.post("/webhook/stripe")
async def stripe_webhook(request: Request, stripe_signature: Optional[str] = Header(None)):
    body = await request.body()
    host_url = str(request.base_url).rstrip("/")
    stripe_checkout = StripeCheckout(api_key=STRIPE_API_KEY, webhook_url=f"{host_url}/api/webhook/stripe")
    try:
        resp = await stripe_checkout.handle_webhook(body, stripe_signature)
    except Exception as e:
        logger.warning(f"Webhook parse failed: {e}")
        raise HTTPException(status_code=400, detail="Invalid webhook payload")

    if resp.payment_status == "paid" and resp.session_id:
        tx = await db.payment_transactions.find_one({"session_id": resp.session_id})
        if tx and tx["payment_status"] != "paid":
            await db.payment_transactions.update_one(
                {"session_id": resp.session_id},
                {"$set": {"payment_status": "paid", "updated_at": datetime.now(timezone.utc)}},
            )
            user_id = resp.metadata.get("user_id") if resp.metadata else tx["user_id"]
            await db.users.update_one(
                {"_id": ObjectId(user_id)},
                {"$set": {"is_premium": True, "premium_since": datetime.now(timezone.utc)}},
            )
    return {"ok": True}


# ---------- Health ----------
@api.get("/")
async def root():
    return {"app": "LMSDN Fitness Tracker", "status": "ok"}


app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------- Startup ----------
@app.on_event("startup")
async def startup():
    await db.users.create_index("email", unique=True)
    await db.workouts.create_index([("user_id", 1), ("created_at", -1)])
    await db.food_entries.create_index([("user_id", 1), ("date", 1)])
    await db.weights.create_index([("user_id", 1), ("date", 1)], unique=True)
    await db.water.create_index([("user_id", 1), ("date", 1)], unique=True)
    await db.payment_transactions.create_index("session_id", unique=True)

    # Seed admin
    admin_email = os.environ.get("ADMIN_EMAIL", "admin@lmsdn.app")
    admin_password = os.environ.get("ADMIN_PASSWORD", "Admin@12345")
    existing = await db.users.find_one({"email": admin_email})
    if not existing:
        await db.users.insert_one({
            "email": admin_email,
            "password_hash": hash_password(admin_password),
            "name": "Admin",
            "is_premium": True,
            "created_at": datetime.now(timezone.utc),
        })
        logger.info("Seeded admin user")
    elif not verify_password(admin_password, existing["password_hash"]):
        await db.users.update_one(
            {"email": admin_email},
            {"$set": {"password_hash": hash_password(admin_password), "is_premium": True}},
        )


@app.on_event("shutdown")
async def shutdown():
    client.close()
