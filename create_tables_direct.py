import aiosqlite
import asyncio

async def create_tables():
    async with aiosqlite.connect('gst_data.db') as db:
        # Filing Schedules
        await db.execute('''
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
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        print('filing_schedules created')

        # Filing Jobs
        await db.execute('''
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
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        print('filing_jobs created')

        # Entity Consolidations
        await db.execute('''
            CREATE TABLE IF NOT EXISTS entity_consolidations (
                id TEXT PRIMARY KEY,
                parent_entity_id TEXT NOT NULL,
                name TEXT NOT NULL,
                child_entities TEXT NOT NULL,
                consolidation_rules TEXT,
                is_active BOOLEAN DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        print('entity_consolidations created')

        # Consolidated Filing Jobs
        await db.execute('''
            CREATE TABLE IF NOT EXISTS consolidated_filing_jobs (
                id TEXT PRIMARY KEY,
                consolidation_id TEXT NOT NULL,
                return_type TEXT NOT NULL CHECK (return_type IN ('GSTR-1', 'GSTR-3B', 'GSTR-9')),
                financial_year TEXT NOT NULL,
                period TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'consolidating', 'validating', 'filing', 'success', 'failed')),
                message TEXT,
                consolidated_data TEXT,
                child_filings TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                completed_at TIMESTAMP
            )
        ''')
        print('consolidated_filing_jobs created')

        # Filing Job Validation Errors
        await db.execute('''
            CREATE TABLE IF NOT EXISTS filing_job_validations (
                id TEXT PRIMARY KEY,
                job_id TEXT NOT NULL,
                field TEXT NOT NULL,
                code TEXT NOT NULL,
                message TEXT NOT NULL,
                severity TEXT NOT NULL CHECK (severity IN ('error', 'warning')),
                suggestion TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        print('filing_job_validations created')

        # Filing Job Retries
        await db.execute('''
            CREATE TABLE IF NOT EXISTS filing_job_retries (
                id TEXT PRIMARY KEY,
                job_id TEXT NOT NULL,
                attempt INTEGER NOT NULL,
                error_message TEXT,
                validation_errors TEXT,
                started_at TIMESTAMP NOT NULL,
                completed_at TIMESTAMP,
                status TEXT NOT NULL CHECK (status IN ('started', 'success', 'failed'))
            )
        ''')
        print('filing_job_retries created')

        # Filing Reports
        await db.execute('''
            CREATE TABLE IF NOT EXISTS filing_reports (
                id TEXT PRIMARY KEY,
                job_id TEXT NOT NULL,
                report_type TEXT NOT NULL CHECK (report_type IN ('summary', 'detailed', 'acknowledgment', 'validation')),
                file_path TEXT,
                file_size INTEGER,
                generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        print('filing_reports created')

        # Consolidated Filing Results
        await db.execute('''
            CREATE TABLE IF NOT EXISTS consolidated_filing_results (
                id TEXT PRIMARY KEY,
                consolidation_job_id TEXT NOT NULL,
                parent_entity_id TEXT NOT NULL,
                return_type TEXT NOT NULL,
                financial_year TEXT NOT NULL,
                period TEXT NOT NULL,
                consolidated_data TEXT NOT NULL,
                child_filings TEXT NOT NULL,
                validation_summary TEXT,
                status TEXT NOT NULL CHECK (status IN ('pending', 'success', 'failed')),
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        print('consolidated_filing_results created')

        # Validation Rules
        await db.execute('''
            CREATE TABLE IF NOT EXISTS validation_rules (
                id TEXT PRIMARY KEY,
                code TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                description TEXT,
                category TEXT NOT NULL,
                severity TEXT NOT NULL CHECK (severity IN ('error', 'warning')),
                rule_type TEXT NOT NULL,
                rule_config TEXT NOT NULL,
                is_active BOOLEAN DEFAULT 1,
                applies_to_return_types TEXT,
                applies_to_entity_types TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        ''')
        print('validation_rules created')

        # Indexes
        indexes = [
            'CREATE INDEX IF NOT EXISTS idx_filing_schedules_entity ON filing_schedules(entity_id)',
            'CREATE INDEX IF NOT EXISTS idx_filing_schedules_gstin ON filing_schedules(gstin)',
            'CREATE INDEX IF NOT EXISTS idx_filing_schedules_active ON filing_schedules(is_active)',
            'CREATE INDEX IF NOT EXISTS idx_filing_schedules_next_run ON filing_schedules(next_run_at)',
            'CREATE INDEX IF NOT EXISTS idx_filing_jobs_schedule ON filing_jobs(schedule_id)',
            'CREATE INDEX IF NOT EXISTS idx_filing_jobs_entity ON filing_jobs(entity_id)',
            'CREATE INDEX IF NOT EXISTS idx_filing_jobs_status ON filing_jobs(status)',
            'CREATE INDEX IF NOT EXISTS idx_filing_jobs_scheduled ON filing_jobs(scheduled_at)',
            'CREATE INDEX IF NOT EXISTS idx_entity_consolidations_parent ON entity_consolidations(parent_entity_id)',
            'CREATE INDEX IF NOT EXISTS idx_filing_validations_job ON filing_job_validations(job_id)',
            'CREATE INDEX IF NOT EXISTS idx_filing_retries_job ON filing_job_retries(job_id)',
        ]
        for idx_sql in [
            'CREATE INDEX IF NOT EXISTS idx_filing_schedules_entity ON filing_schedules(entity_id)',
            'CREATE INDEX IF NOT EXISTS idx_filing_schedules_gstin ON filing_schedules(gstin)',
            'CREATE INDEX IF NOT EXISTS idx_filing_schedules_active ON filing_schedules(is_active)',
            'CREATE INDEX IF NOT EXISTS idx_filing_schedules_next_run ON filing_schedules(next_run_at)',
            'CREATE INDEX IF NOT EXISTS idx_filing_jobs_schedule ON filing_jobs(schedule_id)',
            'CREATE INDEX IF NOT EXISTS idx_filing_jobs_entity ON filing_jobs(entity_id)',
            'CREATE INDEX IF NOT EXISTS idx_filing_jobs_status ON filing_jobs(status)',
            'CREATE INDEX IF NOT EXISTS idx_filing_jobs_scheduled ON filing_jobs(scheduled_at)',
            'CREATE INDEX IF NOT EXISTS idx_entity_consolidations_parent ON entity_consolidations(parent_entity_id)',
            'CREATE INDEX IF NOT EXISTS idx_filing_validations_job ON filing_job_validations(job_id)',
            'CREATE INDEX IF NOT EXISTS idx_filing_retries_job ON filing_job_retries(job_id)',
        ]:
            await db.execute(idx_sql)
        await db.commit()
        print('All indexes created')

async def check_tables():
    async with aiosqlite.connect('gst_data.db') as db:
        async with db.execute("SELECT name FROM sqlite_master WHERE type='table'") as cursor:
            tables = await cursor.fetchall()
            print('Tables:', [t[0] for t in tables])

if __name__ == '__main__':
    asyncio.run(create_tables())
    asyncio.run(check_tables())