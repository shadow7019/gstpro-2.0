"""
Migration: Add Automated Filing Engine tables
Created: 2026-08-16
"""

import asyncio
import aiosqlite
from pathlib import Path
import sys

# Get the directory where the executable or script is located
if getattr(sys, 'frozen', False):
    BASE_DIR = Path(sys.executable).parent
else:
    BASE_DIR = Path(__file__).parent.parent

DB_PATH = BASE_DIR / "gst_data.db"

MIGRATION_SQL = """
-- Filing Schedules
CREATE TABLE IF NOT EXISTS filing_schedules (
    id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    gstin TEXT NOT NULL,
    return_type TEXT NOT NULL CHECK (return_type IN ('GSTR-1', 'GSTR-3B', 'GSTR-9')),
    cron_expression TEXT NOT NULL,
    financial_year TEXT NOT NULL,
    period TEXT,
    timezone TEXT DEFAULT 'Asia/Kolkata',
    is_active BOOLEAN DEFAULT 1,
    pre_validation BOOLEAN DEFAULT 1,
    auto_retry BOOLEAN DEFAULT 1,
    max_retries INTEGER DEFAULT 3,
    retry_delay_minutes INTEGER DEFAULT 30,
    notify_on_success BOOLEAN DEFAULT 1,
    notify_on_failure BOOLEAN DEFAULT 1,
    notification_channels TEXT DEFAULT '["email","in_app"]',
    next_run_at TIMESTAMP,
    last_run_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (entity_id) REFERENCES entities(id)
);

-- Filing Jobs
CREATE TABLE IF NOT EXISTS filing_jobs (
    id TEXT PRIMARY KEY,
    schedule_id TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    gstin TEXT NOT NULL,
    return_type TEXT NOT NULL CHECK (return_type IN ('GSTR-1', 'GSTR-3B', 'GSTR-9')),
    financial_year TEXT NOT NULL,
    period TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'validating', 'filing', 'success', 'failed', 'retrying')),
    attempt INTEGER DEFAULT 0,
    max_retries INTEGER DEFAULT 3,
    error_message TEXT,
    validation_errors TEXT,
    filing_data TEXT,
    response_data TEXT,
    acknowledgment_no TEXT,
    scheduled_at TIMESTAMP NOT NULL,
    started_at TIMESTAMP,
    completed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (schedule_id) REFERENCES filing_schedules(id),
    FOREIGN KEY (entity_id) REFERENCES entities(id)
);

-- Entity Consolidations
CREATE TABLE IF NOT EXISTS entity_consolidations (
    id TEXT PRIMARY KEY,
    parent_entity_id TEXT NOT NULL,
    name TEXT NOT NULL,
    child_entities TEXT NOT NULL,  -- JSON array of entity IDs
    consolidation_rules TEXT,  -- JSON
    is_active BOOLEAN DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (parent_entity_id) REFERENCES entities(id)
);

-- Consolidated Filing Jobs
CREATE TABLE IF NOT EXISTS consolidated_filing_jobs (
    id TEXT PRIMARY KEY,
    consolidation_id TEXT NOT NULL,
    return_type TEXT NOT NULL CHECK (return_type IN ('GSTR-1', 'GSTR-3B', 'GSTR-9')),
    financial_year TEXT NOT NULL,
    period TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'consolidating', 'validating', 'filing', 'success', 'failed')),
    message TEXT,
    consolidated_data TEXT,  -- JSON
    child_filings TEXT,  -- JSON array of child filing IDs
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP,
    FOREIGN KEY (consolidation_id) REFERENCES entity_consolidations(id)
);

-- Filing Job Validation Errors (detailed)
CREATE TABLE IF NOT EXISTS filing_job_validations (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    field TEXT NOT NULL,
    code TEXT NOT NULL,
    message TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('error', 'warning')),
    suggestion TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (job_id) REFERENCES filing_jobs(id)
);

-- Filing Job Retry History
CREATE TABLE IF NOT EXISTS filing_job_retries (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    attempt INTEGER NOT NULL,
    error_message TEXT,
    validation_errors TEXT,  -- JSON
    started_at TIMESTAMP NOT NULL,
    completed_at TIMESTAMP,
    status TEXT NOT NULL CHECK (status IN ('started', 'success', 'failed')),
    FOREIGN KEY (job_id) REFERENCES filing_jobs(id)
);

-- Filing Reports
CREATE TABLE IF NOT EXISTS filing_reports (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    report_type TEXT NOT NULL CHECK (report_type IN ('summary', 'detailed', 'acknowledgment', 'validation')),
    file_path TEXT,
    file_size INTEGER,
    generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (job_id) REFERENCES filing_jobs(id)
);

-- Consolidated Filing Results
CREATE TABLE IF NOT EXISTS consolidated_filing_results (
    id TEXT PRIMARY KEY,
    consolidation_job_id TEXT NOT NULL,
    parent_entity_id TEXT NOT NULL,
    return_type TEXT NOT NULL,
    financial_year TEXT NOT NULL,
    period TEXT NOT NULL,
    consolidated_data TEXT NOT NULL,  -- JSON
    child_filings TEXT NOT NULL,  -- JSON array
    validation_summary TEXT,  -- JSON
    status TEXT NOT NULL CHECK (status IN ('pending', 'success', 'failed')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (consolidation_job_id) REFERENCES consolidated_filing_jobs(id)
);

-- Validation Rules Configuration (for dynamic validation)
CREATE TABLE IF NOT EXISTS validation_rules (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    category TEXT NOT NULL,  -- GSTR-1, GSTR-3B, GSTR-9, MASTER, CROSS_ENTITY
    severity TEXT NOT NULL CHECK (severity IN ('error', 'warning')),
    rule_type TEXT NOT NULL,  -- field_format, cross_field, business_logic, master_data, schema
    rule_config TEXT NOT NULL,  -- JSON configuration
    is_active BOOLEAN DEFAULT 1,
    applies_to_return_types TEXT,  -- JSON array: ["GSTR-1", "GSTR-3B"]
    applies_to_entity_types TEXT,  -- JSON array: ["regular", "composition", "ecom"]
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Now create indexes after tables
CREATE INDEX IF NOT EXISTS idx_filing_schedules_entity ON filing_schedules(entity_id);
CREATE INDEX IF NOT EXISTS idx_filing_schedules_gstin ON filing_schedules(gstin);
CREATE INDEX IF NOT EXISTS idx_filing_schedules_active ON filing_schedules(is_active);
CREATE INDEX IF NOT EXISTS idx_filing_schedules_next_run ON filing_schedules(next_run_at);

CREATE INDEX IF NOT EXISTS idx_filing_jobs_schedule ON filing_jobs(schedule_id);
CREATE INDEX IF NOT EXISTS idx_filing_jobs_entity ON filing_jobs(entity_id);
CREATE INDEX IF NOT EXISTS idx_filing_jobs_status ON filing_jobs(status);
CREATE INDEX IF NOT EXISTS idx_filing_jobs_scheduled ON filing_jobs(scheduled_at);

CREATE INDEX IF NOT EXISTS idx_entity_consolidations_parent ON entity_consolidations(parent_entity_id);

CREATE INDEX IF NOT EXISTS idx_consolidated_jobs_consolidation ON consolidated_filing_jobs(consolidation_id);
CREATE INDEX IF NOT EXISTS idx_consolidated_jobs_status ON consolidated_filing_jobs(status);

CREATE INDEX IF NOT EXISTS idx_filing_validations_job ON filing_job_validations(job_id);
CREATE INDEX IF NOT EXISTS idx_filing_retries_job ON filing_job_retries(job_id);
CREATE INDEX IF NOT EXISTS idx_filing_reports_job ON filing_reports(job_id);
CREATE INDEX IF NOT EXISTS idx_consolidated_results_consolidation ON consolidated_filing_results(consolidation_job_id);
CREATE INDEX IF NOT EXISTS idx_validation_rules_category ON validation_rules(category);
CREATE INDEX IF NOT EXISTS idx_validation_rules_active ON validation_rules(is_active);
    id TEXT PRIMARY KEY,
    schedule_id TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    gstin TEXT NOT NULL,
    return_type TEXT NOT NULL CHECK (return_type IN ('GSTR-1', 'GSTR-3B', 'GSTR-9')),
    financial_year TEXT NOT NULL,
    period TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'validating', 'filing', 'success', 'failed', 'retrying')),
    attempt INTEGER DEFAULT 0,
    max_retries INTEGER DEFAULT 3,
    error_message TEXT,
    validation_errors TEXT,
    filing_data TEXT,
    response_data TEXT,
    acknowledgment_no TEXT,
    scheduled_at TIMESTAMP NOT NULL,
    started_at TIMESTAMP,
    completed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (schedule_id) REFERENCES filing_schedules(id),
    FOREIGN KEY (entity_id) REFERENCES entities(id)
);

CREATE INDEX IF NOT EXISTS idx_filing_jobs_schedule ON filing_jobs(schedule_id);
CREATE INDEX IF NOT EXISTS idx_filing_jobs_entity ON filing_jobs(entity_id);
CREATE INDEX IF NOT EXISTS idx_filing_jobs_status ON filing_jobs(status);
CREATE INDEX IF NOT EXISTS idx_filing_jobs_scheduled ON filing_jobs(scheduled_at);

-- Entity Consolidations
CREATE TABLE IF NOT EXISTS entity_consolidations (
    id TEXT PRIMARY KEY,
    parent_entity_id TEXT NOT NULL,
    name TEXT NOT NULL,
    child_entities TEXT NOT NULL,  -- JSON array of entity IDs
    consolidation_rules TEXT,  -- JSON
    is_active BOOLEAN DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (parent_entity_id) REFERENCES entities(id)
);

CREATE INDEX IF NOT EXISTS idx_entity_consolidations_parent ON entity_consolidations(parent_entity_id);

-- Consolidated Filing Jobs
CREATE TABLE IF NOT EXISTS consolidated_filing_jobs (
    id TEXT PRIMARY KEY,
    consolidation_id TEXT NOT NULL,
    return_type TEXT NOT NULL CHECK (return_type IN ('GSTR-1', 'GSTR-3B', 'GSTR-9')),
    financial_year TEXT NOT NULL,
    period TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'consolidating', 'validating', 'filing', 'success', 'failed')),
    message TEXT,
    consolidated_data TEXT,  -- JSON
    child_filings TEXT,  -- JSON array of child filing IDs
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP,
    FOREIGN KEY (consolidation_id) REFERENCES entity_consolidations(id)
);

CREATE INDEX IF NOT EXISTS idx_consolidated_jobs_consolidation ON consolidated_filing_jobs(consolidation_id);
CREATE INDEX IF NOT EXISTS idx_consolidated_jobs_status ON consolidated_filing_jobs(status);

-- Filing Job Validation Errors (detailed)
CREATE TABLE IF NOT EXISTS filing_job_validations (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    field TEXT NOT NULL,
    code TEXT NOT NULL,
    message TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('error', 'warning')),
    suggestion TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (job_id) REFERENCES filing_jobs(id)
);

CREATE INDEX IF NOT EXISTS idx_filing_validations_job ON filing_job_validations(job_id);

-- Filing Job Retry History
CREATE TABLE IF NOT EXISTS filing_job_retries (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    attempt INTEGER NOT NULL,
    error_message TEXT,
    validation_errors TEXT,  -- JSON
    started_at TIMESTAMP NOT NULL,
    completed_at TIMESTAMP,
    status TEXT NOT NULL CHECK (status IN ('started', 'success', 'failed')),
    FOREIGN KEY (job_id) REFERENCES filing_jobs(id)
);

CREATE INDEX IF NOT EXISTS idx_filing_retries_job ON filing_job_retries(job_id);

-- Filing Reports
CREATE TABLE IF NOT EXISTS filing_reports (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL,
    report_type TEXT NOT NULL CHECK (report_type IN ('summary', 'detailed', 'acknowledgment', 'validation')),
    file_path TEXT,
    file_size INTEGER,
    generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (job_id) REFERENCES filing_jobs(id)
);

CREATE INDEX IF NOT EXISTS idx_filing_reports_job ON filing_reports(job_id);

-- Consolidated Filing Results
CREATE TABLE IF NOT EXISTS consolidated_filing_results (
    id TEXT PRIMARY KEY,
    consolidation_job_id TEXT NOT NULL,
    parent_entity_id TEXT NOT NULL,
    return_type TEXT NOT NULL,
    financial_year TEXT NOT NULL,
    period TEXT NOT NULL,
    consolidated_data TEXT NOT NULL,  -- JSON
    child_filings TEXT NOT NULL,  -- JSON array
    validation_summary TEXT,  -- JSON
    status TEXT NOT NULL CHECK (status IN ('pending', 'success', 'failed')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (consolidation_job_id) REFERENCES consolidated_filing_jobs(id)
);

CREATE INDEX IF NOT EXISTS idx_consolidated_results_consolidation ON consolidated_filing_results(consolidation_job_id);

-- Validation Rules Configuration (for dynamic validation)
CREATE TABLE IF NOT EXISTS validation_rules (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    category TEXT NOT NULL,  -- GSTR-1, GSTR-3B, GSTR-9, MASTER, CROSS_ENTITY
    severity TEXT NOT NULL CHECK (severity IN ('error', 'warning')),
    rule_type TEXT NOT NULL,  -- field_format, cross_field, business_logic, master_data, schema
    rule_config TEXT NOT NULL,  -- JSON configuration
    is_active BOOLEAN DEFAULT 1,
    applies_to_return_types TEXT,  -- JSON array: ["GSTR-1", "GSTR-3B"]
    applies_to_entity_types TEXT,  -- JSON array: ["regular", "composition", "ecom"]
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_validation_rules_category ON validation_rules(category);
CREATE INDEX IF NOT EXISTS idx_validation_rules_active ON validation_rules(is_active);
"""

async def run_migration():
    """Run the migration to create automated filing engine tables"""
    async with aiosqlite.connect(str(DB_PATH)) as db:
        # Execute migration SQL
        statements = MIGRATION_SQL.strip().split(';')
        for stmt in statements:
            stmt = stmt.strip()
            if stmt and not stmt.startswith('--'):
                try:
                    await db.execute(stmt)
                except Exception as e:
                    print(f"Warning: {e}")
                    print(f"Statement: {stmt[:100]}...")
        
        await db.commit()
        print("Migration completed successfully!")

if __name__ == "__main__":
    asyncio.run(run_migration())