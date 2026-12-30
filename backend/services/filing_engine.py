"""Review saved drafts. Only a government response can confirm a filing."""
import json
import math
import re
from datetime import date

from backend.services.validation_engine import ValidationEngine


class FilingEngine:
    async def initialize(self, path):
        self.validator = ValidationEngine()
        await self.validator.initialize(path)

    async def review(self, db, schedule):
        rows = await db.execute_fetchall("""
            SELECT return_data FROM gst_returns
            WHERE gstin=? AND return_type=? AND financial_year=? AND fp=? AND status='draft'
            ORDER BY created_at DESC, rowid DESC LIMIT 1
        """, tuple(schedule[k] for k in ("gstin", "return_type", "financial_year", "period")))
        if not rows:
            return None, [{"code": "MISSING", "message": "No matching local draft"}]
        data = json.loads(rows[0][0])
        if isinstance(data, list) and data:
            data = {"items": data}
        if not isinstance(data, dict) or not data:
            return None, [{"code": "EMPTY", "message": "Empty or invalid draft"}]
        errors = await self.validator.validate_filing(schedule["return_type"], schedule["gstin"], data)
        errors.extend(check_draft(schedule, data))
        if schedule["return_type"] == "GSTR-3B":
            previous = await db.execute_fetchall("""
                SELECT return_data FROM gst_returns WHERE gstin=? AND return_type='GSTR-1'
                    AND fp=? AND financial_year=? AND status='draft' ORDER BY rowid DESC LIMIT 1
            """, (schedule["gstin"], schedule["period"], schedule["financial_year"]))
            if previous:
                items = json.loads(previous[0][0])
                expected = sum(i["taxable_value"] for i in items if i["rate"] > 0)
                if abs(expected - data["taxable_outward"]) > 0.01:
                    errors.append({"code": "VAL-021", "message": "Taxable sales differ from the latest GSTR-1"})
            credits = await db.execute_fetchall("""
                SELECT summary FROM gstr2b_data WHERE gstin=? AND fp=? AND financial_year=?
                ORDER BY rowid DESC LIMIT 1
            """, (schedule["gstin"], schedule["period"], schedule["financial_year"]))
            if credits and credits[0][0] and data["itc_available"] > json.loads(credits[0][0])["itc_eligible"] + 0.01:
                errors.append({"code": "VAL-022", "message": "Credit exceeds the uploaded statement"})
        return data, errors


def check_draft(schedule, data):
    issues = []

    def issue(field, message):
        issues.append({"field": field, "message": message, "code": field.upper(), "severity": "error"})

    def amounts(record, fields, prefix=""):
        valid = True
        for key in fields:
            value = record.get(key)
            if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
                valid = False
                issue(prefix + key, "Expected a non-negative, finite amount")
        return valid

    def balanced(record, total, parts):
        if abs(record[total] - sum(record[k] for k in parts)) > 0.01:
            issue(total, "Components do not add up")

    if not re.fullmatch(r"[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[A-Z0-9]", schedule["gstin"]):
        issue("gstin", "Invalid registration format")
    for field, column in (("fp", "period"), ("financial_year", "financial_year"), ("gstin", "gstin")):
        if field in data and data[field] != schedule[column]:
            issue(field, "Draft and schedule differ")
    kind = schedule["return_type"]
    if kind == "GSTR-1":
        seen = set()
        if not isinstance(data.get("items"), list) or not data["items"]:
            issue("items", "No invoices to review")
            return issues
        for n, item in enumerate(data["items"], 1):
            key = f"invoice {n}: "
            if not isinstance(item, dict):
                issue(key, "Expected an invoice")
                continue
            number = str(item.get("invoice_number") or "").strip().upper()
            if not re.fullmatch("[A-Z0-9/-]{1,16}", number) or number in seen:
                issue(key + "invoice_number", "Invalid or repeated invoice number")
            seen.add(number)
            try:
                issued = date.fromisoformat(item["invoice_date"])
                if issued.strftime("%m%Y") != schedule["period"] or issued > date.today():
                    issue(key + "invoice_date", "Future date or wrong period")
            except (KeyError, TypeError, ValueError):
                issue(key + "invoice_date", "Missing or invalid date")
            if item.get("invoice_type") not in ("B2B", "B2C", "EXP"):
                issue(key + "invoice_type", "Classify the sale before submission")
            if not item.get("place_of_supply"):
                issue(key + "place_of_supply", "Missing place of supply")
            if not amounts(item, ("cgst", "sgst", "igst", "cess", "rate", "taxable_value", "invoice_value"), key):
                continue
            split = item["cgst"] + item["sgst"]
            tax = split + item["igst"]
            if split and item["igst"]:
                issue(key + "igst", "Cannot combine IGST with split tax")
            if abs(item["cgst"] - item["sgst"]) > 0.01:
                issue(key + "sgst", "Check tax split")
            if item["taxable_value"] <= 0 or abs(item["taxable_value"] * item["rate"] / 100 - tax) > 0.01:
                issue(key + "taxable_value", "Check taxable amount and rate")
            if abs(item["taxable_value"] + tax + item["cess"] - item["invoice_value"]) > 0.01:
                issue(key + "invoice_value", "Invoice components do not add up")
    elif kind == "GSTR-3B":
        outward = ["taxable_outward", "zero_rated_outward", "exempt_outward"]
        liability = ["cgst_liability", "sgst_liability", "igst_liability", "cess_liability"]
        if amounts(data, outward + liability + ["total_outward", "itc_available", "itc_reversed", "itc_net", "total_liability"]):
            balanced(data, "total_outward", outward)
            balanced(data, "total_liability", liability)
            balanced(data, "itc_available", ["itc_net", "itc_reversed"])
    else:
        credits = ["itc_on_inputs", "itc_on_capital_goods", "itc_on_input_services", "unclassified_itc"]
        if amounts(data, credits + ["total_itc", "unclassified_supplies", "b2b_supplies", "b2c_supplies",
                                   "export_supplies", "exempt_supplies", "tax_paid_cash", "tax_paid_itc"]):
            balanced(data, "total_itc", credits)
            if data["unclassified_itc"] or data["unclassified_supplies"]:
                issue("classification", "Annual allocations remain unclassified")
    return issues


filing_engine = FilingEngine()
