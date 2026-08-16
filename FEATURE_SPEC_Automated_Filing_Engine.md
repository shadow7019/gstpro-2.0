# Feature Specification: Automated GST Filing Engine with Scheduler & Multi-Entity Consolidation

## Feature Overview
**Feature Name**: Automated GST Filing Engine with Scheduler & Multi-Entity Consolidation  
**Product**: GST Pro - Automated GST & Tax Platform for Indian Businesses  
**Target Users**: Indian businesses, CA firms, multi-entity groups, enterprises  
**Priority**: P0 (Critical)  
**Timeline**: 8 weeks (8 sprints)  

---

## 1. Problem Statement

### Current Pain Points
1. **Manual Filing Burden**: Users manually trigger GSTR-1/3B filing each month/quarter
2. **No Scheduling**: No automated filing at optimal times (e.g., before deadline)
3. **Multi-Entity Gap**: Group companies with multiple GSTINs file separately, no consolidation
4. **No Pre-Validation**: Data errors discovered only at filing time on GST portal
5. **No Filing History**: Limited audit trail, no consolidated filing reports
6. **Deadline Risk**: Missed deadlines due to manual process, leading to penalties

### Target Users
- **Primary**: Multi-GSTIN enterprises, group companies, holding companies
- **Secondary**: CA firms managing multiple clients
- **Tertiary**: Large single-GSTIN businesses wanting automation

---

## 2. Feature Scope

### In Scope (MVP - 8 weeks)
- [ ] **Scheduler Service**: Cron-based scheduler for GSTR-1/3B/9 filing
- [ ] **Filing Engine**: Orchestrates GSTR-1/3B/9 generation, validation, and submission
- [ ] **Multi-Entity Consolidation**: Aggregate data across multiple GSTINs under single parent entity
- [ ] **Pre-Filing Validation Engine**: 50+ validation rules before filing
- [ ] **Filing Scheduler UI**: Calendar-based scheduler with cron expressions
- [ ] **Filing Dashboard**: Real-time status, history, retry management
- [ ] **Multi-Entity Dashboard**: Consolidated view across GSTINs
- [ ] **Pre-Filing Validation Engine**: 50+ validation rules (GSTIN, HSN, State codes, etc.)
- [ ] **Retry Logic with Exponential Backoff**: Configurable retry with exponential backoff
- [ ] **Filing Reports**: PDF/Excel reports for each filing
- [ ] **Audit Trail**: Immutable filing logs

### Out of Scope (Future Phases)
- [ ] Actual GSTN API filing (requires IRP/GSTN production credentials)
- [ ] E-Invoicing IRN generation (already implemented)
- [ ] E-Way Bill generation (already implemented)
- [ ] GSTR-2A/2B auto-reconciliation (exists)
- [ ] AI-powered anomaly detection (future)
- [ ] Mobile app (future)

---

## 3. Success Criteria (Measurable)

| Metric | Target | Measurement |
|--------|--------|-------------|
| Filing Success Rate | >99% | Successful filings / Total attempts |
| Pre-Validation Error Detection | >95% | Errors caught before filing / Total errors |
| Scheduler Reliability | 99.9% | Scheduled filings executed on time |
| Multi-Entity Consolidation Accuracy | 100% | Consolidated values match sum of parts |
| Pre-Validation Error Detection Rate | >95% | Errors caught / Total actual errors |
| Scheduler Uptime | 99.9% | Scheduler uptime / month |
| Filing Report Generation Time | <30 seconds | P95 latency |
| User Satisfaction (NPS) | >50 | Post-filing survey |

---

## 4. Technical Approach

### Architecture Overview
```
┌─────────────────────────────────────────────────────────────┐
│                    Automated Filing Engine                   │
├─────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐   │
│  │  Scheduler   │  │   Filing     │  │  Consolidation   │   │
│  │  Service     │  │   Engine     │  │   Service        │   │
│  │  (APScheduler)│  │  (Orchestrator)│ │  (Aggregator)    │   │
│  └──────┬───────┘  └──────┬───────┘  └────────┬─────────┘   │
│         │                 │                    │             │
│         ▼                 ▼                    ▼             │
│  ┌──────────────────────────────────────────────────────┐   │
│  │              Validation Pipeline                      │   │
│  │  (GSTIN, HSN, State Codes, HSN-SAC, Inv Format, ...) │   │
│  └──────────────────────────────────────────────────────┘   │
│         │                 │                    │             │
│         ▼                 ▼                    ▼             │
│  ┌──────────────────────────────────────────────────────┐   │
│  │              Filing Orchestrator                      │   │
│  │  (GSTR-1 → Validate → GSTR-3B Auto-calc → Submit)   │   │
│  └──────────────────────────────────────────────────────┘   │
│         │                 │                    │             │
│         ▼                 ▼                    ▼             │
│  ┌──────────────────────────────────────────────────────┐   │
│  │              Persistence & Audit                      │   │
│  │  (Filing Logs, Retry Queue, Reports, Audit Trail)    │   │
│  └──────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
```

### Technology Stack
- **Scheduler**: APScheduler (async, persistent with SQLite/Redis)
- **Queue**: Redis + Celery for async filing jobs
- **Validation**: Pydantic models + custom validators
- **Consolidation**: SQL aggregation + Python pandas for complex logic
- **Reports**: ReportLab/WeasyPrint for PDF, openpyxl for Excel
- **Monitoring**: Prometheus metrics, structured logging

### Data Models (New)
```python
# New models to add
class FilingSchedule(BaseModel):
    id: str
    entity_id: str
    gstin: str
    return_type: str  # GSTR-1, GSTR-3B, GSTR-9
    cron_expression: str  # e.g., "0 9 20 * *" for 20th at 9AM
    timezone: str = "Asia/Kolkata"
    is_active: bool = True
    pre_validation: bool = True
    auto_retry: bool = True
    max_retries: int = 3
    retry_delay_minutes: int = 30
    notify_on_success: bool = True
    notify_on_failure: bool = True
    notification_channels: List[str] = ["email", "in_app"]
    created_at: datetime
    updated_at: datetime

class FilingJob(BaseModel):
    id: str
    schedule_id: str
    entity_id: str
    gstin: str
    return_type: str  # GSTR-1, GSTR-3B, GSTR-9
    financial_year: str
    period: str  # e.g., "012025" for Jan 2025
    status: str  # pending, validating, filing, success, failed, retrying
    attempt: int = 0
    max_retries: int = 3
    error_message: Optional[str] = None
    validation_errors: List[Dict] = []
    filing_data: Optional[Dict] = None
    response_data: Optional[Dict] = None
    acknowledgment_no: Optional[str] = None
    scheduled_at: datetime
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

class EntityConsolidation(BaseModel):
    id: str
    parent_entity_id: str
    name: str
    child_entities: List[str]  # child entity_ids
    consolidation_rules: Dict  # how to aggregate (sum, latest, etc.)
    is_active: bool = True

class ConsolidatedFilingData(BaseModel):
    parent_entity_id: str
    financial_year: str
    period: str
    gstr1_consolidated: Dict  # Aggregated B2B, B2C, Export, etc.
    gstr3b_consolidated: Dict  # Aggregated 3.1, 3.2, 4, 5, 6
    child_filings: List[Dict]  # Individual GSTIN filings
    consolidation_timestamp: datetime
    validation_summary: Dict  # Cross-entity validation results
```

---

## 5. Validation Rules (50+ Rules)

### GSTR-1 Validations
| # | Rule | Field | Error Code | Severity |
|---|------|-------|------------|----------|
| 1 | GSTIN Format Validation | gstin | VAL-001 | Error |
| 2 | GSTIN State Code Match | gstin, state_code | VAL-002 | Error |
| 3 | Invoice Number Format | invoice_number | VAL-003 | Error |
| 4 | Invoice Date Not Future | invoice_date | VAL-004 | Error |
| 5 | Invoice Date in Period | invoice_date, fp | VAL-005 | Error |
| 6 | HSN Code Valid | hsn_code | VAL-006 | Error |
| 6 | HSN-SAC Match | hsn_code, is_service | VAL-007 | Warning |
| 7 | Rate Matches HSN | rate, hsn_code | VAL-008 | Error |
| 8 | Taxable Value > 0 | taxable_value | VAL-009 | Error |
| 9 | CGST+SGST+IGST = Total Tax | cgst, sgst, igst, total_gst | VAL-010 | Error |
| 10 | Interstate = IGST Only | is_interstate, igst, cgst, sgst | VAL-011 | Error |
| 11 | Intrastate = CGST+SGST | is_interstate, cgst, sgst | VAL-012 | Error |
| 12 | Invoice Value = Taxable + Tax | invoice_value, taxable, total_gst | VAL-013 | Error |
| 13 | Place of Supply Valid | place_of_supply | VAL-014 | Error |
| 14 | POS State Code Match | pos, state_code | VAL-015 | Error |
| 15 | Reverse Charge Flag | reverse_charge | VAL-016 | Warning |
| 16 | Invoice Type Valid | invoice_type | VAL-017 | Error |
| 17 | Rate Matches GST Slab | rate | VAL-018 | Error |
| 18 | URP Buyer GSTIN | buyer_gstin | VAL-019 | Warning |
| 19 | E-Commerce GSTIN | ecom_gstin | VAL-020 | Warning |

### GSTR-3B Validations
| # | Rule | Field | Error Code | Severity |
|---|------|-------|------------|----------|
| 19 | Taxable Outward = Sum(GSTR-1) | taxable_outward | VAL-021 | Error |
| 20 | ITC Available ≤ GSTR-2B | itc_available | VAL-022 | Error |
| 21 | Tax Liability = Output - ITC | total_liability | VAL-023 | Error |
| 22 | Payment = Liability | tax_paid_*, total_liability | VAL-024 | Error |
| 22 | ITC Reversal ≤ ITC Availed | itc_reversed, itc_available | VAL-025 | Error |

### Master Data Validations
| # | Rule | Field | Error Code | Severity |
|---|------|-------|------------|----------|
| 23 | GSTIN Format (15 chars) | gstin | MST-001 | Error |
| 24 | GSTIN Checksum Valid | gstin | MST-002 | Error |
| 25 | HSN Code Exists | hsn_code | MST-003 | Error |
| 26 | State Code Valid | state_code | MST-003 | Error |
| 27 | PIN Code Format | pincode | MST-004 | Warning |
| 28 | PAN Format | pan | MST-005 | Error |
| 29 | Aadhaar Format | aadhaar | MST-006 | Warning |

---

## 6. Definition of Done (DoD) - Per Sprint

| Criteria | Sprint 1 | Sprint 2 | Sprint 3 | Sprint 4 | Sprint 5 | Sprint 6 | Sprint 7 | Sprint 8 |
|----------|----------|----------|----------|----------|----------|----------|----------|----------|
| Code Complete | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Unit Tests (>90%) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Integration Tests | | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| E2E Tests | | | | ✓ | ✓ | ✓ | ✓ | ✓ |
| Security Scan | | | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Performance Test | | | | | ✓ | ✓ | ✓ | ✓ |
| Documentation | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Code Review | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| PO Acceptance | | | | ✓ | ✓ | ✓ | ✓ | ✓ |

---

## 7. Risks & Mitigations

| Risk | Probability | Impact | Mitigation |
|------|-------------|--------|------------|
| GSTN API Changes | Medium | High | Versioned API client, adapter pattern |
| Scheduler Failures | Low | High | Dead letter queue, alerting, manual trigger |
| Data Consolidation Errors | Medium | High | Unit tests, reconciliation reports |
| GSTN API Rate Limits | High | Medium | Exponential backoff, queue throttling |
| Multi-Entity Data Conflicts | Medium | High | Conflict resolution UI, audit logs |
| GSTN Schema Changes | Low | High | Schema versioning, adapter layer |
| Security Breach | Low | Critical | Encryption, audit logs, pen testing |

---

## 8. Dependencies

| Dependency | Type | Version | Purpose |
|------------|------|---------|---------|
| APScheduler | Runtime | 3.10+ | Scheduler |
| Redis + Celery | Runtime | 7.0+ | Job queue |
| Redis | Infrastructure | 7.0+ | Cache, queue, locks |
| Celery | Runtime | 5.3+ | Async jobs |
| Pandas | Runtime | 2.0+ | Consolidation |
| ReportLab | Runtime | 4.0+ | PDF reports |
| openpyxl | Runtime | 3.1+ | Excel export |
| Pydantic | Runtime | 2.0+ | Validation |
| Cryptography | Runtime | 41.0+ | Encryption |
| PyJWT | Runtime | 2.8+ | JWT tokens |

---

## 9. Rollout Plan

| Phase | Environment | Users | Duration |
|-------|-------------|-------|----------|
| Alpha | Dev | Internal team | Week 6 |
| Beta | Staging | Beta users (5) | Week 7 |
| RC | Staging | Beta users (20) | Week 7.5 |
| GA | Production | All users | Week 8 |

---

## 10. Sign-offs Required

| Role | Name | Signature | Date |
|------|------|-----------|------|
| Product Owner | | | |
| Engineering Lead | | | |
| Architecture Review | | | |
| Security Review | | | |
| Compliance Officer | | | |
| Legal | | | |

---

*Document Version: 1.0*
*Last Updated: 2026-08-16*
*Classification: Confidential - Internal Use Only*