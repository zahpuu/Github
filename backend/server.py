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
        "is_premium": True,  # everyone is now premium by default
        "created_at": u.get("created_at").isoformat() if u.get("created_at") else None,
        "profile_complete": bool(u.get("profile_complete", False)),
        "profile": u.get("profile"),
        "targets": u.get("targets"),
        "injuries": u.get("injuries", []),
        "coach_tone": u.get("coach_tone", "hype"),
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
    # Paywall removed — all features are now free for every user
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
    rpe: Optional[int] = None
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


class MealPlanRequest(BaseModel):
    meal: str = "dinner"


class CheckoutRequest(BaseModel):
    origin_url: str


class ProfileBody(BaseModel):
    sex: str  # male | female
    age: int = Field(ge=13, le=100)
    height_cm: float = Field(ge=100, le=230)
    current_weight_kg: float = Field(ge=30, le=300)
    goal_type: str  # cut | bulk | maintain
    goal_weight_kg: float = Field(ge=30, le=300)
    timeline_weeks: int = Field(ge=1, le=104)
    activity_level: str  # sedentary | light | moderate | active | very_active


class InjuryBody(BaseModel):
    body_parts: List[str]  # e.g. ["lower_back", "left_knee"]


class CoachToneBody(BaseModel):
    tone: str  # polite | hype | drill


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
    uid = str(user["_id"])
    # detect PRs against prior best estimated 1RM per exercise name
    new_prs = []
    for ex in body.exercises:
        best_this_session = 0.0
        for s in ex.sets:
            if s.reps > 0 and s.weight > 0:
                est = s.weight * (1 + s.reps / 30.0)  # Epley 1RM
                if est > best_this_session:
                    best_this_session = est
        if best_this_session <= 0:
            continue
        # find previous best for this exercise name
        prev_best = 0.0
        cursor = db.workouts.find({"user_id": uid, "exercises.name": ex.name})
        async for w in cursor:
            for pex in w.get("exercises", []):
                if pex.get("name") != ex.name:
                    continue
                for ps in pex.get("sets", []):
                    pr = ps.get("reps", 0); pw = ps.get("weight", 0)
                    if pr > 0 and pw > 0:
                        pest = pw * (1 + pr / 30.0)
                        if pest > prev_best:
                            prev_best = pest
        if best_this_session > prev_best and prev_best > 0:
            new_prs.append({
                "exercise": ex.name,
                "new_1rm_kg": round(best_this_session, 1),
                "prev_1rm_kg": round(prev_best, 1),
                "gain_kg": round(best_this_session - prev_best, 1),
            })

    doc = {
        "user_id": uid,
        "title": body.title,
        "notes": body.notes,
        "rpe": body.rpe,
        "exercises": [e.dict() for e in body.exercises],
        "created_at": datetime.now(timezone.utc),
    }
    res = await db.workouts.insert_one(doc)
    doc["_id"] = str(res.inserted_id)
    doc["id"] = doc["_id"]
    del doc["_id"]
    doc["created_at"] = doc["created_at"].isoformat()
    doc["new_prs"] = new_prs
    return doc


@api.get("/exercises/progression")
async def exercise_progression(user: dict = Depends(get_current_user)):
    """Return per-exercise 1RM, last session, and suggested next weight."""
    uid = str(user["_id"])
    cursor = db.workouts.find({"user_id": uid}).sort("created_at", -1).limit(200)
    agg: Dict[str, Any] = {}
    async for w in cursor:
        created = w.get("created_at")
        for ex in w.get("exercises", []):
            name = ex.get("name", "").strip()
            if not name:
                continue
            entry = agg.setdefault(name, {"name": name, "best_1rm": 0.0, "best_date": None,
                                          "last_session": None, "history": []})
            session_best_w = 0.0
            session_best_r = 0
            session_best_1rm = 0.0
            for s in ex.get("sets", []):
                r = int(s.get("reps", 0)); wkg = float(s.get("weight", 0))
                if r > 0 and wkg > 0:
                    est = wkg * (1 + r / 30.0)
                    if est > entry["best_1rm"]:
                        entry["best_1rm"] = est
                        entry["best_date"] = created.isoformat() if created else None
                    if est > session_best_1rm:
                        session_best_1rm = est
                        session_best_w = wkg
                        session_best_r = r
            if entry["last_session"] is None and session_best_1rm > 0:
                entry["last_session"] = {
                    "weight_kg": session_best_w, "reps": session_best_r,
                    "date": created.isoformat() if created else None,
                }
            if session_best_1rm > 0:
                entry["history"].append({
                    "date": created.isoformat() if created else None,
                    "est_1rm_kg": round(session_best_1rm, 1),
                })

    items = []
    for name, e in agg.items():
        suggested = None
        ls = e["last_session"]
        if ls:
            # if hit 8+ reps at that weight, suggest +2.5kg same reps
            if ls["reps"] >= 8:
                suggested = {"weight_kg": round(ls["weight_kg"] + 2.5, 2), "reps": ls["reps"], "reason": "Progressive overload: hit 8+ reps"}
            elif ls["reps"] <= 4:
                suggested = {"weight_kg": ls["weight_kg"], "reps": ls["reps"] + 1, "reason": "Push for an extra rep at same weight"}
            else:
                suggested = {"weight_kg": round(ls["weight_kg"] + 1.25, 2), "reps": ls["reps"], "reason": "Small jump: add 1.25kg"}
        items.append({
            "name": name,
            "best_1rm_kg": round(e["best_1rm"], 1),
            "best_date": e["best_date"],
            "last_session": ls,
            "suggested_next": suggested,
            "history": e["history"][-10:],  # last 10 sessions
        })
    items.sort(key=lambda x: x["best_1rm_kg"], reverse=True)
    return {"items": items}


@api.get("/exercises/suggest")
async def exercise_suggest(name: str, user: dict = Depends(get_current_user)):
    """Quick lookup for a single exercise suggestion while user is logging."""
    if not name.strip():
        return {"match": None}
    uid = str(user["_id"])
    cursor = db.workouts.find({"user_id": uid, "exercises.name": {"$regex": f"^{name.strip()}$", "$options": "i"}}).sort("created_at", -1).limit(20)
    best_1rm = 0.0
    last_session = None
    async for w in cursor:
        for ex in w.get("exercises", []):
            if ex.get("name", "").lower() != name.strip().lower():
                continue
            for s in ex.get("sets", []):
                r = int(s.get("reps", 0)); wkg = float(s.get("weight", 0))
                if r > 0 and wkg > 0:
                    est = wkg * (1 + r / 30.0)
                    if est > best_1rm: best_1rm = est
                    if last_session is None:
                        last_session = {"weight_kg": wkg, "reps": r, "date": w["created_at"].isoformat()}
    if not last_session:
        return {"match": None}
    if last_session["reps"] >= 8:
        suggested = {"weight_kg": round(last_session["weight_kg"] + 2.5, 2), "reps": last_session["reps"]}
    elif last_session["reps"] <= 4:
        suggested = {"weight_kg": last_session["weight_kg"], "reps": last_session["reps"] + 1}
    else:
        suggested = {"weight_kg": round(last_session["weight_kg"] + 1.25, 2), "reps": last_session["reps"]}
    return {"match": {"name": name, "best_1rm_kg": round(best_1rm, 1), "last_session": last_session, "suggested_next": suggested}}


@api.get("/workouts")
async def list_workouts(user: dict = Depends(get_current_user)):
    cursor = db.workouts.find({"user_id": str(user["_id"])}).sort("created_at", -1)
    items = await cursor.to_list(10000)
    for w in items:
        w["_id"] = str(w["_id"])
        w["id"] = w["_id"]
        del w["_id"]
        if isinstance(w.get("created_at"), datetime):
            w["created_at"] = w["created_at"].isoformat()
    total = await db.workouts.count_documents({"user_id": str(user["_id"])})
    return {"items": items, "total": total, "limit": 10000, "is_premium": True}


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


@api.post("/food/plan-meal")
async def plan_meal(body: MealPlanRequest, user: dict = Depends(require_premium)):
    """Generate 3 meal options that hit the user's remaining macros for today."""
    targets = user.get("targets") or {}
    cal_target = int(targets.get("calorie_target") or 2200)
    p_target = int(targets.get("protein_g") or 150)
    c_target = int(targets.get("carbs_g") or 250)
    f_target = int(targets.get("fat_g") or 70)

    today = _today_str()
    cursor = db.food_entries.find({"user_id": str(user["_id"]), "date": today})
    consumed_c = consumed_p = consumed_cb = consumed_f = 0.0
    async for it in cursor:
        consumed_c += it.get("calories", 0)
        consumed_p += it.get("protein_g", 0)
        consumed_cb += it.get("carbs_g", 0)
        consumed_f += it.get("fat_g", 0)

    remaining = {
        "calories": max(100, int(cal_target - consumed_c)),
        "protein_g": max(5, int(p_target - consumed_p)),
        "carbs_g": max(5, int(c_target - consumed_cb)),
        "fat_g": max(3, int(f_target - consumed_f)),
    }

    meal_kind = body.meal.lower() if body.meal else "dinner"
    system = (
        "You are a sports nutritionist. Given remaining macro targets, propose 3 realistic "
        f"{meal_kind} options with specific ingredients and gram amounts that land within 10% "
        "of the calorie target and close to the macro split. Respond ONLY with a JSON array "
        "of 3 objects, each: {\"name\": string, \"description\": string, "
        "\"ingredients\": [{\"item\": string, \"grams\": number}], "
        "\"calories\": number, \"protein_g\": number, \"carbs_g\": number, \"fat_g\": number}. "
        "No markdown, no code fences, no extra text."
    )
    chat = LlmChat(
        api_key=EMERGENT_LLM_KEY,
        session_id=f"meal-plan-{user['_id']}-{uuid.uuid4().hex[:8]}",
        system_message=system,
    ).with_model("gemini", "gemini-2.5-flash")
    msg = UserMessage(text=(
        f"Remaining for {meal_kind}: {remaining['calories']} kcal, "
        f"{remaining['protein_g']}g protein, {remaining['carbs_g']}g carbs, "
        f"{remaining['fat_g']}g fat. Suggest 3 {meal_kind} options."
    ))
    try:
        resp = await chat.send_message(msg)
        text = resp if isinstance(resp, str) else str(resp)
        text = text.strip()
        if text.startswith("```"):
            text = text.strip("`")
            if text.lower().startswith("json"): text = text[4:]
            text = text.strip()
        options = json.loads(text)
        if not isinstance(options, list):
            raise ValueError("Expected JSON array")
        return {"meal": meal_kind, "remaining": remaining, "options": options[:3]}
    except Exception as e:
        logger.exception("Meal plan failed")
        raise HTTPException(status_code=500, detail=f"AI error: {e}")


@api.get("/coach/nudges")
async def coach_nudges(user: dict = Depends(get_current_user)):
    """Intelligent refeed/deload/streak nudges based on recent food + workout logs."""
    uid = str(user["_id"])
    targets = user.get("targets") or {}
    cal_target = int(targets.get("calorie_target") or 0)
    goal_type = (user.get("profile") or {}).get("goal_type", "maintain")

    nudges: List[Dict[str, Any]] = []
    today = datetime.now(timezone.utc).date()

    # Refeed nudge: 14+ consecutive days in deficit >= 200 kcal (only for cut)
    if cal_target > 0 and goal_type == "cut":
        deficit_streak = 0
        for i in range(0, 21):
            d = (today - timedelta(days=i)).strftime("%Y-%m-%d")
            cursor = db.food_entries.find({"user_id": uid, "date": d})
            total = 0.0
            count = 0
            async for it in cursor:
                total += it.get("calories", 0); count += 1
            if count == 0:
                break
            if total <= cal_target - 150:
                deficit_streak += 1
            else:
                break
        if deficit_streak >= 14:
            nudges.append({
                "type": "refeed",
                "title": "REFEED DAY RECOMMENDED",
                "body": f"{deficit_streak} days in a deficit. Eat at maintenance (~{int(targets.get('tdee', cal_target+500))} kcal) today or tomorrow to protect your metabolism.",
                "severity": "medium",
            })

    # Deload nudge: avg RPE of last 4 workouts >= 8
    cursor = db.workouts.find({"user_id": uid, "rpe": {"$ne": None}}).sort("created_at", -1).limit(4)
    rpes = []
    async for w in cursor:
        rpe = w.get("rpe")
        if isinstance(rpe, (int, float)) and rpe > 0:
            rpes.append(float(rpe))
    if len(rpes) >= 4 and sum(rpes) / len(rpes) >= 8:
        nudges.append({
            "type": "deload",
            "title": "DELOAD WEEK SUGGESTED",
            "body": f"Your last 4 sessions averaged RPE {round(sum(rpes)/len(rpes),1)}/10. Drop weights ~20% next session and sleep an extra hour.",
            "severity": "high",
        })

    # Streak nudge: consecutive workout days
    streak = 0
    for i in range(0, 60):
        d_start = datetime.combine(today - timedelta(days=i), datetime.min.time(), tzinfo=timezone.utc)
        d_end = d_start + timedelta(days=1)
        has = await db.workouts.find_one({"user_id": uid, "created_at": {"$gte": d_start, "$lt": d_end}})
        if has:
            streak += 1
        else:
            if i == 0:
                continue  # today still possible
            break
    if streak >= 3:
        nudges.append({
            "type": "streak",
            "title": f"{streak}-DAY STREAK",
            "body": "You're on fire. Keep it alive — log today's session.",
            "severity": "low",
        })

    # PR recap: any PR in the last 7 days?
    since = datetime.now(timezone.utc) - timedelta(days=7)
    recent_prs = 0
    cursor = db.workouts.find({"user_id": uid, "created_at": {"$gte": since}})
    async for w in cursor:
        for ex in w.get("exercises", []):
            best = 0.0
            for s in ex.get("sets", []):
                r = int(s.get("reps", 0)); wkg = float(s.get("weight", 0))
                if r > 0 and wkg > 0:
                    est = wkg * (1 + r / 30.0)
                    if est > best: best = est
            if best > 0:
                # check against historical best before `created_at`
                hist_cursor = db.workouts.find({"user_id": uid, "exercises.name": ex.get("name"), "created_at": {"$lt": w["created_at"]}})
                prev = 0.0
                async for hw in hist_cursor:
                    for hex in hw.get("exercises", []):
                        if hex.get("name") != ex.get("name"): continue
                        for hs in hex.get("sets", []):
                            r = int(hs.get("reps", 0)); wkg = float(hs.get("weight", 0))
                            if r > 0 and wkg > 0:
                                est = wkg * (1 + r / 30.0)
                                if est > prev: prev = est
                if prev > 0 and best > prev:
                    recent_prs += 1
                    break
    if recent_prs > 0:
        nudges.append({
            "type": "pr",
            "title": f"{recent_prs} PR{'S' if recent_prs > 1 else ''} THIS WEEK",
            "body": "Strength trending up. Fuel well and keep progressive overload going.",
            "severity": "low",
        })

    return {"items": nudges}


# ---------- Sunday Wrap-Up (Weekly Recap) ----------
@api.get("/wrap-up")
async def wrap_up(user: dict = Depends(get_current_user)):
    uid = str(user["_id"])
    since = datetime.now(timezone.utc) - timedelta(days=7)

    # Workouts this week
    workouts = await db.workouts.find({"user_id": uid, "created_at": {"$gte": since}}).to_list(200)
    workout_count = len(workouts)
    total_sets = 0
    total_volume_kg = 0.0
    biggest_pr = None
    for w in workouts:
        for ex in w.get("exercises", []):
            for s in ex.get("sets", []):
                r = int(s.get("reps", 0)); wkg = float(s.get("weight", 0))
                if r > 0 and wkg > 0:
                    total_sets += 1
                    total_volume_kg += r * wkg
    # PR detection over the week vs historical
    prs_this_week = []
    for w in workouts:
        for ex in w.get("exercises", []):
            best = 0.0
            for s in ex.get("sets", []):
                r = int(s.get("reps", 0)); wkg = float(s.get("weight", 0))
                if r > 0 and wkg > 0:
                    est = wkg * (1 + r / 30.0)
                    if est > best: best = est
            if best > 0:
                hist_cursor = db.workouts.find({"user_id": uid, "exercises.name": ex.get("name"), "created_at": {"$lt": w["created_at"]}})
                prev = 0.0
                async for hw in hist_cursor:
                    for hex in hw.get("exercises", []):
                        if hex.get("name") != ex.get("name"): continue
                        for hs in hex.get("sets", []):
                            r = int(hs.get("reps", 0)); wkg = float(hs.get("weight", 0))
                            if r > 0 and wkg > 0:
                                est = wkg * (1 + r / 30.0)
                                if est > prev: prev = est
                if prev > 0 and best > prev:
                    gain = best - prev
                    if not biggest_pr or gain > biggest_pr["gain_kg"]:
                        biggest_pr = {"exercise": ex.get("name"), "new_1rm_kg": round(best, 1),
                                      "prev_1rm_kg": round(prev, 1), "gain_kg": round(gain, 1)}
                    prs_this_week.append(ex.get("name"))

    # Nutrition avg
    food_cursor = db.food_entries.find({"user_id": uid, "created_at": {"$gte": since}})
    total_c = total_p = 0.0
    dates = set()
    async for f in food_cursor:
        total_c += f.get("calories", 0); total_p += f.get("protein_g", 0)
        dates.add(f.get("date", ""))
    days_logged = max(1, len(dates))
    avg_cal = round(total_c / days_logged)
    avg_p = round(total_p / days_logged)

    # Weight change
    weight_items = await db.weights.find({"user_id": uid}).sort("date", -1).limit(30).to_list(30)
    weight_change_kg = None
    if len(weight_items) >= 2:
        recent = weight_items[0]["weight_kg"]
        # find ~7 days ago
        week_ago_date = (datetime.now(timezone.utc) - timedelta(days=7)).strftime("%Y-%m-%d")
        week_ago = next((w for w in weight_items if w["date"] <= week_ago_date), weight_items[-1])
        weight_change_kg = round(recent - week_ago["weight_kg"], 1)

    return {
        "period": "LAST 7 DAYS",
        "workout_count": workout_count,
        "total_sets": total_sets,
        "total_volume_kg": round(total_volume_kg),
        "biggest_pr": biggest_pr,
        "prs_count": len(set(prs_this_week)),
        "avg_daily_calories": avg_cal,
        "avg_daily_protein_g": avg_p,
        "days_logged": days_logged,
        "weight_change_kg": weight_change_kg,
    }


# ---------- Plate Calculator ----------
@api.get("/plate-calc")
async def plate_calc(target_kg: float, bar_kg: float = 20.0):
    if target_kg < bar_kg:
        return {"target_kg": target_kg, "bar_kg": bar_kg, "per_side": [], "error": "Target is below bar weight"}
    per_side_kg = (target_kg - bar_kg) / 2.0
    # Available plates in kg (standard gym)
    plates = [25, 20, 15, 10, 5, 2.5, 1.25]
    remaining = per_side_kg
    loadout = []
    for p in plates:
        count = int(remaining // p)
        if count > 0:
            loadout.append({"plate_kg": p, "count": count})
            remaining -= count * p
    return {
        "target_kg": target_kg,
        "bar_kg": bar_kg,
        "per_side_kg": round(per_side_kg, 2),
        "per_side": loadout,
        "leftover_kg": round(remaining, 2),
    }


# ---------- Injury Mode + Coach Tone ----------
@api.post("/profile/injuries")
async def set_injuries(body: InjuryBody, user: dict = Depends(get_current_user)):
    valid = {"lower_back", "knee", "shoulder", "elbow", "wrist", "neck", "ankle", "hip", "chest", "none"}
    parts = [p for p in body.body_parts if p in valid]
    await db.users.update_one({"_id": ObjectId(user["_id"])}, {"$set": {"injuries": parts}})
    return {"injuries": parts}


@api.post("/profile/coach-tone")
async def set_coach_tone(body: CoachToneBody, user: dict = Depends(get_current_user)):
    if body.tone not in ("polite", "hype", "drill"):
        raise HTTPException(status_code=400, detail="Invalid tone")
    await db.users.update_one({"_id": ObjectId(user["_id"])}, {"$set": {"coach_tone": body.tone}})
    return {"coach_tone": body.tone}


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
