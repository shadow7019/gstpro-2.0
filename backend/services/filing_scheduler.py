"""Schedule local draft reviews without issuing government acknowledgments."""
import asyncio
import sqlite3
import json
import logging
from uuid import uuid4

import aiosqlite
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger

from backend.services.filing_engine import FilingEngine
from backend.services.filing_engine import filing_engine

logger = logging.getLogger(__name__)


class FilingSchedulerService:
    async def initialize(self, path):
        self.path = path
        self.engine = FilingEngine()
        await self.engine.initialize(path)
        self.scheduler = AsyncIOScheduler()
        async with aiosqlite.connect(self.path) as db:
            db.row_factory = aiosqlite.Row
            for row in await db.execute_fetchall("SELECT * FROM filing_schedules WHERE is_active=1"):
                try:
                    self._register(row)
                except (ValueError, LookupError):
                    logger.exception("Invalid saved review schedule %s", row["id"])
        self.scheduler.start()

    async def shutdown(self):
        if self.scheduler.running:
            self.scheduler.shutdown(wait=True)

    def _register(self, row):
        trigger = CronTrigger.from_crontab(row["cron_expression"], timezone=row["timezone"])
        self.scheduler.add_job(self.trigger_filing_now, trigger, args=[row["id"]],
                               id=row["id"], replace_existing=True, coalesce=True, max_instances=1)

    async def create_schedule(self, schedule_data):
        row = dict(schedule_data, id=str(uuid4()))
        if (row["return_type"] == "GSTR-9") != (row["period"] == "ANNUAL"):
            raise ValueError("Wrong period")
        CronTrigger.from_crontab(row["cron_expression"], timezone=row["timezone"])
        async with aiosqlite.connect(self.path) as db:
            cur = await db.execute("""
                INSERT INTO filing_schedules
                  (id, entity_id, gstin, return_type, financial_year, period, cron_expression,
                   timezone, auto_retry, notify_on_success, notify_on_failure)
                SELECT :id, :entity_id, :gstin, :return_type, :financial_year, :period,
                       :cron_expression, :timezone, 0, 0, 0 FROM business_entities
                WHERE id=:entity_id AND gstin=:gstin AND is_active=1
            """, row)
            if not cur.rowcount:
                raise ValueError("Unknown registration")
            await db.commit()
        self._register(row)
        return row["id"]

    async def delete_schedule(self, key):
        async with aiosqlite.connect(self.path) as db:
            cur = await db.execute("UPDATE filing_schedules SET is_active=0 WHERE id=? AND is_active=1", (key,))
            await db.commit()
        if self.scheduler.get_job(key):
            self.scheduler.remove_job(key)
        return bool(cur.rowcount)

    async def trigger_filing_now(self, key):
        for attempt in range(4):
            try:
                return await self._review(key, attempt + 1)
            except sqlite3.OperationalError as exc:
                if attempt == 3 or "locked" not in str(exc).lower():
                    raise
                await asyncio.sleep(2 ** attempt)

    async def _review(self, key, attempt):
        async with aiosqlite.connect(self.path) as db:
            db.row_factory = aiosqlite.Row
            await db.execute("BEGIN IMMEDIATE")
            rows = await db.execute_fetchall("""
                SELECT s.* FROM filing_schedules s JOIN business_entities e ON e.id=s.entity_id
                WHERE s.id=? AND s.is_active=1 AND e.is_active=1 AND e.gstin=s.gstin
            """, (key,))
            if not rows:
                raise LookupError(key)
            row = rows[0]
            job_id = str(uuid4())
            try:
                payload, issues = await self.engine.review(db, row)
            except sqlite3.OperationalError:
                raise
            except Exception:
                logger.exception("Draft review failed")
                payload, issues = None, [{"code": "REVIEW", "message": "Draft review failed"}]
            message = "Draft review found issues" if issues else "Government submission unavailable"
            await db.execute("""
                INSERT INTO filing_jobs
                (id, schedule_id, entity_id, gstin, return_type, financial_year, period, status,
                 attempt, error_message, validation_errors, filing_data, scheduled_at, started_at, completed_at)
                VALUES (?,?,?,?,?,?,?,'failed',?,?,?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
            """, (job_id, key, row["entity_id"], row["gstin"], row["return_type"], row["financial_year"],
                  row["period"], attempt, message, json.dumps(issues), json.dumps(payload)))
            for issue in issues:
                await db.execute("""
                    INSERT INTO filing_job_validations (id,job_id,field,code,message,severity)
                    VALUES (?,?,?,?,?,?)
                """, (str(uuid4()), job_id, issue.get("field","draft"), issue["code"],
                      issue["message"], issue.get("severity","error")))
            await db.execute("UPDATE filing_schedules SET last_run_at=CURRENT_TIMESTAMP WHERE id=?", (key,))
            await db.commit()
            return job_id


filing_scheduler = FilingSchedulerService()
