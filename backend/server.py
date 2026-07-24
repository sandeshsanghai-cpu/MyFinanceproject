from dotenv import load_dotenv
from pathlib import Path
import os

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

import logging
import uuid
import io
import re
import base64
import asyncio
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Annotated, Any
import pytz
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Response
from fastapi.responses import StreamingResponse, JSONResponse
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr, ConfigDict, BeforeValidator
from bson import ObjectId
import bcrypt
import jwt
import httpx
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, KeepTogether
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

# Register a font that supports the ₹ (U+20B9) glyph
try:
    pdfmetrics.registerFont(TTFont("Rupee", "/usr/share/fonts/truetype/freefont/FreeSans.ttf"))
    pdfmetrics.registerFont(TTFont("Rupee-Bold", "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf"))
    RUPEE_FONT = "Rupee"
    RUPEE_FONT_BOLD = "Rupee-Bold"
except Exception:
    RUPEE_FONT = "Helvetica"
    RUPEE_FONT_BOLD = "Helvetica-Bold"

# ---------- MongoDB ----------
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# ---------- App & Router ----------
app = FastAPI(title="CRM Finance & Expense API")
api = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# ---------- Constants ----------
JWT_ALG = "HS256"
ROLES = {"super_admin", "admin", "user"}
PAYMENT_MODES = {"Cash", "UPI", "Bank Transfer", "Card"}
DENOMINATIONS = [500, 200, 100, 50, 20, 10]


# ---------- Helpers ----------
def jwt_secret() -> str:
    return os.environ["JWT_SECRET"]


def hash_password(p: str) -> str:
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()


def verify_password(p: str, h: str) -> bool:
    try:
        return bcrypt.checkpw(p.encode(), h.encode())
    except Exception:
        return False


def create_access_token(uid: str, email: str, role: str) -> str:
    payload = {
        "sub": uid, "email": email, "role": role,
        "exp": datetime.now(timezone.utc) + timedelta(hours=12),
        "type": "access",
    }
    return jwt.encode(payload, jwt_secret(), algorithm=JWT_ALG)


def create_refresh_token(uid: str) -> str:
    payload = {"sub": uid, "type": "refresh",
               "exp": datetime.now(timezone.utc) + timedelta(days=7)}
    return jwt.encode(payload, jwt_secret(), algorithm=JWT_ALG)


def oid_str(o) -> str:
    return str(o) if o is not None else None


def clean_doc(d: dict) -> dict:
    if not d:
        return d
    d = dict(d)
    d["id"] = str(d.pop("_id"))
    d.pop("password_hash", None)
    return d


def parse_date(s: Optional[str]) -> Optional[datetime]:
    if not s:
        return None
    try:
        # accept YYYY-MM-DD or ISO
        if len(s) == 10:
            return datetime.strptime(s, "%Y-%m-%d").replace(tzinfo=timezone.utc)
        return datetime.fromisoformat(s.replace("Z", "+00:00"))
    except Exception:
        raise HTTPException(400, f"Invalid date: {s}")


def day_range(d: str) -> tuple:
    start = parse_date(d)
    end = start + timedelta(days=1)
    return start.isoformat(), end.isoformat()


async def audit(user: dict, action: str, entity: str, entity_id: str = None, meta: dict = None):
    await db.audit_logs.insert_one({
        "user_id": user["id"],
        "user_email": user["email"],
        "action": action,
        "entity": entity,
        "entity_id": entity_id,
        "meta": meta or {},
        "created_at": datetime.now(timezone.utc).isoformat(),
    })


# ---------- Auth Dependency ----------
async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        h = request.headers.get("Authorization", "")
        if h.startswith("Bearer "):
            token = h[7:]
    if not token:
        raise HTTPException(401, "Not authenticated")
    try:
        payload = jwt.decode(token, jwt_secret(), algorithms=[JWT_ALG])
        if payload.get("type") != "access":
            raise HTTPException(401, "Invalid token type")
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            raise HTTPException(401, "User not found")
        if user.get("status") == "inactive":
            raise HTTPException(403, "Account disabled")
        return clean_doc(user)
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, "Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Invalid token")


def require_role(*roles):
    async def checker(user: dict = Depends(get_current_user)):
        if user["role"] not in roles:
            raise HTTPException(403, "Insufficient permission")
        return user
    return checker


# ---------- Models ----------
class LoginIn(BaseModel):
    email: EmailStr
    password: str


class UserIn(BaseModel):
    name: str
    email: EmailStr
    password: str
    role: str = "user"
    status: str = "active"


class UserUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[EmailStr] = None
    password: Optional[str] = None
    role: Optional[str] = None
    status: Optional[str] = None


class ModuleIn(BaseModel):
    name: str
    key: str
    is_active: bool = True
    is_visible: bool = True


class ModuleUpdate(BaseModel):
    name: Optional[str] = None
    is_active: Optional[bool] = None
    is_visible: Optional[bool] = None


class CategoryIn(BaseModel):
    name: str
    status: str = "active"


class CategoryUpdate(BaseModel):
    name: Optional[str] = None
    status: Optional[str] = None


class CollectionIn(BaseModel):
    date: str  # YYYY-MM-DD (entry date)
    amount: float
    payment_mode: str
    customer_name: str
    invoice_date: Optional[str] = None  # YYYY-MM-DD; defaults to entry date
    remarks: Optional[str] = ""
    user_id: Optional[str] = None  # admin can set for another user


class CollectionUpdate(BaseModel):
    date: Optional[str] = None
    amount: Optional[float] = None
    payment_mode: Optional[str] = None
    customer_name: Optional[str] = None
    invoice_date: Optional[str] = None
    remarks: Optional[str] = None


class ExpenseIn(BaseModel):
    date: str
    category_id: str
    amount: float
    payment_mode: str = "Cash"
    description: Optional[str] = ""


class ExpenseUpdate(BaseModel):
    date: Optional[str] = None
    category_id: Optional[str] = None
    amount: Optional[float] = None
    payment_mode: Optional[str] = None
    description: Optional[str] = None


class DenominationIn(BaseModel):
    date: str
    counts: dict  # {"500": 3, "200": 2, ...}


class WhatsAppShareIn(BaseModel):
    date: str
    to_number: str  # e164 without +, or with +


class BusinessProfileIn(BaseModel):
    name: str
    address: Optional[str] = ""
    phone: Optional[str] = ""
    email: Optional[str] = ""
    logo_data_url: Optional[str] = None  # base64 data URL, may be None to keep, "" to clear


class NotificationPrefsIn(BaseModel):
    whatsapp_number: Optional[str] = None  # e.g. +91XXXXXXXXXX
    daily_summary_enabled: Optional[bool] = None
    daily_summary_time: Optional[str] = None  # "HH:MM" (IST)


# ---------- Startup ----------
DEFAULT_MODULES = [
    {"name": "Dashboard", "key": "dashboard"},
    {"name": "Finance / Collections", "key": "collections"},
    {"name": "Expenses", "key": "expenses"},
    {"name": "Daily Sheet", "key": "daily_sheet"},
    {"name": "Reports", "key": "reports"},
    {"name": "Users", "key": "users"},
    {"name": "Categories", "key": "categories"},
    {"name": "Modules", "key": "modules"},
    {"name": "Audit Logs", "key": "audit_logs"},
]

DEFAULT_CATEGORIES = ["Rent", "Salaries", "Utilities", "Supplies", "Travel", "Marketing", "Miscellaneous"]


@app.on_event("startup")
async def startup():
    # indexes
    await db.users.create_index("email", unique=True)
    await db.modules.create_index("key", unique=True)
    await db.expense_categories.create_index("name", unique=True)
    await db.collections.create_index([("date", 1)])
    await db.expenses.create_index([("date", 1)])
    await db.denominations.create_index([("user_id", 1), ("date", 1)])
    await _ensure_indexes_inv()

    # seed super admin
    admin_email = os.environ.get("ADMIN_EMAIL", "admin@crm.com").lower()
    admin_pw = os.environ.get("ADMIN_PASSWORD", "Admin@123")
    existing = await db.users.find_one({"email": admin_email})
    if not existing:
        await db.users.insert_one({
            "name": "Super Admin",
            "email": admin_email,
            "password_hash": hash_password(admin_pw),
            "role": "super_admin",
            "status": "active",
            "created_at": datetime.now(timezone.utc).isoformat(),
        })
        logger.info(f"Seeded super_admin: {admin_email}")

    # seed modules
    for m in DEFAULT_MODULES:
        await db.modules.update_one(
            {"key": m["key"]},
            {"$setOnInsert": {**m, "is_active": True, "is_visible": True,
                              "created_at": datetime.now(timezone.utc).isoformat()}},
            upsert=True,
        )

    # seed categories
    for name in DEFAULT_CATEGORIES:
        await db.expense_categories.update_one(
            {"name": name},
            {"$setOnInsert": {"name": name, "status": "active",
                              "created_at": datetime.now(timezone.utc).isoformat()}},
            upsert=True,
        )


@app.on_event("shutdown")
async def shutdown():
    client.close()


# ---------- Auth Routes ----------
@api.post("/auth/login")
async def login(data: LoginIn, response: Response):
    email = data.email.lower()
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(data.password, user["password_hash"]):
        raise HTTPException(401, "Invalid email or password")
    if user.get("status") == "inactive":
        raise HTTPException(403, "Account disabled")
    uid = str(user["_id"])
    at = create_access_token(uid, email, user["role"])
    rt = create_refresh_token(uid)
    response.set_cookie("access_token", at, httponly=True, secure=True, samesite="none", max_age=43200, path="/")
    response.set_cookie("refresh_token", rt, httponly=True, secure=True, samesite="none", max_age=604800, path="/")
    return {"user": clean_doc(user), "token": at}


@api.post("/auth/logout")
async def logout(response: Response, user: dict = Depends(get_current_user)):
    response.delete_cookie("access_token", path="/")
    response.delete_cookie("refresh_token", path="/")
    return {"ok": True}


@api.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return user


@api.post("/auth/refresh")
async def refresh(request: Request, response: Response):
    rt = request.cookies.get("refresh_token")
    if not rt:
        raise HTTPException(401, "No refresh token")
    try:
        payload = jwt.decode(rt, jwt_secret(), algorithms=[JWT_ALG])
        if payload.get("type") != "refresh":
            raise HTTPException(401, "Invalid token type")
        user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
        if not user:
            raise HTTPException(401, "User not found")
        at = create_access_token(str(user["_id"]), user["email"], user["role"])
        response.set_cookie("access_token", at, httponly=True, secure=True, samesite="none", max_age=43200, path="/")
        return {"ok": True}
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Invalid refresh token")


# ---------- User Management ----------
@api.get("/users")
async def list_users(user: dict = Depends(require_role("super_admin", "admin"))):
    docs = await db.users.find({}).sort("created_at", -1).to_list(1000)
    return [clean_doc(d) for d in docs]


@api.post("/users")
async def create_user(body: UserIn, user: dict = Depends(require_role("super_admin", "admin"))):
    if body.role not in ROLES:
        raise HTTPException(400, "Invalid role")
    if body.role == "super_admin" and user["role"] != "super_admin":
        raise HTTPException(403, "Only super_admin can create super_admin")
    email = body.email.lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(400, "Email already exists")
    doc = {
        "name": body.name, "email": email,
        "password_hash": hash_password(body.password),
        "role": body.role, "status": body.status,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    res = await db.users.insert_one(doc)
    new_id = str(res.inserted_id)
    await audit(user, "create", "user", new_id, {"email": email, "role": body.role})
    doc["_id"] = res.inserted_id
    return clean_doc(doc)


@api.put("/users/{uid}")
async def update_user(uid: str, body: UserUpdate, user: dict = Depends(require_role("super_admin", "admin"))):
    updates = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    if "role" in updates:
        if updates["role"] not in ROLES:
            raise HTTPException(400, "Invalid role")
        if updates["role"] == "super_admin" and user["role"] != "super_admin":
            raise HTTPException(403, "Only super_admin can grant super_admin")
    if "email" in updates:
        updates["email"] = updates["email"].lower()
    if "password" in updates:
        updates["password_hash"] = hash_password(updates.pop("password"))
    res = await db.users.update_one({"_id": ObjectId(uid)}, {"$set": updates})
    if res.matched_count == 0:
        raise HTTPException(404, "User not found")
    await audit(user, "update", "user", uid, updates)
    doc = await db.users.find_one({"_id": ObjectId(uid)})
    return clean_doc(doc)


@api.delete("/users/{uid}")
async def delete_user(uid: str, user: dict = Depends(require_role("super_admin", "admin"))):
    if uid == user["id"]:
        raise HTTPException(400, "Cannot delete yourself")
    target = await db.users.find_one({"_id": ObjectId(uid)})
    if not target:
        raise HTTPException(404, "User not found")
    if target.get("role") == "super_admin" and user["role"] != "super_admin":
        raise HTTPException(403, "Only super_admin can delete super_admin")
    await db.users.delete_one({"_id": ObjectId(uid)})
    await audit(user, "delete", "user", uid, {"email": target.get("email")})
    return {"ok": True}


# ---------- Modules ----------
@api.get("/modules")
async def list_modules(user: dict = Depends(get_current_user)):
    docs = await db.modules.find({}).to_list(1000)
    return [clean_doc(d) for d in docs]


@api.put("/modules/{mid}")
async def update_module(mid: str, body: ModuleUpdate, user: dict = Depends(require_role("super_admin"))):
    updates = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    res = await db.modules.update_one({"_id": ObjectId(mid)}, {"$set": updates})
    if res.matched_count == 0:
        raise HTTPException(404, "Module not found")
    await audit(user, "update", "module", mid, updates)
    doc = await db.modules.find_one({"_id": ObjectId(mid)})
    return clean_doc(doc)


@api.post("/modules")
async def create_module(body: ModuleIn, user: dict = Depends(require_role("super_admin"))):
    if await db.modules.find_one({"key": body.key}):
        raise HTTPException(400, "Module key already exists")
    doc = body.model_dump()
    doc["created_at"] = datetime.now(timezone.utc).isoformat()
    res = await db.modules.insert_one(doc)
    doc["_id"] = res.inserted_id
    await audit(user, "create", "module", str(res.inserted_id), {"key": body.key})
    return clean_doc(doc)


@api.delete("/modules/{mid}")
async def delete_module(mid: str, user: dict = Depends(require_role("super_admin"))):
    res = await db.modules.delete_one({"_id": ObjectId(mid)})
    if res.deleted_count == 0:
        raise HTTPException(404, "Module not found")
    await audit(user, "delete", "module", mid, {})
    return {"ok": True}


# ---------- Categories ----------
@api.get("/categories")
async def list_categories(user: dict = Depends(get_current_user)):
    docs = await db.expense_categories.find({}).sort("name", 1).to_list(1000)
    return [clean_doc(d) for d in docs]


@api.post("/categories")
async def create_category(body: CategoryIn, user: dict = Depends(require_role("super_admin"))):
    if await db.expense_categories.find_one({"name": body.name}):
        raise HTTPException(400, "Category name already exists")
    doc = {"name": body.name, "status": body.status,
           "created_at": datetime.now(timezone.utc).isoformat()}
    res = await db.expense_categories.insert_one(doc)
    doc["_id"] = res.inserted_id
    await audit(user, "create", "category", str(res.inserted_id), {"name": body.name})
    return clean_doc(doc)


@api.put("/categories/{cid}")
async def update_category(cid: str, body: CategoryUpdate, user: dict = Depends(require_role("super_admin"))):
    updates = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    res = await db.expense_categories.update_one({"_id": ObjectId(cid)}, {"$set": updates})
    if res.matched_count == 0:
        raise HTTPException(404, "Category not found")
    await audit(user, "update", "category", cid, updates)
    doc = await db.expense_categories.find_one({"_id": ObjectId(cid)})
    return clean_doc(doc)


@api.delete("/categories/{cid}")
async def delete_category(cid: str, user: dict = Depends(require_role("super_admin"))):
    res = await db.expense_categories.delete_one({"_id": ObjectId(cid)})
    if res.deleted_count == 0:
        raise HTTPException(404, "Category not found")
    await audit(user, "delete", "category", cid, {})
    return {"ok": True}


# ---------- Collections ----------
def _visibility_filter(user: dict) -> dict:
    if user["role"] in ("super_admin", "admin"):
        return {}
    return {"user_id": user["id"]}


@api.get("/collections")
async def list_collections(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    user_id: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    q = _visibility_filter(user)
    if user_id and user["role"] in ("super_admin", "admin"):
        q["user_id"] = user_id
    if date_from or date_to:
        rng = {}
        if date_from:
            rng["$gte"] = parse_date(date_from).isoformat()
        if date_to:
            rng["$lt"] = (parse_date(date_to) + timedelta(days=1)).isoformat()
        q["date"] = rng
    docs = await db.collections.find(q).sort("date", -1).to_list(2000)
    # enrich with user name
    user_ids = list({d["user_id"] for d in docs})
    users = {}
    if user_ids:
        for u in await db.users.find({"_id": {"$in": [ObjectId(x) for x in user_ids]}}).to_list(1000):
            users[str(u["_id"])] = u.get("name")
    result = []
    for d in docs:
        c = clean_doc(d)
        c["user_name"] = users.get(c["user_id"], "—")
        result.append(c)
    return result


@api.post("/collections")
async def create_collection(body: CollectionIn, user: dict = Depends(get_current_user)):
    if body.payment_mode not in PAYMENT_MODES:
        raise HTTPException(400, "Invalid payment mode")
    dt = parse_date(body.date)
    inv_dt = parse_date(body.invoice_date) if body.invoice_date else dt
    uid = body.user_id if (body.user_id and user["role"] in ("super_admin", "admin")) else user["id"]
    doc = {
        "user_id": uid, "date": dt.isoformat(),
        "amount": float(body.amount),
        "payment_mode": body.payment_mode,
        "customer_name": (body.customer_name or "").strip(),
        "invoice_date": inv_dt.isoformat(),
        "remarks": body.remarks or "",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "created_by": user["id"],
    }
    res = await db.collections.insert_one(doc)
    doc["_id"] = res.inserted_id
    await audit(user, "create", "collection", str(res.inserted_id), {"amount": body.amount, "customer": doc["customer_name"]})
    return clean_doc(doc)


@api.put("/collections/{cid}")
async def update_collection(cid: str, body: CollectionUpdate, user: dict = Depends(get_current_user)):
    existing = await db.collections.find_one({"_id": ObjectId(cid)})
    if not existing:
        raise HTTPException(404, "Not found")
    if user["role"] == "user" and existing["user_id"] != user["id"]:
        raise HTTPException(403, "Forbidden")
    updates = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    if "date" in updates:
        updates["date"] = parse_date(updates["date"]).isoformat()
    if "invoice_date" in updates:
        updates["invoice_date"] = parse_date(updates["invoice_date"]).isoformat()
    if "payment_mode" in updates and updates["payment_mode"] not in PAYMENT_MODES:
        raise HTTPException(400, "Invalid payment mode")
    if "amount" in updates:
        updates["amount"] = float(updates["amount"])
    await db.collections.update_one({"_id": ObjectId(cid)}, {"$set": updates})
    await audit(user, "update", "collection", cid, updates)
    doc = await db.collections.find_one({"_id": ObjectId(cid)})
    return clean_doc(doc)


@api.delete("/collections/{cid}")
async def delete_collection(cid: str, user: dict = Depends(get_current_user)):
    existing = await db.collections.find_one({"_id": ObjectId(cid)})
    if not existing:
        raise HTTPException(404, "Not found")
    if user["role"] == "user" and existing["user_id"] != user["id"]:
        raise HTTPException(403, "Forbidden")
    await db.collections.delete_one({"_id": ObjectId(cid)})
    await audit(user, "delete", "collection", cid, {})
    return {"ok": True}


# ---------- Expenses ----------
@api.get("/expenses")
async def list_expenses(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    category_id: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    q = _visibility_filter(user)
    if category_id:
        q["category_id"] = category_id
    if date_from or date_to:
        rng = {}
        if date_from:
            rng["$gte"] = parse_date(date_from).isoformat()
        if date_to:
            rng["$lt"] = (parse_date(date_to) + timedelta(days=1)).isoformat()
        q["date"] = rng
    docs = await db.expenses.find(q).sort("date", -1).to_list(2000)
    # enrich
    cat_ids = list({d.get("category_id") for d in docs if d.get("category_id")})
    cats = {}
    if cat_ids:
        for c in await db.expense_categories.find({"_id": {"$in": [ObjectId(x) for x in cat_ids]}}).to_list(1000):
            cats[str(c["_id"])] = c.get("name")
    user_ids = list({d["user_id"] for d in docs})
    users = {}
    if user_ids:
        for u in await db.users.find({"_id": {"$in": [ObjectId(x) for x in user_ids]}}).to_list(1000):
            users[str(u["_id"])] = u.get("name")
    result = []
    for d in docs:
        e = clean_doc(d)
        e["category_name"] = cats.get(e.get("category_id"), "—")
        e["user_name"] = users.get(e["user_id"], "—")
        result.append(e)
    return result


@api.post("/expenses")
async def create_expense(body: ExpenseIn, user: dict = Depends(get_current_user)):
    cat = await db.expense_categories.find_one({"_id": ObjectId(body.category_id)})
    if not cat:
        raise HTTPException(400, "Invalid category")
    if body.payment_mode not in PAYMENT_MODES:
        raise HTTPException(400, "Invalid payment mode")
    dt = parse_date(body.date)
    doc = {
        "user_id": user["id"], "date": dt.isoformat(),
        "category_id": body.category_id,
        "amount": float(body.amount),
        "payment_mode": body.payment_mode,
        "description": body.description or "",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    res = await db.expenses.insert_one(doc)
    doc["_id"] = res.inserted_id
    await audit(user, "create", "expense", str(res.inserted_id), {"amount": body.amount, "mode": body.payment_mode})
    return clean_doc(doc)


@api.put("/expenses/{eid}")
async def update_expense(eid: str, body: ExpenseUpdate, user: dict = Depends(get_current_user)):
    existing = await db.expenses.find_one({"_id": ObjectId(eid)})
    if not existing:
        raise HTTPException(404, "Not found")
    if user["role"] == "user" and existing["user_id"] != user["id"]:
        raise HTTPException(403, "Forbidden")
    updates = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    if "date" in updates:
        updates["date"] = parse_date(updates["date"]).isoformat()
    if "amount" in updates:
        updates["amount"] = float(updates["amount"])
    if "payment_mode" in updates and updates["payment_mode"] not in PAYMENT_MODES:
        raise HTTPException(400, "Invalid payment mode")
    await db.expenses.update_one({"_id": ObjectId(eid)}, {"$set": updates})
    await audit(user, "update", "expense", eid, updates)
    doc = await db.expenses.find_one({"_id": ObjectId(eid)})
    return clean_doc(doc)


@api.delete("/expenses/{eid}")
async def delete_expense(eid: str, user: dict = Depends(get_current_user)):
    existing = await db.expenses.find_one({"_id": ObjectId(eid)})
    if not existing:
        raise HTTPException(404, "Not found")
    if user["role"] == "user" and existing["user_id"] != user["id"]:
        raise HTTPException(403, "Forbidden")
    await db.expenses.delete_one({"_id": ObjectId(eid)})
    await audit(user, "delete", "expense", eid, {})
    return {"ok": True}


# ---------- Dashboard ----------
@api.get("/dashboard/summary")
async def dashboard_summary(user: dict = Depends(get_current_user)):
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    start, end = day_range(today)
    q = _visibility_filter(user)
    q_today_col = {**q, "date": {"$gte": start, "$lt": end}}
    q_today_exp = {**q, "date": {"$gte": start, "$lt": end}}
    col_docs = await db.collections.find(q_today_col).to_list(2000)
    exp_docs = await db.expenses.find(q_today_exp).to_list(2000)
    today_collection = sum(d["amount"] for d in col_docs)
    today_expense = sum(d["amount"] for d in exp_docs)
    mode_wise = {}
    for d in col_docs:
        mode_wise[d["payment_mode"]] = mode_wise.get(d["payment_mode"], 0) + d["amount"]

    # 7 day trend
    trend = []
    for i in range(6, -1, -1):
        day = (datetime.now(timezone.utc) - timedelta(days=i)).strftime("%Y-%m-%d")
        s, e = day_range(day)
        qc = {**q, "date": {"$gte": s, "$lt": e}}
        qe = {**q, "date": {"$gte": s, "$lt": e}}
        c_docs = await db.collections.find(qc).to_list(2000)
        e_docs = await db.expenses.find(qe).to_list(2000)
        trend.append({
            "date": day,
            "collection": sum(x["amount"] for x in c_docs),
            "expense": sum(x["amount"] for x in e_docs),
        })

    # month summary (last 6 months)
    monthly = []
    now = datetime.now(timezone.utc)
    for i in range(5, -1, -1):
        m = (now.month - i - 1) % 12 + 1
        y = now.year + ((now.month - i - 1) // 12)
        start_m = datetime(y, m, 1, tzinfo=timezone.utc)
        if m == 12:
            end_m = datetime(y + 1, 1, 1, tzinfo=timezone.utc)
        else:
            end_m = datetime(y, m + 1, 1, tzinfo=timezone.utc)
        qc = {**q, "date": {"$gte": start_m.isoformat(), "$lt": end_m.isoformat()}}
        qe = {**q, "date": {"$gte": start_m.isoformat(), "$lt": end_m.isoformat()}}
        c_docs = await db.collections.find(qc).to_list(5000)
        e_docs = await db.expenses.find(qe).to_list(5000)
        monthly.append({
            "month": start_m.strftime("%b %Y"),
            "collection": sum(x["amount"] for x in c_docs),
            "expense": sum(x["amount"] for x in e_docs),
        })

    return {
        "today_collection": today_collection,
        "today_expense": today_expense,
        "net_balance": today_collection - today_expense,
        "mode_wise": mode_wise,
        "trend": trend,
        "monthly": monthly,
        "count_collections_today": len(col_docs),
        "count_expenses_today": len(exp_docs),
    }


# ---------- Daily Sheet ----------
@api.get("/daily-sheet")
async def daily_sheet(date: str, user: dict = Depends(get_current_user)):
    start, end = day_range(date)
    q_col = {**_visibility_filter(user), "date": {"$gte": start, "$lt": end}}
    q_exp = {**_visibility_filter(user), "date": {"$gte": start, "$lt": end}}
    cols = await db.collections.find(q_col).to_list(2000)
    exps = await db.expenses.find(q_exp).to_list(2000)
    mode_wise = {}
    for d in cols:
        mode_wise[d["payment_mode"]] = mode_wise.get(d["payment_mode"], 0) + d["amount"]
    expense_mode_wise = {}
    for d in exps:
        m = d.get("payment_mode", "Cash")
        expense_mode_wise[m] = expense_mode_wise.get(m, 0) + d["amount"]
    # categorize expenses
    cat_ids = list({d.get("category_id") for d in exps if d.get("category_id")})
    cat_names = {}
    if cat_ids:
        for c in await db.expense_categories.find({"_id": {"$in": [ObjectId(x) for x in cat_ids]}}).to_list(1000):
            cat_names[str(c["_id"])] = c.get("name")
    cat_wise = {}
    for d in exps:
        n = cat_names.get(d.get("category_id"), "Uncategorized")
        cat_wise[n] = cat_wise.get(n, 0) + d["amount"]

    denom = await db.denominations.find_one({"user_id": user["id"], "date": date})
    counts = denom["counts"] if denom else {str(d): 0 for d in DENOMINATIONS}

    # enrich expenses with category_name
    exp_out = []
    for d in exps:
        e = clean_doc(d)
        e["category_name"] = cat_names.get(e.get("category_id"), "Uncategorized")
        e.setdefault("payment_mode", "Cash")
        exp_out.append(e)

    return {
        "date": date,
        "user": {"id": user["id"], "name": user["name"]},
        "total_collection": sum(d["amount"] for d in cols),
        "total_expense": sum(d["amount"] for d in exps),
        "mode_wise": mode_wise,
        "expense_mode_wise": expense_mode_wise,
        "cash_expense": expense_mode_wise.get("Cash", 0),
        "category_wise": cat_wise,
        "denominations": counts,
        "collections": [clean_doc(d) for d in cols],
        "expenses": exp_out,
    }


@api.post("/daily-sheet/denominations")
async def save_denominations(body: DenominationIn, user: dict = Depends(get_current_user)):
    # validate keys
    for k in body.counts.keys():
        if int(k) not in DENOMINATIONS:
            raise HTTPException(400, f"Invalid denomination: {k}")
    await db.denominations.update_one(
        {"user_id": user["id"], "date": body.date},
        {"$set": {"user_id": user["id"], "date": body.date,
                  "counts": {k: int(v) for k, v in body.counts.items()},
                  "updated_at": datetime.now(timezone.utc).isoformat()}},
        upsert=True,
    )
    return {"ok": True}


# ---------- Reports & PDF ----------
@api.get("/reports")
async def reports(
    date_from: str,
    date_to: str,
    kind: str = "combined",  # collection | expense | combined
    user: dict = Depends(require_role("super_admin", "admin")),
):
    start = parse_date(date_from).isoformat()
    end = (parse_date(date_to) + timedelta(days=1)).isoformat()
    rng = {"date": {"$gte": start, "$lt": end}}

    result: dict = {"date_from": date_from, "date_to": date_to, "kind": kind}
    if kind in ("collection", "combined"):
        cols = await db.collections.find(rng).sort("date", -1).to_list(5000)
        uids = list({d["user_id"] for d in cols})
        users = {}
        if uids:
            for u in await db.users.find({"_id": {"$in": [ObjectId(x) for x in uids]}}).to_list(1000):
                users[str(u["_id"])] = u.get("name")
        c_list = []
        for d in cols:
            item = clean_doc(d)
            item["user_name"] = users.get(item["user_id"], "—")
            c_list.append(item)
        result["collections"] = c_list
        result["total_collection"] = sum(d["amount"] for d in cols)
    if kind in ("expense", "combined"):
        exps = await db.expenses.find(rng).sort("date", -1).to_list(5000)
        cat_ids = list({d.get("category_id") for d in exps if d.get("category_id")})
        cats = {}
        if cat_ids:
            for c in await db.expense_categories.find({"_id": {"$in": [ObjectId(x) for x in cat_ids]}}).to_list(1000):
                cats[str(c["_id"])] = c.get("name")
        e_list = []
        for d in exps:
            item = clean_doc(d)
            item["category_name"] = cats.get(item.get("category_id"), "—")
            e_list.append(item)
        result["expenses"] = e_list
        result["total_expense"] = sum(d["amount"] for d in exps)
    if kind == "combined":
        result["net"] = result.get("total_collection", 0) - result.get("total_expense", 0)
    return result


def _rupee(n: float) -> str:
    return f"\u20b9{n:,.2f}"


def _base_styles():
    styles = getSampleStyleSheet()
    styles["Normal"].fontName = RUPEE_FONT
    styles["Heading1"].fontName = RUPEE_FONT_BOLD
    styles["Heading2"].fontName = RUPEE_FONT_BOLD
    styles["Heading3"].fontName = RUPEE_FONT_BOLD
    return styles


def _table_style(header_bg="#002FA7", header_fg="white"):
    return TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor(header_bg)),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#ffffff") if header_fg == "white" else colors.HexColor(header_fg)),
        ("FONTNAME", (0, 0), (-1, 0), RUPEE_FONT_BOLD),
        ("FONTNAME", (0, 1), (-1, -1), RUPEE_FONT),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#e5e7eb")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f9fafb")]),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (-1, 0), (-1, -1), "RIGHT"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ])


@api.get("/reports/pdf")
async def report_pdf(
    date_from: str,
    date_to: str,
    kind: str = "combined",
    user: dict = Depends(require_role("super_admin", "admin")),
):
    data = await reports(date_from, date_to, kind, user)  # type: ignore
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, topMargin=18 * mm, bottomMargin=18 * mm,
                            leftMargin=15 * mm, rightMargin=15 * mm)
    styles = _base_styles()
    title_style = ParagraphStyle("title", parent=styles["Heading1"], fontSize=18,
                                 fontName=RUPEE_FONT_BOLD, textColor=colors.HexColor("#002FA7"))
    subtitle = ParagraphStyle("sub", parent=styles["Normal"], fontSize=10,
                              fontName=RUPEE_FONT, textColor=colors.HexColor("#71717a"))
    story = []
    story.append(Paragraph("CRM Finance Report", title_style))
    story.append(Paragraph(f"Period: {date_from} to {date_to} &nbsp;•&nbsp; Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}", subtitle))
    story.append(Spacer(1, 12))

    def build_table(header, rows):
        t = Table([header] + rows, repeatRows=1)
        t.setStyle(_table_style())
        return t

    if kind in ("collection", "combined"):
        story.append(Paragraph("Collections", styles["Heading2"]))
        rows = []
        for c in data.get("collections", []):
            rows.append([c["date"][:10], c.get("user_name", ""), c["payment_mode"], c.get("remarks", "") or "-", _rupee(c["amount"])])
        rows.append(["", "", "", "TOTAL", _rupee(data.get("total_collection", 0))])
        story.append(build_table(["Date", "User", "Mode", "Remarks", "Amount"], rows))
        story.append(Spacer(1, 14))

    if kind in ("expense", "combined"):
        story.append(Paragraph("Expenses", styles["Heading2"]))
        rows = []
        for e in data.get("expenses", []):
            rows.append([e["date"][:10], e.get("category_name", ""), e.get("description", "") or "-", _rupee(e["amount"])])
        rows.append(["", "", "TOTAL", _rupee(data.get("total_expense", 0))])
        story.append(build_table(["Date", "Category", "Description", "Amount"], rows))
        story.append(Spacer(1, 14))

    if kind == "combined":
        story.append(Paragraph(
            f"<b>Net Balance:</b> {_rupee(data.get('net', 0))}",
            ParagraphStyle("net", parent=styles["Normal"], fontSize=13,
                           fontName=RUPEE_FONT_BOLD, textColor=colors.HexColor("#059669"))
        ))

    doc.build(story)
    buf.seek(0)
    fname = f"report_{date_from}_to_{date_to}.pdf"
    return StreamingResponse(buf, media_type="application/pdf",
                             headers={"Content-Disposition": f"attachment; filename={fname}"})


@api.get("/daily-sheet/pdf")
async def daily_sheet_pdf(date: str, user: dict = Depends(get_current_user)):
    data = await daily_sheet(date, user)  # type: ignore
    bp = await get_business_profile()

    cash_collection = data["mode_wise"].get("Cash", 0)
    cash_expense = data.get("cash_expense", 0)
    expected_cash = cash_collection - cash_expense
    denom_total = sum(int(k) * int(v) for k, v in (data.get("denominations") or {}).items())
    diff = denom_total - expected_cash
    status = "TALLIED" if abs(diff) < 0.005 else ("EXCESS" if diff > 0 else "SHORT")
    other_modes = ["UPI", "Bank Transfer", "Card"]

    buf = io.BytesIO()
    pdf = SimpleDocTemplate(buf, pagesize=A4, topMargin=8 * mm, bottomMargin=8 * mm,
                            leftMargin=8 * mm, rightMargin=8 * mm, title=f"Daily Sheet {date}")
    styles = _base_styles()
    h1 = ParagraphStyle("h1", parent=styles["Heading1"], fontSize=13,
                        fontName=RUPEE_FONT_BOLD, textColor=colors.HexColor("#09090b"),
                        leading=15)
    h2 = ParagraphStyle("h2", parent=styles["Heading2"], fontSize=9,
                        fontName=RUPEE_FONT_BOLD, textColor=colors.HexColor("#09090b"),
                        spaceBefore=2, spaceAfter=2, leading=11)
    small = ParagraphStyle("small", parent=styles["Normal"], fontSize=7,
                           fontName=RUPEE_FONT, textColor=colors.HexColor("#71717a"))

    story = []
    # Business header (logo + company name/address) + Title

    def _compact(ts, fs=7):
        """Override _table_style paddings/font to fit A4 single page."""
        ts.add("FONTSIZE", (0, 0), (-1, -1), fs)
        ts.add("LEFTPADDING", (0, 0), (-1, -1), 3)
        ts.add("RIGHTPADDING", (0, 0), (-1, -1), 3)
        ts.add("TOPPADDING", (0, 0), (-1, -1), 2)
        ts.add("BOTTOMPADDING", (0, 0), (-1, -1), 2)
        return ts

    from reportlab.platypus import Image as RLImage
    logo_flow = None
    if bp.get("logo_data_url") and "," in bp["logo_data_url"]:
        try:
            b64 = bp["logo_data_url"].split(",", 1)[1]
            raw = base64.b64decode(b64)
            logo_flow = RLImage(io.BytesIO(raw), width=22 * mm, height=22 * mm, kind="proportional")
        except Exception:
            logo_flow = None

    biz_html = (
        f"<font size=13 name='{RUPEE_FONT_BOLD}'>{bp['name']}</font>"
        + (f"<br/><font size=8 color='#71717a'>{bp['address']}</font>" if bp.get("address") else "")
        + (f"<br/><font size=8 color='#71717a'>{bp['phone']}{'  '+bp['email'] if bp.get('email') else ''}</font>"
           if bp.get("phone") or bp.get("email") else "")
    )
    biz_para = Paragraph(biz_html, ParagraphStyle("biz", parent=styles["Normal"], fontName=RUPEE_FONT))
    right_para = Paragraph(
        f"<font size=11 name='{RUPEE_FONT_BOLD}'>Daily Collection Sheet</font><br/>"
        f"<font size=9 color='#71717a'>{data['user']['name']} &nbsp;•&nbsp; {date}</font>",
        ParagraphStyle("hr", parent=styles["Normal"], fontName=RUPEE_FONT, alignment=2),
    )
    if logo_flow:
        header_tbl = Table(
            [[logo_flow, biz_para, right_para]],
            colWidths=[20 * mm, 100 * mm, 74 * mm],
        )
    else:
        header_tbl = Table(
            [[biz_para, right_para]],
            colWidths=[120 * mm, 74 * mm],
        )
    header_tbl.setStyle(TableStyle([
        ("LINEBELOW", (0, 0), (-1, -1), 1, colors.HexColor("#09090b")),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    story.append(header_tbl)
    story.append(Spacer(1, 3))

    # Collections table
    story.append(Paragraph("Collections", h2))
    rows = [["#", "Customer / Party", "Invoice Date", "Mode", "Remarks", "Amount"]]
    for i, c in enumerate(data.get("collections", []), 1):
        rows.append([
            str(i),
            c.get("customer_name") or "-",
            (c.get("invoice_date") or c["date"])[:10],
            c.get("payment_mode", ""),
            (c.get("remarks") or "-")[:60],
            _rupee(c["amount"]),
        ])
    if len(rows) == 1:
        rows.append(["", "No collections recorded", "", "", "", ""])
    rows.append(["", "", "", "", "TOTAL", _rupee(data["total_collection"])])
    t = Table(rows, colWidths=[7 * mm, 55 * mm, 22 * mm, 22 * mm, 60 * mm, 28 * mm], repeatRows=1)
    ts = _table_style()
    _compact(ts, fs=7)
    ts.add("FONTNAME", (0, -1), (-1, -1), RUPEE_FONT_BOLD)
    ts.add("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#f4f4f5"))
    t.setStyle(ts)
    story.append(t)

    # Mode-wise summary strip
    story.append(Spacer(1, 3))
    strip_rows = [["Cash", "UPI", "Bank Transfer", "Card"],
                  [_rupee(data["mode_wise"].get(m, 0)) for m in ["Cash", "UPI", "Bank Transfer", "Card"]]]
    strip = Table(strip_rows, colWidths=[48 * mm] * 4)
    strip.setStyle(TableStyle([
        ("FONTNAME", (0, 0), (-1, 0), RUPEE_FONT),
        ("FONTNAME", (0, 1), (-1, 1), RUPEE_FONT_BOLD),
        ("FONTSIZE", (0, 0), (-1, 0), 7),
        ("FONTSIZE", (0, 1), (-1, 1), 9),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#71717a")),
        ("BOX", (0, 0), (0, -1), 0.6, colors.HexColor("#10B981")),
        ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#ecfdf5")),
        ("BOX", (1, 0), (-1, -1), 0.3, colors.HexColor("#e5e7eb")),
        ("ALIGN", (0, 0), (-1, -1), "LEFT"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
    ]))
    story.append(strip)

    # Expenses (category-wise)
    story.append(Spacer(1, 4))
    story.append(Paragraph("Expenses (Category-wise)", h2))
    exp_rows = [["Category / Description", "Mode", "Amount"]]
    # group by category
    groups = {}
    for e in data.get("expenses", []):
        key = e.get("category_name", "Uncategorized")
        groups.setdefault(key, []).append(e)
    if not groups:
        exp_rows.append(["No expenses recorded", "", ""])
    for cat, items in groups.items():
        subtotal = sum(x["amount"] for x in items)
        exp_rows.append([f"{cat}", "", _rupee(subtotal)])
        for e in items:
            exp_rows.append([
                f"    {e.get('description') or '(no remark)'}",
                e.get("payment_mode", "Cash"),
                _rupee(e["amount"]),
            ])
    exp_rows.append(["TOTAL EXPENSES", "", _rupee(data["total_expense"])])
    et = Table(exp_rows, colWidths=[130 * mm, 25 * mm, 39 * mm], repeatRows=1)
    ets = _table_style()
    _compact(ets, fs=7)
    # highlight category rows
    for i, row in enumerate(exp_rows):
        if i == 0:
            continue
        if row[0] and not row[0].startswith("    ") and row[0] != "TOTAL EXPENSES" and row[0] != "No expenses recorded":
            ets.add("FONTNAME", (0, i), (-1, i), RUPEE_FONT_BOLD)
            ets.add("BACKGROUND", (0, i), (-1, i), colors.HexColor("#fee2e2"))
            ets.add("TEXTCOLOR", (0, i), (-1, i), colors.HexColor("#DC2626"))
        elif row[0] == "TOTAL EXPENSES":
            ets.add("FONTNAME", (0, i), (-1, i), RUPEE_FONT_BOLD)
            ets.add("BACKGROUND", (0, i), (-1, i), colors.HexColor("#f4f4f5"))
    et.setStyle(ets)
    story.append(et)

    # Summary cards (Net / Expected Cash)
    story.append(Spacer(1, 4))
    summary = Table(
        [[
            Paragraph(
                f"<font color='#71717a' size=7>OVERALL NET</font><br/>"
                f"<font color='#71717a' size=6>Total Coll − Total Exp</font><br/>"
                f"<font size=11 color='{'#059669' if (data['total_collection']-data['total_expense'])>=0 else '#DC2626'}'><b>"
                f"{_rupee(data['total_collection']-data['total_expense'])}</b></font>",
                ParagraphStyle("box", parent=styles["Normal"], fontName=RUPEE_FONT),
            ),
            Paragraph(
                f"<font color='#71717a' size=7>EXPECTED CASH IN HAND</font><br/>"
                f"<font color='#71717a' size=6>{_rupee(cash_collection)} − {_rupee(cash_expense)}</font><br/>"
                f"<font size=11><b>{_rupee(expected_cash)}</b></font>",
                ParagraphStyle("box", parent=styles["Normal"], fontName=RUPEE_FONT),
            ),
        ]],
        colWidths=[97 * mm, 97 * mm],
    )
    summary.setStyle(TableStyle([
        ("BOX", (0, 0), (0, -1), 0.4, colors.HexColor("#e5e7eb")),
        ("BOX", (1, 0), (1, -1), 1.2, colors.HexColor("#09090b")),
        ("BACKGROUND", (1, 0), (1, -1), colors.HexColor("#f9fafb")),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(summary)

    # Cash Denomination + Reconciliation side-by-side (denom left, recon right)
    story.append(Spacer(1, 4))

    # Build denomination sub-table
    d_rows = [["Denom", "Count", "Total"]]
    counts = data.get("denominations") or {}
    for d in DENOMINATIONS:
        c = int(counts.get(str(d), 0) or 0)
        d_rows.append([f"\u20b9 {d}", str(c), _rupee(d * c)])
    d_rows.append(["Denom Total", "", _rupee(denom_total)])
    denom_tbl = Table(d_rows, colWidths=[22 * mm, 18 * mm, 32 * mm], repeatRows=1)
    dts = _table_style()
    _compact(dts, fs=7)
    dts.add("FONTNAME", (0, -1), (-1, -1), RUPEE_FONT_BOLD)
    dts.add("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#f4f4f5"))
    denom_tbl.setStyle(dts)

    # Build reconciliation sub-table
    tone = {"TALLIED": "#059669", "EXCESS": "#B45309", "SHORT": "#DC2626"}[status]
    tone_bg = {"TALLIED": "#ecfdf5", "EXCESS": "#fffbeb", "SHORT": "#fef2f2"}[status]
    diff_display = "0.00" if abs(diff) < 0.005 else f"{'+' if diff>0 else ''}{diff:,.2f}"
    recon_html = (
        f"<font color='{tone}' size=8><b>CASH RECONCILIATION</b></font><br/><br/>"
        f"<font color='#71717a' size=7>Expected</font> &nbsp; "
        f"<font size=9><b>{_rupee(expected_cash)}</b></font><br/>"
        f"<font color='#71717a' size=7>Counted</font> &nbsp;&nbsp; "
        f"<font size=9><b>{_rupee(denom_total)}</b></font><br/>"
        f"<font color='#71717a' size=7>Difference</font> &nbsp; "
        f"<font color='{tone}' size=9><b>\u20b9{diff_display}</b></font><br/><br/>"
        f"<font color='{tone}' size=9><b>{status}</b></font>"
    )
    recon_para = Paragraph(recon_html, ParagraphStyle("rec", parent=styles["Normal"], fontName=RUPEE_FONT))
    recon_tbl = Table([[recon_para]], colWidths=[115 * mm])
    recon_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor(tone_bg)),
        ("BOX", (0, 0), (-1, -1), 0.6, colors.HexColor(tone)),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))

    combo = Table([[denom_tbl, recon_tbl]], colWidths=[75 * mm, 119 * mm])
    combo.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
    ]))
    story.append(combo)

    # Non-cash breakdown
    story.append(Spacer(1, 4))
    story.append(Paragraph("Non-Cash Collections", h2))
    nc_header = other_modes
    nc_values = [_rupee(data["mode_wise"].get(m, 0)) for m in other_modes]
    nc = Table([nc_header, nc_values], colWidths=[64 * mm, 64 * mm, 66 * mm])
    nc.setStyle(TableStyle([
        ("FONTNAME", (0, 0), (-1, 0), RUPEE_FONT),
        ("FONTSIZE", (0, 0), (-1, 0), 7),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#71717a")),
        ("FONTNAME", (0, 1), (-1, 1), RUPEE_FONT_BOLD),
        ("FONTSIZE", (0, 1), (-1, 1), 10),
        ("BOX", (0, 0), (-1, -1), 0.3, colors.HexColor("#e5e7eb")),
        ("INNERGRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#e5e7eb")),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]))
    story.append(nc)

    # Signatures — very compact
    story.append(Spacer(1, 8))
    sig = Table([[Paragraph("_________________<br/><font size=7 color='#71717a'>Prepared by</font>", small),
                  Paragraph("_________________<br/><font size=7 color='#71717a'>Verified by</font>", small)]],
                colWidths=[97 * mm, 97 * mm])
    story.append(sig)

    pdf.build(story)
    buf.seek(0)
    fname = f"daily_sheet_{date}.pdf"
    return StreamingResponse(buf, media_type="application/pdf",
                             headers={"Content-Disposition": f"attachment; filename={fname}"})


# ---------- Audit Logs ----------
@api.get("/audit-logs")
async def audit_logs(limit: int = 200, user: dict = Depends(require_role("super_admin", "admin"))):
    docs = await db.audit_logs.find({}).sort("created_at", -1).to_list(min(limit, 1000))
    return [clean_doc(d) for d in docs]


# ---------- WhatsApp ----------
@api.post("/whatsapp/share-daily")
async def whatsapp_share(body: WhatsAppShareIn, user: dict = Depends(get_current_user)):
    sheet = await daily_sheet(body.date, user)  # type: ignore
    text = (
        f"*Daily Report* — {body.date}\n"
        f"\U0001F464 {sheet['user']['name']}\n\n"
        f"*Collections:* \u20b9{sheet['total_collection']:,.2f}\n"
        + "".join([f"  • {k}: \u20b9{v:,.2f}\n" for k, v in sheet["mode_wise"].items()])
        + f"\n*Expenses:* \u20b9{sheet['total_expense']:,.2f}\n"
        + "".join([f"  • {k}: \u20b9{v:,.2f}\n" for k, v in sheet["category_wise"].items()])
        + f"\n*Net Balance:* \u20b9{sheet['total_collection'] - sheet['total_expense']:,.2f}"
    )

    token = os.environ.get("WHATSAPP_ACCESS_TOKEN", "")
    phone_id = os.environ.get("WHATSAPP_PHONE_NUMBER_ID", "")
    to = re.sub(r"[^\d]", "", body.to_number)

    if not token or not phone_id:
        # stubbed: log & return preview
        logger.info(f"[WhatsApp STUB] to={to}\n{text}")
        await audit(user, "whatsapp_share_stub", "daily_sheet", body.date, {"to": to})
        return {"ok": True, "sent": False, "reason": "WhatsApp credentials not configured",
                "preview": text}

    try:
        async with httpx.AsyncClient(timeout=15) as http:
            r = await http.post(
                f"https://graph.facebook.com/v20.0/{phone_id}/messages",
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                json={"messaging_product": "whatsapp", "to": to, "type": "text", "text": {"body": text}},
            )
        await audit(user, "whatsapp_share", "daily_sheet", body.date, {"to": to, "status": r.status_code})
        if r.status_code >= 400:
            return {"ok": False, "sent": False, "error": r.text, "preview": text}
        return {"ok": True, "sent": True, "response": r.json(), "preview": text}
    except Exception as ex:
        logger.exception("WhatsApp send failed")
        return {"ok": False, "sent": False, "error": str(ex), "preview": text}


# ---------- Business Profile ----------
BP_KEY = "business_profile"


async def get_business_profile() -> dict:
    doc = await db.settings.find_one({"key": BP_KEY})
    if not doc:
        return {"name": "FinCRM", "address": "", "phone": "", "email": "", "logo_data_url": None}
    return {
        "name": doc.get("name", "FinCRM"),
        "address": doc.get("address", ""),
        "phone": doc.get("phone", ""),
        "email": doc.get("email", ""),
        "logo_data_url": doc.get("logo_data_url"),
    }


@api.get("/business-profile")
async def business_profile_get(user: dict = Depends(get_current_user)):
    return await get_business_profile()


@api.put("/business-profile")
async def business_profile_update(body: BusinessProfileIn,
                                  user: dict = Depends(require_role("super_admin", "admin"))):
    doc = body.model_dump(exclude_none=True)
    # logo_data_url: "" = clear, None = keep
    if body.logo_data_url == "":
        doc["logo_data_url"] = None
    if body.logo_data_url and len(body.logo_data_url) > 400_000:
        raise HTTPException(400, "Logo too large (max ~300KB base64)")
    doc["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.settings.update_one(
        {"key": BP_KEY},
        {"$set": {"key": BP_KEY, **doc}},
        upsert=True,
    )
    await audit(user, "update", "business_profile", None, {k: (v if k != "logo_data_url" else "<data>") for k, v in doc.items()})
    return await get_business_profile()


# ---------- Notification Preferences (per user) ----------
def _validate_time(t: str) -> str:
    if not re.match(r"^\d{2}:\d{2}$", t or ""):
        raise HTTPException(400, "Invalid time format (expected HH:MM)")
    hh, mm = t.split(":")
    if not (0 <= int(hh) <= 23 and 0 <= int(mm) <= 59):
        raise HTTPException(400, "Invalid time value")
    return f"{int(hh):02d}:{int(mm):02d}"


@api.get("/notifications/me")
async def notif_get(user: dict = Depends(get_current_user)):
    doc = await db.users.find_one({"_id": ObjectId(user["id"])})
    return {
        "whatsapp_number": doc.get("whatsapp_number", ""),
        "daily_summary_enabled": bool(doc.get("daily_summary_enabled", False)),
        "daily_summary_time": doc.get("daily_summary_time", "20:00"),
    }


@api.put("/notifications/me")
async def notif_update(body: NotificationPrefsIn, user: dict = Depends(get_current_user)):
    updates = {}
    if body.whatsapp_number is not None:
        updates["whatsapp_number"] = body.whatsapp_number.strip()
    if body.daily_summary_enabled is not None:
        updates["daily_summary_enabled"] = bool(body.daily_summary_enabled)
    if body.daily_summary_time is not None:
        updates["daily_summary_time"] = _validate_time(body.daily_summary_time)
    if updates:
        await db.users.update_one({"_id": ObjectId(user["id"])}, {"$set": updates})
        await audit(user, "update", "notification_prefs", user["id"], updates)
    return await notif_get(user)


# ---------- Daily Summary Scheduler (IST) ----------
IST = pytz.timezone("Asia/Kolkata")


async def _send_daily_summary(user_doc: dict):
    """Send today's daily summary via WhatsApp to user_doc.whatsapp_number."""
    uid = str(user_doc["_id"])
    number = user_doc.get("whatsapp_number", "").strip()
    if not number:
        return
    date_str = datetime.now(IST).strftime("%Y-%m-%d")
    user_ctx = {
        "id": uid, "email": user_doc.get("email", ""), "name": user_doc.get("name", ""),
        "role": user_doc.get("role", "user"),
    }
    try:
        sheet = await daily_sheet(date_str, user_ctx)  # type: ignore
        body = WhatsAppShareIn(date=date_str, to_number=number)
        await whatsapp_share(body, user_ctx)  # type: ignore
        logger.info(f"Daily summary sent for {user_doc.get('email')} to {number}")
    except Exception as ex:
        logger.exception(f"Daily summary failed for {uid}: {ex}")


_scheduler_task = None


async def _scheduler_loop():
    """Run every 60s. If current IST minute matches any user's daily_summary_time,
    send the summary once for that minute."""
    last_key = ""
    while True:
        try:
            now = datetime.now(IST)
            key = now.strftime("%Y-%m-%d %H:%M")
            if key != last_key:
                last_key = key
                hhmm = now.strftime("%H:%M")
                cursor = db.users.find({
                    "daily_summary_enabled": True,
                    "daily_summary_time": hhmm,
                    "status": {"$ne": "inactive"},
                })
                targets = await cursor.to_list(1000)
                for u in targets:
                    if (u.get("whatsapp_number") or "").strip():
                        asyncio.create_task(_send_daily_summary(u))
        except Exception as ex:
            logger.exception(f"scheduler tick failed: {ex}")
        await asyncio.sleep(30)


@app.on_event("startup")
async def _start_scheduler():
    global _scheduler_task
    if _scheduler_task is None or _scheduler_task.done():
        _scheduler_task = asyncio.create_task(_scheduler_loop())
        logger.info("Daily summary scheduler started (IST tick every 30s)")


@app.on_event("shutdown")
async def _stop_scheduler():
    global _scheduler_task
    if _scheduler_task:
        _scheduler_task.cancel()


# ---------- Inventory ----------
STOCK_TYPES = {"in", "usage", "return"}
USED_FOR = {"user", "field"}


class ProductCategoryIn(BaseModel):
    name: str
    status: str = "active"


class ProductCategoryUpdate(BaseModel):
    name: Optional[str] = None
    status: Optional[str] = None


class VendorIn(BaseModel):
    name: str
    address: Optional[str] = ""
    contact: Optional[str] = ""
    support_contact: Optional[str] = ""
    email: Optional[str] = ""
    notes: Optional[str] = ""


class VendorUpdate(BaseModel):
    name: Optional[str] = None
    address: Optional[str] = None
    contact: Optional[str] = None
    support_contact: Optional[str] = None
    email: Optional[str] = None
    notes: Optional[str] = None


class StockInIn(BaseModel):
    date: str
    invoice_no: str
    vendor_id: str
    product_name: str
    category_id: str
    unit: Optional[str] = "pcs"
    price_per_unit: float
    qty: float
    remarks: Optional[str] = ""


class StockUsageIn(BaseModel):
    date: str
    product_id: str
    qty: float
    serial_no: Optional[str] = ""
    used_for: str  # "user" | "field"
    assigned_user_id: Optional[str] = None
    field_location: Optional[str] = ""
    remarks: Optional[str] = ""


class StockReturnIn(BaseModel):
    date: str
    product_id: str
    qty: float
    reason: str
    in_warranty: bool = False
    remarks: Optional[str] = ""


async def _ensure_indexes_inv():
    await db.product_categories.create_index("name", unique=True)
    await db.vendors.create_index("name")
    await db.products.create_index([("name", 1), ("category_id", 1)], unique=True)
    await db.stock_movements.create_index([("product_id", 1), ("type", 1), ("date", 1)])


async def _product_stock_map() -> dict:
    """Aggregate current & used stock for every product."""
    pipeline = [
        {"$group": {"_id": {"pid": "$product_id", "type": "$type"}, "qty": {"$sum": "$qty"}}},
    ]
    m = {}
    async for row in db.stock_movements.aggregate(pipeline):
        pid = row["_id"]["pid"]
        t = row["_id"]["type"]
        d = m.setdefault(pid, {"in": 0.0, "usage": 0.0, "return": 0.0})
        d[t] = float(row["qty"])
    return m


# ----- Product Categories -----
@api.get("/product-categories")
async def pc_list(user: dict = Depends(get_current_user)):
    docs = await db.product_categories.find({}).sort("name", 1).to_list(1000)
    return [clean_doc(d) for d in docs]


@api.post("/product-categories")
async def pc_create(body: ProductCategoryIn, user: dict = Depends(require_role("super_admin", "admin"))):
    if await db.product_categories.find_one({"name": body.name}):
        raise HTTPException(400, "Category already exists")
    doc = {"name": body.name.strip(), "status": body.status,
           "created_at": datetime.now(timezone.utc).isoformat()}
    res = await db.product_categories.insert_one(doc)
    doc["_id"] = res.inserted_id
    await audit(user, "create", "product_category", str(res.inserted_id), {"name": body.name})
    return clean_doc(doc)


@api.put("/product-categories/{cid}")
async def pc_update(cid: str, body: ProductCategoryUpdate,
                    user: dict = Depends(require_role("super_admin", "admin"))):
    updates = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    res = await db.product_categories.update_one({"_id": ObjectId(cid)}, {"$set": updates})
    if res.matched_count == 0:
        raise HTTPException(404, "Not found")
    await audit(user, "update", "product_category", cid, updates)
    doc = await db.product_categories.find_one({"_id": ObjectId(cid)})
    return clean_doc(doc)


@api.delete("/product-categories/{cid}")
async def pc_delete(cid: str, user: dict = Depends(require_role("super_admin"))):
    if await db.products.find_one({"category_id": cid}):
        raise HTTPException(400, "Category is in use by products")
    res = await db.product_categories.delete_one({"_id": ObjectId(cid)})
    if res.deleted_count == 0:
        raise HTTPException(404, "Not found")
    await audit(user, "delete", "product_category", cid, {})
    return {"ok": True}


# ----- Vendors -----
@api.get("/vendors")
async def vendor_list(user: dict = Depends(get_current_user)):
    docs = await db.vendors.find({}).sort("name", 1).to_list(2000)
    return [clean_doc(d) for d in docs]


@api.post("/vendors")
async def vendor_create(body: VendorIn, user: dict = Depends(require_role("super_admin", "admin"))):
    doc = {**body.model_dump(), "created_at": datetime.now(timezone.utc).isoformat()}
    res = await db.vendors.insert_one(doc)
    doc["_id"] = res.inserted_id
    await audit(user, "create", "vendor", str(res.inserted_id), {"name": body.name})
    return clean_doc(doc)


@api.put("/vendors/{vid}")
async def vendor_update(vid: str, body: VendorUpdate,
                        user: dict = Depends(require_role("super_admin", "admin"))):
    updates = {k: v for k, v in body.model_dump(exclude_none=True).items()}
    res = await db.vendors.update_one({"_id": ObjectId(vid)}, {"$set": updates})
    if res.matched_count == 0:
        raise HTTPException(404, "Not found")
    await audit(user, "update", "vendor", vid, updates)
    doc = await db.vendors.find_one({"_id": ObjectId(vid)})
    return clean_doc(doc)


@api.delete("/vendors/{vid}")
async def vendor_delete(vid: str, user: dict = Depends(require_role("super_admin"))):
    res = await db.vendors.delete_one({"_id": ObjectId(vid)})
    if res.deleted_count == 0:
        raise HTTPException(404, "Not found")
    await audit(user, "delete", "vendor", vid, {})
    return {"ok": True}


# ----- Products (master + list with computed stock) -----
@api.get("/products")
async def product_list(category_id: Optional[str] = None, user: dict = Depends(get_current_user)):
    q = {}
    if category_id:
        q["category_id"] = category_id
    docs = await db.products.find(q).sort("name", 1).to_list(3000)
    stock_map = await _product_stock_map()
    cat_ids = list({d.get("category_id") for d in docs if d.get("category_id")})
    cats = {}
    if cat_ids:
        for c in await db.product_categories.find({"_id": {"$in": [ObjectId(x) for x in cat_ids]}}).to_list(1000):
            cats[str(c["_id"])] = c.get("name")
    out = []
    for d in docs:
        p = clean_doc(d)
        s = stock_map.get(p["id"], {"in": 0, "usage": 0, "return": 0})
        p["current_stock"] = s["in"] - s["usage"] - s["return"]
        p["used_stock"] = s["usage"]
        p["in_stock"] = s["in"]
        p["returned_stock"] = s["return"]
        p["category_name"] = cats.get(p.get("category_id"), "—")
        out.append(p)
    return out


# ----- Stock Movements -----
@api.get("/stock-movements")
async def sm_list(
    type: Optional[str] = None,
    product_id: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    q = {}
    if type:
        if type not in STOCK_TYPES:
            raise HTTPException(400, "Invalid type")
        q["type"] = type
    if product_id:
        q["product_id"] = product_id
    if date_from or date_to:
        rng = {}
        if date_from:
            rng["$gte"] = parse_date(date_from).isoformat()
        if date_to:
            rng["$lt"] = (parse_date(date_to) + timedelta(days=1)).isoformat()
        q["date"] = rng
    docs = await db.stock_movements.find(q).sort("date", -1).to_list(3000)
    # enrich
    pids = list({d.get("product_id") for d in docs if d.get("product_id")})
    prods = {}
    if pids:
        for p in await db.products.find({"_id": {"$in": [ObjectId(x) for x in pids]}}).to_list(3000):
            prods[str(p["_id"])] = p
    cat_ids = list({p.get("category_id") for p in prods.values() if p.get("category_id")})
    cats = {}
    if cat_ids:
        for c in await db.product_categories.find({"_id": {"$in": [ObjectId(x) for x in cat_ids]}}).to_list(1000):
            cats[str(c["_id"])] = c.get("name")
    vids = list({d.get("vendor_id") for d in docs if d.get("vendor_id")})
    vendors = {}
    if vids:
        for v in await db.vendors.find({"_id": {"$in": [ObjectId(x) for x in vids]}}).to_list(2000):
            vendors[str(v["_id"])] = v.get("name")
    aids = list({d.get("assigned_user_id") for d in docs if d.get("assigned_user_id")})
    ausers = {}
    if aids:
        for u in await db.users.find({"_id": {"$in": [ObjectId(x) for x in aids]}}).to_list(2000):
            ausers[str(u["_id"])] = u.get("name")
    out = []
    for d in docs:
        m = clean_doc(d)
        p = prods.get(m.get("product_id"))
        m["product_name"] = (p or {}).get("name", "—")
        m["category_name"] = cats.get((p or {}).get("category_id"), "—")
        if m.get("vendor_id"):
            m["vendor_name"] = vendors.get(m["vendor_id"], "—")
        if m.get("assigned_user_id"):
            m["assigned_user_name"] = ausers.get(m["assigned_user_id"], "—")
        out.append(m)
    return out


async def _get_or_create_product(name: str, category_id: str, unit: str = "pcs") -> dict:
    name = (name or "").strip()
    if not name:
        raise HTTPException(400, "Product name required")
    doc = await db.products.find_one({"name": name, "category_id": category_id})
    if doc:
        return doc
    doc = {"name": name, "category_id": category_id, "unit": unit,
           "created_at": datetime.now(timezone.utc).isoformat()}
    res = await db.products.insert_one(doc)
    doc["_id"] = res.inserted_id
    return doc


@api.post("/stock-in")
async def stock_in(body: StockInIn, user: dict = Depends(get_current_user)):
    if not await db.product_categories.find_one({"_id": ObjectId(body.category_id)}):
        raise HTTPException(400, "Invalid category")
    if not await db.vendors.find_one({"_id": ObjectId(body.vendor_id)}):
        raise HTTPException(400, "Invalid vendor")
    dt = parse_date(body.date)
    product = await _get_or_create_product(body.product_name, body.category_id, body.unit or "pcs")
    total = float(body.price_per_unit) * float(body.qty)
    doc = {
        "type": "in",
        "date": dt.isoformat(),
        "product_id": str(product["_id"]),
        "vendor_id": body.vendor_id,
        "invoice_no": body.invoice_no,
        "price_per_unit": float(body.price_per_unit),
        "qty": float(body.qty),
        "total": total,
        "unit": body.unit or "pcs",
        "remarks": body.remarks or "",
        "created_by": user["id"],
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    res = await db.stock_movements.insert_one(doc)
    doc["_id"] = res.inserted_id
    await audit(user, "create", "stock_in", str(res.inserted_id), {"product": product["name"], "qty": body.qty})
    return clean_doc(doc)


@api.post("/stock-usage")
async def stock_usage(body: StockUsageIn, user: dict = Depends(get_current_user)):
    if body.used_for not in USED_FOR:
        raise HTTPException(400, "used_for must be 'user' or 'field'")
    product = await db.products.find_one({"_id": ObjectId(body.product_id)})
    if not product:
        raise HTTPException(400, "Invalid product")
    # optional stock guard
    smap = await _product_stock_map()
    s = smap.get(body.product_id, {"in": 0, "usage": 0, "return": 0})
    available = s["in"] - s["usage"] - s["return"]
    if body.qty > available + 1e-9:
        raise HTTPException(400, f"Only {available:g} available in stock")
    dt = parse_date(body.date)
    doc = {
        "type": "usage",
        "date": dt.isoformat(),
        "product_id": body.product_id,
        "qty": float(body.qty),
        "serial_no": body.serial_no or "",
        "used_for": body.used_for,
        "assigned_user_id": body.assigned_user_id or None,
        "field_location": body.field_location or "",
        "remarks": body.remarks or "",
        "created_by": user["id"],
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    res = await db.stock_movements.insert_one(doc)
    doc["_id"] = res.inserted_id
    await audit(user, "create", "stock_usage", str(res.inserted_id), {"product": product["name"], "qty": body.qty})
    return clean_doc(doc)


@api.post("/stock-return")
async def stock_return(body: StockReturnIn, user: dict = Depends(get_current_user)):
    product = await db.products.find_one({"_id": ObjectId(body.product_id)})
    if not product:
        raise HTTPException(400, "Invalid product")
    dt = parse_date(body.date)
    doc = {
        "type": "return",
        "date": dt.isoformat(),
        "product_id": body.product_id,
        "qty": float(body.qty),
        "reason": body.reason,
        "in_warranty": bool(body.in_warranty),
        "remarks": body.remarks or "",
        "created_by": user["id"],
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    res = await db.stock_movements.insert_one(doc)
    doc["_id"] = res.inserted_id
    await audit(user, "create", "stock_return", str(res.inserted_id), {"product": product["name"], "qty": body.qty, "reason": body.reason})
    return clean_doc(doc)


@api.delete("/stock-movements/{mid}")
async def sm_delete(mid: str, user: dict = Depends(require_role("super_admin", "admin"))):
    res = await db.stock_movements.delete_one({"_id": ObjectId(mid)})
    if res.deleted_count == 0:
        raise HTTPException(404, "Not found")
    await audit(user, "delete", "stock_movement", mid, {})
    return {"ok": True}


@api.get("/inventory/dashboard")
async def inv_dashboard(user: dict = Depends(get_current_user)):
    products = await db.products.find({}).to_list(3000)
    stock_map = await _product_stock_map()
    cats = {}
    for c in await db.product_categories.find({}).to_list(1000):
        cats[str(c["_id"])] = c.get("name")

    total_current = 0.0
    total_used = 0.0
    total_in = 0.0
    total_returned = 0.0
    by_category = {}
    per_product = []
    for p in products:
        pid = str(p["_id"])
        s = stock_map.get(pid, {"in": 0, "usage": 0, "return": 0})
        current = s["in"] - s["usage"] - s["return"]
        used = s["usage"]
        total_current += current
        total_used += used
        total_in += s["in"]
        total_returned += s["return"]
        cat = cats.get(p.get("category_id"), "Uncategorized")
        c = by_category.setdefault(cat, {"current": 0, "used": 0, "products": 0})
        c["current"] += current
        c["used"] += used
        c["products"] += 1
        per_product.append({
            "id": pid, "name": p.get("name"),
            "category": cat, "current_stock": current, "used_stock": used,
            "unit": p.get("unit", "pcs"),
        })
    per_product.sort(key=lambda x: x["current_stock"])
    low_stock = [x for x in per_product if x["current_stock"] <= 5][:10]
    top_used = sorted(per_product, key=lambda x: -x["used_stock"])[:8]
    return {
        "total_current": total_current,
        "total_used": total_used,
        "total_in": total_in,
        "total_returned": total_returned,
        "product_count": len(products),
        "vendor_count": await db.vendors.count_documents({}),
        "category_count": await db.product_categories.count_documents({}),
        "by_category": [{"name": k, **v} for k, v in by_category.items()],
        "low_stock": low_stock,
        "top_used": top_used,
    }


# ---------- Root ----------
@api.get("/")
async def root():
    return {"service": "CRM Finance API", "status": "ok"}


app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=[os.environ.get("FRONTEND_URL", "http://localhost:3000"), "http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)
