import os
import pytest
import sys
from pathlib import Path

# Add backend to path
sys.path.insert(0, str(Path(__file__).parent.parent))

from backend.server_standalone import (
    ExpenseCategory,
    GSTCalculation,
    calculate_gst,
    get_gst_rate_for_category,
)


@pytest.fixture
def sample_expense_data():
    return {
        "date": "2025-01-15",
        "description": "Test Expense",
        "category": ExpenseCategory.EQUIPMENT,
        "base_amount": 10000.0,
        "vendor_name": "Test Vendor",
        "vendor_state": "Karnataka",
        "user_state": "Karnataka",
        "invoice_number": "INV-001",
    }


@pytest.fixture(autouse=True)
def isolate_configuration(monkeypatch):
    for name in list(os.environ):
        if name == "GST_ACCOUNTS" or name.startswith("GST_SMTP_"):
            monkeypatch.delenv(name)
