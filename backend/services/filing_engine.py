"""Review saved drafts. Only a government response can confirm a filing."""
import json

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
        return data, errors


filing_engine = FilingEngine()
