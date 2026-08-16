"""
Automated Filing Scheduler Service
Handles scheduling and execution of GST return filings
"""

import asyncio
import aiosqlite
from datetime import datetime, timedelta
from typing import List, Optional, Dict, Any
from uuid import uuid4
import json
import logging
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parent.parent))

from backend.server_standalone import BASE_DIR, DB_PATH

logger = logging.getLogger(__name__)

class FilingSchedulerService:
    """Manages scheduling and execution of GST filing jobs"""
    
    def __init__(self):
        self.scheduler = AsyncIOScheduler()
        self.is_running = False
        
    async def initialize(self):
        """Initialize the scheduler and load existing schedules"""
        try:
            # Load existing schedules from database
            await self._load_schedules()
            self.scheduler.start()
            self.is_running = True
            logger.info("Filing Scheduler Service initialized successfully")
        except Exception as e:
            logger.error(f"Failed to initialize scheduler: {e}")
            raise
    
    async def shutdown(self):
        """Gracefully shutdown the scheduler"""
        if self.scheduler.running:
            self.scheduler.shutdown(wait=True)
            self.is_running = False
            logger.info("Filing Scheduler Service shut down")
    
    async def _load_schedules(self):
        """Load active schedules from database and add to scheduler"""
        async with aiosqlite.connect(str(DB_PATH)) as db:
            async with db.execute(
                "SELECT * FROM filing_schedules WHERE is_active = 1"
            ) as cursor:
                schedules = await cursor.fetchall()
                
                for schedule in schedules:
                    await self._add_schedule_to_scheduler(schedule)
    
    def _parse_cron(self, cron_expr: str) -> dict:
        """Parse cron expression into components"""
        parts = cron_expr.strip().split()
        if len(parts) != 5:
            raise ValueError(f"Invalid cron expression: {cron_expr}")
        
        return {
            'minute': parts[0],
            'hour': parts[1],
            'day': parts[2],
            'month': parts[3],
            'day_of_week': parts[3]  # Note: cron uses 0-6 or 1-7 for day of week
        }
    
    async def _add_schedule_to_scheduler(self, schedule):
        """Add a schedule to the APScheduler"""
        try:
            cron_parts = self._parse_cron(schedule[3])  # cron_expression is at index 3
            
            trigger = CronTrigger(
                minute=schedule[3].split()[0],
                hour=schedule[3].split()[1],
                day=schedule[3].split()[2],
                month=schedule[3].split()[3],
                day_of_week=schedule[3].split()[4],
                timezone=schedule[5]  # timezone is at index 5
            )
            
            self.scheduler.add_job(
                func=self._execute_filing_job,
                trigger=trigger,
                args=[schedule[0]],  # schedule_id
                id=f"filing_{schedule[0]}",
                name=f"Filing: {schedule[2]} ({schedule[2]})",  # return_type, gstin
                replace_existing=True,
                max_instances=1,
                coalesce=True,
                misfire_grace_time=300  # 5 minutes grace period
            )
            logger.info(f"Loaded schedule: {schedule[0]} - {schedule[2]} ({schedule[3]})")
            
        except Exception as e:
            logger.error(f"Failed to load schedule {schedule[0]}: {e}")
    
    async def create_schedule(self, schedule_data: dict) -> str:
        """Create a new filing schedule"""
        schedule_id = str(uuid.uuid4())
        
        async with aiosqlite.connect(str(DB_PATH)) as db:
            await db.execute('''
                INSERT INTO filing_schedules (
                    id, entity_id, gstin, return_type, cron_expression,
                    financial_year, period, timezone, is_active,
                    pre_validation, auto_retry, max_retries,
                    retry_delay_minutes, notify_on_success,
                    notify_on_failure, notification_channels,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                schedule_data['id'],
                schedule_data['entity_id'],
                schedule_data['gstin'],
                schedule_data['return_type'],
                schedule_data['cron_expression'],
                schedule_data['financial_year'],
                schedule_data.get('period'),
                schedule_data.get('timezone', 'Asia/Kolkata'),
                schedule_data.get('is_active', True),
                schedule_data.get('pre_validation', True),
                schedule_data.get('auto_retry', True),
                schedule_data.get('max_retries', 3),
                schedule_data.get('retry_delay_minutes', 30),
                schedule_data.get('notify_on_success', True),
                schedule_data.get('notify_on_failure', True),
                json.dumps(schedule_data.get('notification_channels', ["email", "in_app"])),
                datetime.utcnow().isoformat(),
                datetime.utcnow().isoformat()
            ))
            await db.commit()
        
        # Add to scheduler if active
        schedule_data['id'] = schedule_data['id']
        await self._add_schedule_to_scheduler((
            schedule_data['id'], schedule_data['entity_id'],
            schedule_data['gstin'], schedule_data['return_type'],
            schedule_data['cron_expression'], schedule_data['financial_year'],
            schedule_data.get('period'), schedule_data.get('timezone', 'Asia/Kolkata'),
            schedule_data.get('is_active', True), schedule_data.get('pre_validation', True),
            schedule_data.get('auto_retry', True), schedule_data.get('max_retries', 3),
            schedule_data.get('retry_delay_minutes', 30),
            schedule_data.get('notify_on_success', True),
            schedule_data.get('notify_on_failure', True),
            json.dumps(schedule_data.get('notification_channels', ["email", "in_app"])),
            datetime.utcnow().isoformat(), datetime.utcnow().isoformat()
        ))
        
        return schedule_data['id']
    
    async def update_schedule(self, schedule_id: str, updates: dict) -> bool:
        """Update an existing schedule"""
        # Remove old job
        self.scheduler.remove_job(f"filing_{schedule_id}")
        
        # Update in database
        async with aiosqlite.connect(str(DB_PATH)) as db:
            set_clauses = []
            params = []
            for key, value in updates.items():
                if key in ['cron_expression', 'financial_year', 'period', 'timezone',
                           'is_active', 'pre_validation', 'auto_retry', 'max_retries',
                           'retry_delay_minutes', 'notify_on_success', 'notify_on_failure',
                           'notification_channels']:
                    set_clauses.append(f"{key} = ?")
                    if key == 'notification_channels':
                        params.append(json.dumps(value))
                    else:
                        params.append(value)
            
            if set_clauses:
                params.append(schedule_id)
                await db.execute(
                    f"UPDATE filing_schedules SET {', '.join(set_clauses)}, updated_at = ? WHERE id = ?",
                    params + [datetime.utcnow().isoformat(), schedule_id]
                )
                await db.commit()
        
        # Reload schedule if active
        async with aiosqlite.connect(str(DB_PATH)) as db:
            async with db.execute(
                "SELECT * FROM filing_schedules WHERE id = ?", (schedule_id,)
            ) as cursor:
                schedule = await cursor.fetchone()
                if schedule and schedule[8]:  # is_active
                    await self._add_schedule_to_scheduler(schedule)
        
        return True
    
    async def delete_schedule(self, schedule_id: str) -> bool:
        """Delete a schedule"""
        self.scheduler.remove_job(f"filing_{schedule_id}")
        
        async with aiosqlite.connect(str(DB_PATH)) as db:
            await db.execute("DELETE FROM filing_schedules WHERE id = ?", (schedule_id,))
            await db.commit()
        
        return True
    
    async def trigger_filing_now(self, schedule_id: str) -> str:
        """Manually trigger a filing job"""
        return await self._execute_filing_job(schedule_id)
    
    async def _execute_filing_job(self, schedule_id: str) -> str:
        """Execute a filing job for a given schedule"""
        job_id = str(uuid.uuid4())
        
        async with aiosqlite.connect(str(DB_PATH)) as db:
            async with db.execute(
                "SELECT * FROM filing_schedules WHERE id = ?", (schedule_id,)
            ) as cursor:
                schedule = await cursor.fetchone()
                
                if not schedule:
                    raise ValueError(f"Schedule not found: {schedule_id}")
            
            # Create filing job
            job_id = str(uuid.uuid4())
            scheduled_at = datetime.utcnow().isoformat()
            
            await db.execute('''
                INSERT INTO filing_jobs (
                    id, schedule_id, entity_id, gstin, return_type,
                    financial_year, period, status, attempt, max_retries,
                    scheduled_at, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ''', (
                job_id, schedule_id, schedule[1], schedule[2], schedule[2],  # entity_id, gstin, return_type
                schedule[5], schedule[4],  # financial_year, period
                'pending', 0, 3, scheduled_at, datetime.utcnow().isoformat(), datetime.utcnow().isoformat()
            ))
            await db.commit()
            
            # Execute filing asynchronously
            asyncio.create_task(self._process_filing_job(job_id))
            
            return job_id
    
    async def _process_filing_job(self, job_id: str):
        """Process a filing job asynchronously"""
        logger.info(f"Starting filing job: {job_id}")
        
        async with aiosqlite.connect(str(DB_PATH)) as db:
            async with db.execute(
                "SELECT * FROM filing_jobs WHERE id = ?", (job_id,)
            ) as cursor:
                job = await cursor.fetchone()
                
                if not job:
                    logger.error(f"Job not found: {job_id}")
                    return
            
            try:
                # Update status to validating
                await db.execute(
                    "UPDATE filing_jobs SET status = ?, started_at = ?, updated_at = ? WHERE id = ?",
                    ('validating', datetime.utcnow().isoformat(), datetime.utcnow().isoformat(), job_id)
                )
                await db.commit()
                
                # Get schedule details
                async with db.execute(
                    "SELECT * FROM filing_schedules WHERE id = ?", (job[1],)
                ) as cursor:
                    schedule = await cursor.fetchone()
                
                if not schedule:
                    raise ValueError("Schedule not found")
                
                # Step 1: Pre-validation
                await db.execute(
                    "UPDATE filing_jobs SET status = ?, updated_at = ? WHERE id = ?",
                    ('validating', datetime.utcnow().isoformat(), job_id)
                )
                await db.commit()
                
                # TODO: Run validation rules
                validation_errors = await self._run_validations(job_id, schedule)
                
                if validation_errors:
                    # Store validation errors
                    for error in validation_errors:
                        await db.execute('''
                            INSERT INTO filing_job_validations (id, job_id, field, code, message, severity, suggestion)
                            VALUES (?, ?, ?, ?, ?, ?, ?)
                        ''', (str(uuid.uuid4()), job_id, error['field'], error['code'], 
                              error['message'], error['severity'], error.get('suggestion')))
                    
                    await db.commit()
                    
                    # Update job with validation errors
                    await db.execute(
                        "UPDATE filing_jobs SET status = ?, validation_errors = ?, updated_at = ? WHERE id = ?",
                        ('failed', json.dumps(validation_errors), datetime.utcnow().isoformat(), job_id)
                    )
                    await db.commit()
                    
                    # Check if auto-retry is enabled
                    # For now, mark as failed
                    return
                
                # Step 2: Filing
                await db.execute(
                    "UPDATE filing_jobs SET status = ?, updated_at = ? WHERE id = ?",
                    ('filing', datetime.utcnow().isoformat(), job_id)
                )
                await db.commit()
                
                # TODO: Actual filing logic would go here
                # For now, simulate success
                
                # TODO: Call GSTN API for actual filing
                # response = await self._submit_to_gstn(schedule, job_data)
                
                # Simulate successful filing
                acknowledgment_no = f"ARN{datetime.now().strftime('%Y%m%d')}{str(uuid.uuid4())[:8].upper()}"
                
                await db.execute('''
                    UPDATE filing_jobs 
                    SET status = ?, response_data = ?, acknowledgment_no = ?, 
                        completed_at = ?, updated_at = ?
                    WHERE id = ?
                ''', (
                    'success',
                    json.dumps({"acknowledgment_no": acknowledgment_no, "status": "filed"}),
                    acknowledgment_no,
                    datetime.utcnow().isoformat(),
                    datetime.utcnow().isoformat(),
                    job_id
                ))
                await db.commit()
                
                # Generate report
                await self._generate_filing_report(job_id, schedule)
                
                logger.info(f"Filing job {job_id} completed successfully")
                
            except Exception as e:
                logger.error(f"Filing job {job_id} failed: {e}")
                
                async with aiosqlite.connect(str(DB_PATH)) as db:
                    await db.execute('''
                        UPDATE filing_jobs 
                        SET status = ?, error_message = ?, updated_at = ? 
                        WHERE id = ?
                    ''', ('failed', str(e), datetime.utcnow().isoformat(), job_id))
                    await db.commit()
                
                # Handle retry logic
                await self._handle_retry(job_id)
    
    async def _run_validations(self, job_id: str, schedule) -> List[Dict]:
        """Run validation rules for a filing job"""
        errors = []
        
        # Get validation rules for this return type
        async with aiosqlite.connect(str(DB_PATH)) as db:
            async with db.execute(
                "SELECT * FROM validation_rules WHERE is_active = 1 AND category = ?",
                (f"GSTR-{schedule[2].split('-')[1]}",)  # Extract return type number
            ) as cursor:
                rules = await cursor.fetchall()
        
        # TODO: Implement actual validation logic
        # For now, return empty list (no errors)
        return []
    
    async def _generate_filing_report(self, job_id: str, schedule):
        """Generate filing report"""
        report_id = str(uuid.uuid4())
        
        async with aiosqlite.connect(str(DB_PATH)) as db:
            await db.execute('''
                INSERT INTO filing_reports (id, job_id, report_type, generated_at)
                VALUES (?, ?, ?, ?)
            ''', (str(uuid.uuid4()), job_id, 'summary', datetime.utcnow().isoformat()))
            await db.commit()
    
    async def _handle_retry(self, job_id: str):
        """Handle retry logic for failed jobs"""
        async with aiosqlite.connect(str(DB_PATH)) as db:
            async with db.execute(
                "SELECT * FROM filing_jobs WHERE id = ?", (job_id,)
            ) as cursor:
                job = await cursor.fetchone()
            
            if not job or job[9] >= job[10]:  # attempt >= max_retries
                return
            
            # Check if auto_retry is enabled for the schedule
            async with aiosqlite.connect(str(DB_PATH)) as db:
                async with db.execute(
                    "SELECT auto_retry, retry_delay_minutes FROM filing_schedules WHERE id = ?",
                    (job[1],)  # schedule_id
                ) as cursor:
                    schedule = await cursor.fetchone()
                
                if not schedule or not schedule[0]:  # auto_retry not enabled
                    return
                
                delay_minutes = schedule[1]  # retry_delay_minutes
                next_run = datetime.utcnow() + timedelta(minutes=delay_minutes)
                
                # Update job for retry
                await db.execute('''
                    UPDATE filing_jobs 
                    SET status = ?, attempt = attempt + 1, 
                        scheduled_at = ?, updated_at = ?
                    WHERE id = ?
                ''', (
                    'retrying',
                    (datetime.utcnow() + timedelta(minutes=schedule[1])).isoformat(),
                    datetime.utcnow().isoformat(),
                    job_id
                ))
                await db.commit()
                
                # Schedule retry
                self.scheduler.add_job(
                    func=self._process_filing_job,
                    trigger='date',
                    run_date=datetime.utcnow() + timedelta(minutes=schedule[1]),
                    args=[job_id],
                    id=f"retry_{job_id}",
                    max_instances=1
                )


# Global scheduler instance
filing_scheduler = FilingSchedulerService()