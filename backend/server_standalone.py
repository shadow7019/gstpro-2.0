from fastapi import Query, FastAPI, APIRouter, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware
import os
import logging
import sqlite3
import aiosqlite
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict, model_validator
from typing import List, Optional, Dict, Any
from datetime import datetime, date, timedelta, timezone
import uuid
from enum import Enum
import json
import sys
import base64
import csv
import io
import re

# Import configuration
from backend.config import BASE_DIR, DB_PATH

from contextlib import asynccontextmanager
from contextvars import ContextVar
from bisect import bisect_left
import hashlib
from decimal import Decimal, ROUND_HALF_UP
from backend.access import Accounts, Login
from backend.mail import send_notice
import asyncio
import smtplib
from backend.estimate import estimate, NEW_BANDS
from backend.services.filing_scheduler import FilingSchedulerService

ledger = ContextVar("ledger")
actor = ContextVar("actor", default="system")


@asynccontextmanager
async def connection():
    username = actor.get()
    async with aiosqlite.connect(database()) as db:
        await db.create_function("audit_actor", 0, lambda: username)
        yield db


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def database():
    return ledger.get()


from backend.migrations.automated_filing import MIGRATION_SQL

# Create the main app
app = FastAPI(title="GST Automation Platform", version="1.0.0")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Enums
class ExpenseCategory(str, Enum):
    OFFICE_RENT = "office_rent"
    EQUIPMENT = "equipment"
    TRAVEL = "travel"
    MEALS = "meals"
    SOFTWARE = "software"
    MARKETING = "marketing"
    PROFESSIONAL_SERVICES = "professional_services"
    UTILITIES = "utilities"
    OFFICE_SUPPLIES = "office_supplies"
    OTHER = "other"

class TransactionType(str, Enum):
    INCOME = "income"
    EXPENSE = "expense"

class GSTRate(str, Enum):
    ZERO = "0"
    FIVE = "5"
    TWELVE = "12"
    EIGHTEEN = "18"
    TWENTY_EIGHT = "28"

# Models
class GSTCalculation(BaseModel):
    base_amount: float
    gst_rate: float
    cgst: float = 0.0
    sgst: float = 0.0
    igst: float = 0.0
    total_gst: float = 0.0
    total_amount: float = 0.0
    is_interstate: bool = False

class Expense(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    date: date
    description: str
    category: ExpenseCategory
    base_amount: float
    vendor_name: str = ""
    vendor_gstin: str = Field(default="", pattern="^([0-9A-Z]{15})?$")
    vendor_state: str = ""
    user_state: str = "Karnataka"
    gst_calculation: GSTCalculation
    invoice_number: Optional[str] = None
    is_gst_applicable: bool = True
    created_at: datetime = Field(default_factory=utc_now)

class ExpenseCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, allow_inf_nan=False)
    date: date
    description: str = Field(min_length=1, max_length=500)
    category: ExpenseCategory
    base_amount: float = Field(gt=0, le=1e12, multiple_of=0.01)
    vendor_name: str = ""
    vendor_gstin: str = Field(default="", pattern="^([0-9A-Z]{15})?$")
    vendor_state: str = ""
    user_state: str = Field(default="Karnataka", min_length=1, max_length=80)
    invoice_number: Optional[str] = None
    is_gst_applicable: bool = True

class Income(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    date: date
    description: str
    base_amount: float
    client_name: str = ""
    client_state: str = ""
    user_state: str = "Karnataka"
    gst_calculation: GSTCalculation
    invoice_number: Optional[str] = None
    is_gst_applicable: bool = True
    created_at: datetime = Field(default_factory=utc_now)

class IncomeCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, allow_inf_nan=False)
    date: date
    description: str = Field(min_length=1, max_length=500)
    base_amount: float = Field(gt=0, le=1e12, multiple_of=0.01)
    client_name: str = ""
    client_state: str = ""
    user_state: str = Field(default="Karnataka", min_length=1, max_length=80)
    invoice_number: Optional[str] = None
    is_gst_applicable: bool = True

class GSTSummary(BaseModel):
    total_sales: float = 0.0
    total_purchases: float = 0.0
    output_gst: float = 0.0
    input_tax_credit: float = 0.0
    net_gst_liability: float = 0.0
    cgst_liability: float = 0.0
    sgst_liability: float = 0.0
    igst_liability: float = 0.0

class TaxAdviceRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    query: str = Field(min_length=1, max_length=4000)
    user_context: Optional[Dict[str, Any]] = None

class TaxAdviceResponse(BaseModel):
    advice: str
    session_id: str


# ==========================================
# COMPLIANCE MODELS
# ==========================================

class ITRFormType(str, Enum):
    ITR_1 = "ITR-1"  # Salary/Pension
    ITR_2 = "ITR-2"  # Capital gains, multiple houses
    ITR_3 = "ITR-3"  # Business/Profession
    ITR_4 = "ITR-4"  # Presumptive taxation (freelancers)


class TaxRegime(str, Enum):
    OLD = "old"
    NEW = "new"


class FiscalRequest(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False, str_strip_whitespace=True)
    financial_year: str

    @model_validator(mode="after")
    def check_fiscal_year(self):
        if not re.fullmatch(r"20[0-9]{2}-[0-9]{2}", self.financial_year):
            raise ValueError("Expected financial year YYYY-YY")
        start = int(self.financial_year[:4])
        if int(self.financial_year[-2:]) != (start + 1) % 100:
            raise ValueError("Financial years must be consecutive")
        period = getattr(self, "fp", None)
        if period is not None and (not re.fullmatch(r"(0[1-9]|1[0-2])20[0-9]{2}", period)
                                   or int(period[2:]) != start + (int(period[:2]) < 4)):
            raise ValueError("Expected MMYYYY inside the financial year")
        return self


class ITRFilingRequest(FiscalRequest):
    form_type: ITRFormType
    financial_year: str  # e.g., "2024-25"
    assessment_year: str  # e.g., "2025-26"
    regime: TaxRegime = TaxRegime.NEW
    # Personal info
    pan: str
    aadhaar: Optional[str] = None
    name: str
    dob: date
    mobile: str
    email: str
    address: str
    city: str
    state: str
    pincode: str
    # Bank details
    bank_accounts: List[Dict[str, str]] = []


class ITROldRegimeCalculation(BaseModel):
    gross_total_income: float = 0.0
    # Deductions under Chapter VI-A
    sec_80c: float = 0.0  # Max 1.5L
    sec_80ccc: float = 0.0  # Pension fund
    sec_80ccd: float = 0.0  # NPS
    sec_80d: float = 0.0  # Health insurance
    sec_80dd: float = 0.0  # Disabled dependent
    sec_80e: float = 0.0  # Education loan
    sec_80g: float = 0.0  # Donations
    sec_80tta: float = 0.0  # Savings interest
    sec_80ttb: float = 0.0  # Senior citizen interest
    total_deductions: float = 0.0
    net_taxable_income: float = 0.0
    tax_payable: float = 0.0
    rebate_87a: float = 0.0
    tax_after_rebate: float = 0.0
    surcharge: float = 0.0
    cess: float = 0.0
    total_tax_liability: float = 0.0
    advance_tax_paid: float = 0.0
    tds_tcs: float = 0.0
    self_assessment_tax: float = 0.0
    refund_or_payable: float = 0.0


class ITRNewRegimeCalculation(BaseModel):
    gross_total_income: float = 0.0
    # Standard deduction (75k for salary)
    standard_deduction: float = 0.0
    # Limited deductions
    sec_80ccd_2: float = 0.0  # Employer NPS
    sec_80cch: float = 0.0  # Agniveer
    total_deductions: float = 0.0
    net_taxable_income: float = 0.0
    tax_payable: float = 0.0
    rebate_87a: float = 0.0
    tax_after_rebate: float = 0.0
    surcharge: float = 0.0
    cess: float = 0.0
    total_tax_liability: float = 0.0
    advance_tax_paid: float = 0.0
    tds_tcs: float = 0.0
    self_assessment_tax: float = 0.0
    refund_or_payable: float = 0.0


class ITRCalculationResponse(BaseModel):
    regime: TaxRegime
    form_type: ITRFormType
    old_regime: Optional[ITROldRegimeCalculation] = None
    new_regime: Optional[ITRNewRegimeCalculation] = None
    recommended_regime: TaxRegime
    tax_savings: float = 0.0
    json_data: Dict[str, Any] = {}


# GST Return Models
class GSTR1Item(BaseModel):
    gstin: str
    trade_name: str
    invoice_number: str
    invoice_date: date
    invoice_value: float
    place_of_supply: str
    reverse_charge: bool = False
    invoice_type: str  # B2B, B2C, EXP
    rate: float
    taxable_value: float
    cgst: float = 0.0
    sgst: float = 0.0
    igst: float = 0.0
    cess: float = 0.0


class GSTR1Request(FiscalRequest):
    gstin: str
    fp: str  # Financial period (e.g., "012025")
    financial_year: str
    items: List[GSTR1Item] = []


class GSTR3BRequest(FiscalRequest):
    gstin: str
    fp: str
    financial_year: str
    # 3.1 Outward supplies
    taxable_outward: float = 0.0
    zero_rated_outward: float = 0.0
    exempt_outward: float = 0.0
    total_outward: float = 0.0
    # 3.2 Inward supplies
    taxable_inward: float = 0.0
    zero_rated_inward: float = 0.0
    exempt_inward: float = 0.0
    total_inward: float = 0.0
    # 4. ITC
    itc_available: float = 0.0
    itc_reversed: float = 0.0
    itc_net: float = 0.0
    # 5. Tax liability
    igst_liability: float = 0.0
    cgst_liability: float = 0.0
    sgst_liability: float = 0.0
    cess_liability: float = 0.0
    total_liability: float = 0.0
    # 6. Payment
    tax_paid_igst: float = 0.0
    tax_paid_cgst: float = 0.0
    tax_paid_sgst: float = 0.0
    tax_paid_cess: float = 0.0


class GSTR9Request(FiscalRequest):
    gstin: str
    financial_year: str
    unclassified_supplies: float = 0
    unclassified_itc: float = 0
    # Part II - Outward supplies
    b2b_supplies: float = 0.0
    b2c_supplies: float = 0.0
    export_supplies: float = 0.0
    exempt_supplies: float = 0.0
    # Part III - Input tax credit
    itc_on_inputs: float = 0.0
    itc_on_capital_goods: float = 0.0
    itc_on_input_services: float = 0.0
    total_itc: float = 0.0
    # Part IV - Tax paid
    tax_paid_cash: float = 0.0
    tax_paid_itc: float = 0.0


# TDS Models
class TDSSection(str, Enum):
    SEC_192 = "192"  # Salary
    SEC_194A = "194A"  # Interest
    SEC_194C = "194C"  # Contractor
    SEC_194H = "194H"  # Commission
    SEC_194I = "194I"  # Rent
    SEC_194J = "194J"  # Professional fees
    SEC_194K = "194K"  # Mutual fund
    SEC_194LA = "194LA"  # Immovable property
    SEC_194Q = "194Q"  # Purchase of goods
    SEC_194R = "194R"  # Benefits/perquisites
    SEC_194S = "194S"  # Virtual digital assets


class TDSPayment(BaseModel):
    section: TDSSection
    deductee_pan: str
    deductee_name: str
    amount_paid: float = Field(gt=0, allow_inf_nan=False)
    tax_deducted: float = Field(ge=0, allow_inf_nan=False)
    date_of_payment: date
    date_of_deduction: date
    certificate_number: Optional[str] = None


class TDSReturnRequest(FiscalRequest):
    tan: str
    financial_year: str
    quarter: int = Field(ge=1, le=4)
    form_type: str  # 24Q, 26Q, 27Q
    payments: List[TDSPayment] = Field(min_length=1)


# Compliance Calendar
class ComplianceEventType(str, Enum):
    GSTR1 = "GSTR-1"
    GSTR3B = "GSTR-3B"
    GSTR9 = "GSTR-9"
    GSTR9C = "GSTR-9C"
    ITR_FILING = "ITR Filing"
    ADVANCE_TAX = "Advance Tax"
    TDS_RETURN = "TDS Return"
    TDS_PAYMENT = "TDS Payment"
    GST_PAYMENT = "GST Payment"
    AUDIT = "Tax Audit"


class ComplianceEvent(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    event_type: ComplianceEventType
    title: str
    description: str
    due_date: date
    financial_year: str
    period: str  # e.g., "Jan 2025", "Q1 2024-25"
    is_recurring: bool = False
    recurrence_pattern: Optional[str] = None  # monthly, quarterly, annually
    gstin: Optional[str] = None
    tan: Optional[str] = None
    pan: Optional[str] = None
    completed: bool = False
    completed_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=utc_now)


class ComplianceCalendarRequest(FiscalRequest):
    financial_year: str
    gstin: Optional[str] = None
    tan: Optional[str] = None
    pan: Optional[str] = None


class ComplianceCalendarResponse(BaseModel):
    events: List[ComplianceEvent]
    upcoming: List[ComplianceEvent]
    overdue: List[ComplianceEvent]


# ==========================================
# GSTR-2A/2B RECONCILIATION MODELS
# ==========================================

class GSTR2AInvoice(BaseModel):
    """Invoice from supplier's GSTR-1 (auto-populated in GSTR-2A)"""
    supplier_gstin: str
    supplier_name: str
    invoice_number: str
    invoice_date: date
    invoice_value: float
    place_of_supply: str
    reverse_charge: bool = False
    invoice_type: str  # B2B, B2C, EXP, CDN
    rate: float
    taxable_value: float
    cgst: float = 0.0
    sgst: float = 0.0
    igst: float = 0.0
    cess: float = 0.0
    pos: str  # Place of Supply
    # Reconciliation fields
    matched: bool = False
    match_type: Optional[str] = None  # exact, fuzzy, manual
    matched_purchase_id: Optional[str] = None
    discrepancy_notes: Optional[str] = None


class GSTR2AData(BaseModel):
    """GSTR-2A data for a tax period"""
    gstin: str
    fp: str  # MMYYYY
    financial_year: str
    invoices: List[GSTR2AInvoice] = []
    summary: Dict[str, Any] = {}


class GSTR2BData(BaseModel):
    """GSTR-2B data for a tax period (static, ITC eligibility)"""
    gstin: str
    fp: str
    financial_year: str
    invoices: List[GSTR2AInvoice] = []
    itc_eligible: float = 0.0
    itc_ineligible: float = 0.0
    itc_reversal_required: float = 0.0
    summary: Dict[str, Any] = {}


class ReconciliationResult(BaseModel):
    """Result of GSTR-2A/2B vs purchase register reconciliation"""
    period: str
    total_gstr2a_invoices: int = 0
    total_purchase_invoices: int = 0
    matched_count: int = 0
    unmatched_gstr2a: int = 0
    unmatched_purchase: int = 0
    matched_value: float = 0.0
    unmatched_gstr2a_value: float = 0.0
    unmatched_purchase_value: float = 0.0
    itc_available_gstr2b: float = 0.0
    itc_claimed_purchase: float = 0.0
    discrepancies: List[Dict[str, Any]] = []
    matched_invoices: List[Dict[str, Any]] = []
    unmatched_gstr2a_invoices: List[Dict[str, Any]] = []
    unmatched_purchase_invoices: List[Dict[str, Any]] = []


class GSTR2AUploadRequest(FiscalRequest):
    """Upload GSTR-2A JSON from GST portal"""
    gstin: str
    fp: str
    financial_year: str
    json_data: Dict[str, Any]


# ==========================================
# E-INVOICING (IRN) MODELS
# ==========================================

class EInvoiceItem(BaseModel):
    sl_no: int
    prd_desc: str
    is_servc: str  # Y/N
    hsn_code: str
    qty: float
    unit: str
    unit_price: float
    tot_amt: float
    discount: float = 0.0
    pre_tax_val: float
    tax_rate: float
    igst_amt: float = 0.0
    cgst_amt: float = 0.0
    sgst_amt: float = 0.0
    cess_amt: float = 0.0
    state_cess_amt: float = 0.0
    other_amt: float = 0.0
    tot_item_val: float


class EInvoiceDocument(BaseModel):
    """E-Invoice (IRN) document structure per NIC schema"""
    version: str = "1.1"
    tran_type: str  # REG/SEZ/EXP
    doc_type: str  # INV/CRN/DBN
    doc_num: str
    doc_date: str  # DD/MM/YYYY
    reverse_charge: str = "N"
    igst_on_intra_state: str = "N"
    # Supplier
    supp_gstin: str
    supp_name: str
    supp_addr1: str
    supp_addr2: str = ""
    supp_place: str
    supp_state_code: str
    supp_pincode: str
    # Buyer
    buyer_gstin: str = "URP"  # URP for unregistered
    buyer_name: str
    buyer_addr1: str
    buyer_addr2: str = ""
    buyer_place: str
    buyer_state_code: str
    buyer_pincode: str
    # Dispatch/Ship from
    dispatch_from_gstin: str = ""
    dispatch_from_name: str = ""
    dispatch_from_addr1: str = ""
    dispatch_from_addr2: str = ""
    dispatch_from_place: str = ""
    dispatch_from_state_code: str = ""
    dispatch_from_pincode: str = ""
    # Ship to
    ship_to_gstin: str = ""
    ship_to_name: str = ""
    ship_to_addr1: str = ""
    ship_to_addr2: str = ""
    ship_to_place: str = ""
    ship_to_state_code: str = ""
    ship_to_pincode: str = ""
    # Items
    item_list: List[EInvoiceItem] = []
    # Totals
    tot_inv_val: float
    # Optional
    ecm_ref_no: str = ""
    ecm_supp_ref: str = ""
    ecm_supp_date: str = ""


class IRNGenerationRequest(BaseModel):
    """Request to generate IRN via NIC API"""
    gstin: str
    invoice_data: EInvoiceDocument
    api_credentials: Optional[Dict[str, str]] = None  # client_id, client_secret, username, password


class IRNResponse(BaseModel):
    """Response from IRN generation"""
    irn: str
    signed_invoice: str  # Base64 encoded signed JSON
    signed_qr_code: str  # Base64 encoded QR code
    ack_no: str
    ack_date: str
    status: str
    errors: Optional[List[str]] = None


class IRNRecord(BaseModel):
    """Stored IRN record"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    irn: str
    ack_no: str
    ack_date: str
    gstin: str
    invoice_number: str
    invoice_date: date
    invoice_value: float
    signed_invoice: str
    signed_qr_code: str
    status: str
    created_at: datetime = Field(default_factory=utc_now)


# ==========================================
# E-WAY BILL MODELS
# ==========================================

class EWayBillItem(BaseModel):
    sl_no: int
    prd_desc: str
    hsn_code: str
    qty: float
    unit: str
    unit_price: float
    tot_amt: float
    tax_rate: float
    igst_amt: float = 0.0
    cgst_amt: float = 0.0
    sgst_amt: float = 0.0
    cess_amt: float = 0.0


class EWayBillDocument(BaseModel):
    """E-Way Bill document structure"""
    version: str = "1.0"
    # Basic
    gen_type: str = "1"  # 1: Generate, 2: Generate & Print
    doc_type: str = "INV"
    doc_num: str
    doc_date: str  # DD/MM/YYYY
    # From
    from_gstin: str
    from_trd_name: str
    from_addr1: str
    from_addr2: str = ""
    from_place: str
    from_pincode: str
    from_state_code: str
    # To
    to_gstin: str
    to_trd_name: str
    to_addr1: str
    to_addr2: str = ""
    to_place: str
    to_pincode: str
    to_state_code: str
    # Transporter
    trans_mode: str = "1"  # 1: Road, 2: Rail, 3: Air, 4: Ship
    trans_id: str = ""  # Transporter ID or Vehicle No
    trans_name: str = ""
    trans_doc_no: str = ""
    trans_doc_date: str = ""
    distance: float
    # Vehicle
    vehicle_no: str
    vehicle_type: str = "R"  # R: Regular, O: Over dimensional
    # Items
    item_list: List[EWayBillItem] = []
    # Totals
    tot_inv_val: float
    cgst_val: float = 0.0
    sgst_val: float = 0.0
    igst_val: float = 0.0
    cess_val: float = 0.0


class EWayBillRequest(BaseModel):
    """Request to generate E-Way Bill"""
    gstin: str
    ewaybill_data: EWayBillDocument
    api_credentials: Optional[Dict[str, str]] = None


class EWayBillResponse(BaseModel):
    """Response from E-Way Bill generation"""
    eway_bill_no: str
    eway_bill_date: str
    valid_upto: str
    status: str
    qr_code: Optional[str] = None
    errors: Optional[List[str]] = None


class EWayBillRecord(BaseModel):
    """Stored E-Way Bill record"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    eway_bill_no: str
    eway_bill_date: date
    valid_upto: date
    gstin: str
    doc_type: str
    doc_num: str
    doc_date: date
    from_gstin: str
    to_gstin: str
    vehicle_no: str
    distance: float
    tot_inv_val: float
    status: str
    qr_code: Optional[str] = None
    created_at: datetime = Field(default_factory=utc_now)


# ==========================================
# DOCUMENT ATTACHMENT MODELS
# ==========================================

class AttachmentUpload(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    transaction_type: str = Field(pattern="^(expense|income|gstr1|gstr3b|gstr9|tds|itr|ewaybill|einvoice)$")
    transaction_id: str = Field(min_length=1, max_length=128)
    file_name: str = Field(min_length=1, max_length=255)
    file_type: str
    file_data: str = Field(max_length=14_000_200)
    description: Optional[str] = Field(None, max_length=2000)
    uploaded_by: str = Field(min_length=1, max_length=128)


class DocumentAttachment(BaseModel):
    """Document attachment linked to transaction"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    transaction_type: str  # expense, income, gstr1, gstr3b, gstr9, tds, itr
    transaction_id: str
    file_name: str
    file_type: str  # pdf, jpg, png, xlsx, json
    file_size: int
    file_data: str  # Base64 encoded
    description: Optional[str] = None
    uploaded_at: datetime = Field(default_factory=utc_now)
    uploaded_by: Optional[str] = None


# ==========================================
# MULTI-GSTIN / ENTITY MODELS
# ==========================================

class BusinessEntity(BaseModel):
    """Business entity with GSTIN"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    trade_name: Optional[str] = None
    gstin: str
    pan: str
    address: str
    city: str
    state: str
    pincode: str
    phone: Optional[str] = None
    email: Optional[str] = None
    is_default: bool = False
    is_active: bool = True
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)


class EntityUserAccess(BaseModel):
    """User access to business entities"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    entity_id: str
    role: str  # owner, admin, accountant, viewer
    permissions: List[str] = []
    created_at: datetime = Field(default_factory=utc_now)


# ==========================================
# BANK RECONCILIATION MODELS
# ==========================================

class BankTransaction(BaseModel):
    """Bank statement transaction"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    entity_id: str
    account_id: str
    date: date
    description: str
    debit: float = 0.0
    credit: float = 0.0
    balance: float = 0.0
    reference: Optional[str] = None
    cheque_no: Optional[str] = None
    raw_data: Dict[str, Any] = {}


class BankAccount(BaseModel):
    """Bank account for reconciliation"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    entity_id: str
    bank_name: str
    account_name: str
    account_number: str
    ifsc: str
    account_type: str  # current, savings, cc, od
    opening_balance: float = 0.0
    current_balance: float = 0.0
    is_active: bool = True


class ReconciliationMatch(BaseModel):
    """Matched bank transaction with GST record"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    bank_transaction_id: str
    gst_transaction_type: str  # expense, income
    gst_transaction_id: str
    match_type: str  # exact, amount_date, fuzzy, manual
    confidence: float  # 0-100
    matched_at: datetime = Field(default_factory=utc_now)
    matched_by: Optional[str] = None


# ==========================================
# AUDIT TRAIL MODELS
# ==========================================

class AuditLog(BaseModel):
    """Immutable audit log entry"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    entity_id: str
    user_id: Optional[str] = None
    action: str  # create, update, delete, view, export, generate, file
    resource_type: str  # expense, income, gstr1, gstr3b, gstr9, tds, itr, entity, attachment
    resource_id: str
    old_values: Optional[Dict[str, Any]] = None
    new_values: Optional[Dict[str, Any]] = None
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None
    timestamp: datetime = Field(default_factory=utc_now)


# ==========================================
# ITC REVERSAL ENGINE MODELS
# ==========================================

class ITCReversalRule(str, Enum):
    RULE_37 = "rule_37"  # Non-payment to supplier within 180 days
    RULE_39 = "rule_39"  # ISD distribution
    RULE_42 = "rule_42"
    RULE_43 = "rule_43"


class ITCReversalRecord(FiscalRequest):
    """ITC reversal calculation record"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    entity_id: str
    rule: ITCReversalRule
    financial_year: str
    period: str  # month or quarter
    proportion: float = Field(default=100, ge=0, le=100)
    interstate: bool = False
    # Rule 37 specific
    supplier_gstin: Optional[str] = None
    invoice_number: Optional[str] = None
    invoice_date: Optional[date] = None
    days_overdue: Optional[int] = None
    # Rule 42/43 specific
    asset_type: Optional[str] = None  # capital_goods, input_services
    asset_value: Optional[float] = None
    gst_paid: Optional[float] = None
    useful_life_months: Optional[int] = None
    months_used: Optional[int] = None
    # Common
    itc_reversed_cgst: float = 0.0
    itc_reversed_sgst: float = 0.0
    itc_reversed_igst: float = 0.0
    itc_reversed_cess: float = 0.0
    total_itc_reversed: float = 0.0
    reversal_date: date
    reason: str
    calculated_at: datetime = Field(default_factory=utc_now)
    reviewed: bool = False
    reviewed_by: Optional[str] = None
    reviewed_at: Optional[datetime] = None


# ==========================================
# REFUND TRACKING MODELS
# ==========================================

class RefundApplication(FiscalRequest):
    """GST Refund application (RFD-01)"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    entity_id: str
    gstin: str
    refund_type: str  # EXP, INV, EXC, OTH
    financial_year: str
    period: str
    claim_amount: float = Field(gt=0)
    refund_reason: str
    bank_account: Dict[str, str] = {}
    status: str = "draft"  # draft, submitted, processing, sanctioned, rejected, paid
    arn: Optional[str] = None  # Application Reference Number
    arn_date: Optional[date] = None
    acknowledgment_date: Optional[date] = None
    processing_officer: Optional[str] = None
    sanctioned_amount: float = 0.0
    sanctioned_date: Optional[date] = None
    payment_date: Optional[date] = None
    rejection_reason: Optional[str] = None
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)


# ==========================================
# LUT/BOND MODELS
# ==========================================

class LUTBondRecord(FiscalRequest):
    """Letter of Undertaking / Bond for exporters"""

    @model_validator(mode="after")
    def valid_bond(self):
        if self.valid_from > self.valid_upto or self.type not in ("LUT", "Bond"):
            raise ValueError("Check validity and instrument type")
        if self.type == "Bond" and self.bond_amount <= 0:
            raise ValueError("Bond amount required")
        return self
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    entity_id: str
    gstin: str
    type: str  # LUT or Bond
    financial_year: str
    bond_number: Optional[str] = None
    bond_amount: float = 0.0
    bank_guarantee: Optional[Dict[str, Any]] = None
    status: str = "draft"  # draft, submitted, accepted, rejected, expired
    arn: Optional[str] = None
    arn_date: Optional[date] = None
    valid_from: date
    valid_upto: date
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)


# ==========================================
# CA/ACCOUNTANT PORTAL MODELS
# ==========================================

class CAAccountantAccess(BaseModel):
    """CA/Accountant access to client data"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    ca_user_id: str
    ca_name: str
    ca_email: str = Field(max_length=254, pattern=r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}$")
    ca_firm: Optional[str] = None
    ca_membership_no: Optional[str] = None
    entity_id: str
    permissions: List[str] = []  # view, export, generate, file
    status: str = "pending"  # pending, active, revoked
    invited_at: datetime = Field(default_factory=utc_now)
    accepted_at: Optional[datetime] = None
    revoked_at: Optional[datetime] = None


# ==========================================
# OFFLINE IMPORT/EXPORT MODELS
# ==========================================

class DraftRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: uuid.UUID
    gstin: str = Field(min_length=1, max_length=32)
    fp: str = Field(min_length=1, max_length=16)
    financial_year: str = Field(min_length=1, max_length=16)
    return_type: str = Field(pattern="^GSTR-(1|3B|9)$")
    return_data: dict | list


class Transfer(BaseModel):
    entity_id: str = Field(min_length=1)
    job_type: str = Field(pattern="^(import|export)$")
    records: List[DraftRecord] = Field(default_factory=list, max_length=10000)


# Database setup
async def init_database():
    """Initialize SQLite database with required tables"""
    async with connection() as db:
        # Create expenses table
        await db.execute('''
            CREATE TABLE IF NOT EXISTS expenses (
                id TEXT PRIMARY KEY,
                date TEXT NOT NULL,
                description TEXT NOT NULL,
                category TEXT NOT NULL,
                base_amount REAL NOT NULL,
                vendor_name TEXT,
                vendor_state TEXT,
                user_state TEXT,
                gst_calculation TEXT NOT NULL,
                invoice_number TEXT,
                is_gst_applicable BOOLEAN,
                created_at TEXT NOT NULL
            )
        ''')
        
        # Create income table
        await db.execute('''
            CREATE TABLE IF NOT EXISTS income (
                id TEXT PRIMARY KEY,
                date TEXT NOT NULL,
                description TEXT NOT NULL,
                base_amount REAL NOT NULL,
                client_name TEXT,
                client_state TEXT,
                user_state TEXT,
                gst_calculation TEXT NOT NULL,
                invoice_number TEXT,
                is_gst_applicable BOOLEAN,
                created_at TEXT NOT NULL
            )
        ''')
        
        # Create tax consultations table
        await db.execute('''
            CREATE TABLE IF NOT EXISTS tax_consultations (
                session_id TEXT PRIMARY KEY,
                query TEXT NOT NULL,
                response TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                user_context TEXT
            )
        ''')

        # Create ITR filings table
        await db.execute('''
            CREATE TABLE IF NOT EXISTS itr_filings (
                id TEXT PRIMARY KEY,
                form_type TEXT NOT NULL,
                financial_year TEXT NOT NULL,
                assessment_year TEXT NOT NULL,
                regime TEXT NOT NULL,
                pan TEXT NOT NULL,
                aadhaar TEXT,
                name TEXT NOT NULL,
                dob TEXT NOT NULL,
                mobile TEXT NOT NULL,
                email TEXT NOT NULL,
                address TEXT NOT NULL,
                city TEXT NOT NULL,
                state TEXT NOT NULL,
                pincode TEXT NOT NULL,
                bank_accounts TEXT,
                calculation_data TEXT NOT NULL,
                json_data TEXT,
                status TEXT DEFAULT 'draft',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        ''')

        # Create GST returns table
        await db.execute('''
            CREATE TABLE IF NOT EXISTS gst_returns (
                id TEXT PRIMARY KEY,
                return_type TEXT NOT NULL,
                gstin TEXT NOT NULL,
                fp TEXT NOT NULL,
                financial_year TEXT NOT NULL,
                return_data TEXT NOT NULL,
                status TEXT DEFAULT 'draft',
                filed_at TEXT,
                acknowledgment_no TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        ''')

        # Create TDS returns table
        await db.execute('''
            CREATE TABLE IF NOT EXISTS tds_returns (
                id TEXT PRIMARY KEY,
                tan TEXT NOT NULL,
                financial_year TEXT NOT NULL,
                quarter INTEGER NOT NULL,
                form_type TEXT NOT NULL,
                return_data TEXT NOT NULL,
                status TEXT DEFAULT 'draft',
                filed_at TEXT,
                acknowledgment_no TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        ''')

        # Create compliance events table
        await db.execute('''
            CREATE TABLE IF NOT EXISTS compliance_events (
                id TEXT PRIMARY KEY,
                event_type TEXT NOT NULL,
                title TEXT NOT NULL,
                description TEXT,
                due_date TEXT NOT NULL,
                financial_year TEXT NOT NULL,
                period TEXT NOT NULL,
                is_recurring BOOLEAN DEFAULT 0,
                recurrence_pattern TEXT,
                gstin TEXT,
                tan TEXT,
                pan TEXT,
                completed BOOLEAN DEFAULT 0,
                completed_at TEXT,
                created_at TEXT NOT NULL
            )
        ''')

        # GSTR-2A/2B Reconciliation tables
        await db.execute('''
            CREATE TABLE IF NOT EXISTS gstr2a_data (
                id TEXT PRIMARY KEY,
                gstin TEXT NOT NULL,
                fp TEXT NOT NULL,
                financial_year TEXT NOT NULL,
                json_data TEXT NOT NULL,
                summary TEXT,
                uploaded_at TEXT NOT NULL
            )
        ''')

        await db.execute('''
            CREATE TABLE IF NOT EXISTS gstr2b_data (
                id TEXT PRIMARY KEY,
                gstin TEXT NOT NULL,
                fp TEXT NOT NULL,
                financial_year TEXT NOT NULL,
                json_data TEXT NOT NULL,
                summary TEXT,
                uploaded_at TEXT NOT NULL
            )
        ''')

        await db.execute('''
            CREATE TABLE IF NOT EXISTS reconciliation_results (
                id TEXT PRIMARY KEY,
                gstin TEXT NOT NULL,
                fp TEXT NOT NULL,
                financial_year TEXT NOT NULL,
                result_data TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
        ''')

        # E-Invoicing tables
        await db.execute('''
            CREATE TABLE IF NOT EXISTS irn_records (
                id TEXT PRIMARY KEY,
                irn TEXT NOT NULL,
                ack_no TEXT NOT NULL,
                ack_date TEXT NOT NULL,
                gstin TEXT NOT NULL,
                invoice_number TEXT NOT NULL,
                invoice_date TEXT NOT NULL,
                invoice_value REAL NOT NULL,
                signed_invoice TEXT NOT NULL,
                signed_qr_code TEXT NOT NULL,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
        ''')

        # E-Way Bill tables
        await db.execute('''
            CREATE TABLE IF NOT EXISTS ewaybill_records (
                id TEXT PRIMARY KEY,
                eway_bill_no TEXT NOT NULL,
                eway_bill_date TEXT NOT NULL,
                valid_upto TEXT NOT NULL,
                gstin TEXT NOT NULL,
                doc_type TEXT NOT NULL,
                doc_num TEXT NOT NULL,
                doc_date TEXT NOT NULL,
                from_gstin TEXT NOT NULL,
                to_gstin TEXT NOT NULL,
                vehicle_no TEXT NOT NULL,
                distance REAL NOT NULL,
                tot_inv_val REAL NOT NULL,
                status TEXT NOT NULL,
                qr_code TEXT,
                created_at TEXT NOT NULL
            )
        ''')

        # Document Attachments table
        await db.execute('''
            CREATE TABLE IF NOT EXISTS document_attachments (
                id TEXT PRIMARY KEY,
                transaction_type TEXT NOT NULL,
                transaction_id TEXT NOT NULL,
                file_name TEXT NOT NULL,
                file_type TEXT NOT NULL,
                file_size INTEGER NOT NULL,
                file_data TEXT NOT NULL,
                description TEXT,
                uploaded_at TEXT NOT NULL,
                uploaded_by TEXT
            )
        ''')

        # Multi-GSTIN / Entity tables
        await db.execute('''
            CREATE TABLE IF NOT EXISTS business_entities (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                trade_name TEXT,
                gstin TEXT NOT NULL UNIQUE,
                pan TEXT NOT NULL,
                address TEXT NOT NULL,
                city TEXT NOT NULL,
                state TEXT NOT NULL,
                pincode TEXT NOT NULL,
                phone TEXT,
                email TEXT,
                is_default BOOLEAN DEFAULT 0,
                is_active BOOLEAN DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        ''')

        await db.execute('''
            CREATE TABLE IF NOT EXISTS entity_user_access (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                entity_id TEXT NOT NULL,
                role TEXT NOT NULL,
                permissions TEXT,
                created_at TEXT NOT NULL
            )
        ''')

        # Bank Reconciliation tables
        await db.execute('''
            CREATE TABLE IF NOT EXISTS bank_accounts (
                id TEXT PRIMARY KEY,
                entity_id TEXT NOT NULL,
                bank_name TEXT NOT NULL,
                account_name TEXT NOT NULL,
                account_number TEXT NOT NULL,
                ifsc TEXT NOT NULL,
                account_type TEXT NOT NULL,
                opening_balance REAL DEFAULT 0,
                current_balance REAL DEFAULT 0,
                is_active BOOLEAN DEFAULT 1
            )
        ''')

        await db.execute('''
            CREATE TABLE IF NOT EXISTS bank_transactions (
                id TEXT PRIMARY KEY,
                entity_id TEXT NOT NULL,
                account_id TEXT NOT NULL,
                date TEXT NOT NULL,
                description TEXT NOT NULL,
                debit REAL DEFAULT 0,
                credit REAL DEFAULT 0,
                balance REAL DEFAULT 0,
                reference TEXT,
                cheque_no TEXT,
                raw_data TEXT,
                created_at TEXT NOT NULL
            )
        ''')

        await db.execute('''
            CREATE TABLE IF NOT EXISTS reconciliation_matches (
                id TEXT PRIMARY KEY,
                bank_transaction_id TEXT NOT NULL,
                gst_transaction_type TEXT NOT NULL,
                gst_transaction_id TEXT NOT NULL,
                match_type TEXT NOT NULL,
                confidence REAL NOT NULL,
                matched_at TEXT NOT NULL,
                matched_by TEXT
            )
        ''')

        # Audit Trail table
        await db.execute('''
            CREATE TABLE IF NOT EXISTS audit_logs (
                id TEXT PRIMARY KEY,
                entity_id TEXT NOT NULL,
                user_id TEXT,
                action TEXT NOT NULL,
                resource_type TEXT NOT NULL,
                resource_id TEXT NOT NULL,
                old_values TEXT,
                new_values TEXT,
                ip_address TEXT,
                user_agent TEXT,
                timestamp TEXT NOT NULL
            )
        ''')

        # ITC Reversal table
        await db.execute('''
            CREATE TABLE IF NOT EXISTS itc_reversal_records (
                id TEXT PRIMARY KEY,
                entity_id TEXT NOT NULL,
                rule TEXT NOT NULL,
                financial_year TEXT NOT NULL,
                period TEXT NOT NULL,
                supplier_gstin TEXT,
                invoice_number TEXT,
                invoice_date TEXT,
                days_overdue INTEGER,
                asset_type TEXT,
                asset_value REAL,
                gst_paid REAL,
                useful_life_months INTEGER,
                months_used INTEGER,
                itc_reversed_cgst REAL DEFAULT 0,
                itc_reversed_sgst REAL DEFAULT 0,
                itc_reversed_igst REAL DEFAULT 0,
                itc_reversed_cess REAL DEFAULT 0,
                total_itc_reversed REAL DEFAULT 0,
                reversal_date TEXT NOT NULL,
                reason TEXT NOT NULL,
                calculated_at TEXT NOT NULL,
                reviewed BOOLEAN DEFAULT 0,
                reviewed_by TEXT,
                reviewed_at TEXT
            )
        ''')

        # Refund Tracking table
        await db.execute('''
            CREATE TABLE IF NOT EXISTS refund_applications (
                id TEXT PRIMARY KEY,
                entity_id TEXT NOT NULL,
                gstin TEXT NOT NULL,
                refund_type TEXT NOT NULL,
                financial_year TEXT NOT NULL,
                period TEXT NOT NULL,
                claim_amount REAL NOT NULL,
                refund_reason TEXT NOT NULL,
                bank_account TEXT,
                status TEXT DEFAULT 'draft',
                arn TEXT,
                arn_date TEXT,
                acknowledgment_date TEXT,
                processing_officer TEXT,
                sanctioned_amount REAL DEFAULT 0,
                sanctioned_date TEXT,
                payment_date TEXT,
                rejection_reason TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        ''')

        # LUT/Bond table
        await db.execute('''
            CREATE TABLE IF NOT EXISTS lut_bond_records (
                id TEXT PRIMARY KEY,
                entity_id TEXT NOT NULL,
                gstin TEXT NOT NULL,
                type TEXT NOT NULL,
                financial_year TEXT NOT NULL,
                bond_number TEXT,
                bond_amount REAL DEFAULT 0,
                bank_guarantee TEXT,
                status TEXT DEFAULT 'draft',
                arn TEXT,
                arn_date TEXT,
                valid_from TEXT NOT NULL,
                valid_upto TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        ''')

        # CA/Accountant Access table
        await db.execute('''
            CREATE TABLE IF NOT EXISTS ca_accountant_access (
                id TEXT PRIMARY KEY,
                ca_user_id TEXT NOT NULL,
                ca_name TEXT NOT NULL,
                ca_email TEXT NOT NULL,
                ca_firm TEXT,
                ca_membership_no TEXT,
                entity_id TEXT NOT NULL,
                permissions TEXT,
                status TEXT DEFAULT 'pending',
                invited_at TEXT NOT NULL,
                accepted_at TEXT,
                revoked_at TEXT
            )
        ''')

        # Import/Export Jobs table
        await db.execute('''
            CREATE TABLE IF NOT EXISTS import_export_jobs (
                id TEXT PRIMARY KEY,
                entity_id TEXT NOT NULL,
                job_type TEXT NOT NULL,
                format_type TEXT NOT NULL,
                direction TEXT NOT NULL,
                file_name TEXT,
                file_size INTEGER,
                records_count INTEGER DEFAULT 0,
                success_count INTEGER DEFAULT 0,
                error_count INTEGER DEFAULT 0,
                errors TEXT,
                status TEXT DEFAULT 'pending',
                started_at TEXT,
                completed_at TEXT,
                created_at TEXT NOT NULL
            )
        ''')

        await db.execute("""
            CREATE TABLE IF NOT EXISTS invitation_delivery (
                access_id TEXT PRIMARY KEY, state TEXT NOT NULL, attempted_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)
        columns = await db.execute_fetchall("PRAGMA table_info(expenses)")
        if "vendor_gstin" not in {row[1] for row in columns}:
            await db.execute("ALTER TABLE expenses ADD COLUMN vendor_gstin TEXT DEFAULT ''")
        await db.execute("CREATE INDEX IF NOT EXISTS audit_time ON audit_logs(entity_id, timestamp)")
        for operation in ("UPDATE", "DELETE"):
            await db.execute(f"""
                CREATE TRIGGER IF NOT EXISTS prevent_audit_{operation} BEFORE {operation} ON audit_logs
                BEGIN SELECT RAISE(ABORT, 'Audit records are append-only'); END
            """)
        await db.execute("""
            CREATE TABLE IF NOT EXISTS statement_imports (
                account_id TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(account_id, digest))
        """)
        for table, kind in (("expenses", "expense"), ("income", "income")):
            await db.execute(f"""
                CREATE TRIGGER IF NOT EXISTS clear_match_{table} AFTER DELETE ON {table}
                BEGIN
                    DELETE FROM reconciliation_matches
                    WHERE gst_transaction_id=OLD.id AND gst_transaction_type='{kind}';
                END
            """)
        audited = ("expenses", "income", "business_entities", "gst_returns", "bank_transactions",
                   "reconciliation_matches", "bank_accounts", "document_attachments", "itr_filings",
                   "tds_returns", "refund_applications", "lut_bond_records", "ca_accountant_access",
                   "invitation_delivery", "itc_reversal_records", "import_export_jobs")
        allowed = {"id", "access_id", "date", "category", "base_amount", "gst_calculation",
                   "is_active", "is_default", "status", "state", "period", "return_type",
                   "financial_year", "debit", "credit", "balance", "account_id", "match_type",
                   "bank_transaction_id", "gst_transaction_id", "gst_transaction_type", "claim_amount",
                   "file_size", "records_count", "entity_id", "access_level", "role"}
        for table in audited:
            fields = [r[1] for r in await db.execute_fetchall(f"PRAGMA table_info({table})")
                      if r[1] in allowed]
            primary = "access_id" if table == "invitation_delivery" else "id"

            def snapshot(prefix):
                pairs = ", ".join(f"'{field}', {prefix}.{field}" for field in fields)
                return f"json_object({pairs})"

            for event, ref in (("INSERT", "NEW"), ("DELETE", "OLD"), ("UPDATE", "NEW")):
                resource = {"expenses": "expense", "business_entities": "entity"}.get(table, table)
                action = {"INSERT": "create", "DELETE": "delete", "UPDATE": "update"}[event]
                await db.execute(f"DROP TRIGGER IF EXISTS audit_{table}_{action}")
                await db.execute(f"""
                    CREATE TRIGGER audit_{table}_{action} AFTER {event} ON {table}
                    BEGIN
                      INSERT INTO audit_logs (id, entity_id, user_id, action, resource_type, resource_id,
                                              old_values, new_values, timestamp)
                      VALUES (lower(hex(randomblob(16))), 'local', audit_actor(), '{action}', '{resource}', {ref}.{primary},
                              { snapshot("OLD") if event != "INSERT" else "NULL" },
                              { snapshot("NEW") if event != "DELETE" else "NULL" },
                              strftime('%Y-%m-%dT%H:%M:%f','now'));
                    END
                """)
        await db.commit()

# GST Calculation Logic
def get_gst_rate_for_category(category: ExpenseCategory) -> float:
    """Get GST rate based on expense category"""
    gst_rates = {
        ExpenseCategory.OFFICE_RENT: 0.0,
        ExpenseCategory.EQUIPMENT: 18.0,
        ExpenseCategory.TRAVEL: 5.0,
        ExpenseCategory.MEALS: 5.0,
        ExpenseCategory.SOFTWARE: 18.0,
        ExpenseCategory.MARKETING: 18.0,
        ExpenseCategory.PROFESSIONAL_SERVICES: 18.0,
        ExpenseCategory.UTILITIES: 18.0,
        ExpenseCategory.OFFICE_SUPPLIES: 18.0,
        ExpenseCategory.OTHER: 18.0
    }
    return gst_rates.get(category, 18.0)

def paise(value):
    return int((Decimal(str(value)) * 100).to_integral_value(rounding=ROUND_HALF_UP))


def money_sum(values):
    return sum(paise(value) for value in values) / 100


def calculate_gst(base_amount: float, user_state: str, vendor_state: str, category: ExpenseCategory = None, is_income: bool = False, applicable: bool = True) -> GSTCalculation:
    """Calculate GST based on interstate/intrastate transaction"""
    if category:
        gst_rate = get_gst_rate_for_category(category)
    else:
        gst_rate = 18.0
    
    if not applicable:
        gst_rate = 0.0
    is_interstate = user_state.strip().casefold() != (vendor_state.strip() or user_state.strip()).casefold()
    
    if gst_rate == 0.0:
        return GSTCalculation(
            base_amount=base_amount,
            gst_rate=gst_rate,
            total_amount=base_amount,
            is_interstate=is_interstate
        )
    
    base = paise(base_amount)
    tax = (base * int(gst_rate) + 50) // 100
    total_gst = tax / 100
    
    if is_interstate:
        return GSTCalculation(
            base_amount=base_amount,
            gst_rate=gst_rate,
            igst=total_gst,
            total_gst=total_gst,
            total_amount=(base + tax) / 100,
            is_interstate=True
        )
    else:
        cgst = (tax // 2) / 100
        sgst = (tax - tax // 2) / 100
        return GSTCalculation(
            base_amount=base_amount,
            gst_rate=gst_rate,
            cgst=cgst,
            sgst=sgst,
            total_gst=total_gst,
            total_amount=(base + tax) / 100,
            is_interstate=False
        )

# API Routes
@app.get("/api", include_in_schema=False)
@api_router.get("/")
async def root():
    return {"message": "GST Automation Platform API"}

@api_router.post("/expenses", response_model=Expense)
async def create_expense(expense_data: ExpenseCreate):
    try:
        gst_calc = calculate_gst(
            expense_data.base_amount,
            expense_data.user_state,
            expense_data.vendor_state,
            expense_data.category, applicable=expense_data.is_gst_applicable
        )
        
        expense = Expense(
            **expense_data.model_dump(),
            gst_calculation=gst_calc
        )
        
        async with connection() as db:
            await db.execute('''
                INSERT INTO expenses 
                (id, date, description, category, base_amount, vendor_name, vendor_state, user_state, 
                 gst_calculation, invoice_number, is_gst_applicable, created_at, vendor_gstin)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                expense.id, expense.date.isoformat(), expense.description, expense.category.value,
                expense.base_amount, expense.vendor_name, expense.vendor_state, expense.user_state,
                json.dumps(expense.gst_calculation.model_dump()), expense.invoice_number,
                expense.is_gst_applicable, expense.created_at.isoformat(), expense.vendor_gstin
            ))
            await db.commit()
        
        return expense
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc

@api_router.get("/expenses", response_model=List[Expense])
async def get_expenses():
    try:
        async with connection() as db:
            async with db.execute('SELECT * FROM expenses ORDER BY date DESC') as cursor:
                rows = await cursor.fetchall()
        
        expenses = []
        for row in rows:
            gst_calc_dict = json.loads(row[8])  # gst_calculation column
            gst_calc = GSTCalculation(**gst_calc_dict)
            
            expense = Expense(
                id=row[0],
                date=datetime.fromisoformat(row[1]).date(),
                description=row[2],
                category=ExpenseCategory(row[3]),
                base_amount=row[4],
                vendor_name=row[5] or "",
                vendor_gstin=row[12] or "",
                vendor_state=row[6] or "",
                user_state=row[7] or "Karnataka",
                gst_calculation=gst_calc,
                invoice_number=row[9],
                is_gst_applicable=row[10],
                created_at=datetime.fromisoformat(row[11])
            )
            expenses.append(expense)
        
        return expenses
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc

@api_router.post("/income", response_model=Income)
async def create_income(income_data: IncomeCreate):
    try:
        gst_calc = calculate_gst(
            income_data.base_amount,
            income_data.user_state,
            income_data.client_state,
            is_income=True, applicable=income_data.is_gst_applicable
        )
        
        income = Income(
            **income_data.model_dump(),
            gst_calculation=gst_calc
        )
        
        async with connection() as db:
            await db.execute('''
                INSERT INTO income 
                (id, date, description, base_amount, client_name, client_state, user_state, 
                 gst_calculation, invoice_number, is_gst_applicable, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                income.id, income.date.isoformat(), income.description, income.base_amount,
                income.client_name, income.client_state, income.user_state,
                json.dumps(income.gst_calculation.model_dump()), income.invoice_number,
                income.is_gst_applicable, income.created_at.isoformat()
            ))
            await db.commit()
        
        return income
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc

@api_router.get("/income", response_model=List[Income])
async def get_income():
    try:
        async with connection() as db:
            async with db.execute('SELECT * FROM income ORDER BY date DESC') as cursor:
                rows = await cursor.fetchall()
        
        income_records = []
        for row in rows:
            gst_calc_dict = json.loads(row[7])  # gst_calculation column
            gst_calc = GSTCalculation(**gst_calc_dict)
            
            income = Income(
                id=row[0],
                date=datetime.fromisoformat(row[1]).date(),
                description=row[2],
                base_amount=row[3],
                client_name=row[4] or "",
                client_state=row[5] or "",
                user_state=row[6] or "Karnataka",
                gst_calculation=gst_calc,
                invoice_number=row[8],
                is_gst_applicable=row[9],
                created_at=datetime.fromisoformat(row[10])
            )
            income_records.append(income)
        
        return income_records
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc

@api_router.get("/gst-summary", response_model=GSTSummary)
async def get_gst_summary():
    try:
        summary = GSTSummary()
        
        # Get all income records
        async with connection() as db:
            async with db.execute('SELECT gst_calculation FROM income') as cursor:
                income_rows = await cursor.fetchall()
            
            for row in income_rows:
                gst_calc_dict = json.loads(row[0])
                gst_calc = GSTCalculation(**gst_calc_dict)
                summary.total_sales += gst_calc.total_amount
                summary.output_gst += gst_calc.total_gst
                summary.cgst_liability += gst_calc.cgst
                summary.sgst_liability += gst_calc.sgst
                summary.igst_liability += gst_calc.igst
            
            # Get all expense records
            async with db.execute('SELECT gst_calculation FROM expenses') as cursor:
                expense_rows = await cursor.fetchall()
            
            for row in expense_rows:
                gst_calc_dict = json.loads(row[0])
                gst_calc = GSTCalculation(**gst_calc_dict)
                summary.total_purchases += gst_calc.total_amount
                summary.input_tax_credit += gst_calc.total_gst
                
                # Subtract input GST from liability
                summary.cgst_liability -= gst_calc.cgst
                summary.sgst_liability -= gst_calc.sgst
                summary.igst_liability -= gst_calc.igst
        
        summary.net_gst_liability = summary.output_gst - summary.input_tax_credit
        
        return summary
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc

@api_router.get("/tax-advice/history")
async def consultation_history():
    async with connection() as db:
        db.row_factory = aiosqlite.Row
        rows = await db.execute_fetchall("""
            SELECT session_id AS id, session_id AS sessionId, query, response,
                   timestamp AS createdAt FROM tax_consultations
            ORDER BY timestamp DESC, rowid DESC LIMIT 10
        """)
        return [dict(row) for row in rows]


@api_router.post("/tax-advice", response_model=TaxAdviceResponse)
async def get_tax_advice(request: TaxAdviceRequest):
    try:
        # For standalone version, provide static tax advice
        # In a full version, this would integrate with AI services
        session_id = str(uuid.uuid4())
        
        # Get GST summary for context
        gst_summary = await get_gst_summary()
        
        # Generate contextual advice based on query
        advice = generate_tax_advice(request.query, gst_summary)
        
        # Store consultation
        async with connection() as db:
            await db.execute('''
                INSERT INTO tax_consultations (session_id, query, response, timestamp, user_context)
                VALUES (?, ?, ?, ?, ?)
            ''', (
                session_id, request.query, advice, utc_now().isoformat(),
                json.dumps(request.user_context or {})
            ))
            await db.commit()
        
        return TaxAdviceResponse(advice=advice, session_id=session_id)
        
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc

def generate_tax_advice(query: str, gst_summary: GSTSummary) -> str:
    """Generate contextual tax advice based on query and financial data"""
    query_lower = query.lower()
    
    base_context = f"""
Based on your current financial position:
• Total Sales: ₹{gst_summary.total_sales:,.2f}
• Total Purchases: ₹{gst_summary.total_purchases:,.2f}
• Net GST Liability: ₹{gst_summary.net_gst_liability:,.2f}
• Input Tax Credit Available: ₹{gst_summary.input_tax_credit:,.2f}

"""
    
    if "optimize" in query_lower or "save" in query_lower:
        advice = base_context + """
TAX OPTIMIZATION STRATEGIES:

1. **Maximize Input Tax Credit**:
   - Ensure all business purchases have proper GST invoices
   - Claim ITC on office rent, equipment, and professional services
   - Keep detailed records of all business expenses

2. **Timing Your Expenses**:
   - Make major equipment purchases before quarter-end
   - Prepay annual software subscriptions for higher ITC
   - Schedule business travel and conferences strategically

3. **GST Registration Benefits**:
   - If turnover > ₹20 lakhs, GST registration is mandatory
   - Voluntary registration below threshold gives ITC benefits
   - Composition scheme for smaller businesses (turnover < ₹1.5 cr)

4. **Documentation**:
   - Maintain proper invoice format with GST details
   - Use e-invoicing for B2B transactions > ₹500
   - Keep backup of all digital records
"""
    
    elif "filing" in query_lower or "return" in query_lower:
        advice = base_context + """
GST FILING GUIDANCE:

1. **Monthly/Quarterly Returns**:
   - GSTR-1: Details of outward supplies (quarterly if turnover < ₹1.5 cr)
   - GSTR-3B: Summary return with tax payment (monthly)
   - File returns by 20th of following month

2. **Annual Return**:
   - GSTR-9: Annual return (due by 31st December)
   - GSTR-9C: Audit report if turnover > ₹2 cr

3. **ITR Filing for Freelancers**:
   - Use ITR-4 if opting for presumptive taxation
   - ITR-3 for regular business income computation
   - File by 31st July for the previous financial year

4. **Key Deadlines**:
   - GST Payment: 20th of next month
   - TDS Return: 7th of next month
   - Advance Tax: 15th June, Sept, Dec, March
"""
    
    elif "deduction" in query_lower or "expense" in query_lower:
        advice = base_context + """
FREELANCER TAX DEDUCTIONS:

1. **Business Expenses (100% deductible)**:
   - Home office expenses (rent, electricity proportionate)
   - Internet and phone bills
   - Computer, software, and equipment
   - Professional development courses

2. **Section 80C Deductions (₹1.5 lakh limit)**:
   - EPF contributions
   - PPF investments
   - ELSS mutual funds
   - Life insurance premiums

3. **Other Key Deductions**:
   - Section 80D: Health insurance premiums
   - Section 24: Home loan interest
   - Section 80E: Education loan interest

4. **Business Setup Costs**:
   - Office setup and furniture
   - Professional consultation fees
   - Business registration costs
"""
    
    elif "compliance" in query_lower or "penalty" in query_lower:
        advice = base_context + """
GST COMPLIANCE CHECKLIST:

1. **Monthly Obligations**:
   - File GSTR-3B by 20th
   - Pay GST liability
   - Reconcile purchase and sales data

2. **Avoiding Penalties**:
   - Late filing fee: ₹50 per day per return
   - Interest on delayed payment: 18% per annum
   - Penalty for non-filing: ₹10,000 or 10% of tax due

3. **Record Keeping**:
   - Maintain books for 72 months
   - Digital invoices and receipts
   - Bank statement reconciliation

4. **Input Tax Credit Rules**:
   - ITC can be claimed within 2 years of invoice date
   - Reverse charge mechanism for certain services
   - Blocked credits: personal use, motor vehicles (except for business)
"""
    
    else:
        advice = base_context + """
GENERAL GST & TAX GUIDANCE:

1. **Current Status Analysis**:
   Your net GST liability suggests you're effectively managing input tax credits. Keep maintaining proper documentation for all business expenses.

2. **Key Recommendations**:
   - Set aside 30% of income for taxes
   - Quarterly tax planning reviews
   - Professional CA consultation for complex matters
   - Use accounting software for better tracking

3. **Immediate Action Items**:
   - Ensure all invoices are GST compliant
   - Review and claim pending input tax credits
   - Plan advance tax payments to avoid interest
   - Keep physical and digital backup of all records

4. **Long-term Strategy**:
   - Consider business structure optimization
   - Plan for tax-efficient investments
   - Regular compliance health checks
   - Stay updated with GST rate changes

For personalized advice on complex matters, consult a Chartered Accountant familiar with your business domain.
"""
    
    return advice.strip()

@api_router.delete("/expenses/{expense_id}")
async def delete_expense(expense_id: str):
    async with connection() as db:
        cursor = await db.execute('DELETE FROM expenses WHERE id = ?', (expense_id,))
        await db.commit()
        
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Expense not found")
    
    return {"message": "Expense deleted successfully"}

@api_router.delete("/income/{income_id}")
async def delete_income(income_id: str):
    async with connection() as db:
        cursor = await db.execute('DELETE FROM income WHERE id = ?', (income_id,))
        await db.commit()
        
        if cursor.rowcount == 0:
            raise HTTPException(status_code=404, detail="Income record not found")
    
    return {"message": "Income record deleted successfully"}


# ==========================================
# COMPLIANCE API ENDPOINTS
# ==========================================

# ITR Calculation & Filing
@api_router.post("/compliance/itr/calculate", response_model=ITRCalculationResponse)
async def calculate_itr(request: ITRFilingRequest):
    """Calculate ITR for both old and new tax regimes"""
    try:
        # Get income and expense data for the financial year
        if request.financial_year not in NEW_BANDS:
            raise HTTPException(422, "Unsupported estimate year")
        year = int(request.financial_year[:4]) + 1
        if request.assessment_year != f"{year}-{str(year+1)[2:]}":
            raise HTTPException(422, "Assessment year must follow the financial year")
        if request.dob >= date(year, 3, 31):
            raise HTTPException(422, "Check date of birth")
        fy_start = datetime.strptime(request.financial_year.split('-')[0] + '-04-01', '%Y-%m-%d')
        fy_end = datetime.strptime(str(int(request.financial_year.split('-')[0]) + 1) + '-03-31', '%Y-%m-%d')
        
        async with connection() as db:
            # Get income for the financial year
            async with db.execute('''
                SELECT * FROM income 
                WHERE date >= ? AND date <= ?
                ORDER BY date
            ''', (fy_start.date().isoformat(), fy_end.date().isoformat())) as cursor:
                income_rows = await cursor.fetchall()
            
            # Get expenses for the financial year
            async with db.execute('''
                SELECT * FROM expenses 
                WHERE date >= ? AND date <= ?
                ORDER BY date
            ''', (fy_start.date().isoformat(), fy_end.date().isoformat())) as cursor:
                expense_rows = await cursor.fetchall()
        
        # Calculate gross income
        total_income = round(money_sum(row[3] for row in income_rows), 2)
        total_expenses = round(money_sum(row[4] for row in expense_rows), 2)
        gross_total_income = max(0, round(total_income - total_expenses, 2))
        age = year - request.dob.year - ((request.dob.month, request.dob.day) > (3, 31))
        old_calc = ITROldRegimeCalculation()
        new_calc = ITRNewRegimeCalculation()
        old_bands = estimate(old_calc, gross_total_income, request.financial_year, age, False)
        new_bands = estimate(new_calc, gross_total_income, request.financial_year, age, True)

        # Determine recommended regime
        recommended = TaxRegime.NEW if new_calc.total_tax_liability < old_calc.total_tax_liability else TaxRegime.OLD
        tax_savings = abs(old_calc.total_tax_liability - new_calc.total_tax_liability)
        
        # Prepare JSON data for return filing
        json_data = {
            "personal_info": {
                "pan": request.pan,
                "name": request.name,
                "dob": request.dob.isoformat(),
                "mobile": request.mobile,
                "email": request.email,
                "address": request.address,
                "city": request.city,
                "state": request.state,
                "pincode": request.pincode,
            },
            "financial_year": request.financial_year,
            "assessment_year": request.assessment_year,
            "form_type": request.form_type.value,
            "regime": request.regime.value,
            "bands": {"old": old_bands, "new": new_bands},
            "income": {
                "gross_total": gross_total_income,
                "business_income": total_income - total_expenses,
            },
            "old_regime": old_calc.model_dump(),
            "new_regime": new_calc.model_dump(),
            "recommended_regime": recommended.value,
            "tax_savings": tax_savings,
        }
        
        # Save ITR filing
        filing_id = str(uuid.uuid4())
        async with connection() as db:
            await db.execute('''
                INSERT INTO itr_filings 
                (id, form_type, financial_year, assessment_year, regime, pan, aadhaar, name, dob, 
                 mobile, email, address, city, state, pincode, bank_accounts, 
                 calculation_data, json_data, status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                filing_id, request.form_type.value, request.financial_year, request.assessment_year,
                request.regime.value, request.pan, request.aadhaar, request.name, request.dob.isoformat(),
                request.mobile, request.email, request.address, request.city, request.state, request.pincode,
                json.dumps(request.bank_accounts), json.dumps(old_calc.model_dump()), json.dumps(json_data),
                'draft', utc_now().isoformat(), utc_now().isoformat()
            ))
            await db.commit()
        
        response = ITRCalculationResponse(
            regime=request.regime,
            form_type=request.form_type,
            old_regime=old_calc,
            new_regime=new_calc,
            recommended_regime=recommended,
            tax_savings=tax_savings,
            json_data=json_data
        )
        
        return response
        
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.get("/compliance/itr/filings")
async def get_itr_filings():
    """Get all ITR filings"""
    try:
        async with connection() as db:
            async with db.execute('SELECT * FROM itr_filings ORDER BY created_at DESC') as cursor:
                rows = await cursor.fetchall()
        
        filings = []
        for row in rows:
            filing = {
                "id": row[0],
                "form_type": row[1],
                "financial_year": row[2],
                "assessment_year": row[3],
                "regime": row[4],
                "pan": row[5],
                "aadhaar": row[6],
                "name": row[7],
                "dob": row[8],
                "mobile": row[9],
                "email": row[10],
                "address": row[11],
                "city": row[12],
                "state": row[13],
                "pincode": row[14],
                "bank_accounts": json.loads(row[15]) if row[15] else [],
                "calculation_data": json.loads(row[16]) if row[16] else {},
                "json_data": json.loads(row[17]) if row[17] else {},
                "status": row[18],
                "created_at": row[19],
                "updated_at": row[20],
            }
            filings.append(filing)
        
        return filings
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


# GST Return Endpoints
@api_router.post("/compliance/gst/gstr1")
async def generate_gstr1(request: GSTR1Request):
    """Generate GSTR-1 return data"""
    try:
        # Get B2B and B2C invoices from income data
        async with connection() as db:
            async with db.execute('''
                SELECT * FROM income 
                WHERE strftime('%m%Y', date) = ?
                ORDER BY date
            ''', (request.fp,)) as cursor:
                income_rows = await cursor.fetchall()
        
        items = list(request.items)
        for row in ([] if items else income_rows):
            gst_calc = json.loads(row[7])
            client_state = row[5] or ""
            user_state = row[6] or "Karnataka"
            
            item = GSTR1Item(
                gstin=request.gstin,
                trade_name=row[4] or "Unknown",
                invoice_number=row[8] or f"INV-{row[0][:8]}",
                invoice_date=datetime.fromisoformat(row[1]).date(),
                invoice_value=gst_calc.get('total_amount', 0),
                place_of_supply=client_state,
                reverse_charge=False,
                invoice_type="Unclassified",
                rate=gst_calc.get('gst_rate', 18),
                taxable_value=gst_calc.get('base_amount', 0),
                cgst=gst_calc.get('cgst', 0),
                sgst=gst_calc.get('sgst', 0),
                igst=gst_calc.get('igst', 0),
                cess=0
            )
            items.append(item)
        
        # Save GSTR-1
        return_id = str(uuid.uuid4())
        async with connection() as db:
            await db.execute('''
                INSERT INTO gst_returns 
                (id, return_type, gstin, fp, financial_year, return_data, status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                return_id, "GSTR-1", request.gstin, request.fp, request.financial_year,
                json.dumps([item.model_dump(mode="json") for item in items]), "draft",
                utc_now().isoformat(), utc_now().isoformat()
            ))
            await db.commit()
        
        return {
            "id": return_id,
            "gstin": request.gstin,
            "fp": request.fp,
            "financial_year": request.financial_year,
            "total_invoices": len(items),
            "total_value": money_sum(i.invoice_value for i in items),
            "total_taxable": money_sum(i.taxable_value for i in items),
            "total_cgst": money_sum(i.cgst for i in items),
            "total_sgst": money_sum(i.sgst for i in items),
            "total_igst": money_sum(i.igst for i in items),
            "items": [item.model_dump() for item in items],
            "status": "draft"
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.post("/compliance/gst/gstr3b")
async def generate_gstr3b(request: GSTR3BRequest):
    """Generate GSTR-3B return data"""
    try:
        # Get summary data from income and expenses
        async with connection() as db:
            async with db.execute('''
                SELECT gst_calculation FROM income 
                WHERE strftime('%m%Y', date) = ?
            ''', (request.fp,)) as cursor:
                income_rows = await cursor.fetchall()
            
            async with db.execute('''
                SELECT gst_calculation FROM expenses 
                WHERE strftime('%m%Y', date) = ?
            ''', (request.fp,)) as cursor:
                expense_rows = await cursor.fetchall()
        
        # Calculate totals
        taxable_outward = 0.0
        zero_rated_outward = 0.0
        exempt_outward = 0.0
        total_outward = 0.0
        total_itc = 0.0
        igst_liability = 0.0
        cgst_liability = 0.0
        sgst_liability = 0.0
        
        for row in income_rows:
            gst_calc = json.loads(row[0])
            if gst_calc.get('gst_rate'):
                taxable_outward += gst_calc.get('base_amount', 0)
            total_outward += gst_calc.get('base_amount', 0)
            igst_liability += gst_calc.get('igst', 0)
            cgst_liability += gst_calc.get('cgst', 0)
            sgst_liability += gst_calc.get('sgst', 0)
        
        for row in expense_rows:
            gst_calc = json.loads(row[0])
            total_itc += gst_calc.get('total_gst', 0)
        
        exempt_outward = total_outward - taxable_outward - zero_rated_outward
        
        # Auto-fill request with calculated values
        request.taxable_outward = taxable_outward
        request.zero_rated_outward = zero_rated_outward
        request.exempt_outward = exempt_outward
        request.total_outward = total_outward
        request.itc_available = total_itc
        request.itc_net = total_itc - request.itc_reversed
        request.igst_liability = igst_liability
        request.cgst_liability = cgst_liability
        request.sgst_liability = sgst_liability
        request.total_liability = igst_liability + cgst_liability + sgst_liability
        
        # Save GSTR-3B
        return_id = str(uuid.uuid4())
        async with connection() as db:
            await db.execute('''
                INSERT INTO gst_returns 
                (id, return_type, gstin, fp, financial_year, return_data, status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                return_id, "GSTR-3B", request.gstin, request.fp, request.financial_year,
                json.dumps(request.model_dump()), "draft",
                utc_now().isoformat(), utc_now().isoformat()
            ))
            await db.commit()
        
        return {
            "id": return_id,
            "gstin": request.gstin,
            "fp": request.fp,
            "financial_year": request.financial_year,
            "data": request.model_dump(),
            "status": "draft"
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.post("/compliance/gst/gstr9")
async def generate_gstr9(request: GSTR9Request):
    """Generate GSTR-9 annual return"""
    try:
        # Get full year data
        fy_start = request.financial_year.split('-')[0] + '-04-01'
        fy_end = str(int(request.financial_year.split('-')[0]) + 1) + '-03-31'
        
        async with connection() as db:
            async with db.execute('''
                SELECT gst_calculation FROM income 
                WHERE date >= ? AND date <= ?
            ''', (fy_start, fy_end)) as cursor:
                income_rows = await cursor.fetchall()
            
            async with db.execute('''
                SELECT gst_calculation FROM expenses 
                WHERE date >= ? AND date <= ?
            ''', (fy_start, fy_end)) as cursor:
                expense_rows = await cursor.fetchall()
        
        # Calculate annual totals
        supplies = money_sum(json.loads(row[0])["base_amount"] for row in income_rows)
        credits = money_sum(json.loads(row[0])["total_gst"] for row in expense_rows)
        classified = request.b2b_supplies + request.b2c_supplies + request.export_supplies + request.exempt_supplies
        allocated = request.itc_on_inputs + request.itc_on_capital_goods + request.itc_on_input_services
        request.unclassified_supplies = round(supplies - classified, 2)
        request.unclassified_itc = round(credits - allocated, 2)
        if min(request.unclassified_supplies, request.unclassified_itc) < 0:
            raise HTTPException(422, "Allocations exceed ledger totals")
        request.total_itc = round(credits, 2)

        # Save GSTR-9
        return_id = str(uuid.uuid4())
        async with connection() as db:
            await db.execute('''
                INSERT INTO gst_returns 
                (id, return_type, gstin, fp, financial_year, return_data, status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                return_id, "GSTR-9", request.gstin, "ANNUAL", request.financial_year,
                json.dumps(request.model_dump()), "draft",
                utc_now().isoformat(), utc_now().isoformat()
            ))
            await db.commit()
        
        return {
            "id": return_id,
            "gstin": request.gstin,
            "financial_year": request.financial_year,
            "data": request.model_dump(),
            "status": "draft"
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.get("/compliance/gst/returns")
async def get_gst_returns():
    """Get all GST returns"""
    try:
        async with connection() as db:
            async with db.execute('SELECT * FROM gst_returns ORDER BY created_at DESC') as cursor:
                rows = await cursor.fetchall()
        
        returns = []
        for row in rows:
            ret = {
                "id": row[0],
                "return_type": row[1],
                "gstin": row[2],
                "fp": row[3],
                "financial_year": row[4],
                "return_data": json.loads(row[5]) if row[5] else {},
                "status": row[6],
                "filed_at": row[7],
                "acknowledgment_no": row[8],
                "created_at": row[9],
                "updated_at": row[10],
            }
            returns.append(ret)
        
        return returns
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


# TDS Return Endpoints
@api_router.post("/compliance/tds/return")
async def generate_tds_return(request: TDSReturnRequest):
    """Generate TDS return (Form 24Q/26Q/27Q)"""
    try:
        # Save TDS return
        return_id = str(uuid.uuid4())
        async with connection() as db:
            await db.execute('''
                INSERT INTO tds_returns 
                (id, tan, financial_year, quarter, form_type, return_data, status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                return_id, request.tan, request.financial_year, request.quarter,
                request.form_type, json.dumps([p.model_dump(mode="json") for p in request.payments]),
                "draft", utc_now().isoformat(), utc_now().isoformat()
            ))
            await db.commit()
        
        total_tax = money_sum(p.tax_deducted for p in request.payments)
        total_amount = money_sum(p.amount_paid for p in request.payments)
        
        return {
            "id": return_id,
            "tan": request.tan,
            "financial_year": request.financial_year,
            "quarter": request.quarter,
            "form_type": request.form_type,
            "total_payments": len(request.payments),
            "total_amount": total_amount,
            "total_tax_deducted": total_tax,
            "payments": [p.model_dump() for p in request.payments],
            "status": "draft"
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.get("/compliance/tds/returns")
async def get_tds_returns():
    """Get all TDS returns"""
    try:
        async with connection() as db:
            async with db.execute('SELECT * FROM tds_returns ORDER BY created_at DESC') as cursor:
                rows = await cursor.fetchall()
        
        returns = []
        for row in rows:
            ret = {
                "id": row[0],
                "tan": row[1],
                "financial_year": row[2],
                "quarter": row[3],
                "form_type": row[4],
                "return_data": json.loads(row[5]) if row[5] else [],
                "status": row[6],
                "filed_at": row[7],
                "acknowledgment_no": row[8],
                "created_at": row[9],
                "updated_at": row[10],
            }
            returns.append(ret)
        
        return returns
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


# Compliance Calendar Endpoints
@api_router.post("/compliance/calendar", response_model=ComplianceCalendarResponse)
async def generate_compliance_calendar(request: ComplianceCalendarRequest):
    """Generate compliance calendar for the financial year"""
    try:
        fy_start_year = int(request.financial_year.split('-')[0])
        fy_end_year = fy_start_year + 1
        
        events = []
        
        # Generate GST return due dates
        months = [
            ("Apr", 4, fy_start_year), ("May", 5, fy_start_year), ("Jun", 6, fy_start_year),
            ("Jul", 7, fy_start_year), ("Aug", 8, fy_start_year), ("Sep", 9, fy_start_year),
            ("Oct", 10, fy_start_year), ("Nov", 11, fy_start_year), ("Dec", 12, fy_start_year),
            ("Jan", 1, fy_end_year), ("Feb", 2, fy_end_year), ("Mar", 3, fy_end_year)
        ]
        
        for month_name, month_num, year in months:
            following = date(year + (month_num == 12), month_num % 12 + 1, 1)
            events.append(ComplianceEvent(
                event_type=ComplianceEventType.GSTR1, title=f"GSTR-1 for {month_name} {year}",
                description="Monthly outward supplies return", due_date=following.replace(day=11),
                financial_year=request.financial_year, period=f"{month_name} {year}",
                is_recurring=True, recurrence_pattern="monthly", gstin=request.gstin
            ))

            # GSTR-3B (monthly, due 20th)
            due = following.replace(day=20)
            events.append(ComplianceEvent(
                event_type=ComplianceEventType.GSTR3B,
                title=f"GSTR-3B for {month_name} {year}",
                description="Monthly summary return with tax payment",
                due_date=due,
                financial_year=request.financial_year,
                period=f"{month_name} {year}",
                is_recurring=True,
                recurrence_pattern="monthly",
                gstin=request.gstin
            ))
            
            # GST Payment (same as GSTR-3B due date)
            events.append(ComplianceEvent(
                event_type=ComplianceEventType.GST_PAYMENT,
                title=f"GST Payment for {month_name} {year}",
                description="Monthly GST tax payment",
                due_date=due,
                financial_year=request.financial_year,
                period=f"{month_name} {year}",
                is_recurring=True,
                recurrence_pattern="monthly",
                gstin=request.gstin
            ))
        
        # GSTR-9 Annual (due 31st Dec)
        events.append(ComplianceEvent(
            event_type=ComplianceEventType.GSTR9,
            title="GSTR-9 Annual Return",
            description="Annual GST return",
            due_date=date(fy_end_year, 12, 31),
            financial_year=request.financial_year,
            period=f"FY {request.financial_year}",
            is_recurring=True,
            recurrence_pattern="annually",
            gstin=request.gstin
        ))
        
        # GSTR-9C Audit (if turnover > 2Cr)
        events.append(ComplianceEvent(
            event_type=ComplianceEventType.GSTR9C,
            title="GSTR-9C Audit Report",
            description="GST audit report for turnover > ₹2 Cr",
            due_date=date(fy_end_year, 12, 31),
            financial_year=request.financial_year,
            period=f"FY {request.financial_year}",
            gstin=request.gstin
        ))
        
        # ITR Filing (due 31st July)
        events.append(ComplianceEvent(
            event_type=ComplianceEventType.ITR_FILING,
            title="ITR Filing",
            description="Income Tax Return filing for freelancers/business",
            due_date=date(fy_end_year, 7, 31),
            financial_year=request.financial_year,
            period=f"A.Y. {fy_end_year}-{str(fy_end_year + 1)[2:]}",
            is_recurring=True,
            recurrence_pattern="annually",
            pan=request.pan
        ))
        
        # Advance Tax (4 installments)
        advance_tax_dates = [
            (6, 15, fy_start_year, "1st Installment (15%)"),
            (9, 15, fy_start_year, "2nd Installment (45%)"),
            (12, 15, fy_start_year, "3rd Installment (75%)"),
            (3, 15, fy_end_year, "4th Installment (100%)")
        ]
        
        for month, day, year, desc in advance_tax_dates:
            events.append(ComplianceEvent(
                event_type=ComplianceEventType.ADVANCE_TAX,
                title=f"Advance Tax - {desc}",
                description=f"Advance tax payment - {desc}",
                due_date=date(year, month, day),
                financial_year=request.financial_year,
                period=f"{date(year, month, day).strftime('%b %Y')}",
                is_recurring=True,
                recurrence_pattern="quarterly",
                pan=request.pan
            ))
        
        # TDS Returns (quarterly)
        tds_quarters = [
            (1, (7, 31, fy_start_year), "Q1 (Apr-Jun)"),
            (2, (10, 31, fy_start_year), "Q2 (Jul-Sep)"),
            (3, (1, 31, fy_end_year), "Q3 (Oct-Dec)"),
            (4, (5, 31, fy_end_year), "Q4 (Jan-Mar)")
        ]

        for quarter, (month, day, year), period in tds_quarters:
            events.append(ComplianceEvent(
                event_type=ComplianceEventType.TDS_RETURN,
                title=f"TDS Return Q{quarter}",
                description=f"Quarterly TDS return for {period}",
                due_date=date(year, month, day),
                financial_year=request.financial_year,
                period=period,
                is_recurring=True,
                recurrence_pattern="quarterly",
                tan=request.tan
            ))
            
        for label, month, year in months:
            events.append(ComplianceEvent(
                event_type=ComplianceEventType.TDS_PAYMENT, title=f"TDS Payment for {label} {year}",
                description="Monthly deposit estimate for regular non-government deductors",
                due_date=date(year + (month == 12), month % 12 + 1, 30 if month == 3 else 7),
                financial_year=request.financial_year, period=f"{label} {year}",
                is_recurring=True, recurrence_pattern="monthly", tan=request.tan
            ))

        async with connection() as db:
            await db.execute("BEGIN IMMEDIATE")
            for event in events:
                existing = await db.execute_fetchall("""
                    SELECT id, completed, completed_at FROM compliance_events
                    WHERE event_type=? AND period=? AND financial_year=?
                    AND gstin IS ? AND tan IS ? AND pan IS ?
                    ORDER BY completed DESC LIMIT 1
                """, (event.event_type.value, event.period, event.financial_year, event.gstin, event.tan, event.pan))
                if existing:
                    event.id, done, completed = existing[0]
                    event.completed = bool(done)
                    event.completed_at = datetime.fromisoformat(completed) if completed else None
                    await db.execute("UPDATE compliance_events SET due_date=?, title=?, recurrence_pattern=? WHERE id=?",
                                     (event.due_date.isoformat(), event.title, event.recurrence_pattern, event.id))
                    continue
                await db.execute("""
                    INSERT INTO compliance_events 
                    (id, event_type, title, description, due_date, financial_year, period,
                     is_recurring, recurrence_pattern, gstin, tan, pan, completed, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    event.id, event.event_type.value, event.title, event.description,
                    event.due_date.isoformat(), event.financial_year, event.period,
                    event.is_recurring, event.recurrence_pattern, event.gstin,
                    event.tan, event.pan, event.completed, utc_now().isoformat()
                ))
            await db.commit()
        
        # Sort by due date
        events.sort(key=lambda e: e.due_date)
        
        # Separate upcoming and overdue
        today = date.today()
        upcoming = [e for e in events if e.due_date >= today and not e.completed]
        overdue = [e for e in events if e.due_date < today and not e.completed]
        
        return ComplianceCalendarResponse(
            events=events,
            upcoming=upcoming[:20],  # Next 20 upcoming
            overdue=overdue
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.get("/compliance/calendar")
async def get_compliance_calendar(financial_year: str = None):
    """Get compliance calendar events"""
    try:
        async with connection() as db:
            if financial_year:
                async with db.execute('''
                    SELECT * FROM compliance_events 
                    WHERE financial_year = ?
                    ORDER BY due_date
                ''', (financial_year,)) as cursor:
                    rows = await cursor.fetchall()
            else:
                async with db.execute('SELECT * FROM compliance_events ORDER BY due_date') as cursor:
                    rows = await cursor.fetchall()
        
        events = []
        for row in rows:
            event = ComplianceEvent(
                id=row[0],
                event_type=ComplianceEventType(row[1]),
                title=row[2],
                description=row[3],
                due_date=datetime.fromisoformat(row[4]).date(),
                financial_year=row[5],
                period=row[6],
                is_recurring=bool(row[7]),
                recurrence_pattern=row[8],
                gstin=row[9],
                tan=row[10],
                pan=row[11],
                completed=bool(row[12]),
                completed_at=datetime.fromisoformat(row[13]) if row[13] else None,
                created_at=datetime.fromisoformat(row[14])
            )
            events.append(event)
        
        today = date.today()
        upcoming = [e for e in events if e.due_date >= today and not e.completed]
        overdue = [e for e in events if e.due_date < today and not e.completed]
        
        return ComplianceCalendarResponse(
            events=events,
            upcoming=upcoming[:20],
            overdue=overdue
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.patch("/compliance/calendar/{event_id}/complete")
async def mark_compliance_complete(event_id: str):
    """Mark a compliance event as completed"""
    try:
        async with connection() as db:
            cursor = await db.execute('''
                UPDATE compliance_events 
                SET completed = 1, completed_at = ?
                WHERE id = ?
            ''', (utc_now().isoformat(), event_id))
            await db.commit()
            
            if cursor.rowcount == 0:
                raise HTTPException(status_code=404, detail="Event not found")
        
        return {"message": "Event marked as completed"}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


# ==========================================
# GSTR-2A/2B RECONCILIATION ENDPOINTS
# ==========================================

def parse_supplier_invoices(data):
    invoices = []
    try:
        for supplier in data["b2b"]:
            for inv in supplier["inv"]:
                taxes = dict.fromkeys(("txval", "camt", "samt", "iamt"), 0.0)
                for item in inv["itms"]:
                    line = item.get("itm_det", item)
                    for key in taxes:
                        taxes[key] += float(line.get(key, 0))
                invoices.append({
                    "supplier_gstin": supplier["ctin"], "invoice_number": inv["inum"],
                    "invoice_date": datetime.strptime(inv["idt"], "%d-%m-%Y").date().isoformat(),
                    "invoice_value": float(inv["val"]), "taxable_value": taxes["txval"],
                    "cgst": taxes["camt"], "sgst": taxes["samt"], "igst": taxes["iamt"],
                    "total_tax": taxes["camt"] + taxes["samt"] + taxes["iamt"], "matched": False
                })
        json.dumps(invoices, allow_nan=False)
    except (KeyError, TypeError, ValueError, AttributeError, OverflowError) as exc:
        raise HTTPException(422, "Invalid supplier invoice data") from exc
    return invoices


@api_router.post("/compliance/gstr2a/upload")
async def upload_gstr2a(request: GSTR2AUploadRequest):
    invoices = parse_supplier_invoices(request.json_data)
    key = str(uuid.uuid4())
    async with connection() as db:
        await db.execute("""
            INSERT INTO gstr2a_data (id, gstin, fp, financial_year, json_data, uploaded_at)
            VALUES (?,?,?,?,?,?)
        """, (key, request.gstin, request.fp, request.financial_year,
              json.dumps(request.json_data), utc_now().isoformat()))
        await db.commit()
    return {"upload_id": key, "total_invoices": len(invoices),
            "total_value": sum(i["invoice_value"] for i in invoices)}


@api_router.post("/compliance/gstr2b/upload")
async def upload_gstr2b(request: GSTR2AUploadRequest):
    totals = {"itc_eligible": 0.0, "itc_ineligible": 0.0}
    try:
        for supplier in request.json_data["b2b"]:
            for invoice in supplier["inv"]:
                for item in invoice["itms"]:
                    line = item.get("itm_det", item)
                    flag = item.get("itc_avl", invoice.get("itcavl"))
                    if flag in ("Y", "N"):
                        tax = sum(float(line.get(k, 0)) for k in ("iamt", "camt", "samt", "csamt"))
                        if not tax:
                            tax = float(line["txval"]) * float(line["rt"]) / 100
                        totals["itc_eligible" if flag == "Y" else "itc_ineligible"] += tax
                    else:
                        totals["itc_eligible"] += float(flag)
        summary = json.dumps(totals, allow_nan=False)
    except (AttributeError, TypeError, KeyError, ValueError, OverflowError) as exc:
        raise HTTPException(422, "Invalid eligibility data") from exc
    key = str(uuid.uuid4())
    async with connection() as db:
        await db.execute("""
            INSERT INTO gstr2b_data (id, gstin, fp, financial_year, json_data, summary, uploaded_at)
            VALUES (?,?,?,?,?,?,?)
        """, (key, request.gstin, request.fp, request.financial_year,
              json.dumps(request.json_data), summary, utc_now().isoformat()))
        await db.commit()
    return {"upload_id": key, **totals}


@api_router.post("/compliance/reconcile")
async def run_reconciliation(gstin: str, fp: str, financial_year: str):
    """Run GSTR-2A/2B vs Purchase Register reconciliation"""
    try:
        async with connection() as db:
            uploads = await db.execute_fetchall("""
                SELECT json_data FROM gstr2a_data WHERE gstin=? AND fp=? AND financial_year=?
                ORDER BY rowid DESC LIMIT 1
            """, (gstin, fp, financial_year))
            if not uploads:
                raise HTTPException(404, "Upload a statement for this period first")
            credits = await db.execute_fetchall("""
                SELECT summary FROM gstr2b_data WHERE gstin=? AND fp=? AND financial_year=?
                ORDER BY rowid DESC LIMIT 1
            """, (gstin, fp, financial_year))
            purchase_rows = await db.execute_fetchall("""
                SELECT * FROM expenses WHERE strftime('%m%Y', date)=?
            """, (fp,))
        gstr2a_invoices = parse_supplier_invoices(json.loads(uploads[0][0]))
        purchase_invoices = []
        for row in purchase_rows:
            gst_calc = json.loads(row[8])
            purchase_invoices.append({
                'id': row[0],
                'vendor_gstin': row[12] or '',
                'invoice_number': row[9] or '',
                'date': row[1],
                'taxable_value': gst_calc.get('base_amount', 0),
                'cgst': gst_calc.get('cgst', 0),
                'sgst': gst_calc.get('sgst', 0),
                'igst': gst_calc.get('igst', 0),
                'total_tax': gst_calc.get('total_gst', 0),
                'invoice_value': gst_calc.get('total_amount', 0),
                'matched': False
            })
        
        # Matching logic: exact match on GSTIN + Invoice Number + Value
        matched = []
        unmatched_gstr2a = []
        unmatched_purchase = []
        
        for g2a in gstr2a_invoices:
            match_found = False
            for pur in purchase_invoices:
                if not pur['matched'] and pur['vendor_gstin'] and pur['invoice_number'] and g2a['supplier_gstin'] == pur['vendor_gstin'] \
                   and g2a['invoice_number'] == pur['invoice_number'] \
                   and abs(g2a['invoice_value'] - pur['invoice_value']) < 0.005:
                    match_found = True
                    pur['matched'] = True
                    g2a['matched'] = True
                    matched.append({
                        'gstr2a': g2a,
                        'purchase': pur,
                        'match_type': 'exact',
                        'tax_diff': abs(g2a['total_tax'] - pur['total_tax'])
                    })
                    break
            
            if not match_found:
                unmatched_gstr2a.append(g2a)
        
        for pur in purchase_invoices:
            if not pur['matched']:
                unmatched_purchase.append(pur)
        
        # Calculate totals
        matched_value = sum(m['gstr2a']['invoice_value'] for m in matched)
        unmatched_gstr2a_value = sum(u['invoice_value'] for u in unmatched_gstr2a)
        unmatched_purchase_value = sum(u['invoice_value'] for u in unmatched_purchase)
        
        # Save reconciliation result
        result_id = str(uuid.uuid4())
        result = ReconciliationResult(
            period=fp,
            itc_available_gstr2b=json.loads(credits[0][0])["itc_eligible"] if credits and credits[0][0] else 0,
            itc_claimed_purchase=sum(p["total_tax"] for p in purchase_invoices),
            total_gstr2a_invoices=len(gstr2a_invoices),
            total_purchase_invoices=len(purchase_invoices),
            matched_count=len(matched),
            unmatched_gstr2a=len(unmatched_gstr2a),
            unmatched_purchase=len(unmatched_purchase),
            matched_value=matched_value,
            unmatched_gstr2a_value=unmatched_gstr2a_value,
            unmatched_purchase_value=unmatched_purchase_value,
            discrepancies=[m for m in matched if m['tax_diff'] > 1.0],
            matched_invoices=matched,
            unmatched_gstr2a_invoices=unmatched_gstr2a,
            unmatched_purchase_invoices=unmatched_purchase
        )
        
        async with connection() as db:
            await db.execute('''
                INSERT INTO reconciliation_results (id, gstin, fp, financial_year, result_data, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
            ''', (
                result_id, gstin, fp, financial_year,
                json.dumps(result.model_dump()), utc_now().isoformat()
            ))
            await db.commit()
        
        return result
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.get("/compliance/reconciliation/history")
async def get_reconciliation_history(gstin: str, financial_year: str = None):
    """Get reconciliation history"""
    try:
        async with connection() as db:
            if financial_year:
                async with db.execute('''
                    SELECT * FROM reconciliation_results 
                    WHERE gstin = ? AND financial_year = ?
                    ORDER BY created_at DESC
                ''', (gstin, financial_year)) as cursor:
                    rows = await cursor.fetchall()
            else:
                async with db.execute('''
                    SELECT * FROM reconciliation_results 
                    WHERE gstin = ?
                    ORDER BY created_at DESC
                ''', (gstin,)) as cursor:
                    rows = await cursor.fetchall()
        
        results = []
        for row in rows:
            results.append({
                'id': row[0],
                'gstin': row[1],
                'fp': row[2],
                'financial_year': row[3],
                'result_data': json.loads(row[4]),
                'created_at': row[5]
            })
        
        return results
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


# ==========================================
# E-INVOICING (IRN) ENDPOINTS
# ==========================================

@api_router.post("/compliance/einvoice/generate-irn")
async def generate_irn(request: IRNGenerationRequest):
    raise HTTPException(503, "Government registration unavailable. No document was issued.")


@api_router.get("/compliance/einvoice/irns")
async def get_irn_records(gstin: str, financial_year: str = None):
    """Get IRN records"""
    try:
        async with connection() as db:
            if financial_year:
                fy_start = financial_year.split('-')[0] + '-04-01'
                fy_end = str(int(financial_year.split('-')[0]) + 1) + '-03-31'
                async with db.execute('''
                    SELECT * FROM irn_records 
                    WHERE gstin = ? AND invoice_date >= ? AND invoice_date <= ?
                    ORDER BY created_at DESC
                ''', (gstin, fy_start, fy_end)) as cursor:
                    rows = await cursor.fetchall()
            else:
                async with db.execute('''
                    SELECT * FROM irn_records WHERE gstin = ? ORDER BY created_at DESC
                ''', (gstin,)) as cursor:
                    rows = await cursor.fetchall()
        
        records = []
        for row in rows:
            records.append({
                'id': row[0], 'irn': row[1], 'ack_no': row[2], 'ack_date': row[3],
                'gstin': row[4], 'invoice_number': row[5], 'invoice_date': row[6],
                'invoice_value': row[7], 'status': row[10], 'created_at': row[11]
            })
        return records
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


# ==========================================
# E-WAY BILL ENDPOINTS
# ==========================================

@api_router.post("/compliance/ewaybill/generate")
async def generate_ewaybill(request: EWayBillRequest):
    raise HTTPException(503, "Government registration unavailable. No document was issued.")


@api_router.get("/compliance/ewaybill/records")
async def get_ewaybill_records(gstin: str, financial_year: str = None):
    """Get E-Way Bill records"""
    try:
        async with connection() as db:
            if financial_year:
                fy_start = financial_year.split('-')[0] + '-04-01'
                fy_end = str(int(financial_year.split('-')[0]) + 1) + '-03-31'
                async with db.execute('''
                    SELECT * FROM ewaybill_records 
                    WHERE gstin = ? AND eway_bill_date >= ? AND eway_bill_date <= ?
                    ORDER BY created_at DESC
                ''', (gstin, fy_start, fy_end)) as cursor:
                    rows = await cursor.fetchall()
            else:
                async with db.execute('''
                    SELECT * FROM ewaybill_records WHERE gstin = ? ORDER BY created_at DESC
                ''', (gstin,)) as cursor:
                    rows = await cursor.fetchall()
        
        records = []
        for row in rows:
            records.append({
                'id': row[0], 'eway_bill_no': row[1], 'eway_bill_date': row[2],
                'valid_upto': row[3], 'gstin': row[4], 'doc_type': row[5],
                'doc_num': row[6], 'doc_date': row[7], 'from_gstin': row[8],
                'to_gstin': row[9], 'vehicle_no': row[10], 'distance': row[11],
                'tot_inv_val': row[12], 'status': row[13], 'qr_code': row[14],
                'created_at': row[15]
            })
        return records
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


# ==========================================
# DOCUMENT ATTACHMENT ENDPOINTS
# ==========================================

@api_router.post("/compliance/attachments/upload")
async def upload_attachment(payload: AttachmentUpload):
    allowed = {"application/pdf", "image/jpeg", "image/png", "application/json",
               "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}
    if payload.file_type not in allowed:
        raise HTTPException(415, "Unsupported document type")
    encoded = payload.file_data.removeprefix(f"data:{payload.file_type};base64,")
    try:
        size = len(base64.b64decode(encoded, validate=True))
    except ValueError as exc:
        raise HTTPException(422, "Invalid base64 document") from exc
    if not size or size > 10 * 1024 * 1024:
        raise HTTPException(413, "Expected a nonempty file up to 10 MiB")
    attachment = DocumentAttachment(**payload.model_dump(exclude={"file_data"}),
                                    file_size=size, file_data=encoded)
    try:
        async with connection() as db:
            await db.execute('''
                INSERT INTO document_attachments (id, transaction_type, transaction_id,
                    file_name, file_type, file_size, file_data, description, uploaded_at, uploaded_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                attachment.id, attachment.transaction_type, attachment.transaction_id,
                attachment.file_name, attachment.file_type, attachment.file_size,
                attachment.file_data, attachment.description, attachment.uploaded_at.isoformat(),
                attachment.uploaded_by
            ))
            await db.commit()
        
        return {"message": "Attachment uploaded", "id": attachment.id}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.get("/compliance/attachments/list")
async def list_documents(user_id: str):
    async with connection() as db:
        db.row_factory = aiosqlite.Row
        rows = await db.execute_fetchall("""
            SELECT id, transaction_type, transaction_id, file_name, file_type, file_size,
                   description, uploaded_at, uploaded_by FROM document_attachments
            WHERE uploaded_by=? ORDER BY uploaded_at DESC
        """, (user_id,))
        return [dict(row) for row in rows]


@api_router.get("/compliance/attachments/{attachment_id}")
async def read_document(attachment_id: str, user_id: str):
    from fastapi import Response
    async with connection() as db:
        rows = await db.execute_fetchall(
            "SELECT file_data, file_type FROM document_attachments WHERE id=? AND uploaded_by=?",
            (attachment_id, user_id))
    if not rows:
        raise HTTPException(404, "Document not found")
    encoded, mime = rows[0]
    return Response(base64.b64decode(encoded), media_type=mime,
                    headers={"Content-Disposition": "attachment", "Content-Security-Policy": "sandbox"})


@api_router.delete("/compliance/attachments/{attachment_id}")
async def delete_document(attachment_id: str, user_id: str):
    async with connection() as db:
        cursor = await db.execute("DELETE FROM document_attachments WHERE id=? AND uploaded_by=?",
                                  (attachment_id, user_id))
        if not cursor.rowcount:
            raise HTTPException(404, "Document not found")
        await db.commit()
    return {"message": "Document removed"}


@api_router.get("/compliance/attachments/{transaction_type}/{transaction_id}")
async def get_attachments(transaction_type: str, transaction_id: str):
    """Get attachments for a transaction"""
    try:
        async with connection() as db:
            async with db.execute('''
                SELECT * FROM document_attachments 
                WHERE transaction_type = ? AND transaction_id = ?
                ORDER BY uploaded_at DESC
            ''', (transaction_type, transaction_id)) as cursor:
                rows = await cursor.fetchall()
        
        attachments = []
        for row in rows:
            attachments.append({
                'id': row[0], 'transaction_type': row[1], 'transaction_id': row[2],
                'file_name': row[3], 'file_type': row[4], 'file_size': row[5],
                'description': row[7], 'uploaded_at': row[8], 'uploaded_by': row[9]
            })
        return attachments
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


# ==========================================
# MULTI-GSTIN / ENTITY ENDPOINTS
# ==========================================

@api_router.post("/compliance/entities")
async def create_entity(entity: BusinessEntity):
    """Create business entity"""
    try:
        # Check if default entity exists, if not make this default
        async with connection() as db:
            async with db.execute('SELECT COUNT(*) FROM business_entities WHERE is_default = 1') as cursor:
                count = (await cursor.fetchone())[0]
            
            if entity.is_default:
                await db.execute("UPDATE business_entities SET is_default=0")
            elif count == 0:
                entity.is_default = True
            
            await db.execute('''
                INSERT INTO business_entities (id, name, trade_name, gstin, pan, address,
                    city, state, pincode, phone, email, is_default, is_active, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                entity.id, entity.name, entity.trade_name, entity.gstin, entity.pan,
                entity.address, entity.city, entity.state, entity.pincode,
                entity.phone, entity.email, entity.is_default, entity.is_active,
                entity.created_at.isoformat(), entity.updated_at.isoformat()
            ))
            await db.commit()
        
        return {"message": "Entity created", "id": entity.id, "is_default": entity.is_default}
    except sqlite3.IntegrityError as exc:
        raise HTTPException(409, "Duplicate entity or registration") from exc
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.get("/compliance/entities")
async def get_entities():
    """Get all business entities"""
    try:
        async with connection() as db:
            async with db.execute('SELECT * FROM business_entities WHERE is_active = 1 ORDER BY is_default DESC, created_at') as cursor:
                rows = await cursor.fetchall()
        
        entities = []
        for row in rows:
            entities.append({
                'id': row[0], 'name': row[1], 'trade_name': row[2], 'gstin': row[3],
                'pan': row[4], 'address': row[5], 'city': row[6], 'state': row[7],
                'pincode': row[8], 'phone': row[9], 'email': row[10],
                'is_default': bool(row[11]), 'is_active': bool(row[12]),
                'created_at': row[13], 'updated_at': row[14]
            })
        return entities
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.delete("/compliance/entities/{entity_id}")
async def deactivate_entity(entity_id: str):
    async with connection() as db:
        result = await db.execute("""
            UPDATE business_entities SET is_active=0, is_default=0, updated_at=CURRENT_TIMESTAMP
            WHERE id=? AND is_active=1
        """, (entity_id,))
        if not result.rowcount:
            raise HTTPException(404, "Active entity not found")
        await db.execute("UPDATE filing_schedules SET is_active=0 WHERE entity_id=?", (entity_id,))
        await db.execute("""
            UPDATE ca_accountant_access SET status='revoked', revoked_at=CURRENT_TIMESTAMP
            WHERE entity_id=? AND status!='revoked'
        """, (entity_id,))
        await db.commit()
    return {"message": "Entity deactivated"}


@api_router.patch("/compliance/ca/access/{access_id}/revoke")
async def revoke_access(access_id: str):
    async with connection() as db:
        result = await db.execute("""
            UPDATE ca_accountant_access SET status='revoked', revoked_at=CURRENT_TIMESTAMP
            WHERE id=? AND status!='revoked'
        """, (access_id,))
        if not result.rowcount:
            raise HTTPException(404, "Invitation not found or already revoked")
        await db.commit()
    return {"message": "Access revoked"}


@api_router.patch("/compliance/entities/{entity_id}/set-default")
async def set_default_entity(entity_id: str):
    """Set entity as default"""
    try:
        async with connection() as db:
            await db.execute('UPDATE business_entities SET is_default = 0 WHERE is_default = 1')
            cursor = await db.execute('UPDATE business_entities SET is_default = 1, updated_at = ? WHERE id = ? AND is_active = 1',
                           (utc_now().isoformat(), entity_id))
            if not cursor.rowcount:
                raise HTTPException(404, "Active entity not found")
            await db.commit()
        return {"message": "Default entity updated"}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


# ==========================================
# BANK RECONCILIATION ENDPOINTS
# ==========================================

@api_router.post("/compliance/bank/accounts")
async def create_bank_account(account: BankAccount):
    """Create bank account"""
    try:
        async with connection() as db:
            await db.execute('''
                INSERT INTO bank_accounts (id, entity_id, bank_name, account_name,
                    account_number, ifsc, account_type, opening_balance, current_balance, is_active)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                account.id, account.entity_id, account.bank_name, account.account_name,
                account.account_number, account.ifsc, account.account_type,
                account.opening_balance, account.opening_balance, account.is_active
            ))
            await db.commit()
        return {"message": "Bank account created", "id": account.id}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.get("/compliance/bank/accounts")
async def get_bank_accounts(entity_id: str = None):
    """Get bank accounts"""
    try:
        async with connection() as db:
            if entity_id:
                async with db.execute('SELECT * FROM bank_accounts WHERE entity_id = ? AND is_active = 1', (entity_id,)) as cursor:
                    rows = await cursor.fetchall()
            else:
                async with db.execute('SELECT * FROM bank_accounts WHERE is_active = 1') as cursor:
                    rows = await cursor.fetchall()
        
        accounts = []
        for row in rows:
            accounts.append({
                'id': row[0], 'entity_id': row[1], 'bank_name': row[2], 'account_name': row[3],
                'account_number': row[4], 'ifsc': row[5], 'account_type': row[6],
                'opening_balance': row[7], 'current_balance': row[8], 'is_active': bool(row[9])
            })
        return accounts
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


class BankScope(BaseModel):
    entity_id: str = Field(min_length=1)
    account_id: str = Field(min_length=1)


class Statement(BankScope):
    csv_text: str = Field(min_length=1, max_length=5_242_880)


class MatchOptions(BankScope):
    tolerance_days: int = Field(default=3, ge=0, le=30)
    amount_tolerance: float = Field(default=0, ge=0, le=100, multiple_of=0.01)


class ManualMatch(BankScope):
    bank_id: str
    ledger_id: str


@api_router.post("/compliance/bank/import-statement")
async def import_bank_statement(statement: Statement):
    reader = csv.DictReader(io.StringIO(statement.csv_text.lstrip("\ufeff")), strict=True)
    async with connection() as db:
        if not await db.execute_fetchall(
            "SELECT 1 FROM bank_accounts WHERE id=? AND entity_id=? AND is_active=1",
            (statement.account_id, statement.entity_id)
        ):
            raise HTTPException(404, "Unknown bank account")
        rows = []
        try:
            reader.fieldnames = [key.lower().strip() for key in reader.fieldnames or []]
            if len(set(reader.fieldnames)) != len(reader.fieldnames):
                raise ValueError
            if not {"date", "description", "debit", "credit"}.issubset(reader.fieldnames):
                raise HTTPException(422, "Expected Date, Description, Debit and Credit columns")
            for row in reader:
                if None in row or len(rows) >= 20000:
                    raise ValueError
                debit, credit, balance = (float(row.get(key) or 0) for key in ("debit", "credit", "balance"))
                if not all(abs(n) <= 1e12 and n == paise(n) / 100 for n in (debit, credit, balance)):
                    raise ValueError
                if not (debit > 0 == credit or credit > 0 == debit):
                    raise ValueError
                rows.append((str(uuid.uuid4()), statement.entity_id, statement.account_id,
                             date.fromisoformat(row["date"]).isoformat(), row["description"].strip(),
                             debit, credit, balance, row.get("reference"), row.get("cheque no"),
                             json.dumps(row)))
        except (csv.Error, ValueError, TypeError, AttributeError) as exc:
            raise HTTPException(422, f"Invalid statement row {reader.line_num}") from exc
        if not rows:
            raise HTTPException(422, "No statement rows")
        normalized = sorted(json.dumps(row[3:-1]) for row in rows)
        digest = hashlib.sha256(json.dumps(normalized).encode()).hexdigest()
        inserted = await db.execute("INSERT OR IGNORE INTO statement_imports VALUES (?,?)",
                                    (statement.account_id, digest))
        if not inserted.rowcount:
            raise HTTPException(409, "This statement has already been imported")
        await db.executemany("""
            INSERT INTO bank_transactions (id, entity_id, account_id, date, description, debit,
              credit, balance, reference, cheque_no, raw_data, created_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)
        """, rows)
        await db.commit()
    return {"count": len(rows)}


@api_router.get("/compliance/bank/transactions")
async def bank_transactions(account_id: str):
    async with connection() as db:
        db.row_factory = aiosqlite.Row
        rows = await db.execute_fetchall("""
            SELECT id, entity_id, account_id, date, description, debit, credit, balance, reference,
                   cheque_no FROM bank_transactions WHERE account_id=? ORDER BY date DESC, rowid DESC
        """, (account_id,))
        return [dict(row) for row in rows]


@api_router.post("/compliance/bank/reconcile")
async def auto_reconcile(options: MatchOptions):
    return await match_transactions(options)


@api_router.post("/compliance/bank/match")
async def manual_match(options: ManualMatch):
    return await match_transactions(options)


def unique_candidates(source, targets, options):
    """Return only rows with exactly one candidate in the date and amount window."""
    index = {}
    for key, day, kind, amount in targets:
        index.setdefault((kind, date.fromisoformat(day).toordinal()), []).append((amount, key))
    for entries in index.values():
        entries.sort()
    tolerance = paise(options.amount_tolerance)
    result = {}
    for key, day, kind, amount in source:
        ordinal = date.fromisoformat(day).toordinal()
        candidate = None
        for delta in range(-options.tolerance_days, options.tolerance_days + 1):
            entries = index.get((kind, ordinal + delta), ())
            start = bisect_left(entries, (amount - tolerance,))
            end = bisect_left(entries, (amount + tolerance + 1,))
            if end == start:
                continue
            if end - start > 1 or candidate is not None:
                break
            candidate = entries[start][1]
        else:
            if candidate is not None:
                result[key] = candidate
    return result


async def match_transactions(options: MatchOptions | ManualMatch):
    manual = isinstance(options, ManualMatch)
    matches = []
    async with connection() as db:
        await db.execute("BEGIN IMMEDIATE")
        bank = await db.execute_fetchall("""
            SELECT id, date, debit, credit FROM bank_transactions
            WHERE entity_id=? AND account_id=? AND id NOT IN
                (SELECT bank_transaction_id FROM reconciliation_matches)
            ORDER BY date, rowid
        """, (options.entity_id, options.account_id))
        ledger = await db.execute_fetchall("""
            SELECT id, date, gst_calculation, 'expense' FROM expenses
            UNION ALL SELECT id, date, gst_calculation, 'income' FROM income
        """)
        used = {row[0] for row in await db.execute_fetchall(
            "SELECT gst_transaction_id FROM reconciliation_matches")}
        available = [(key, day, kind, paise(json.loads(calc)["total_amount"]))
                     for key, day, calc, kind in ledger if key not in used]
        pending = [(key, day, "expense" if debit else "income", paise(debit or credit))
                   for key, day, debit, credit in bank]
        if manual:
            pairs = [(bid, kind, key) for bid, _, kind, _ in pending if bid == options.bank_id
                     for key, _, side, _ in available if key == options.ledger_id and side == kind]
        else:
            forward = unique_candidates(pending, available, options)
            reverse = unique_candidates(available, pending, options)
            pairs = [(bid, kind, forward[bid]) for bid, _, kind, _ in pending
                     if bid in forward and reverse.get(forward[bid]) == bid]
        for bank_id, kind, key in pairs:
            await db.execute("""
                INSERT INTO reconciliation_matches (id, bank_transaction_id, gst_transaction_type,
                  gst_transaction_id, match_type, confidence, matched_at, matched_by)
                VALUES (?,?,?,?,?,?,?,?)
            """, (str(uuid.uuid4()), bank_id, kind, key, "manual" if manual else "auto",
                  100 if manual else 90, utc_now().isoformat(), actor.get() if manual else "system"))
            matches.append({"bank_transaction_id": bank_id, "gst_transaction_id": key})
        if manual and not matches:
            raise HTTPException(409, "Unknown, already matched or incompatible transaction")
        await db.commit()
    return {"matches": matches}


@api_router.delete("/compliance/bank/matches/{match_id}")
async def undo_match(match_id: str, account_id: str):
    async with connection() as db:
        result = await db.execute("""
            DELETE FROM reconciliation_matches WHERE id=? AND bank_transaction_id IN
            (SELECT id FROM bank_transactions WHERE account_id=?)
        """, (match_id, account_id))
        if not result.rowcount:
            raise HTTPException(404, "Match not found for this account")
        await db.commit()
    return {"removed": match_id}


@api_router.get("/compliance/bank/reconciliation-matches")
async def get_reconciliation_matches(entity_id: str, account_id: str = None):
    """Get reconciliation matches"""
    try:
        async with connection() as db:
            async with db.execute('''
                SELECT rm.*, bt.date as bank_date, bt.description as bank_desc, bt.debit, bt.credit
                FROM reconciliation_matches rm
                JOIN bank_transactions bt ON rm.bank_transaction_id = bt.id
                WHERE bt.entity_id = ? AND (? IS NULL OR bt.account_id=?)
                ORDER BY rm.matched_at DESC
            ''', (entity_id, account_id, account_id)) as cursor:
                rows = await cursor.fetchall()
        
        matches = []
        for row in rows:
            matches.append({
                'id': row[0], 'bank_transaction_id': row[1], 'gst_transaction_type': row[2],
                'gst_transaction_id': row[3], 'match_type': row[4], 'confidence': row[5],
                'matched_at': row[6], 'matched_by': row[7],
                'bank_date': row[8], 'bank_description': row[9], 'bank_debit': row[10], 'bank_credit': row[11]
            })
        return matches
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


# ==========================================
# AUDIT TRAIL ENDPOINTS
# ==========================================

@api_router.get("/compliance/audit-logs")
async def get_audit_logs(entity_id: str, resource_type: str = None, action: str = None,
                         user_id: str = None, date_from: date = None, date_to: date = None,
                         search: str = None, page: int = Query(None, ge=1, le=1000000),
                         limit: int = Query(100, ge=1, le=1000)):
    filters = ["entity_id=?"]
    values = [entity_id]
    for column, value in (("resource_type", resource_type), ("action", action), ("user_id", user_id)):
        if value:
            filters.append(column + "=?")
            values.append(value)
    for op, day in ((">=", date_from), ("<=", date_to)):
        if day:
            filters.append("date(timestamp)" + op + "?")
            values.append(day.isoformat())
    if search:
        filters.append("instr(lower(resource_id || ' ' || resource_type || ' ' || action), lower(?))>0")
        values.append(search)
    where = " AND ".join(filters)
    async with connection() as db:
        db.row_factory = aiosqlite.Row
        total = (await db.execute_fetchall("SELECT COUNT(*) FROM audit_logs WHERE " + where, values))[0][0]
        rows = await db.execute_fetchall("SELECT * FROM audit_logs WHERE " + where +
            " ORDER BY timestamp DESC, rowid DESC LIMIT ? OFFSET ?", values + [limit, ((page or 1)-1)*limit])
    logs = [dict(row) for row in rows]
    for log in logs:
        for key in ("old_values", "new_values"):
            if log[key]:
                log[key] = json.loads(log[key])
    return {"logs": logs, "total": total} if page else logs


@api_router.post("/compliance/itc-reversal/calculate")
async def calculate_itc_reversal(record: ITCReversalRecord):
    """Calculate ITC reversal per CGST Rules"""
    try:
        if not record.period.strip() or not record.gst_paid or record.gst_paid <= 0:
            raise HTTPException(422, "Enter the period and eligible credit amount")
        if record.rule == ITCReversalRule.RULE_37:
            if not record.invoice_date or not record.supplier_gstin or not record.invoice_number:
                raise HTTPException(422, "Supplier, invoice and date required")
            record.days_overdue = (record.reversal_date - record.invoice_date).days - 180
            if record.days_overdue <= 0:
                raise HTTPException(422, "Invoice is within 180 days")
        credit = record.gst_paid
        if record.rule == ITCReversalRule.RULE_43:
            record.useful_life_months = 60
            if not record.months_used or not 1 <= record.months_used <= 60:
                raise HTTPException(422, "Select between 1 and 60 months")
            credit *= record.months_used / 60
        record.total_itc_reversed = round(credit * record.proportion / 100, 2)
        record.itc_reversed_cess = 0
        record.itc_reversed_igst = record.total_itc_reversed if record.interstate else 0
        split = record.total_itc_reversed - record.itc_reversed_igst
        record.itc_reversed_cgst = round(split / 2, 2)
        record.itc_reversed_sgst = round(split - record.itc_reversed_cgst, 2)
        record.calculated_at = utc_now()
        record.reviewed, record.reviewed_by, record.reviewed_at = False, None, None

        # Save record
        record_id = str(uuid.uuid4())
        async with connection() as db:
            await db.execute('''
                INSERT INTO itc_reversal_records (id, entity_id, rule, financial_year, period,
                    supplier_gstin, invoice_number, invoice_date, days_overdue,
                    asset_type, asset_value, gst_paid, useful_life_months, months_used,
                    itc_reversed_cgst, itc_reversed_sgst, itc_reversed_igst, itc_reversed_cess,
                    total_itc_reversed, reversal_date, reason, calculated_at, reviewed, reviewed_by, reviewed_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                record_id, record.entity_id, record.rule.value, record.financial_year, record.period,
                record.supplier_gstin, record.invoice_number, record.invoice_date.isoformat() if record.invoice_date else None,
                record.days_overdue, record.asset_type, record.asset_value, record.gst_paid,
                record.useful_life_months, record.months_used, record.itc_reversed_cgst,
                record.itc_reversed_sgst, record.itc_reversed_igst, record.itc_reversed_cess,
                record.total_itc_reversed, record.reversal_date.isoformat(), record.reason,
                record.calculated_at.isoformat(), record.reviewed, record.reviewed_by,
                record.reviewed_at.isoformat() if record.reviewed_at else None
            ))
            await db.commit()
        
        return {**record.model_dump(), "id": record_id, "total_reversed": record.total_itc_reversed}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.get("/compliance/itc-reversal/records")
async def get_itc_reversal_records(entity_id: str, financial_year: str = None):
    """Get ITC reversal records"""
    try:
        async with connection() as db:
            if financial_year:
                async with db.execute('''
                    SELECT * FROM itc_reversal_records 
                    WHERE entity_id = ? AND financial_year = ?
                    ORDER BY calculated_at DESC
                ''', (entity_id, financial_year)) as cursor:
                    rows = await cursor.fetchall()
            else:
                async with db.execute('''
                    SELECT * FROM itc_reversal_records WHERE entity_id = ? ORDER BY calculated_at DESC
                ''', (entity_id,)) as cursor:
                    rows = await cursor.fetchall()
        
        records = []
        for row in rows:
            records.append({
                'id': row[0], 'entity_id': row[1], 'rule': row[2], 'financial_year': row[3],
                'period': row[4], 'supplier_gstin': row[5], 'invoice_number': row[6],
                'invoice_date': row[7], 'days_overdue': row[8], 'asset_type': row[9],
                'asset_value': row[10], 'gst_paid': row[11], 'useful_life_months': row[12],
                'months_used': row[13], 'itc_reversed_cgst': row[14], 'itc_reversed_sgst': row[15],
                'itc_reversed_igst': row[16], 'itc_reversed_cess': row[17],
                'total_itc_reversed': row[18], 'reversal_date': row[19], 'reason': row[20],
                'calculated_at': row[21], 'reviewed': bool(row[22]), 'reviewed_by': row[23],
                'reviewed_at': row[24]
            })
        return records
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


# ==========================================
# REFUND TRACKING ENDPOINTS
# ==========================================

@api_router.post("/compliance/refund/apply")
async def apply_refund(refund: RefundApplication):
    """Apply for GST refund (RFD-01)"""
    try:
        refund_id = str(uuid.uuid4())
        async with connection() as db:
            await db.execute('''
                INSERT INTO refund_applications (id, entity_id, gstin, refund_type, financial_year,
                    period, claim_amount, refund_reason, bank_account, status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                refund_id, refund.entity_id, refund.gstin, refund.refund_type,
                refund.financial_year, refund.period, refund.claim_amount,
                refund.refund_reason, json.dumps(refund.bank_account), "draft",
                utc_now().isoformat(), utc_now().isoformat()
            ))
            await db.commit()
        return {"message": "Refund draft saved locally", "id": refund_id, "arn": None}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.get("/compliance/refund/applications")
async def get_refund_applications(entity_id: str, financial_year: str = None):
    """Get refund applications"""
    try:
        async with connection() as db:
            if financial_year:
                async with db.execute('''
                    SELECT * FROM refund_applications 
                    WHERE entity_id = ? AND financial_year = ?
                    ORDER BY created_at DESC
                ''', (entity_id, financial_year)) as cursor:
                    rows = await cursor.fetchall()
            else:
                async with db.execute('''
                    SELECT * FROM refund_applications WHERE entity_id = ? ORDER BY created_at DESC
                ''', (entity_id,)) as cursor:
                    rows = await cursor.fetchall()
        
        refunds = []
        for row in rows:
            refunds.append({
                'id': row[0], 'entity_id': row[1], 'gstin': row[2], 'refund_type': row[3],
                'financial_year': row[4], 'period': row[5], 'claim_amount': row[6],
                'refund_reason': row[7], 'bank_account': json.loads(row[8]) if row[8] else {},
                'status': row[9], 'arn': row[10], 'arn_date': row[11],
                'acknowledgment_date': row[12], 'processing_officer': row[13],
                'sanctioned_amount': row[14], 'sanctioned_date': row[15],
                'payment_date': row[16], 'rejection_reason': row[17],
                'created_at': row[18], 'updated_at': row[19]
            })
        return refunds
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


# ==========================================
# LUT/BOND ENDPOINTS
# ==========================================

@api_router.post("/compliance/lut-bond/create")
async def create_lut_bond(record: LUTBondRecord):
    """Create LUT/Bond for exporters"""
    try:
        record_id = str(uuid.uuid4())
        async with connection() as db:
            await db.execute('''
                INSERT INTO lut_bond_records (id, entity_id, gstin, type, financial_year,
                    bond_number, bond_amount, bank_guarantee, status, arn, arn_date,
                    valid_from, valid_upto, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                record_id, record.entity_id, record.gstin, record.type, record.financial_year,
                record.bond_number, record.bond_amount, json.dumps(record.bank_guarantee) if record.bank_guarantee else None,
                "draft", None, None,
                record.valid_from.isoformat(), record.valid_upto.isoformat(),
                utc_now().isoformat(), utc_now().isoformat()
            ))
            await db.commit()
        return {"message": "LUT/Bond created", "id": record_id}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.get("/compliance/lut-bond/records")
async def get_lut_bond_records(entity_id: str, financial_year: str = None):
    """Get LUT/Bond records"""
    try:
        async with connection() as db:
            if financial_year:
                async with db.execute('''
                    SELECT * FROM lut_bond_records 
                    WHERE entity_id = ? AND financial_year = ?
                    ORDER BY created_at DESC
                ''', (entity_id, financial_year)) as cursor:
                    rows = await cursor.fetchall()
            else:
                async with db.execute('''
                    SELECT * FROM lut_bond_records WHERE entity_id = ? ORDER BY created_at DESC
                ''', (entity_id,)) as cursor:
                    rows = await cursor.fetchall()
        
        records = []
        for row in rows:
            records.append({
                'id': row[0], 'entity_id': row[1], 'gstin': row[2], 'type': row[3],
                'financial_year': row[4], 'bond_number': row[5], 'bond_amount': row[6],
                'bank_guarantee': json.loads(row[7]) if row[7] else None, 'status': row[8],
                'arn': row[9], 'arn_date': row[10], 'valid_from': row[11], 'valid_upto': row[12],
                'created_at': row[13], 'updated_at': row[14]
            })
        return records
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


# ==========================================
# CA/ACCOUNTANT PORTAL ENDPOINTS
# ==========================================

@api_router.post("/compliance/ca/invite")
async def invite_ca(access: CAAccountantAccess):
    """Invite CA/Accountant to access entity"""
    try:
        access_id = str(uuid.uuid4())
        async with connection() as db:
            await db.execute('''
                INSERT INTO ca_accountant_access (id, ca_user_id, ca_name, ca_email, ca_firm,
                    ca_membership_no, entity_id, permissions, status, invited_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                access_id, access.ca_user_id, access.ca_name, access.ca_email, access.ca_firm,
                access.ca_membership_no, access.entity_id, json.dumps(access.permissions),
                "pending", utc_now().isoformat()
            ))
            await db.commit()
        
        return {"message": "Invitation saved locally. No email was sent.", "id": access_id}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.post("/compliance/ca/access/{access_id}/notify")
async def notify_reviewer(access_id: str):
    if not app.state.accounts.enabled:
        raise HTTPException(403, "Enable protected mode to send notices")
    async with connection() as db:
        rows = await db.execute_fetchall(
            "SELECT ca_email FROM ca_accountant_access WHERE id=? AND status='pending'", (access_id,))
        if not rows:
            raise HTTPException(409, "No pending invitation")
        try:
            await db.execute("INSERT INTO invitation_delivery (access_id, state) VALUES (?, 'sending')", (access_id,))
            await db.commit()
        except sqlite3.IntegrityError as exc:
            raise HTTPException(409, "Already attempted. Check delivery before inviting again") from exc
        try:
            await asyncio.to_thread(send_notice, rows[0][0])
        except (ValueError, smtplib.SMTPAuthenticationError, ConnectionRefusedError, OverflowError) as exc:
            await db.execute("DELETE FROM invitation_delivery WHERE access_id=?", (access_id,))
            await db.commit()
            raise HTTPException(503, "Check mail settings, credentials and recipient") from exc
        except OSError as exc:
            await db.execute("UPDATE invitation_delivery SET state='unknown' WHERE access_id=?", (access_id,))
            await db.commit()
            raise HTTPException(502, "Delivery uncertain. Check the relay before retrying") from exc
        await db.execute("UPDATE invitation_delivery SET state='accepted' WHERE access_id=?", (access_id,))
        await db.commit()
    return {"message": "Mail relay accepted the invitation"}


@api_router.get("/compliance/ca/access")
async def get_ca_access(entity_id: str = None):
    """Get CA access records"""
    try:
        async with connection() as db:
            if entity_id:
                async with db.execute('SELECT * FROM ca_accountant_access WHERE entity_id = ?', (entity_id,)) as cursor:
                    rows = await cursor.fetchall()
            else:
                async with db.execute('SELECT * FROM ca_accountant_access') as cursor:
                    rows = await cursor.fetchall()
        
            deliveries = dict(await db.execute_fetchall("SELECT access_id, state FROM invitation_delivery"))
        records = []
        for row in rows:
            records.append({
                "delivery": deliveries.get(row[0]),
                'id': row[0], 'ca_user_id': row[1], 'ca_name': row[2], 'ca_email': row[3],
                'ca_firm': row[4], 'ca_membership_no': row[5], 'entity_id': row[6],
                'permissions': json.loads(row[7]) if row[7] else [], 'status': row[8],
                'invited_at': row[9], 'accepted_at': row[10], 'revoked_at': row[11]
            })
        return records
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


@api_router.patch("/compliance/ca/access/{access_id}/accept")
async def accept_ca_access(access_id: str):
    """CA accepts invitation"""
    try:
        async with connection() as db:
            cursor = await db.execute('''
                UPDATE ca_accountant_access SET status = 'active', accepted_at = ? WHERE id = ? AND status = 'pending'
            ''', (utc_now().isoformat(), access_id))
            if not cursor.rowcount:
                raise HTTPException(409, "No pending invitation")
            await db.commit()
        return {"message": "Access accepted"}
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


# ==========================================
# IMPORT/EXPORT JOBS ENDPOINTS
# ==========================================

@api_router.post("/compliance/import-export/start")
async def start_import_export(job: Transfer):
    exporting = job.job_type == "export"
    now = utc_now().isoformat()
    key = str(uuid.uuid4())
    async with connection() as db:
        db.row_factory = aiosqlite.Row
        await db.execute("BEGIN IMMEDIATE")
        if exporting:
            rows = await db.execute_fetchall("""
                SELECT id, gstin, fp, financial_year, return_type, return_data
                FROM gst_returns WHERE status='draft' ORDER BY rowid
            """)
            records = [dict(row, return_data=json.loads(row["return_data"])) for row in rows]
        else:
            if not job.records:
                raise HTTPException(422, "No drafts to restore")
            records = [r.model_dump(mode="json") for r in job.records]
            for record in records:
                data = json.dumps(record["return_data"], allow_nan=False)
                cur = await db.execute("""
                    INSERT INTO gst_returns (id, gstin, fp, financial_year, return_type,
                        return_data, status, created_at, updated_at)
                    VALUES (?,?,?,?,?,?,'draft',?,?) ON CONFLICT(id) DO NOTHING
                """, (record["id"], record["gstin"], record["fp"], record["financial_year"],
                      record["return_type"], data, now, now))
                if not cur.rowcount:
                    old = (await db.execute_fetchall("SELECT * FROM gst_returns WHERE id=?", (record["id"],)))[0]
                    if old["status"] != "draft" or json.loads(old["return_data"]) != record["return_data"] or any(
                        old[k] != record[k] for k in ("gstin", "fp", "financial_year", "return_type")
                    ):
                        raise HTTPException(409, "Draft conflict. Nothing was imported")
        await db.execute("""
            INSERT INTO import_export_jobs (id, entity_id, job_type, format_type, direction, file_name,
                records_count, success_count, status, started_at, completed_at, created_at)
            VALUES (?,?,?, 'gst_drafts',?, 'gst-drafts.json',?,?,'completed',?,?,?)
        """, (key, job.entity_id, job.job_type, "out" if exporting else "in",
              len(records), len(records), now, now, now))
        await db.commit()
    return {"count": len(records), "records": records if exporting else []}


@api_router.get("/compliance/import-export/jobs")
async def get_import_export_jobs(entity_id: str = None):
    """Get import/export jobs"""
    try:
        async with connection() as db:
            if entity_id:
                async with db.execute('SELECT * FROM import_export_jobs WHERE entity_id = ? ORDER BY created_at DESC', (entity_id,)) as cursor:
                    rows = await cursor.fetchall()
            else:
                async with db.execute('SELECT * FROM import_export_jobs ORDER BY created_at DESC') as cursor:
                    rows = await cursor.fetchall()
        
        jobs = []
        for row in rows:
            jobs.append({
                'id': row[0], 'entity_id': row[1], 'job_type': row[2], 'format_type': row[3],
                'direction': row[4], 'file_name': row[5], 'file_size': row[6],
                'records_count': row[7], 'success_count': row[8], 'error_count': row[9],
                'errors': json.loads(row[10]) if row[10] else [], 'status': row[11],
                'started_at': row[12], 'completed_at': row[13], 'created_at': row[14]
            })
        return jobs
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Request failed")
        raise HTTPException(500, "Unable to process request") from exc


class ReviewSchedule(FiscalRequest):
    entity_id: str = Field(min_length=1)
    gstin: str = Field(min_length=15, max_length=15)
    return_type: str = Field(pattern="^GSTR-(1|3B|9)$")
    financial_year: str = Field(pattern=r"^[0-9]{4}-[0-9]{2}$")
    period: str = Field(pattern=r"^(ANNUAL|(0[1-9]|1[0-2])[0-9]{4})$")
    cron_expression: str = Field(max_length=100)
    timezone: str = "Asia/Kolkata"

    @model_validator(mode="after")
    def period_matches(self):
        start = int(self.financial_year[:4])
        if self.period != "ANNUAL" and int(self.period[2:]) != start + (int(self.period[:2]) < 4):
            raise ValueError("Schedule period outside financial year")
        return self


@api_router.post("/reviews")
async def schedule_review(request: ReviewSchedule):
    try:
        return {"id": await app.state.schedulers[database()].create_schedule(request.model_dump())}
    except (ValueError, LookupError) as exc:
        raise HTTPException(422, "Check entity, registration, period, cron and timezone") from exc


@api_router.get("/reviews")
async def reviews():
    async with connection() as db:
        db.row_factory = aiosqlite.Row
        schedules = await db.execute_fetchall("SELECT * FROM filing_schedules ORDER BY rowid DESC")
        jobs = await db.execute_fetchall("SELECT * FROM filing_jobs ORDER BY rowid DESC LIMIT 100")
        active = app.state.schedulers[database()].scheduler
        records = []
        for row in schedules:
            scheduled = active.get_job(row["id"])
            upcoming = scheduled.next_run_time if scheduled and row["is_active"] else None
            records.append(dict(row, next_run_at=upcoming.isoformat() if upcoming else None))
        return {"schedules": records, "jobs": [dict(r) for r in jobs]}


@api_router.post("/reviews/{key}/run")
async def run_review(key: str):
    try:
        return {"id": await app.state.schedulers[database()].trigger_filing_now(key)}
    except LookupError as exc:
        raise HTTPException(404, "Active review not found") from exc


@api_router.delete("/reviews/{key}")
async def stop_review(key: str):
    if not await app.state.schedulers[database()].delete_schedule(key):
        raise HTTPException(404, "Active review not found")
    return {"message": "Review stopped"}


@api_router.post("/session")
async def login(form: Login):
    return await app.state.accounts.login(form)


@api_router.get("/session")
async def session_info(request: Request):
    return {"protected": app.state.accounts.enabled, "user": request.state.identity}


@api_router.delete("/session")
async def logout(request: Request):
    app.state.accounts.sessions.pop(request.state.token, None)
    return {"signed_out": True}


# Include the router in the main app
app.include_router(api_router)

allowed_origins = {
    f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (3000, 8001)
}
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])
app.add_middleware(CORSMiddleware, allow_origins=list(allowed_origins),
                   allow_methods=["*"], allow_headers=["Content-Type"])


@app.middleware("http")
async def local_requests(request: Request, call_next):
    origin = request.headers.get("origin")
    if request.headers.get("sec-fetch-site") == "cross-site" or (origin and origin not in allowed_origins):
        return JSONResponse({"detail": "Untrusted origin"}, status_code=403)
    request.state.token = request.headers.get("authorization", "").removeprefix("Bearer ")
    user = request.state.identity = app.state.accounts.identity(request.state.token)
    path = request.url.path
    if path.startswith("/api/") and path != "/api/session":
        if user is None:
            return JSONResponse({"detail": "Sign in required"}, 401)
        if user["role"] == "viewer" and request.method not in ("GET", "HEAD", "OPTIONS"):
            return JSONResponse({"detail": "Read-only account"}, 403)
    if user:
        identity_binding = actor.set(user["username"])
        binding = ledger.set(app.state.accounts.databases[user["workspace"]])
    try:
        response = await call_next(request)
    finally:
        if user:
            actor.reset(identity_binding)
            ledger.reset(binding)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


dist = Path(getattr(sys, "_MEIPASS", BASE_DIR)) / "frontend" / "dist"
if (dist / "index.html").is_file():
    @app.get("/favicon.svg", include_in_schema=False)
    async def favicon():
        return FileResponse(dist / "favicon.svg")

    app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    async def web_app(path: str):
        if path.split("/")[0] == "api":
            raise HTTPException(404, "Unknown endpoint")
        return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})


# Startup event
@app.on_event("startup")
async def startup_event():
    app.state.accounts = Accounts(DB_PATH)
    app.state.schedulers = {}
    for path in app.state.accounts.databases.values():
        binding = ledger.set(path)
        try:
            await init_database()
            async with aiosqlite.connect(path) as db:
                await db.executescript(MIGRATION_SQL)
            scheduler = FilingSchedulerService()
            await scheduler.initialize(path)
            app.state.schedulers[path] = scheduler
        finally:
            ledger.reset(binding)
    logger.info("Local ledgers ready")


@app.on_event("shutdown")
async def shutdown_event():
    for scheduler in app.state.schedulers.values():
        await scheduler.shutdown()
    app.state.accounts.sessions.clear()


# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8001, log_level="info")