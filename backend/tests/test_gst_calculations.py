import pytest
from decimal import Decimal

from backend.server_standalone import (
    ExpenseCategory,
    GSTCalculation,
    calculate_gst,
    get_gst_rate_for_category,
)


class TestGSTRateForCategory:
    def test_office_rent_zero_gst(self):
        rate = get_gst_rate_for_category(ExpenseCategory.OFFICE_RENT)
        assert rate == 0.0

    def test_equipment_eighteen_percent(self):
        rate = get_gst_rate_for_category(ExpenseCategory.EQUIPMENT)
        assert rate == 18.0

    def test_travel_five_percent(self):
        rate = get_gst_rate_for_category(ExpenseCategory.TRAVEL)
        assert rate == 5.0

    def test_meals_five_percent(self):
        rate = get_gst_rate_for_category(ExpenseCategory.MEALS)
        assert rate == 5.0

    def test_software_eighteen_percent(self):
        rate = get_gst_rate_for_category(ExpenseCategory.SOFTWARE)
        assert rate == 18.0

    def test_marketing_eighteen_percent(self):
        rate = get_gst_rate_for_category(ExpenseCategory.MARKETING)
        assert rate == 18.0

    def test_professional_services_eighteen_percent(self):
        rate = get_gst_rate_for_category(ExpenseCategory.PROFESSIONAL_SERVICES)
        assert rate == 18.0

    def test_utilities_eighteen_percent(self):
        rate = get_gst_rate_for_category(ExpenseCategory.UTILITIES)
        assert rate == 18.0

    def test_office_supplies_eighteen_percent(self):
        rate = get_gst_rate_for_category(ExpenseCategory.OFFICE_SUPPLIES)
        assert rate == 18.0

    def test_other_eighteen_percent(self):
        rate = get_gst_rate_for_category(ExpenseCategory.OTHER)
        assert rate == 18.0


class TestCalculateGSTIntrastate:
    def test_intrastate_equipment_18_percent(self):
        result = calculate_gst(
            base_amount=10000.0,
            user_state="Karnataka",
            vendor_state="Karnataka",
            category=ExpenseCategory.EQUIPMENT,
        )
        assert result.gst_rate == 18.0
        assert result.is_interstate is False
        assert result.cgst == 900.0
        assert result.sgst == 900.0
        assert result.igst == 0.0
        assert result.total_gst == 1800.0
        assert result.total_amount == 11800.0

    def test_intrastate_travel_5_percent(self):
        result = calculate_gst(
            base_amount=1000.0,
            user_state="Maharashtra",
            vendor_state="Maharashtra",
            category=ExpenseCategory.TRAVEL,
        )
        assert result.gst_rate == 5.0
        assert result.is_interstate is False
        assert result.cgst == 25.0
        assert result.sgst == 25.0
        assert result.igst == 0.0
        assert result.total_gst == 50.0
        assert result.total_amount == 1050.0

    def test_intrastate_meals_5_percent(self):
        result = calculate_gst(
            base_amount=500.0,
            user_state="Delhi",
            vendor_state="Delhi",
            category=ExpenseCategory.MEALS,
        )
        assert result.gst_rate == 5.0
        assert result.cgst == 12.5
        assert result.sgst == 12.5
        assert result.total_gst == 25.0
        assert result.total_amount == 525.0

    def test_intrastate_office_rent_zero_gst(self):
        result = calculate_gst(
            base_amount=25000.0,
            user_state="Karnataka",
            vendor_state="Karnataka",
            category=ExpenseCategory.OFFICE_RENT,
        )
        assert result.gst_rate == 0.0
        assert result.is_interstate is False
        assert result.cgst == 0.0
        assert result.sgst == 0.0
        assert result.igst == 0.0
        assert result.total_gst == 0.0
        assert result.total_amount == 25000.0


class TestCalculateGSTInterstate:
    def test_interstate_equipment_18_percent(self):
        result = calculate_gst(
            base_amount=10000.0,
            user_state="Karnataka",
            vendor_state="Maharashtra",
            category=ExpenseCategory.EQUIPMENT,
        )
        assert result.gst_rate == 18.0
        assert result.is_interstate is True
        assert result.cgst == 0.0
        assert result.sgst == 0.0
        assert result.igst == 1800.0
        assert result.total_gst == 1800.0
        assert result.total_amount == 11800.0

    def test_interstate_software_18_percent(self):
        result = calculate_gst(
            base_amount=5000.0,
            user_state="Tamil Nadu",
            vendor_state="Karnataka",
            category=ExpenseCategory.SOFTWARE,
        )
        assert result.gst_rate == 18.0
        assert result.is_interstate is True
        assert result.igst == 900.0
        assert result.total_gst == 900.0
        assert result.total_amount == 5900.0

    def test_interstate_office_rent_zero_gst(self):
        result = calculate_gst(
            base_amount=25000.0,
            user_state="Karnataka",
            vendor_state="Maharashtra",
            category=ExpenseCategory.OFFICE_RENT,
        )
        assert result.gst_rate == 0.0
        assert result.is_interstate is True
        assert result.igst == 0.0
        assert result.total_gst == 0.0
        assert result.total_amount == 25000.0


class TestCalculateGSTCaseInsensitive:
    def test_state_comparison_case_insensitive(self):
        result1 = calculate_gst(
            base_amount=10000.0,
            user_state="karnataka",
            vendor_state="KARNATAKA",
            category=ExpenseCategory.EQUIPMENT,
        )
        result2 = calculate_gst(
            base_amount=10000.0,
            user_state="Karnataka",
            vendor_state="karnataka",
            category=ExpenseCategory.EQUIPMENT,
        )
        assert result1.is_interstate == result2.is_interstate == False
        assert result1.total_gst == result2.total_gst == 1800.0


class TestCalculateGSTDefaultRate:
    def test_no_category_uses_default_18_percent(self):
        result = calculate_gst(
            base_amount=10000.0,
            user_state="Karnataka",
            vendor_state="Maharashtra",
            category=None,
        )
        assert result.gst_rate == 18.0
        assert result.is_interstate is True
        assert result.igst == 1800.0


class TestGSTCalculationModel:
    def test_gst_calculation_creation(self):
        calc = GSTCalculation(
            base_amount=10000.0,
            gst_rate=18.0,
            cgst=900.0,
            sgst=900.0,
            igst=0.0,
            total_gst=1800.0,
            total_amount=11800.0,
            is_interstate=False,
        )
        assert calc.base_amount == 10000.0
        assert calc.gst_rate == 18.0
        assert calc.total_amount == 11800.0

    def test_gst_calculation_defaults(self):
        calc = GSTCalculation(base_amount=1000.0, gst_rate=5.0)
        assert calc.cgst == 0.0
        assert calc.sgst == 0.0
        assert calc.igst == 0.0
        assert calc.total_gst == 0.0
        assert calc.total_amount == 0.0
        assert calc.is_interstate is False


class TestExpenseCategoryEnum:
    def test_all_categories_exist(self):
        categories = list(ExpenseCategory)
        assert len(categories) == 10
        assert ExpenseCategory.OFFICE_RENT in categories
        assert ExpenseCategory.EQUIPMENT in categories
        assert ExpenseCategory.TRAVEL in categories
        assert ExpenseCategory.MEALS in categories
        assert ExpenseCategory.SOFTWARE in categories
        assert ExpenseCategory.MARKETING in categories
        assert ExpenseCategory.PROFESSIONAL_SERVICES in categories
        assert ExpenseCategory.UTILITIES in categories
        assert ExpenseCategory.OFFICE_SUPPLIES in categories
        assert ExpenseCategory.OTHER in categories