"""
Filing Engine Service
Orchestrates the complete filing process: GSTR-1 -> GSTR-3B -> GSTR-9
"""

import asyncio
import aiosqlite
from datetime import datetime, timedelta
from typing import List, Dict, Any, Optional
from uuid import uuid4
import json
import logging
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).parent.parent))

from backend.server_standalone import BASE_DIR, DB_PATH

logger = logging.getLogger(__name__)

class FilingEngine:
    """Orchestrates the complete GST filing process"""
    
    def __init__(self):
        self.validation_engine = None  # Will be injected
    
    async def initialize(self):
        """Initialize the filing engine"""
        from backend.services.validation_engine import validation_engine
        self.validation_engine = validation_engine
        await self.validation_engine.initialize()
        logger.info("Filing Engine initialized")
    
    async def execute_gstr1_filing(self, job_id: str, schedule: tuple) -> Dict[str, Any]:
        """Execute GSTR-1 filing process"""
        logger.info(f"Starting GSTR-1 filing for job")
        
        async with aiosqlite.connect(str(DB_PATH)) as db:
            # Get filing data
            async with db.execute(
                "SELECT * FROM filing_jobs WHERE id = ?", (job_id,)
            ) as cursor:
                job = await cursor.fetchone()
            
            if not job:
                raise ValueError(f"Job not found: {job_id}")
            
            # Get schedule
            async with db.execute(
                "SELECT * FROM filing_schedules WHERE id = ?", (job[1],)
            ) as cursor:
                schedule = await cursor.fetchone()
            
            if not schedule:
                raise ValueError("Schedule not found")
            
            # Get entity details
            async with db.execute(
                "SELECT * FROM entities WHERE id = ?", (job[2],)
            ) as cursor:
                entity = await cursor.fetchone()
            
            # Get income/expense data for the period
            gstr1_data = await self._prepare_gstr1_data(db, schedule, entity)
            
            # Validate
            errors = await self.validation_engine.validate_filing(
                'GSTR-1', schedule[2], gstr1_data
            )
            
            if errors:
                return {'success': False, 'errors': errors}
            
            # Generate GSTR-1 JSON
            gstr1_json = self._generate_gstr1_json(gstr1_data, schedule)
            
            # TODO: Submit to GSTN API
            # response = await self._submit_to_gstn(gstr1_json)
            
            # For now, simulate success
            acknowledgment_no = f"ARN{datetime.now().strftime('%Y%m%d')}{str(uuid.uuid4())[:8].upper()}"
            
            return {
                'success': True,
                'acknowledgment_no': acknowledgment_no,
                'return_type': 'GSTR-1',
                'total_invoices': len(gstr1_data.get('invoices', [])),
                'total_value': sum(inv.get('invoice_value', 0) for inv in gstr1_data.get('invoices', [])),
                'total_tax': sum(inv.get('total_gst', 0) for inv in gstr1_data.get('invoices', [])),
                'json_payload': gstr1_json
            }
    
    async def execute_gstr3b_filing(self, job_id: str, schedule: tuple) -> Dict[str, Any]:
        """Execute GSTR-3B filing process"""
        logger.info(f"Starting GSTR-3B filing for job")
        
        async with aiosqlite.connect(str(DB_PATH)) as db:
            # Get filing data
            async with db.execute(
                "SELECT * FROM filing_jobs WHERE id = ?", (job_id,)
            ) as cursor:
                job = await cursor.fetchone()
            
            if not job:
                raise ValueError(f"Job not found: {job_id}")
            
            # Get schedule
            async with db.execute(
                "SELECT * FROM filing_schedules WHERE id = ?", (job[1],)
            ) as cursor:
                schedule = await cursor.fetchone()
            
            if not schedule:
                raise ValueError("Schedule not found")
            
            # Get entity details
            async with db.execute(
                "SELECT * FROM entities WHERE id = ?", (job[2],)
            ) as cursor:
                entity = await cursor.fetchone()
            
            # Get GSTR-1 data for the period (for auto-calculation)
            gstr1_data = await self._prepare_gstr1_data(db, schedule, entity)
            
            # Calculate GSTR-3B from GSTR-1 data
            gstr3b_data = self._calculate_gstr3b_from_gstr1(gstr1_data)
            
            # Validate
            errors = await self.validation_engine.validate_filing(
                'GSTR-3B', schedule[2], gstr3b_data
            )
            
            if errors:
                return {'success': False, 'errors': errors}
            
            # Generate GSTR-3B JSON
            gstr3b_json = self._generate_gstr3b_json(gstr3b_data, schedule)
            
            # TODO: Submit to GSTN API
            # response = await self._submit_to_gstn(gstr3b_json)
            
            # Simulate success
            acknowledgment_no = f"ARN{datetime.now().strftime('%Y%m%d')}{str(uuid.uuid4())[:8].upper()}"
            
            return {
                'success': True,
                'acknowledgment_no': acknowledgment_no,
                'return_type': 'GSTR-3B',
                'total_sales': gstr3b_data.get('taxable_outward', 0),
                'total_purchases': gstr3b_data.get('taxable_inward', 0),
                'total_itc': gstr3b_data.get('itc_available', 0),
                'total_liability': gstr3b_data.get('total_liability', 0),
                'json_payload': gstr3b_json
            }
    
    async def execute_gstr9_filing(self, job_id: str, schedule: tuple) -> Dict[str, Any]:
        """Execute GSTR-9 annual return filing"""
        logger.info(f"Starting GSTR-9 filing for job")
        
        async with aiosqlite.connect(str(DB_PATH)) as db:
            # Get all monthly data for the financial year
            fy_start = schedule[5].split('-')[0] + '-04-01'  # Apr 1
            fy_end = str(int(schedule[5].split('-')[0]) + 1) + '-03-31'
            
            # Get all GSTR-1 and GSTR-3B data for the year
            gstr1_year_data = await self._get_yearly_gstr1_data(db, schedule, entity)
            gstr3b_year_data = await self._get_yearly_gstr3b_data(db, schedule, entity)
            
            # Calculate GSTR-9
            gstr9_data = self._calculate_gstr9_annual(gstr1_year_data, gstr3b_year_data)
            
            # Validate
            errors = await self.validation_engine.validate_filing(
                'GSTR-9', schedule[2], gstr9_data
            )
            
            if errors:
                return {'success': False, 'errors': errors}
            
            # Generate GSTR-9 JSON
            gstr9_json = self._generate_gstr9_json(gstr9_data, schedule)
            
            # TODO: Submit to GSTN API
            # response = await self._submit_to_gstn(gstr9_json)
            
            acknowledgment_no = f"ARN{datetime.now().strftime('%Y%m%d')}{str(uuid.uuid4())[:8].upper()}"
            
            return {
                'success': True,
                'acknowledgment_no': acknowledgment_no,
                'return_type': 'GSTR-9',
                'total_turnover': gstr9_data.get('total_turnover', 0),
                'total_tax': gstr9_data.get('total_tax', 0),
                'json_payload': gstr9_json
            }
    
    async def _prepare_gstr1_data(self, db, schedule: tuple, entity: tuple) -> Dict[str, Any]:
        """Prepare GSTR-1 data from invoices and expenses"""
        
        # Get income (B2B and B2C invoices)
        async with db.execute('''
            SELECT * FROM income 
            WHERE entity_id = ? AND strftime('%m%Y', date) = ?
            ORDER BY date
        ''', (schedule[1], schedule[4])) as cursor:  # schedule[4] is period (MMYYYY)
            income_rows = await cursor.fetchall()
        
        # Get expenses (B2B purchases)
        async with db.execute('''
            SELECT * FROM expenses 
            WHERE entity_id = ? AND strftime('%m%Y', date) = ?
            ORDER BY date
        ''', (schedule[1], schedule[4])) as cursor:
            expense_rows = await cursor.fetchall()
        
        # Get entity details
        async with db.execute(
            "SELECT gstin, legal_name, trade_name, address, city, state, pincode FROM entities WHERE id = ?",
            (schedule[1],)
        ) as cursor:
            entity_details = await cursor.fetchone()
        
        invoices = []
        
        # Process income as B2B/B2C invoices
        for inc in income_rows:
            gst_calc = json.loads(inc[12])  # gst_calculation
            client_state = inc[6] or entity[5]  # client_state or entity state
            is_interstate = client_state != schedule[7]  # entity state
            
            invoice = {
                'gstin': schedule[2],  # entity GSTIN
                'trade_name': inc[4],  # client_name
                'invoice_number': inc[9] or f"INV-{inc[0][:8]}",  # invoice_number
                'invoice_date': inc[1],  # date
                'invoice_value': inc[10] or gst_calc.get('total_amount', 0),  # total_amount
                'place_of_supply': client_state,
                'reverse_charge': False,
                'invoice_type': 'B2B' if is_interstate else 'B2C',
                'rate': gst_calc.get('gst_rate', 18),
                'taxable_value': inc[3] or gst_calc.get('base_amount', 0),  # base_amount
                'cgst': gst_calc.get('cgst', 0),
                'sgst': gst_calc.get('sgst', 0),
                'igst': gst_calc.get('igst', 0),
                'cess': gst_calc.get('cess', 0),
                'pos': client_state[:2] if client_state else '29'
            }
            invoices.append(invoice)
        
        # Process expenses as B2B purchases
        for exp in expense_rows:
            gst_calc = json.loads(exp[12])  # gst_calculation
            vendor_state = exp[6] or entity[5]  # vendor_state or entity state
            is_interstate = vendor_state != schedule[7]  # entity state
            
            invoice = {
                'gstin': schedule[2],  # entity GSTIN
                'trade_name': exp[5],  # vendor_name
                'invoice_number': exp[9] or f"PUR-{exp[0][:8]}",  # invoice_number
                'invoice_date': exp[1],  # date
                'invoice_value': exp[10] or gst_calc.get('total_amount', 0),  # total_amount
                'place_of_supply': vendor_state,
                'reverse_charge': False,
                'invoice_type': 'B2B',
                'rate': gst_calc.get('gst_rate', 18),
                'taxable_value': exp[3] or gst_calc.get('base_amount', 0),
                'cgst': gst_calc.get('cgst', 0),
                'sgst': gst_calc.get('sgst', 0),
                'igst': gst_calc.get('igst', 0),
                'cess': gst_calc.get('cess', 0),
                'pos': vendor_state[:2] if vendor_state else '29'
            }
            invoices.append(invoice)
        
        # Get entity GSTIN
        entity_gstin = entity[2] if entity else schedule[2]
        
        return {
            'gstin': entity_gstin,
            'fp': schedule[4],  # period
            'financial_year': schedule[5],  # financial_year
            'invoices': invoices,
            'entity_name': entity[1] if entity else '',
            'entity_gstin': entity_gstin
        }
    
    def _generate_gstr1_json(self, gstr1_data: Dict, schedule) -> Dict:
        """Generate GSTR-1 JSON payload for GSTN API"""
        
        invoices = gstr1_data.get('invoices', [])
        
        # Group invoices by type
        b2b_invoices = [inv for inv in invoices if inv['invoice_type'] == 'B2B']
        b2c_invoices = [inv for inv in invoices if inv['invoice_type'] == 'B2C']
        export_invoices = [inv for inv in invoices if inv['invoice_type'] == 'EXP']
        cdn_invoices = [inv for inv in invoices if inv['invoice_type'] == 'CDN']
        
        def format_invoice(inv):
            return {
                'ctin': inv.get('gstin', 'URP'),
                'cnam': inv.get('trade_name', '')[:100],
                'inum': inv['invoice_number'],
                'idt': inv['invoice_date'],
                'val': inv['invoice_value'],
                'pos': inv.get('pos', '29'),
                'rchrg': 'Y' if inv.get('reverse_charge') else 'N',
                'inv_typ': inv.get('invoice_type', 'B2B'),
                'itms': [{
                    'num': 1,
                    'itm_det': {
                        'rt': inv.get('rate', 18),
                        'txval': inv.get('taxable_value', 0),
                        'iamt': inv.get('igst', 0),
                        'camt': inv.get('cgst', 0),
                        'samt': inv.get('sgst', 0),
                        'csamt': inv.get('cess', 0)
                    }
                }]
            }
        
        payload = {
            'gstin': gstr1_data.get('entity_gstin', ''),
            'fp': gstr1_data.get('fp', ''),
            'version': '1.0',
            'b2b': [format_invoice(inv) for inv in b2b_invoices],
            'b2cl': [format_invoice(inv) for inv in b2c_invoices if inv.get('invoice_value', 0) >= 250000],
            'b2cs': [format_invoice(inv) for inv in b2c_invoices if inv.get('invoice_value', 0) < 250000],
            'exp': [format_invoice(inv) for inv in export_invoices],
            'cdnr': [format_invoice(inv) for inv in cdn_invoices],
            'hsn': self._generate_hsn_summary(invoices),
            'docs': {'total': len(invoices)}
        }
        
        return payload
    
    def _generate_hsn_summary(self, invoices: List[Dict]) -> List[Dict]:
        """Generate HSN-wise summary"""
        hsn_summary = {}
        for inv in invoices:
            hsn = inv.get('hsn_code', '999999')
            if hsn not in hsn_summary:
                hsn_summary[hsn] = {'txval': 0, 'iamt': 0, 'camt': 0, 'samt': 0, 'csamt': 0}
            hsn_summary[hsn]['txval'] += inv.get('taxable_value', 0)
            hsn_summary[hsn]['iamt'] += inv.get('igst', 0)
            hsn_summary[hsn]['camt'] += inv.get('cgst', 0)
            hsn_summary[hsn]['samt'] += inv.get('sgst', 0)
            hsn_summary[hsn]['csamt'] += inv.get('cess', 0)
        
        return [
            {
                'hsn_sc': hsn,
                'txval': data['txval'],
                'iamt': data['iamt'],
                'camt': data['camt'],
                'samt': data['samt'],
                'csamt': data['csamt']
            }
            for hsn, data in hsn_summary.items()
        ]
    
    def _calculate_gstr3b_from_gstr1(self, gstr1_data: Dict) -> Dict[str, Any]:
        """Auto-calculate GSTR-3B from GSTR-1 data"""
        
        invoices = gstr1_data.get('invoices', [])
        
        # Calculate outward supplies (3.1)
        taxable_outward = sum(inv.get('taxable_value', 0) for inv in invoices)
        zero_rated = sum(inv.get('taxable_value', 0) for inv in invoices if inv.get('invoice_type') == 'EXP')
        exempt = sum(inv.get('taxable_value', 0) for inv in invoices if inv.get('is_exempt', False))
        
        # Calculate GST components
        total_igst = sum(inv.get('igst', 0) for inv in invoices)
        total_cgst = sum(inv.get('cgst', 0) for inv in invoices)
        total_sgst = sum(inv.get('sgst', 0) for inv in invoices)
        total_cess = sum(inv.get('cess', 0) for inv in invoices)
        
        # Total outward
        total_outward = taxable_outward + zero_rated + exempt
        
        # Input tax credit (from expenses)
        # This would come from expense data - simplified for now
        itc_available = 0  # Would be calculated from expenses
        itc_reversed = 0
        
        # Tax liability
        igst_liability = sum(inv.get('igst', 0) for inv in invoices if inv.get('invoice_type') in ['B2B', 'B2C'])
        cgst_liability = sum(inv.get('cgst', 0) for inv in invoices if inv.get('invoice_type') in ['B2B', 'B2C'])
        sgst_liability = sum(inv.get('sgst', 0) for inv in invoices if inv.get('invoice_type') in ['B2B', 'B2C'])
        
        total_liability = igst_liability + cgst_liability + sgst_liability
        
        # ITC net
        itc_net = max(0, 0 - itc_reversed)  # Simplified
        
        return {
            'taxable_outward': taxable_outward,
            'zero_rated_outward': zero_rated,
            'exempt_outward': exempt,
            'total_outward': total_outward,
            'itc_available': 0,
            'itc_reversed': itc_reversed,
            'itc_net': 0,
            'igst_liability': igst_liability,
            'cgst_liability': cgst_liability,
            'sgst_liability': sgst_liability,
            'cess_liability': 0,
            'total_liability': total_liability
        }
    
    def _generate_gstr3b_json(self, gstr3b_data: Dict, schedule) -> Dict:
        """Generate GSTR-3B JSON payload"""
        
        payload = {
            'gstin': schedule[2],
            'fp': schedule[4],
            'financial_year': schedule[5],
            'version': '1.0',
            'sec3': {
                'txval': gstr3b_data.get('taxable_outward', 0),
                'zro': gstr3b_data.get('zero_rated_outward', 0),
                'exmp': gstr3b_data.get('exempt_outward', 0),
                'tot': gstr3b_data.get('total_outward', 0)
            },
            'sec4': {
                'itc': gstr3b_data.get('itc_available', 0),
                'itc_rev': gstr3b_data.get('itc_reversed', 0),
                'itc_net': gstr3b_data.get('itc_net', 0)
            },
            'sec5': {
                'igst': gstr3b_data.get('igst_liability', 0),
                'cgst': gstr3b_data.get('cgst_liability', 0),
                'sgst': gstr3b_data.get('sgst_liability', 0),
                'cess': gstr3b_data.get('cess_liability', 0),
                'tot': gstr3b_data.get('total_liability', 0)
            }
        }
        
        return payload
    
    def _generate_gstr9_json(self, gstr9_data: Dict, schedule) -> Dict:
        """Generate GSTR-9 annual return JSON"""
        return {
            'gstin': schedule[2],
            'financial_year': schedule[5],
            'version': '1.0',
            'pt2': gstr9_data,  # Part II - Outward supplies
            'pt3': gstr9_data.get('pt3', {}),  # Part III - Input tax credit
            'pt4': gstr9_data.get('pt4', {}),  # Part IV - Tax paid
            'pt5': gstr9_data.get('pt5', {}),  # Part V - Particulars of transactions
            'pt6': gstr9_data.get('pt6', {}),  # Part VI - Other information
            'pt7': gstr9_data.get('pt7', {}),  # Part VII - HSN wise summary
        }
    
    def _calculate_gstr9_annual(self, gstr1_year_data: List, gstr3b_year_data: List) -> Dict:
        """Calculate GSTR-9 annual return from monthly data"""
        
        total_turnover = 0
        total_tax = 0
        total_itc = 0
        total_itc_reversed = 0
        
        for gstr1 in gstr1_year_data:
            total_turnover += gstr1.get('total_value', 0)
        
        for gstr3b in gstr3b_year_data:
            total_tax += gstr3b.get('total_liability', 0)
            total_itc += gstr3b.get('itc_available', 0)
            total_itc_reversed += gstr3b.get('itc_reversed', 0)
        
        return {
            'total_turnover': total_turnover,
            'total_tax': total_tax,
            'total_itc': total_itc,
            'total_itc_reversed': total_itc_reversed,
            'pt2': {
                'b2b': 0, 'b2c': 0, 'export': 0, 'exempt': 0
            },
            'pt3': {
                'itc_on_inputs': 0,
                'itc_on_capital': 0,
                'itc_on_services': 0,
                'total_itc': total_itc
            },
            'pt4': {
                'tax_paid_cash': 0,
                'tax_paid_itc': 0
            }
        }
    
    async def _get_yearly_gstr1_data(self, db, schedule, entity) -> List:
        """Get all GSTR-1 data for the financial year"""
        fy_start = schedule[5].split('-')[0] + '-04-01'
        fy_end = str(int(schedule[5].split('-')[0]) + 1) + '-03-31'
        
        async with aiosqlite.connect(str(DB_PATH)) as db:
            async with db.execute('''
                SELECT * FROM income 
                WHERE entity_id = ? AND date >= ? AND date <= ?
                ORDER BY date
            ''', (schedule[1], fy_start, fy_end)) as cursor:
                return await cursor.fetchall()
    
    async def _get_yearly_gstr3b_data(self, db, schedule, entity) -> List:
        """Get all GSTR-3B data for the financial year"""
        # This would query the filing_jobs for GSTR-3B for the FY
        return []
    
    async def _submit_to_gstn(self, payload: Dict, return_type: str) -> Dict:
        """Submit filing to GSTN API"""
        # TODO: Implement actual GSTN API integration
        # This would use the GSTN API credentials and submit the payload
        # For now, return mock success response
        return {
            'success': True,
            'acknowledgment_no': f"ARN{datetime.now().strftime('%Y%m%d')}{str(uuid.uuid4())[:8].upper()}",
            'status': 'filed'
        }


# Global filing engine instance
filing_engine = FilingEngine()