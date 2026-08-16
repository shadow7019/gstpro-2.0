import pytest
import asyncio
from httpx import AsyncClient
from fastapi.testclient import TestClient
import tempfile
import os

from server_standalone import app, init_database, DB_PATH


@pytest.fixture(scope="session")
def event_loop():
    loop = asyncio.get_event_loop_policy().new_event_loop()
    yield loop
    loop.close()


@pytest.fixture(scope="function")
def test_db():
    # Use a temporary database for each test
    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as f:
        temp_db = f.name
    
    # Override DB_PATH
    import server_standalone
    original_db = server_standalone.DB_PATH
    server_standalone.DB_PATH = Path(temp_db)
    
    # Re-initialize database
    asyncio.run(init_database())
    
    yield temp_db
    
    # Cleanup
    server_standalone.DB_PATH = original_db
    if os.path.exists(temp_db):
        os.unlink(temp_db)


@pytest.fixture
def client(test_db):
    with TestClient(app) as c:
        yield c


class TestRootEndpoint:
    def test_root_returns_message(self, client):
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


# Import Path for test_db fixture
from pathlib import Path