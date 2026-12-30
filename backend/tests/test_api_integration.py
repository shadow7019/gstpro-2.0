import pytest
from fastapi.testclient import TestClient
from backend import server_standalone, config


@pytest.fixture
def client(tmp_path, monkeypatch):
    path = tmp_path / "ledger.db"
    for module in (config, server_standalone):
        monkeypatch.setattr(module, "DB_PATH", path)
    with TestClient(server_standalone.app) as client:
        yield client


class TestRootEndpoint:
    def test_root_returns_message(self, client):
        assert client.get("/api").status_code == 200
        response = client.get("/api/")
        assert response.status_code == 200
        data = response.json()
        assert data["message"] == "GST Automation Platform API"


class TestExpenseEndpoints:
    def test_create_expense_intrastate(self, client):
        expense_data = {
            "date": "2025-01-15",
            "description": "Office Equipment",
            "category": "equipment",
            "base_amount": 10000.0,
            "vendor_name": "Tech Solutions",
            "vendor_state": "Karnataka",
            "user_state": "Karnataka",
            "invoice_number": "INV-001",
        }
        response = client.post("/api/expenses", json=expense_data)
        assert response.status_code == 200
        data = response.json()
        assert data["description"] == "Office Equipment"
        assert data["category"] == "equipment"
        assert data["base_amount"] == 10000.0
        assert data["gst_calculation"]["gst_rate"] == 18.0
        assert data["gst_calculation"]["is_interstate"] is False
        assert data["gst_calculation"]["cgst"] == 900.0
        assert data["gst_calculation"]["sgst"] == 900.0
        assert data["gst_calculation"]["total_gst"] == 1800.0
        assert data["gst_calculation"]["total_amount"] == 11800.0
        assert "id" in data

    def test_create_expense_interstate(self, client):
        expense_data = {
            "date": "2025-01-15",
            "description": "Software License",
            "category": "software",
            "base_amount": 5000.0,
            "vendor_name": "Mumbai Tech",
            "vendor_state": "Maharashtra",
            "user_state": "Karnataka",
            "invoice_number": "INV-002",
        }
        response = client.post("/api/expenses", json=expense_data)
        assert response.status_code == 200
        data = response.json()
        assert data["gst_calculation"]["is_interstate"] is True
        assert data["gst_calculation"]["igst"] == 900.0
        assert data["gst_calculation"]["cgst"] == 0.0
        assert data["gst_calculation"]["sgst"] == 0.0
        assert data["gst_calculation"]["total_gst"] == 900.0

    def test_create_expense_zero_gst(self, client):
        expense_data = {
            "date": "2025-01-15",
            "description": "Office Rent",
            "category": "office_rent",
            "base_amount": 25000.0,
            "vendor_name": "Property Owner",
            "vendor_state": "Karnataka",
            "user_state": "Karnataka",
            "invoice_number": "RENT-001",
        }
        response = client.post("/api/expenses", json=expense_data)
        assert response.status_code == 200
        data = response.json()
        assert data["gst_calculation"]["gst_rate"] == 0.0
        assert data["gst_calculation"]["total_gst"] == 0.0
        assert data["gst_calculation"]["total_amount"] == 25000.0

    def test_get_expenses(self, client):
        # Create some expenses first
        for i in range(3):
            client.post("/api/expenses", json={
                "date": "2025-01-15",
                "description": f"Expense {i}",
                "category": "equipment",
                "base_amount": 1000.0 * (i + 1),
                "vendor_state": "Karnataka",
                "user_state": "Karnataka",
            })
        
        response = client.get("/api/expenses")
        assert response.status_code == 200
        data = response.json()
        assert len(data) == 3
        # All have same date, so order is not guaranteed
        descriptions = [e["description"] for e in data]
        assert "Expense 0" in descriptions
        assert "Expense 1" in descriptions
        assert "Expense 2" in descriptions

    def test_delete_expense(self, client):
        # Create an expense
        create_response = client.post("/api/expenses", json={
            "date": "2025-01-15",
            "description": "To Delete",
            "category": "equipment",
            "base_amount": 1000.0,
            "vendor_state": "Karnataka",
            "user_state": "Karnataka",
        })
        expense_id = create_response.json()["id"]
        
        # Delete it
        response = client.delete(f"/api/expenses/{expense_id}")
        assert response.status_code == 200
        assert response.json()["message"] == "Expense deleted successfully"
        
        # Verify it's gone
        get_response = client.get("/api/expenses")
        assert len(get_response.json()) == 0

    def test_delete_nonexistent_expense(self, client):
        response = client.delete("/api/expenses/nonexistent-id")
        assert response.status_code == 404


class TestIncomeEndpoints:
    def test_create_income_interstate(self, client):
        income_data = {
            "date": "2025-01-15",
            "description": "Consulting Services",
            "base_amount": 50000.0,
            "client_name": "ABC Corp",
            "client_state": "Tamil Nadu",
            "user_state": "Karnataka",
            "invoice_number": "INV-INC-001",
        }
        response = client.post("/api/income", json=income_data)
        assert response.status_code == 200
        data = response.json()
        assert data["description"] == "Consulting Services"
        assert data["base_amount"] == 50000.0
        assert data["gst_calculation"]["is_interstate"] is True
        assert data["gst_calculation"]["igst"] == 9000.0
        assert data["gst_calculation"]["total_gst"] == 9000.0

    def test_create_income_intrastate(self, client):
        income_data = {
            "date": "2025-01-15",
            "description": "Local Services",
            "base_amount": 20000.0,
            "client_name": "Local Client",
            "client_state": "Karnataka",
            "user_state": "Karnataka",
        }
        response = client.post("/api/income", json=income_data)
        assert response.status_code == 200
        data = response.json()
        assert data["gst_calculation"]["is_interstate"] is False
        assert data["gst_calculation"]["cgst"] == 1800.0
        assert data["gst_calculation"]["sgst"] == 1800.0

    def test_get_income(self, client):
        for i in range(2):
            client.post("/api/income", json={
                "date": "2025-01-15",
                "description": f"Income {i}",
                "base_amount": 10000.0 * (i + 1),
                "client_state": "Karnataka",
                "user_state": "Karnataka",
            })
        
        response = client.get("/api/income")
        assert response.status_code == 200
        data = response.json()
        assert len(data) == 2

    def test_delete_income(self, client):
        create_response = client.post("/api/income", json={
            "date": "2025-01-15",
            "description": "To Delete",
            "base_amount": 1000.0,
            "client_state": "Karnataka",
            "user_state": "Karnataka",
        })
        income_id = create_response.json()["id"]
        
        response = client.delete(f"/api/income/{income_id}")
        assert response.status_code == 200
        
        get_response = client.get("/api/income")
        assert len(get_response.json()) == 0


class TestGSTSummary:
    def test_gst_summary_empty(self, client):
        response = client.get("/api/gst-summary")
        assert response.status_code == 200
        data = response.json()
        assert data["total_sales"] == 0.0
        assert data["total_purchases"] == 0.0
        assert data["output_gst"] == 0.0
        assert data["input_tax_credit"] == 0.0
        assert data["net_gst_liability"] == 0.0

    def test_gst_summary_with_data(self, client):
        # Add income (output GST)
        client.post("/api/income", json={
            "date": "2025-01-15",
            "description": "Services",
            "base_amount": 100000.0,
            "client_state": "Maharashtra",
            "user_state": "Karnataka",
        })
        
        # Add expenses (input tax credit)
        client.post("/api/expenses", json={
            "date": "2025-01-15",
            "description": "Equipment",
            "category": "equipment",
            "base_amount": 50000.0,
            "vendor_state": "Karnataka",
            "user_state": "Karnataka",
        })
        
        response = client.get("/api/gst-summary")
        assert response.status_code == 200
        data = response.json()
        
        # Income: 100000 * 18% = 18000 IGST (interstate)
        assert data["total_sales"] == 118000.0
        assert data["output_gst"] == 18000.0
        assert data["igst_liability"] == 18000.0
        
        # Expense: 50000 * 18% = 9000 (intrastate) = 4500 CGST + 4500 SGST
        assert data["total_purchases"] == 59000.0
        assert data["input_tax_credit"] == 9000.0
        assert data["cgst_liability"] == -4500.0
        assert data["sgst_liability"] == -4500.0
        
        # Net = 18000 - 9000 = 9000
        assert data["net_gst_liability"] == 9000.0


class TestTaxAdvice:
    def test_tax_advice_returns_response(self, client):
        request_data = {
            "query": "How to optimize GST?",
            "user_context": {"test": True}
        }
        response = client.post("/api/tax-advice", json=request_data)
        assert response.status_code == 200
        data = response.json()
        assert "advice" in data
        assert "session_id" in data
        assert len(data["advice"]) > 0

    def test_tax_advice_different_queries(self, client):
        queries = [
            "How to optimize GST?",
            "What are filing deadlines?",
            "What deductions can I claim?",
            "Compliance checklist",
        ]
        for query in queries:
            response = client.post("/api/tax-advice", json={"query": query})
            assert response.status_code == 200
            data = response.json()
            assert len(data["advice"]) > 0


def test_invalid_ledger_and_origin(client):
    row = {"date": "2026-04-01", "description": "Details", "base_amount": 12}
    for invalid in ({"base_amount": -1}, {"base_amount": "NaN"}, {"description": "  "}):
        assert client.post("/api/income", json=row | invalid).status_code == 422
    assert client.post("/api/income", json=row, headers={"Origin": "https://invalid.example"}).status_code == 403
    result = client.post("/api/income", json=row | {"is_gst_applicable": False}).json()
    assert result["gst_calculation"]["total_amount"] == 12
    assert client.get("/api/income").headers["cache-control"] == "no-store"


def test_attachment_lifecycle(client):
    path = "/api/compliance/attachments/"
    payload = dict(transaction_type="expense", transaction_id="a", file_name="x.json",
                   file_data="data:application/json;base64,e30=", file_type="application/json",
                   description="Receipt", uploaded_by="local")
    assert client.post(path + "upload", json=payload | {"file_data": "!"}).status_code == 422
    key = client.post(path + "upload", json=payload).json()["id"]
    meta = client.get(path + "expense/a").json()[0]
    assert meta["description"] == "Receipt" and "file_data" not in meta
    assert client.get(path + "list?user_id=local").json() == [meta]
    url = path + key + "?user_id=local"
    assert client.get(url).content == b"{}"
    assert client.delete(url).is_success
    assert client.get(url).status_code == 404


def test_statement_atomic_import_and_matching(client):
    path = "/api/compliance/bank/"
    account = dict(entity_id="local", bank_name="Test", account_name="Books",
                   account_number="111", ifsc="TEST", account_type="current")
    account_id = client.post(path + "accounts", json=account).json()["id"]
    scope = dict(entity_id="local", account_id=account_id)
    csv = "Date,Description,Debit,Credit\n2026-04-01,Sale,,118\n"
    url = path + "transactions?account_id=" + account_id
    invalid = csv + "2026-04-02,Invalid,10,20"
    assert client.post(path + "import-statement", json=dict(scope, csv_text=invalid)).status_code == 422
    assert client.get(url).json() == []
    assert client.post(path + "import-statement", json=dict(scope, csv_text=csv)).json()["count"] == 1
    entry = client.post("/api/income", json=dict(date="2026-04-01", description="Sale", base_amount=100)).json()
    assert len(client.post(path + "reconcile", json=scope).json()["matches"]) == 1
    assert client.post(path + "reconcile", json=scope).json()["matches"] == []
    txn = client.get(url).json()[0]
    assert client.post(path + "match", json=dict(scope, bank_id=txn["id"], ledger_id=entry["id"])).status_code == 409


def test_consultation_history(client):
    saved = client.post("/api/tax-advice", json={"query": "GST"}).json()
    history = client.get("/api/tax-advice/history").json()
    assert history[0]["response"] == saved["advice"]


def test_refund_is_local_only(client):
    row = dict(entity_id="local", gstin="test", refund_type="EXP", financial_year="2025-26",
               period="042025", claim_amount=10, refund_reason="Review", status="submitted")
    response = client.post("/api/compliance/refund/apply", json=row).json()
    assert response["arn"] is None
    saved = client.get("/api/compliance/refund/applications?entity_id=local").json()
    assert saved[0]["status"] == "draft"


def test_draft_review_and_entity_lifecycle(client):
    entities = "/api/compliance/entities"
    data = dict(name="Books", gstin="29ABCDE1234F1Z1", pan="ABCDE1234F", address="Street",
                city="City", state="Karnataka", pincode="560001")
    entity = client.post(entities, json=data).json()["id"]
    assert client.post(entities, json=data).status_code == 409
    assert client.patch(entities + "/missing/set-default").status_code == 404
    assert client.get(entities).json()[0]["is_default"]
    client.post("/api/income", json=dict(date="2026-04-01", description="Sale", base_amount=100))
    period = dict(gstin=data["gstin"], financial_year="2026-27")
    draft = client.post("/api/compliance/gst/gstr1", json=dict(period, fp="042026"))
    assert draft.json()["total_invoices"] == 1
    transfer = "/api/compliance/import-export/start"
    archive = client.post(transfer, json=dict(entity_id="local", job_type="export")).json()
    assert archive["count"] == 1
    restore = dict(entity_id="local", job_type="import", records=archive["records"])
    assert client.post(transfer, json=restore).is_success
    archive["records"][0]["fp"] = "052026"
    assert client.post(transfer, json=restore).status_code == 409
    assert len(client.get("/api/compliance/gst/returns").json()) == 1
    schedule = dict(period, entity_id=entity, return_type="GSTR-1", period="042026",
                    cron_expression="0 9 1 * *")
    key = client.post("/api/reviews", json=schedule).json()["id"]
    assert client.post(f"/api/reviews/{key}/run").is_success
    job = client.get("/api/reviews").json()["jobs"][0]
    assert job["status"] == "failed" and job["acknowledgment_no"] is None
    assert "invoice_type" in job["validation_errors"] and "invoice_date" in job["filing_data"]
    assert client.delete(f"/api/reviews/{key}").is_success
    assert client.post(f"/api/reviews/{key}/run").status_code == 404
    assert client.delete(entities + "/" + entity).is_success
    assert client.get(entities).json() == []


def test_supplier_reconciliation_and_audit(client):
    supplier = "29ABCDE1234F1Z1"
    expense = dict(date="2026-04-02", description="Device", base_amount=100,
                   category="equipment", vendor_gstin=supplier, invoice_number="A1")
    assert client.post("/api/expenses", json=expense).is_success
    logs = client.get("/api/compliance/audit-logs?entity_id=local&resource_type=expense&page=1").json()
    assert logs["total"] == 1 and logs["logs"][0]["action"] == "create"
    period = dict(gstin="29ABCDE1234G1Z1", fp="042026", financial_year="2026-27")
    items = [{"itc_avl": flag, "itm_det": {"txval": 50, "camt": 4.5, "samt": 4.5}} for flag in "YN"]
    invoice = dict(inum="A1", idt="02-04-2026", val=118, itms=items)
    upload = dict(period, json_data={"b2b": [{"ctin": supplier, "inv": [invoice]}]})
    for kind in ["gstr2a", "gstr2b"]:
        assert client.post(f"/api/compliance/{kind}/upload", json=upload).is_success
    result = client.post("/api/compliance/reconcile", params=period).json()
    assert result["matched_count"] == 1
    assert result["itc_available_gstr2b"] == 9
    assert not result["discrepancies"]


def test_fiscal_drafts(client):
    profile = dict(form_type="ITR-3", financial_year="2025-26", assessment_year="2026-27",
                   pan="ABCDE1234F", name="Test", dob="1980-05-01", mobile="9000000000",
                   email="example@example.invalid", address="A", city="B", state="C", pincode="560001")
    assert client.post("/api/compliance/itr/calculate", json=dict(profile, assessment_year="2025-26")).status_code == 422
    client.post("/api/income", json=dict(description="Services", base_amount=1500200, date="2025-12-31"))
    client.post("/api/expenses", json=dict(description="Equipment", category="equipment",
                                          base_amount=200, date="2025-12-31"))
    estimate = client.post("/api/compliance/itr/calculate", json=profile).json()
    assert estimate["new_regime"]["net_taxable_income"] == 1500000
    assert estimate["new_regime"]["total_tax_liability"] == 109200
    assert estimate["old_regime"]["total_deductions"] == 0
    assert len(client.get("/api/compliance/itr/filings").json()) == 1
    period = dict(gstin="29ABCDE1234F1Z1", financial_year="2025-26")
    path = "/api/compliance/gst/"
    assert client.post(path+"gstr3b", json=dict(period, fp="122026")).status_code == 422
    draft = client.post(path+"gstr3b", json=dict(period, fp="122025")).json()["data"]
    assert draft["exempt_outward"] == 0 and draft["total_outward"] == 1500200
    annual = client.post(path+"gstr9", json=period).json()["data"]
    assert annual["unclassified_itc"] == 36 and annual["unclassified_supplies"] == 1500200
    assert annual["b2b_supplies"] == annual["itc_on_capital_goods"] == 0


def test_repeat_calendar_keeps_completed_and_due_dates(client):
    path = "/api/compliance/calendar"
    year = {"financial_year": "2025-26"}
    events = client.post(path, json=year).json()["events"]
    march = next(e for e in events if e["title"] == "GSTR-1 for Mar 2026")
    assert march["due_date"] == "2026-04-11"
    assert client.patch(path + "/" + march["id"] + "/complete").is_success
    client.post(path, json=year).raise_for_status()
    again = client.get(path, params=year).json()["events"]
    assert len(events) == len(again)
    assert next(e for e in again if e["id"] == march["id"])["completed"]
    assert {e["due_date"] for e in again if e["event_type"] == "TDS Return"} == {
        "2025-07-31", "2025-10-31", "2026-01-31", "2026-05-31"}
    assert client.post(path, json={"financial_year": "2026-25"}).status_code == 422


@pytest.mark.parametrize("rule,expected", [("rule_37", 300), ("rule_39", 300), ("rule_42", 300), ("rule_43", 15)])
def test_credit_estimate(client, rule, expected):
    path = "/api/compliance/itc-reversal/"
    row = dict(entity_id="local", rule=rule, period="March", financial_year="2025-26",
               reversal_date="2026-03-31", invoice_date="2025-04-01", invoice_number="1",
               supplier_gstin="29ABCDE1234F1Z1", reason="Example", gst_paid=600,
               proportion=50, months_used=3, interstate=True)
    assert client.post(path+"calculate", json=row).json()["itc_reversed_igst"] == expected
    saved = client.get(path+"records?entity_id=local").json()[0]
    assert saved["total_itc_reversed"] == expected
    assert client.post(path+"calculate", json=dict(row, proportion=101)).status_code == 422


def test_tds_and_local_permissions(client):
    path = "/api/compliance/"
    payment = dict(section="194J", deductee_pan="ABCDE1234F", deductee_name="Test", amount_paid=10000,
                   tax_deducted=1000, date_of_payment="2025-04-01", date_of_deduction="2025-04-01")
    data = dict(tan="ABCD12345A", financial_year="2025-26", quarter=1, form_type="26Q", payments=[payment])
    assert client.post(path+"tds/return", json=data).is_success
    assert client.get(path+"tds/returns").json()[0]["return_data"][0]["date_of_payment"] == "2025-04-01"
    invite = dict(ca_user_id="test", ca_email="test@example.invalid", ca_name="Reviewer", entity_id="local")
    key = client.post(path+"ca/invite", json=invite).json()["id"]
    access = path + "ca/access/" + key
    assert client.patch(access+"/accept").is_success
    assert client.patch(access+"/revoke").is_success
    assert client.patch(access+"/accept").status_code == 409


def test_paise(client):
    entry = dict(date="2026-04-01", description="Sale", base_amount=0.25)
    calc = client.post("/api/income", json=entry).json()["gst_calculation"]
    assert calc["total_amount"] == 0.30 and calc["total_gst"] == 0.05
    assert calc["cgst"] + calc["sgst"] == 0.05
    for amount in (0.10, 0.20):
        assert client.post("/api/income", json=dict(entry, base_amount=amount)).is_success
    summary = client.get("/api/gst-summary").json()
    assert summary["total_sales"] == 0.66 and summary["output_gst"] == 0.11
    entry["base_amount"] = 0.001
    assert client.post("/api/income", json=entry).status_code == 422


def test_encrypted_rotation(client, tmp_path):
    from backend import vault
    from backend import server_standalone as api
    import sqlite3
    from contextlib import closing
    import pytest

    entry = dict(date="2026-04-01", description="Confidential sale", base_amount=12.34)
    assert client.post("/api/income", json=entry).is_success
    password = "test secret phrase"
    first, last = [vault.create(vault.Path(api.DB_PATH), tmp_path, "demo", password) for _ in range(2)]
    assert b"Confidential sale" not in last.read_bytes()
    assert vault.prune(tmp_path, "demo", 1, None) == [first] and first.exists()
    with pytest.raises(vault.InvalidTag):
        vault.prune(tmp_path, "demo", 1, "wrong secret phrase", True)
    restored = tmp_path / "restored.db"
    vault.save(restored, vault.unlock(last, password))
    with closing(sqlite3.connect(restored)) as db:
        assert db.execute("SELECT description FROM income").fetchone()[0] == entry["description"]
    with pytest.raises(FileExistsError):
        vault.save(restored, b"")
    vault.prune(tmp_path, "demo", 1, password, True)
    assert not first.exists() and last.exists()
    last.write_bytes(last.read_bytes()[:-1])
    with pytest.raises(vault.InvalidTag):
        vault.unlock(last, password)


def test_competing_rows_undo_and_audit(client):
    import sqlite3
    from contextlib import closing
    from backend import server_standalone as api
    import pytest

    path = "/api/compliance/bank/"
    account = dict(entity_id="local", bank_name="Test", account_name="Books",
                   account_number="111", ifsc="TEST", account_type="current")
    aid = client.post(path + "accounts", json=account).json()["id"]
    scope = dict(entity_id="local", account_id=aid)
    header = "Date,Description,Debit,Credit\n"
    rows = ["2026-04-01,Sale,,118", "2026-04-02,Sale,,118"]
    for order, status in [(rows, 200), (rows[::-1], 409), (["2026-04-01,Sale,,118.001"], 422)]:
        body = dict(scope, csv_text=header + "\n".join(order))
        assert client.post(path + "import-statement", json=body).status_code == status
    entry = client.post("/api/income", json=dict(date="2026-04-01", description="Sale", base_amount=100)).json()
    assert client.post(path + "reconcile", json=scope).json()["matches"] == []
    exact = dict(scope, tolerance_days=0)
    assert len(client.post(path + "reconcile", json=exact).json()["matches"]) == 1
    url = path + "reconciliation-matches?entity_id=local&account_id="
    assert not client.get(url + "wrong").json()
    match = client.get(url + aid).json()[0]
    undo = path + "matches/" + match["id"] + "?account_id="
    assert client.delete(undo + "wrong").status_code == 404
    assert client.delete(undo + aid).is_success
    assert len(client.post(path + "reconcile", json=exact).json()["matches"]) == 1
    assert client.delete("/api/income/" + entry["id"]).is_success
    assert client.get(url + aid).json() == []
    logs = client.get("/api/compliance/audit-logs?entity_id=local&resource_type=reconciliation_matches").json()
    assert [row["action"] for row in logs] == ["delete", "create", "delete", "create"]
    assert logs[0]["old_values"]["gst_transaction_id"] == entry["id"]
    with closing(sqlite3.connect(api.DB_PATH)) as db:
        for stmt in ["DELETE FROM audit_logs", "UPDATE audit_logs SET user_id=NULL"]:
            with pytest.raises(sqlite3.IntegrityError):
                db.execute(stmt)
