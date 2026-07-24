"""
Iteration 2 new-feature tests:
  * expense.payment_mode field (create/update/validate/list)
  * /api/daily-sheet returns expense_mode_wise + cash_expense
  * /api/daily-sheet/pdf endpoint (content-type, size, extracted text, reconciliation math)
Also includes a small regression smoke section (login, collection with customer_name+invoice_date,
reports/pdf, audit-logs, WhatsApp share stub).
"""
import io
import os
import time
import pytest
import requests
from datetime import datetime, timezone

try:
    from pypdf import PdfReader
except Exception:
    PdfReader = None

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
API = f"{BASE_URL}/api"

ADMIN_EMAIL = "admin@crm.com"
ADMIN_PASSWORD = "Admin@123"
TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")


# ----------------------- fixtures -----------------------
@pytest.fixture(scope="module")
def admin_token():
    r = requests.post(f"{API}/auth/login",
                      json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}, timeout=15)
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="module")
def H(admin_token):
    return {"Authorization": f"Bearer {admin_token}", "Content-Type": "application/json"}


@pytest.fixture(scope="module")
def cat_id(H):
    r = requests.get(f"{API}/categories", headers=H, timeout=15)
    assert r.status_code == 200
    cats = r.json()
    if cats:
        return cats[0]["id"]
    # create one if none exist
    name = f"TEST_Cat_new_{int(time.time())}"
    r2 = requests.post(f"{API}/categories", json={"name": name}, headers=H, timeout=15)
    assert r2.status_code == 200, r2.text
    return r2.json()["id"]


@pytest.fixture(scope="module")
def user_user(H):
    """Create a normal 'user' role account for permission tests."""
    ts = int(time.time())
    payload = {
        "name": "TEST NewFeat User",
        "email": f"TEST_newfeat_user_{ts}@crm.com",
        "password": "Test@1234",
        "role": "user",
    }
    r = requests.post(f"{API}/users", json=payload, headers=H, timeout=15)
    assert r.status_code == 200, r.text
    uid = r.json()["id"]
    li = requests.post(f"{API}/auth/login",
                       json={"email": payload["email"], "password": payload["password"]}, timeout=15)
    assert li.status_code == 200
    yield {"id": uid, "email": payload["email"], "token": li.json()["token"]}
    try:
        requests.delete(f"{API}/users/{uid}", headers=H, timeout=15)
    except Exception:
        pass


def _h(tok):
    return {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}


# ================== Expense payment_mode ==================
class TestExpensePaymentMode:
    def test_create_expense_default_mode_is_cash(self, H, cat_id):
        # omit payment_mode -> default Cash
        payload = {"date": TODAY, "category_id": cat_id, "amount": 12.5, "description": "TEST default mode"}
        r = requests.post(f"{API}/expenses", json=payload, headers=H, timeout=15)
        assert r.status_code == 200, r.text
        data = r.json()
        assert data["payment_mode"] == "Cash"
        # cleanup
        requests.delete(f"{API}/expenses/{data['id']}", headers=H, timeout=15)

    def test_create_expense_with_upi_mode(self, H, cat_id):
        payload = {"date": TODAY, "category_id": cat_id, "amount": 50,
                   "payment_mode": "UPI", "description": "TEST upi mode"}
        r = requests.post(f"{API}/expenses", json=payload, headers=H, timeout=15)
        assert r.status_code == 200, r.text
        assert r.json()["payment_mode"] == "UPI"
        requests.delete(f"{API}/expenses/{r.json()['id']}", headers=H, timeout=15)

    def test_create_expense_all_modes_valid(self, H, cat_id):
        for mode in ["Cash", "UPI", "Bank Transfer", "Card"]:
            payload = {"date": TODAY, "category_id": cat_id, "amount": 1,
                       "payment_mode": mode, "description": f"TEST {mode}"}
            r = requests.post(f"{API}/expenses", json=payload, headers=H, timeout=15)
            assert r.status_code == 200, f"mode {mode} failed: {r.text}"
            assert r.json()["payment_mode"] == mode
            requests.delete(f"{API}/expenses/{r.json()['id']}", headers=H, timeout=15)

    def test_create_expense_invalid_mode_rejected(self, H, cat_id):
        payload = {"date": TODAY, "category_id": cat_id, "amount": 10,
                   "payment_mode": "Crypto"}
        r = requests.post(f"{API}/expenses", json=payload, headers=H, timeout=15)
        assert r.status_code == 400
        assert "payment mode" in r.text.lower() or "invalid" in r.text.lower()

    def test_update_expense_payment_mode(self, H, cat_id):
        # create with Cash then update to Bank Transfer
        create = requests.post(f"{API}/expenses",
                               json={"date": TODAY, "category_id": cat_id,
                                     "amount": 20, "payment_mode": "Cash",
                                     "description": "TEST update mode"},
                               headers=H, timeout=15)
        assert create.status_code == 200
        eid = create.json()["id"]
        upd = requests.put(f"{API}/expenses/{eid}",
                           json={"payment_mode": "Bank Transfer"}, headers=H, timeout=15)
        assert upd.status_code == 200
        assert upd.json()["payment_mode"] == "Bank Transfer"
        # invalid update
        bad = requests.put(f"{API}/expenses/{eid}",
                           json={"payment_mode": "Bitcoin"}, headers=H, timeout=15)
        assert bad.status_code == 400
        requests.delete(f"{API}/expenses/{eid}", headers=H, timeout=15)

    def test_user_cannot_update_others_expense(self, H, cat_id, user_user):
        # admin (super_admin) creates expense
        create = requests.post(f"{API}/expenses",
                               json={"date": TODAY, "category_id": cat_id,
                                     "amount": 33, "payment_mode": "UPI",
                                     "description": "TEST cross-user"},
                               headers=H, timeout=15)
        assert create.status_code == 200
        eid = create.json()["id"]
        # 'user' tries to update it
        r = requests.put(f"{API}/expenses/{eid}",
                         json={"payment_mode": "Cash"},
                         headers=_h(user_user["token"]), timeout=15)
        assert r.status_code == 403
        requests.delete(f"{API}/expenses/{eid}", headers=H, timeout=15)

    def test_list_expenses_returns_payment_mode(self, H, cat_id):
        create = requests.post(f"{API}/expenses",
                               json={"date": TODAY, "category_id": cat_id,
                                     "amount": 5, "payment_mode": "Card",
                                     "description": "TEST list mode"},
                               headers=H, timeout=15)
        assert create.status_code == 200
        eid = create.json()["id"]
        lst = requests.get(f"{API}/expenses", headers=H, timeout=15)
        assert lst.status_code == 200
        rows = lst.json()
        row = next((x for x in rows if x["id"] == eid), None)
        assert row is not None
        assert row.get("payment_mode") == "Card"
        requests.delete(f"{API}/expenses/{eid}", headers=H, timeout=15)


# ================== Daily-sheet: mode-wise + cash_expense ==================
class TestDailySheetModeSplit:
    """Create 1 Cash expense (₹100) and 1 UPI expense (₹50) → verify daily-sheet fields."""

    created_ids = []

    def test_seed_and_verify_split(self, H, cat_id):
        cash = requests.post(f"{API}/expenses",
                             json={"date": TODAY, "category_id": cat_id,
                                   "amount": 100, "payment_mode": "Cash",
                                   "description": "TEST split cash"},
                             headers=H, timeout=15)
        upi = requests.post(f"{API}/expenses",
                            json={"date": TODAY, "category_id": cat_id,
                                  "amount": 50, "payment_mode": "UPI",
                                  "description": "TEST split upi"},
                            headers=H, timeout=15)
        assert cash.status_code == 200 and upi.status_code == 200
        TestDailySheetModeSplit.created_ids = [cash.json()["id"], upi.json()["id"]]

        try:
            ds = requests.get(f"{API}/daily-sheet", params={"date": TODAY}, headers=H, timeout=15)
            assert ds.status_code == 200
            d = ds.json()
            assert "expense_mode_wise" in d
            assert "cash_expense" in d
            emw = d["expense_mode_wise"]
            # There may be other expenses from other tests running same day; assert >= our seeded amounts.
            assert emw.get("Cash", 0) >= 100
            assert emw.get("UPI", 0) >= 50
            assert d["cash_expense"] == emw.get("Cash", 0)
        finally:
            for eid in TestDailySheetModeSplit.created_ids:
                requests.delete(f"{API}/expenses/{eid}", headers=H, timeout=15)


# ================== Reconciliation math ==================
class TestReconciliationMath:
    """
    Cash coll 1000 + UPI coll 500 + Cash exp 200 + Bank Transfer exp 100 + denom 800
    => cash_expense=200 (>= 200), expected = cash_coll - cash_exp = should tally denom_total=800
    """

    def test_full_reconciliation_flow(self, H, cat_id):
        created = {"coll": [], "exp": []}
        try:
            # Baseline: what already exists today from other tests
            base = requests.get(f"{API}/daily-sheet", params={"date": TODAY}, headers=H, timeout=15).json()
            base_cash_coll = base["mode_wise"].get("Cash", 0)
            base_upi_coll = base["mode_wise"].get("UPI", 0)
            base_cash_exp = base.get("cash_expense", 0)

            # Seed collections
            c1 = requests.post(f"{API}/collections",
                               json={"date": TODAY, "amount": 1000, "payment_mode": "Cash",
                                     "remarks": "TEST recon cash", "customer_name": "TEST Cust",
                                     "invoice_date": TODAY},
                               headers=H, timeout=15)
            c2 = requests.post(f"{API}/collections",
                               json={"date": TODAY, "amount": 500, "payment_mode": "UPI",
                                     "customer_name": "TEST Cust UPI",
                                     "invoice_date": TODAY,
                                     "remarks": "TEST recon upi"},
                               headers=H, timeout=15)
            assert c1.status_code == 200 and c2.status_code == 200, f"{c1.text} / {c2.text}"
            created["coll"] = [c1.json()["id"], c2.json()["id"]]

            # Seed expenses
            e1 = requests.post(f"{API}/expenses",
                               json={"date": TODAY, "category_id": cat_id, "amount": 200,
                                     "payment_mode": "Cash", "description": "TEST recon cash exp"},
                               headers=H, timeout=15)
            e2 = requests.post(f"{API}/expenses",
                               json={"date": TODAY, "category_id": cat_id, "amount": 100,
                                     "payment_mode": "Bank Transfer",
                                     "description": "TEST recon bt exp"},
                               headers=H, timeout=15)
            assert e1.status_code == 200 and e2.status_code == 200
            created["exp"] = [e1.json()["id"], e2.json()["id"]]

            # Save denominations summing to (baseline_expected + 800)
            # denom set to match expected cash exactly => TALLIED
            expected_cash_delta = 1000 - 200  # from our new data alone = 800
            baseline_expected = base_cash_coll - base_cash_exp
            target_denom = baseline_expected + expected_cash_delta  # what makes it TALLIED overall

            # Build denominations that sum exactly to target_denom using ₹100 notes primarily
            counts = {"500": 0, "200": 0, "100": 0, "50": 0, "20": 0, "10": 0}
            remaining = int(round(target_denom))
            for denom in [500, 200, 100, 50, 20, 10]:
                counts[str(denom)] = remaining // denom
                remaining = remaining % denom
            # If remaining>0 (target not divisible by 10), skip TALLIED check but still fetch
            saved_total = sum(int(k) * v for k, v in counts.items())

            sd = requests.post(f"{API}/daily-sheet/denominations",
                               json={"date": TODAY, "counts": counts}, headers=H, timeout=15)
            assert sd.status_code == 200, sd.text

            ds = requests.get(f"{API}/daily-sheet", params={"date": TODAY}, headers=H, timeout=15)
            assert ds.status_code == 200
            d = ds.json()

            # Check cash_expense includes our 200 (allow other concurrent tests to add or remove data)
            assert d["cash_expense"] >= 200
            # UPI collection includes our 500
            assert d["mode_wise"].get("UPI", 0) >= 500
            # Cash collection includes our 1000
            assert d["mode_wise"].get("Cash", 0) >= 1000

            # Verify reconciliation via PDF endpoint (which computes status)
            pdf = requests.get(f"{API}/daily-sheet/pdf", params={"date": TODAY},
                               headers=H, timeout=30)
            assert pdf.status_code == 200
            assert pdf.headers.get("content-type", "").startswith("application/pdf")
            assert len(pdf.content) > 3000, f"PDF too small: {len(pdf.content)} bytes"
            assert pdf.content[:4] == b"%PDF"

            # Extract text and validate expected content
            if PdfReader is not None:
                reader = PdfReader(io.BytesIO(pdf.content))
                text = "\n".join((p.extract_text() or "") for p in reader.pages)
                assert "Daily Collection Sheet" in text or "Daily" in text, text[:400]
                assert "CASH RECONCILIATION" in text.upper()
                # Rupee glyph via FreeSans
                assert "\u20b9" in text, "PDF does not contain ₹ symbol"
                assert any(kw in text.upper() for kw in ("TALLIED", "EXCESS", "SHORT")), text[:400]

                # If saved_total exactly matches expected total cash coll − cash exp, expect TALLIED
                cash_coll_total = d["mode_wise"].get("Cash", 0)
                cash_exp_total = d["cash_expense"]
                expected_cash = cash_coll_total - cash_exp_total
                if abs(saved_total - expected_cash) < 0.005:
                    assert "TALLIED" in text.upper()
        finally:
            for cid in created["coll"]:
                requests.delete(f"{API}/collections/{cid}", headers=H, timeout=15)
            for eid in created["exp"]:
                requests.delete(f"{API}/expenses/{eid}", headers=H, timeout=15)


# ================== Daily-sheet PDF endpoint access ==================
class TestDailySheetPDFAccess:
    def test_super_admin_can_download(self, H):
        r = requests.get(f"{API}/daily-sheet/pdf", params={"date": TODAY}, headers=H, timeout=30)
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("application/pdf")
        assert len(r.content) > 3000
        assert r.content[:4] == b"%PDF"

    def test_normal_user_can_download(self, user_user):
        r = requests.get(f"{API}/daily-sheet/pdf",
                         params={"date": TODAY},
                         headers=_h(user_user["token"]), timeout=30)
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("application/pdf")
        assert len(r.content) > 3000

    def test_unauth_blocked(self):
        r = requests.get(f"{API}/daily-sheet/pdf", params={"date": TODAY}, timeout=15)
        assert r.status_code == 401


# ================== Regression smoke ==================
class TestRegressionSmoke:
    def test_login(self):
        r = requests.post(f"{API}/auth/login",
                          json={"email": ADMIN_EMAIL, "password": ADMIN_PASSWORD}, timeout=15)
        assert r.status_code == 200
        assert r.json()["user"]["email"] == ADMIN_EMAIL

    def test_collection_with_customer_and_invoice(self, H):
        payload = {"date": TODAY, "amount": 111, "payment_mode": "Cash",
                   "customer_name": "TEST Customer Regression",
                   "invoice_date": TODAY, "remarks": "TEST regression"}
        r = requests.post(f"{API}/collections", json=payload, headers=H, timeout=15)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["customer_name"] == "TEST Customer Regression"
        assert d["invoice_date"].startswith(TODAY)
        # cleanup
        requests.delete(f"{API}/collections/{d['id']}", headers=H, timeout=15)

    def test_reports_pdf(self, H):
        r = requests.get(f"{API}/reports/pdf",
                         params={"date_from": TODAY, "date_to": TODAY, "kind": "combined"},
                         headers=H, timeout=30)
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("application/pdf")
        assert r.content[:4] == b"%PDF"

    def test_audit_logs_populated(self, H):
        r = requests.get(f"{API}/audit-logs", headers=H, timeout=15)
        assert r.status_code == 200
        assert isinstance(r.json(), list)
        assert len(r.json()) > 0

    def test_whatsapp_stub(self, H):
        r = requests.post(f"{API}/whatsapp/share-daily",
                          json={"date": TODAY, "to_number": "+919999999999"},
                          headers=H, timeout=15)
        assert r.status_code == 200
        d = r.json()
        assert d.get("sent") is False
        assert "preview" in d and len(d["preview"]) > 20
