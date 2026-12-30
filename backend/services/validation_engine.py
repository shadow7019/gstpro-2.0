"""
Filing Validation Engine
Handles pre-filing validation for GST returns
"""

import asyncio
import aiosqlite
from datetime import datetime, date
from typing import List, Dict, Any, Optional
from uuid import uuid4
import re
import json
import logging
from backend import config

logger = logging.getLogger(__name__)

class ValidationEngine:
    """Validation engine for pre-filing validation"""
    
    def __init__(self):
        self.rules_cache = {}
        self.master_data_cache = {}
    
    async def initialize(self):
        """Load validation rules and master data"""
        self.rules_cache.clear()
        await self._load_rules()
        await self._load_master_data()
    
    async def _load_rules(self):
        """Load validation rules from database"""
        async with aiosqlite.connect(str(config.DB_PATH)) as db:
            async with db.execute(
                "SELECT * FROM validation_rules WHERE is_active = 1"
            ) as cursor:
                rules = await cursor.fetchall()
                
                for rule in rules:
                    category = rule[4]  # category
                    if category not in self.rules_cache:
                        self.rules_cache[category] = []
                    self.rules_cache[category].append({
                        'id': rule[0],
                        'code': rule[1],
                        'name': rule[2],
                        'description': rule[3],
                        'category': rule[4],
                        'severity': rule[5],
                        'rule_type': rule[6],
                        'rule_config': json.loads(rule[7]) if rule[7] else {},
                        'applies_to_return_types': json.loads(rule[9]) if rule[9] else [],
                        'applies_to_entity_types': json.loads(rule[10]) if rule[10] else []
                    })
    
    async def _load_master_data(self):
        """Load master data for validation (HSN codes, State codes, GST slabs)"""
        # Load HSN codes
        async with aiosqlite.connect(str(config.DB_PATH)) as db:
            # Check if table exists first
            async with db.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='hsn_codes'"
            ) as cursor:
                table_exists = await cursor.fetchone()
                
                if table_exists:
                    async with db.execute(
                        "SELECT code, description, rate, is_service FROM hsn_codes WHERE is_active = 1"
                    ) as cursor:
                        hsn_data = await cursor.fetchall()
                        self.master_data_cache['hsn_codes'] = {
                            row[0]: {'description': row[1], 'rate': row[2], 'is_service': row[3]}
                            for row in hsn_data
                        }
                else:
                    # Initialize with some common HSN codes for testing
                    self.master_data_cache['hsn_codes'] = {
                        '9954': {'description': 'Construction services', 'rate': 18.0, 'is_service': True},
                        '9983': {'description': 'Other professional services', 'rate': 18.0, 'is_service': True},
                        '9982': {'description': 'Legal services', 'rate': 18.0, 'is_service': True},
                        '99541': {'description': 'Construction services - residential', 'rate': 18.0, 'is_service': True},
                        '99542': {'description': 'Construction services - commercial', 'rate': 18.0, 'is_service': True},
                        '6401': {'description': 'Rice', 'rate': 0.0, 'is_service': False},
                        '1001': {'description': 'Wheat', 'rate': 0.0, 'is_service': False},
                        '1006': {'description': 'Rice in husk', 'rate': 0.0, 'is_service': False},
                        '2523': {'description': 'Cement', 'rate': 28.0, 'is_service': False},
                        '2710': {'description': 'Petroleum oils', 'rate': 18.0, 'is_service': False},
                        '3004': {'description': 'Medicaments', 'rate': 12.0, 'is_service': False},
                        '8471': {'description': 'Computers', 'rate': 18.0, 'is_service': False},
                        '8517': {'description': 'Mobile phones', 'rate': 18.0, 'is_service': False},
                        '2523': {'description': 'Cement', 'rate': 28.0, 'is_service': False},
                        '2710': {'description': 'Petroleum oils', 'rate': 18.0, 'is_service': False},
                        '3004': {'description': 'Medicaments', 'rate': 12.0, 'is_service': False},
                        '8471': {'description': 'Computers', 'rate': 18.0, 'is_service': False},
                        '8517': {'description': 'Mobile phones', 'rate': 18.0, 'is_service': False},
                    }
            
            # Load state codes - check if table exists
            async with db.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='states'"
            ) as cursor:
                table_exists = await cursor.fetchone()
                
                if table_exists:
                    async with db.execute(
                        "SELECT code, name, gst_state_code FROM states WHERE is_active = 1"
                    ) as cursor:
                        states = await cursor.fetchall()
                        self.master_data_cache['states'] = {
                            row[0]: {'name': row[1], 'gst_state_code': row[2]}
                            for row in states
                        }
                else:
                    # Initialize with Indian state codes
                    self.master_data_cache['states'] = {
                        '01': {'name': 'Jammu & Kashmir', 'gst_state_code': '01'},
                        '02': {'name': 'Himachal Pradesh', 'gst_state_code': '02'},
                        '03': {'name': 'Punjab', 'gst_state_code': '03'},
                        '04': {'name': 'Chandigarh', 'gst_state_code': '04'},
                        '05': {'name': 'Uttarakhand', 'gst_state_code': '05'},
                        '06': {'name': 'Haryana', 'gst_state_code': '06'},
                        '07': {'name': 'Delhi', 'gst_state_code': '07'},
                        '08': {'name': 'Rajasthan', 'gst_state_code': '08'},
                        '09': {'name': 'Uttar Pradesh', 'gst_state_code': '09'},
                        '10': {'name': 'Bihar', 'gst_state_code': '10'},
                        '11': {'name': 'Sikkim', 'gst_state_code': '11'},
                        '12': {'name': 'Arunachal Pradesh', 'gst_state_code': '12'},
                        '13': {'name': 'Nagaland', 'gst_state_code': '13'},
                        '13': {'name': 'Manipur', 'gst_state_code': '13'},
                        '14': {'name': 'Mizoram', 'gst_state_code': '14'},
                        '15': {'name': 'Tripura', 'gst_state_code': '15'},
                        '16': {'name': 'Meghalaya', 'gst_state_code': '16'},
                        '17': {'name': 'Assam', 'gst_state_code': '17'},
                        '18': {'name': 'West Bengal', 'gst_state_code': '18'},
                        '19': {'name': 'Jharkhand', 'gst_state_code': '19'},
                        '20': {'name': 'Odisha', 'gst_state_code': '20'},
                        '21': {'name': 'Chhattisgarh', 'gst_state_code': '20'},
                        '22': {'name': 'Madhya Pradesh', 'gst_state_code': '20'},
                        '23': {'name': 'Gujarat', 'gst_state_code': '22'},
                        '24': {'name': 'Dadra & Nagar Haveli', 'gst_state_code': '24'},
                        '25': {'name': 'Daman & Diu', 'gst_state_code': '25'},
                        '26': {'name': 'Maharashtra', 'gst_state_code': '27'},
                        '27': {'name': 'Andhra Pradesh', 'gst_state_code': '27'},
                        '28': {'name': 'Karnataka', 'gst_state_code': '29'},
                        '29': {'name': 'Goa', 'gst_state_code': '30'},
                        '30': {'name': 'Lakshadweep', 'gst_state_code': '31'},
                        '31': {'name': 'Kerala', 'gst_state_code': '32'},
                        '32': {'name': 'Tamil Nadu', 'gst_state_code': '33'},
                        '33': {'name': 'Puducherry', 'gst_state_code': '34'},
                        '34': {'name': 'Andaman & Nicobar', 'gst_state_code': '35'},
                        '35': {'name': 'Telangana', 'gst_state_code': '36'},
                        '36': {'name': 'Andhra Pradesh (new)', 'gst_state_code': '37'},
                    }
            
            # Load GST slabs
            self.master_data_cache['gst_slabs'] = {
                '0': 0.0, '5': 5.0, '12': 12.0, '18': 18.0, '28': 28.0
            }
    
    async def validate_filing(self, return_type: str, gstin: str, filing_data: Dict) -> List[Dict]:
        """Run all validations for a filing"""
        errors = []
        
        # Get applicable rules
        category = self._get_category_for_return_type(return_type)
        rules = list(self.rules_cache.get(category, []))
        
        # Also get master data rules
        master_rules = self.rules_cache.get('MASTER', [])
        rules.extend(master_rules)
        
        # Get cross-entity rules if applicable
        cross_entity_rules = self.rules_cache.get('CROSS_ENTITY', [])
        rules.extend(cross_entity_rules)
        
        # Run each rule
        for rule in rules:
            if not rule.get('is_active', True):
                continue
                
            if not self._rule_applies(rule, return_type):
                continue
                
            try:
                errors.extend(await self._execute_rule(rule, filing_data))
            except Exception as e:
                logger.exception("Rule failed")
                errors.append({"code": rule["code"], "message": "Rule execution failed"})
        
        return errors
    
    def _get_category_for_return_type(self, return_type: str) -> str:
        """Map return type to validation category"""
        mapping = {
            'GSTR-1': 'GSTR-1',
            'GSTR-3B': 'GSTR-3B',
            'GSTR-9': 'GSTR-9'
        }
        return mapping.get(return_type, 'GSTR-1')
    
    def _rule_applies(self, rule: Dict, return_type: str) -> bool:
        """Check if rule applies to this return type"""
        applies_to = rule.get('applies_to_return_types', [])
        if not applies_to:
            return True
        return return_type in applies_to
    
    async def _execute_rule(self, rule: Dict, filing_data: Dict) -> List[Dict]:
        """Execute a single validation rule"""
        errors = []
        rule_type = rule['rule_type']
        config = rule['rule_config']
        
        if rule_type == 'field_format':
            errors.extend(await self._validate_field_format(rule, filing_data))
        elif rule_type == 'cross_field':
            errors.extend(await self._validate_cross_field(rule, filing_data))
        elif rule_type == 'business_logic':
            errors.extend(await self._validate_business_logic(rule, filing_data))
        elif rule_type == 'master_data':
            errors.extend(await self._validate_master_data(rule, filing_data))
        elif rule_type == 'schema':
            errors.extend(await self._validate_schema(rule, filing_data))
        elif rule_type == 'cross_entity':
            errors.extend(await self._validate_cross_entity(rule, filing_data))
        
        return errors
    
    async def _validate_field_format(self, rule: Dict, data: Dict) -> List[Dict]:
        """Validate field format (GSTIN, PAN, HSN, etc.)"""
        errors = []
        config = rule['rule_config']
        field = config.get('field')
        
        if field not in data:
            return errors
        
        value = data[field]
        format_type = config.get('format')
        
        if format_type == 'gstin':
            if not self._validate_gstin(value):
                return [{
                    'field': field,
                    'code': 'VAL-001',
                    'message': f'Invalid GSTIN format: {value}',
                    'severity': 'error',
                    'suggestion': 'GSTIN must be 15 characters: 2-digit state code + 10-char PAN + entity code + check digit'
                }]
        elif format_type == 'pan':
            if not self._validate_pan(value):
                return [{
                    'field': field,
                    'code': 'MST-005',
                    'message': f'Invalid PAN format: {value}',
                    'severity': 'error',
                    'suggestion': 'PAN must be 10 characters: 5 letters + 4 digits + 1 letter'
                }]
        elif format_type == 'hsn':
            if not self._validate_hsn(value):
                return [{
                    'field': field,
                    'code': 'MST-003',
                    'message': f'Invalid HSN code: {value}',
                    'severity': 'error',
                    'suggestion': 'HSN code must be 2, 4, 6, or 8 digits'
                }]
        elif format_type == 'pincode':
            if not self._validate_pincode(value):
                return [{
                    'field': field,
                    'code': 'MST-004',
                    'message': f'Invalid PIN code: {value}',
                    'severity': 'warning',
                    'suggestion': 'PIN code must be 6 digits'
                }]
        elif format_type == 'date':
            if not self._validate_date(value, config):
                return [{
                    'field': field,
                    'code': 'VAL-004',
                    'message': f'Invalid date format: {value}',
                    'severity': 'error',
                    'suggestion': 'Date must be in DD/MM/YYYY or YYYY-MM-DD format'
                }]
        
        return errors
    
    async def _validate_cross_field(self, rule: Dict, data: Dict) -> List[Dict]:
        """Validate cross-field relationships"""
        errors = []
        config = rule['rule_config']
        
        # Example: CGST + SGST + IGST = Total Tax
        if rule['code'] == 'VAL-010':
            cgst = data.get('cgst', 0)
            sgst = data.get('sgst', 0)
            igst = data.get('igst', 0)
            total_gst = data.get('total_gst', 0)
            total_calc = cgst + sgst + igst
            
            if abs(total_calc - total_gst) > 0.01:
                return [{
                    'field': 'total_gst',
                    'code': 'VAL-010',
                    'message': f'Tax components do not sum to total GST: CGST({cgst}) + SGST({sgst}) + IGST({igst}) = {cgst+sgst+igst} ≠ {total_gst}',
                    'severity': 'error',
                    'suggestion': 'Ensure CGST + SGST + IGST equals Total GST'
                }]
        
        # Example: Interstate = IGST Only
        if rule['code'] == 'VAL-011':
            is_interstate = data.get('is_interstate', False)
            igst = data.get('igst', 0)
            cgst = data.get('cgst', 0)
            sgst = data.get('sgst', 0)
            
            if is_interstate and (cgst > 0 or sgst > 0):
                return [{
                    'field': 'is_interstate',
                    'code': 'VAL-011',
                    'message': 'Interstate supply should have only IGST, not CGST/SGST',
                    'severity': 'error',
                    'suggestion': 'For interstate supplies, use only IGST. CGST and SGST must be 0.'
                }]
            elif not is_interstate and igst > 0:
                return [{
                    'field': 'is_interstate',
                    'code': 'VAL-011',
                    'message': 'Intrastate supply should have CGST+SGST, not IGST',
                    'severity': 'error',
                    'suggestion': 'For intrastate supplies, use CGST and SGST. IGST must be 0.'
                }]
        
        # Example: Taxable Value > 0
        if rule['code'] == 'VAL-009':
            taxable = data.get('taxable_value', 0)
            if taxable <= 0:
                return [{
                    'field': 'taxable_value',
                    'code': 'VAL-009',
                    'message': 'Taxable value must be greater than zero',
                    'severity': 'error',
                    'suggestion': 'Taxable value must be greater than zero'
                }]
        
        # Example: Invoice Value = Taxable + Total GST
        if rule['code'] == 'VAL-013':
            taxable = data.get('taxable_value', 0)
            total_gst = data.get('total_gst', 0)
            invoice_value = data.get('invoice_value', 0)
            expected = taxable + total_gst
            
            if abs(invoice_value - expected) > 0.01:
                return [{
                    'field': 'invoice_value',
                    'code': 'VAL-013',
                    'message': f'Invoice value mismatch: {invoice_value} ≠ Taxable({taxable}) + GST({total_gst}) = {expected}',
                    'severity': 'error',
                    'suggestion': 'Invoice Value must equal Taxable Value + Total GST'
                }]
        
        return errors
    
    async def _validate_business_logic(self, rule: Dict, data: Dict) -> List[Dict]:
        """Validate business logic rules"""
        errors = []
        config = rule['rule_config']
        
        # GSTR-3B: Taxable Outward = Sum of GSTR-1 invoices
        if rule['code'] == 'VAL-021':
            # This would compare GSTR-3B taxable_outward with sum of GSTR-1 invoices
            # Requires cross-reference to GSTR-1 data
            pass
        
        # GSTR-3B: ITC Available <= GSTR-2B ITC
        if rule['code'] == 'VAL-022':
            itc_available = data.get('itc_available', 0)
            itc_2b = data.get('itc_2b_available', 0)
            
            if itc_available > itc_2b:
                return [{
                    'field': 'itc_available',
                    'code': 'VAL-022',
                    'message': f'ITC Available ({itc_available}) exceeds GSTR-2B ITC ({itc_2b})',
                    'severity': 'error',
                    'suggestion': 'ITC claimed cannot exceed ITC available in GSTR-2B'
                }]
        
        return []
    
    async def _validate_master_data(self, rule: Dict, data: Dict) -> List[Dict]:
        """Validate against master data (HSN, State codes, GST slabs)"""
        errors = []
        config = rule['rule_config']
        field = config.get('field')
        
        if field not in data:
            return errors
        
        value = data[field]
        
        if rule['code'] == 'MST-003':  # HSN Code validation
            if not self._validate_hsn_master(value):
                return [{
                    'field': field,
                    'code': 'MST-003',
                    'message': f'Invalid HSN/SAC code: {value}',
                    'severity': 'error',
                    'suggestion': 'HSN code must exist in GST master data'
                }]
        
        if rule['code'] == 'MST-002':  # State code validation
            if not self._validate_state_code(value):
                return [{
                    'field': field,
                    'code': 'MST-002',
                    'message': f'Invalid State code: {value}',
                    'severity': 'error',
                    'suggestion': 'State code must be a valid 2-digit GST state code (01-38)'
                }]
        
        if rule['code'] == 'MST-004':  # GST Rate validation
            valid_rates = [0, 5, 12, 18, 28]
            if value not in valid_rates:
                return [{
                    'field': field,
                    'code': 'MST-004',
                    'message': f'Invalid GST rate: {value}%',
                    'severity': 'error',
                    'suggestion': f'GST rate must be one of: {", ".join(map(str, [0, 5, 12, 18, 28]))}%'
                }]
        
        return errors
    
    async def _validate_schema(self, rule: Dict, data: Dict) -> List[Dict]:
        schema = rule["rule_config"]
        missing = [key for key in schema["required"] if data.get(key) in (None, "")]
        return [{"code": rule["code"], "field": key, "severity": rule["severity"],
                 "message": "Required field missing"} for key in missing]

    async def _validate_cross_entity(self, rule: Dict, data: Dict) -> List[Dict]:
        registrations = [entity.get("gstin") for entity in data["entities"]]
        if not registrations or len(set(registrations)) != len(registrations) or not all(
                self._validate_gstin(key) for key in registrations):
            return [{"code": rule["code"], "message": "Missing, invalid or repeated registration"}]
        return []

    def _validate_gstin(self, gstin: str) -> bool:
        """Validate GSTIN syntax"""
        if not gstin or len(gstin) != 15:
            return False
        
        # Check format: 2 digits (state) + 10 chars (PAN) + 1 entity + 1 check + 1 check
        pattern = r'^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$'
        if not re.match(pattern, gstin):
            return False
        
        return True
    
    def _validate_pan(self, pan: str) -> bool:
        """Validate PAN format"""
        if not pan or len(pan) != 10:
            return False
        pattern = r'^[A-Z]{5}[0-9]{4}[A-Z]{1}$'
        return bool(re.match(pattern, pan))
    
    def _validate_hsn(self, hsn: str) -> bool:
        """Validate HSN code format"""
        if not hsn:
            return True  # Optional field
        # HSN can be 2, 4, 6, or 8 digits
        return bool(re.match(r'^\d{2,8}$', str(hsn)))
    
    def _validate_hsn_master(self, hsn: str) -> bool:
        """Validate HSN against master data"""
        return hsn in self.master_data_cache.get('hsn_codes', {})
    
    def _validate_state_code(self, state_code: str) -> bool:
        """Validate state code against master data"""
        return state_code in self.master_data_cache.get('states', {})
    
    def _validate_pincode(self, pincode: str) -> bool:
        """Validate PIN code format"""
        if not pincode:
            return True
        return bool(re.match(r'^\d{6}$', str(pincode)))
    
    def _validate_date(self, date_str: str, config: Dict) -> bool:
        """Validate date format"""
        formats = config.get('formats', ['%d/%m/%Y', '%Y-%m-%d', '%d-%m-%Y'])
        for fmt in formats:
            try:
                datetime.strptime(date_str, fmt)
                return True
            except ValueError:
                continue
        return False


# Global validation engine instance
validation_engine = ValidationEngine()