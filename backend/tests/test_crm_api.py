"""
Backend integration tests for the CRM Finance & Expense API.
Covers auth, users, roles, categories, modules, collections, expenses,
dashboard summary, daily sheet + denominations, reports (json + pdf),
audit logs, and WhatsApp share stub.
"""
import os
import io
import pytest
import requests
from datetime import datetime, timezone

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://finance-crm-hub-9.preview.emergentagent.com").rstrip("/")
API = f"{BASE_URL}/api"

ADMIN_EMAIL = "admin@crm.com"
ADMIN_PASSWORD = "Admin@123"

TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")


# --------------------------------------------------------------------
# Fixtures
# --------------------------------------------------------------------
@pytest.fixture(scope="session")
def admin_token():
    r = requests.post(f"{API}/auth/login",
                      json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
                      timeout=15)
    assert r.status_code == 200, f"admin login failed: {r.status_code} {r.text}"
    data = r.json()
    assert data.get("token")
    assert data["user"]["role"] == "super_admin"
    return data["token"]


@pytest.fixture(scope="session")
def admin_headers(admin_token):
    return {"Authorization": f"Bearer {admin_token}", "Content-Type": "application/json"}


@pytest.fixture(scope="session")
def created_admin_and_user(admin_headers):
    """Create an 'admin' role user and a 'user' role user for permission tests."""
    ts = int(datetime.now().timestamp())
    admin_user = {
        "name": "TEST Admin",
        "email": f"TEST_admin_{ts}@crm.com",
        "password": "Test@1234",
        "role": "admin",
    }
    regular_user = {
        "name": "TEST User",
        "email": f"TEST_user_{ts}@crm.com",
        "password": "Test@1234",
        "role": "user",
    }
    a = requests.post(f"{API}/users", json=admin_user, headers=admin_headers, timeout=15)
    assert a.status_code == 200, a.text
    u = requests.post(f"{API}/users", json=regular_user, headers=admin_headers, timeout=15)
    assert u.status_code == 200, u.text

    # Login as each
    ra = requests.post(f"{API}/auth/login",
                       json={"email": admin_user["email"], "password": admin_user["password"]},
                       timeout=15)
    ru = requests.post(f"{API}/auth/login",
                       json={"email": regular_user["email"], "password": regular_user["password"]},
                       timeout=15)
    assert ra.status_code == 200 and ru.status_code == 200

    yield {
        "admin_user": {**a.json(), "token": ra.json()["token"]},
        "user_user": {**u.json(), "token": ru.json()["token"]},
    }

    # cleanup
    try:
        requests.delete(f"{API}/users/{a.json()['id']}", headers=admin_headers, timeout=15)
        requests.delete(f"{API}/users/{u.json()['id']}", headers=admin_headers, timeout=15)
    except Exception:
        pass


def _h(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


# --------------------------------------------------------------------
# Auth
# --------------------------------------------------------------------
class TestAuth:
    def test_login_success(self):
        r = requests.post(f"{API}/auth/login",
                          json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD},
                          timeout=15)
        assert r.status_code == 200
        data = r.json()
        assert "token" in data and isinstance(data["token"], str)
        assert data["user"]["email"] == ADMIN_EMAIL
        assert data["user"]["role"] == "super_admin"
        # httpOnly cookies present
        assert "access_token" in r.cookies

    def test_login_bad_credentials(self):
        r = requests.post(f"{API}/auth/login",
                          json={"email": ADMIN_EMAIL, "password": "wrong"}, timeout=15)
        assert r.status_code == 401

    def test_me(self, admin_headers):
        r = requests.get(f"{API}/auth/me", headers=admin_headers, timeout=15)
        assert r.status_code == 200
        assert r.json()["email"] == ADMIN_EMAIL

    def test_me_unauth(self):
        r = requests.get(f"{API}/auth/me", timeout=15)
        assert r.status_code == 401

    def test_logout(self, admin_token):
        r = requests.post(f"{API}/auth/logout",
                          headers={"Authorization": f"Bearer {admin_token}"},
                          timeout=15)
        assert r.status_code == 200
        assert r.json().get("ok") is True


# --------------------------------------------------------------------
# Role-based access control
# --------------------------------------------------------------------
class TestRBAC:
    def test_user_cannot_list_users(self, created_admin_and_user):
        tok = created_admin_and_user["user_user"]["token"]
        r = requests.get(f"{API}/users", headers=_h(tok), timeout=15)
        assert r.status_code == 403

    def test_admin_can_list_users(self, created_admin_and_user):
        tok = created_admin_and_user["admin_user"]["token"]
        r = requests.get(f"{API}/users", headers=_h(tok), timeout=15)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_user_forbidden_reports(self, created_admin_and_user):
        tok = created_admin_and_user["user_user"]["token"]
        r = requests.get(f"{API}/reports",
                         params={"date_from": TODAY, "date_to": TODAY},
                         headers=_h(tok), timeout=15)
        assert r.status_code == 403

    def test_user_forbidden_audit(self, created_admin_and_user):
        tok = created_admin_and_user["user_user"]["token"]
        r = requests.get(f"{API}/audit-logs", headers=_h(tok), timeout=15)
        assert r.status_code == 403

    def test_admin_forbidden_create_category(self, created_admin_and_user):
        tok = created_admin_and_user["admin_user"]["token"]
        r = requests.post(f"{API}/categories",
                          json={"name": "TEST_cat_admin_forbidden"},
                          headers=_h(tok), timeout=15)
        assert r.status_code == 403


# --------------------------------------------------------------------
# Categories (super_admin only for CRUD)
# --------------------------------------------------------------------
class TestCategories:
    created_id = None

    def test_super_admin_create(self, admin_headers):
        name = f"TEST_Cat_{int(datetime.now().timestamp())}"
        r = requests.post(f"{API}/categories", json={"name": name}, headers=admin_headers, timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["name"] == name and "id" in data
        TestCategories.created_id = data["id"]

    def test_list_categories(self, admin_headers):
        r = requests.get(f"{API}/categories", headers=admin_headers, timeout=15)
        assert r.status_code == 200
        assert any(c.get("id") == TestCategories.created_id for c in r.json())

    def test_update_category(self, admin_headers):
        r = requests.put(f"{API}/categories/{TestCategories.created_id}",
                         json={"status": "inactive"},
                         headers=admin_headers, timeout=15)
        assert r.status_code == 200
        assert r.json()["status"] == "inactive"

    def test_delete_category(self, admin_headers):
        r = requests.delete(f"{API}/categories/{TestCategories.created_id}",
                            headers=admin_headers, timeout=15)
        assert r.status_code == 200


# --------------------------------------------------------------------
# Modules
# --------------------------------------------------------------------
class TestModules:
    def test_list_modules_seeded(self, admin_headers):
        r = requests.get(f"{API}/modules", headers=admin_headers, timeout=15)
        assert r.status_code == 200
        mods = r.json()
        assert len(mods) >= 9
        keys = {m["key"] for m in mods}
        expected = {"dashboard", "collections", "expenses", "daily_sheet",
                    "reports", "users", "categories", "modules", "audit_logs"}
        assert expected.issubset(keys)

    def test_toggle_module(self, admin_headers):
        r = requests.get(f"{API}/modules", headers=admin_headers, timeout=15)
        mods = r.json()
        target = next(m for m in mods if m["key"] == "audit_logs")
        original_active = target["is_active"]
        r2 = requests.put(f"{API}/modules/{target['id']}",
                          json={"is_active": not original_active},
                          headers=admin_headers, timeout=15)
        assert r2.status_code == 200
        assert r2.json()["is_active"] == (not original_active)
        # revert
        requests.put(f"{API}/modules/{target['id']}",
                     json={"is_active": original_active},
                     headers=admin_headers, timeout=15)


# --------------------------------------------------------------------
# Collections (user and admin)
# --------------------------------------------------------------------
class TestCollections:
    coll_id_user = None

    def test_create_own_collection_as_user(self, created_admin_and_user):
        tok = created_admin_and_user["user_user"]["token"]
        payload = {"date": TODAY, "amount": 1000.50, "payment_mode": "Cash",
                   "customer_name": "TEST Customer", "invoice_date": TODAY, "remarks": "TEST"}
        r = requests.post(f"{API}/collections", json=payload, headers=_h(tok), timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["amount"] == 1000.50
        assert data["payment_mode"] == "Cash"
        TestCollections.coll_id_user = data["id"]

    def test_invalid_payment_mode(self, created_admin_and_user):
        tok = created_admin_and_user["user_user"]["token"]
        payload = {"date": TODAY, "amount": 10, "payment_mode": "Crypto",
                   "customer_name": "TEST Bad Mode"}
        r = requests.post(f"{API}/collections", json=payload, headers=_h(tok), timeout=15)
        assert r.status_code == 400

    def test_user_sees_only_own(self, created_admin_and_user, admin_headers):
        tok = created_admin_and_user["user_user"]["token"]
        # admin creates another collection tied to no one else, so should see all
        r_admin = requests.get(f"{API}/collections", headers=admin_headers, timeout=15)
        r_user = requests.get(f"{API}/collections", headers=_h(tok), timeout=15)
        assert r_admin.status_code == 200 and r_user.status_code == 200
        user_id = created_admin_and_user["user_user"]["id"]
        # Every returned to the user must be theirs
        for c in r_user.json():
            assert c["user_id"] == user_id
        # admin sees at least the one created
        assert any(c["id"] == TestCollections.coll_id_user for c in r_admin.json())

    def test_filter_by_date(self, created_admin_and_user):
        tok = created_admin_and_user["user_user"]["token"]
        r = requests.get(f"{API}/collections",
                         params={"date_from": TODAY, "date_to": TODAY},
                         headers=_h(tok), timeout=15)
        assert r.status_code == 200
        assert any(c["id"] == TestCollections.coll_id_user for c in r.json())

    def test_update_collection(self, created_admin_and_user):
        tok = created_admin_and_user["user_user"]["token"]
        r = requests.put(f"{API}/collections/{TestCollections.coll_id_user}",
                         json={"amount": 2000, "payment_mode": "UPI"},
                         headers=_h(tok), timeout=15)
        assert r.status_code == 200
        assert r.json()["amount"] == 2000
        assert r.json()["payment_mode"] == "UPI"

    def test_delete_collection(self, created_admin_and_user):
        tok = created_admin_and_user["user_user"]["token"]
        r = requests.delete(f"{API}/collections/{TestCollections.coll_id_user}",
                            headers=_h(tok), timeout=15)
        assert r.status_code == 200


# --------------------------------------------------------------------
# Expenses
# --------------------------------------------------------------------
class TestExpenses:
    exp_id = None
    cat_id = None

    def test_get_or_create_category(self, admin_headers):
        r = requests.get(f"{API}/categories", headers=admin_headers, timeout=15)
        assert r.status_code == 200
        cats = r.json()
        assert len(cats) > 0
        TestExpenses.cat_id = cats[0]["id"]

    def test_create_expense_as_user(self, created_admin_and_user):
        tok = created_admin_and_user["user_user"]["token"]
        payload = {"date": TODAY, "category_id": TestExpenses.cat_id,
                   "amount": 250.75, "description": "TEST exp"}
        r = requests.post(f"{API}/expenses", json=payload, headers=_h(tok), timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["amount"] == 250.75
        TestExpenses.exp_id = data["id"]

    def test_filter_by_category(self, created_admin_and_user):
        tok = created_admin_and_user["user_user"]["token"]
        r = requests.get(f"{API}/expenses", params={"category_id": TestExpenses.cat_id},
                         headers=_h(tok), timeout=15)
        assert r.status_code == 200
        assert all(e["category_id"] == TestExpenses.cat_id for e in r.json())

    def test_update_expense(self, created_admin_and_user):
        tok = created_admin_and_user["user_user"]["token"]
        r = requests.put(f"{API}/expenses/{TestExpenses.exp_id}",
                         json={"amount": 300}, headers=_h(tok), timeout=15)
        assert r.status_code == 200
        assert r.json()["amount"] == 300

    def test_delete_expense(self, created_admin_and_user):
        tok = created_admin_and_user["user_user"]["token"]
        r = requests.delete(f"{API}/expenses/{TestExpenses.exp_id}",
                            headers=_h(tok), timeout=15)
        assert r.status_code == 200


# --------------------------------------------------------------------
# Dashboard summary
# --------------------------------------------------------------------
class TestDashboard:
    def test_summary(self, admin_headers):
        r = requests.get(f"{API}/dashboard/summary", headers=admin_headers, timeout=20)
        assert r.status_code == 200
        d = r.json()
        for k in ("today_collection", "today_expense", "net_balance",
                  "mode_wise", "trend", "monthly"):
            assert k in d
        assert isinstance(d["trend"], list) and len(d["trend"]) == 7
        assert isinstance(d["monthly"], list) and len(d["monthly"]) == 6


# --------------------------------------------------------------------
# Daily sheet + denominations
# --------------------------------------------------------------------
class TestDailySheet:
    def test_get_daily_sheet(self, admin_headers):
        r = requests.get(f"{API}/daily-sheet", params={"date": TODAY},
                         headers=admin_headers, timeout=15)
        assert r.status_code == 200
        d = r.json()
        for k in ("date", "total_collection", "total_expense",
                  "mode_wise", "category_wise", "denominations",
                  "collections", "expenses"):
            assert k in d

    def test_save_denominations_valid(self, admin_headers):
        payload = {"date": TODAY,
                   "counts": {"500": 2, "200": 3, "100": 5, "50": 4, "20": 6, "10": 7}}
        r = requests.post(f"{API}/daily-sheet/denominations", json=payload,
                          headers=admin_headers, timeout=15)
        assert r.status_code == 200
        # verify via GET
        g = requests.get(f"{API}/daily-sheet", params={"date": TODAY},
                         headers=admin_headers, timeout=15)
        assert g.status_code == 200
        denom = g.json()["denominations"]
        assert denom.get("500") == 2 and denom.get("10") == 7

    def test_save_denominations_invalid(self, admin_headers):
        payload = {"date": TODAY, "counts": {"5": 1}}  # invalid denomination
        r = requests.post(f"{API}/daily-sheet/denominations", json=payload,
                          headers=admin_headers, timeout=15)
        assert r.status_code == 400


# --------------------------------------------------------------------
# Reports & PDF
# --------------------------------------------------------------------
class TestReports:
    def test_reports_json(self, admin_headers):
        r = requests.get(f"{API}/reports",
                         params={"date_from": TODAY, "date_to": TODAY, "kind": "combined"},
                         headers=admin_headers, timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert "total_collection" in d and "total_expense" in d and "net" in d

    def test_reports_pdf(self, admin_headers):
        r = requests.get(f"{API}/reports/pdf",
                        params={"date_from": TODAY, "date_to": TODAY, "kind": "combined"},
                        headers=admin_headers, timeout=30)
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("application/pdf")
        assert r.content[:4] == b"%PDF"


# --------------------------------------------------------------------
# Audit logs
# --------------------------------------------------------------------
class TestAudit:
    def test_admin_can_view(self, admin_headers):
        r = requests.get(f"{API}/audit-logs", headers=admin_headers, timeout=15)
        assert r.status_code == 200
        assert isinstance(r.json(), list)
        # There must be entries because we've been CRUD-ing
        assert len(r.json()) > 0


# --------------------------------------------------------------------
# WhatsApp stub
# --------------------------------------------------------------------
class TestWhatsApp:
    def test_share_stub_returns_preview(self, admin_headers):
        r = requests.post(f"{API}/whatsapp/share-daily",
                          json={"date": TODAY, "to_number": "+919999999999"},
                          headers=admin_headers, timeout=15)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d.get("sent") is False
        assert "preview" in d and isinstance(d["preview"], str) and len(d["preview"]) > 20
        assert "Daily Report" in d["preview"]
