"""
LMSDN Fitness Tracker - Backend API tests
Covers: auth, workouts, food, AI food search, weight, water, plans, payments
"""
import os
import uuid
import pytest
import requests

BASE_URL = (
    os.environ.get("EXPO_PUBLIC_BACKEND_URL")
    or os.environ.get("EXPO_BACKEND_URL")
).rstrip("/")
API = f"{BASE_URL}/api"

ADMIN_EMAIL = "admin@lmsdn.app"
ADMIN_PASSWORD = "Admin@12345"
USER_EMAIL = "user@lmsdn.app"
USER_PASSWORD = "User@12345"


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="session")
def admin_token():
    r = requests.post(f"{API}/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}, timeout=30)
    assert r.status_code == 200, f"admin login failed: {r.status_code} {r.text}"
    data = r.json()
    assert data["user"]["is_premium"] is True
    return data["token"]


@pytest.fixture(scope="session")
def user_token():
    # login first, otherwise register
    r = requests.post(f"{API}/auth/login", json={"email": USER_EMAIL, "password": USER_PASSWORD}, timeout=30)
    if r.status_code == 200:
        return r.json()["token"]
    r = requests.post(
        f"{API}/auth/register",
        json={"email": USER_EMAIL, "password": USER_PASSWORD, "name": "Test User"},
        timeout=30,
    )
    assert r.status_code == 200, f"user register failed: {r.status_code} {r.text}"
    return r.json()["token"]


# ---------- Auth ----------
class TestAuth:
    def test_register_new_user(self):
        email = f"test_{uuid.uuid4().hex[:8]}@lmsdn.app"
        r = requests.post(f"{API}/auth/register", json={"email": email, "password": "Passw0rd!", "name": "Temp"}, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert "token" in d and d["user"]["email"] == email
        assert d["user"]["is_premium"] is False

    def test_register_duplicate(self):
        r = requests.post(f"{API}/auth/register", json={"email": ADMIN_EMAIL, "password": "x" * 8, "name": "x"}, timeout=30)
        assert r.status_code == 400

    def test_login_admin(self, admin_token):
        assert admin_token

    def test_login_wrong_password(self):
        r = requests.post(f"{API}/auth/login", json={"email": ADMIN_EMAIL, "password": "wrong"}, timeout=30)
        assert r.status_code == 401

    def test_me(self, admin_token):
        r = requests.get(f"{API}/auth/me", headers=_auth(admin_token), timeout=30)
        assert r.status_code == 200
        assert r.json()["email"] == ADMIN_EMAIL
        assert r.json()["is_premium"] is True

    def test_me_no_token(self):
        r = requests.get(f"{API}/auth/me", timeout=30)
        assert r.status_code in (401, 403)


# ---------- Workouts ----------
class TestWorkouts:
    def test_create_list_delete(self, user_token):
        payload = {
            "title": "TEST Push",
            "notes": "unit test",
            "exercises": [{"name": "Bench", "sets": [{"reps": 8, "weight": 60.0}, {"reps": 6, "weight": 70.0}]}],
        }
        r = requests.post(f"{API}/workouts", json=payload, headers=_auth(user_token), timeout=30)
        assert r.status_code == 200, r.text
        wid = r.json().get("_id") or r.json().get("id")
        assert wid

        r = requests.get(f"{API}/workouts", headers=_auth(user_token), timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert "items" in d and "total" in d and "limit" in d
        assert d["limit"] == 10  # free user
        assert any((it.get("id") == wid) for it in d["items"])

        r = requests.delete(f"{API}/workouts/{wid}", headers=_auth(user_token), timeout=30)
        assert r.status_code == 200

    def test_premium_limit(self, admin_token):
        r = requests.get(f"{API}/workouts", headers=_auth(admin_token), timeout=30)
        assert r.status_code == 200
        assert r.json()["limit"] == 10000


# ---------- Food ----------
class TestFood:
    def test_create_list_totals_delete(self, user_token):
        payload = {"name": "TEST Oats", "meal": "breakfast", "calories": 300, "protein_g": 10, "carbs_g": 50, "fat_g": 5}
        r = requests.post(f"{API}/food", json=payload, headers=_auth(user_token), timeout=30)
        assert r.status_code == 200, r.text
        fid = r.json()["id"]

        r = requests.get(f"{API}/food", headers=_auth(user_token), timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert "totals" in d and d["totals"]["calories"] >= 300

        r = requests.delete(f"{API}/food/{fid}", headers=_auth(user_token), timeout=30)
        assert r.status_code == 200


# ---------- AI Food Search ----------
class TestAISearch:
    def test_free_blocked(self, user_token):
        r = requests.post(f"{API}/food/ai-search", json={"query": "banana"}, headers=_auth(user_token), timeout=30)
        assert r.status_code == 402

    def test_premium_ok(self, admin_token):
        r = requests.post(f"{API}/food/ai-search", json={"query": "1 medium banana"}, headers=_auth(admin_token), timeout=90)
        assert r.status_code == 200, r.text
        d = r.json()
        for k in ("name", "calories", "protein_g", "carbs_g", "fat_g"):
            assert k in d
        assert d["calories"] > 0


# ---------- Weight ----------
class TestWeight:
    def test_upsert(self, user_token):
        r = requests.post(f"{API}/weight", json={"weight_kg": 80.5, "date": "2026-01-01"}, headers=_auth(user_token), timeout=30)
        assert r.status_code == 200
        r = requests.post(f"{API}/weight", json={"weight_kg": 81.0, "date": "2026-01-01"}, headers=_auth(user_token), timeout=30)
        assert r.status_code == 200
        r = requests.get(f"{API}/weight", headers=_auth(user_token), timeout=30)
        assert r.status_code == 200
        items = r.json()["items"]
        matches = [i for i in items if i["date"] == "2026-01-01"]
        assert len(matches) == 1 and matches[0]["weight_kg"] == 81.0


# ---------- Water (premium) ----------
class TestWater:
    def test_free_blocked(self, user_token):
        r = requests.post(f"{API}/water", json={"glasses": 5}, headers=_auth(user_token), timeout=30)
        assert r.status_code == 402
        r = requests.get(f"{API}/water", headers=_auth(user_token), timeout=30)
        assert r.status_code == 402

    def test_premium_set_get(self, admin_token):
        r = requests.post(f"{API}/water", json={"glasses": 6}, headers=_auth(admin_token), timeout=30)
        assert r.status_code == 200
        r = requests.get(f"{API}/water", headers=_auth(admin_token), timeout=30)
        assert r.status_code == 200
        assert r.json()["glasses"] == 6


# ---------- Plans ----------
class TestPlans:
    def test_free_blocked(self, user_token):
        r = requests.get(f"{API}/plans", headers=_auth(user_token), timeout=30)
        assert r.status_code == 402

    def test_premium_returns_5(self, admin_token):
        r = requests.get(f"{API}/plans", headers=_auth(admin_token), timeout=30)
        assert r.status_code == 200
        assert len(r.json()["items"]) == 5


# ---------- Payments ----------
class TestPayments:
    def test_checkout_free_user(self, user_token):
        r = requests.post(
            f"{API}/payments/checkout",
            json={"origin_url": "https://example.com"},
            headers=_auth(user_token),
            timeout=60,
        )
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["url"].startswith("http")
        assert d["session_id"]
        # status endpoint
        s = requests.get(f"{API}/payments/status/{d['session_id']}", headers=_auth(user_token), timeout=60)
        assert s.status_code == 200, s.text
        body = s.json()
        assert "payment_status" in body and "status" in body

    def test_checkout_already_premium(self, admin_token):
        r = requests.post(
            f"{API}/payments/checkout",
            json={"origin_url": "https://example.com"},
            headers=_auth(admin_token),
            timeout=30,
        )
        assert r.status_code == 400

    def test_webhook_endpoint_reachable(self):
        # No signature → expect 4xx/5xx but NOT 404
        r = requests.post(f"{API}/webhook/stripe", data=b"{}", timeout=30)
        assert r.status_code != 404


# ---------- Health ----------
class TestHealth:
    def test_root(self):
        r = requests.get(f"{API}/", timeout=30)
        assert r.status_code == 200
        assert r.json().get("status") == "ok"
