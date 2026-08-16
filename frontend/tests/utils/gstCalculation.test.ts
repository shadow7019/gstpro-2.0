import { 
  calculateGst, 
  getGstRateForCategory, 
  formatCurrency, 
  formatDate,
  expenseCategories,
  indianStates 
} from '@/utils/gstCalculation'
import { describe, it, expect } from 'vitest'

describe('getGstRateForCategory', () => {
  it('returns 0 for office_rent', () => {
    expect(getGstRateForCategory('office_rent')).toBe(0)
  })

  it('returns 18 for equipment', () => {
    expect(getGstRateForCategory('equipment')).toBe(18)
  })

  it('returns 5 for travel', () => {
    expect(getGstRateForCategory('travel')).toBe(5)
  })

  it('returns 5 for meals', () => {
    expect(getGstRateForCategory('meals')).toBe(5)
  })

  it('returns 18 for software', () => {
    expect(getGstRateForCategory('software')).toBe(18)
  })

  it('returns 18 for unknown category', () => {
    expect(getGstRateForCategory('unknown')).toBe(18)
  })
})

describe('calculateGst', () => {
  describe('intrastate transactions', () => {
    it('calculates CGST and SGST for equipment (18%)', () => {
      const result = calculateGst(10000, 'Karnataka', 'Karnataka', 'equipment')
      expect(result.gstRate).toBe(18)
      expect(result.isInterstate).toBe(false)
      expect(result.cgst).toBe(900)
      expect(result.sgst).toBe(900)
      expect(result.igst).toBe(0)
      expect(result.totalGst).toBe(1800)
      expect(result.totalAmount).toBe(11800)
    })

    it('calculates CGST and SGST for travel (5%)', () => {
      const result = calculateGst(1000, 'Maharashtra', 'Maharashtra', 'travel')
      expect(result.gstRate).toBe(5)
      expect(result.isInterstate).toBe(false)
      expect(result.cgst).toBe(25)
      expect(result.sgst).toBe(25)
      expect(result.totalGst).toBe(50)
      expect(result.totalAmount).toBe(1050)
    })

    it('returns zero GST for office_rent', () => {
      const result = calculateGst(25000, 'Karnataka', 'Karnataka', 'office_rent')
      expect(result.gstRate).toBe(0)
      expect(result.cgst).toBe(0)
      expect(result.sgst).toBe(0)
      expect(result.igst).toBe(0)
      expect(result.totalGst).toBe(0)
      expect(result.totalAmount).toBe(25000)
    })
  })

  describe('interstate transactions', () => {
    it('calculates IGST for equipment (18%)', () => {
      const result = calculateGst(10000, 'Karnataka', 'Maharashtra', 'equipment')
      expect(result.gstRate).toBe(18)
      expect(result.isInterstate).toBe(true)
      expect(result.cgst).toBe(0)
      expect(result.sgst).toBe(0)
      expect(result.igst).toBe(1800)
      expect(result.totalGst).toBe(1800)
      expect(result.totalAmount).toBe(11800)
    })

    it('calculates IGST for software (18%)', () => {
      const result = calculateGst(5000, 'Tamil Nadu', 'Karnataka', 'software')
      expect(result.isInterstate).toBe(true)
      expect(result.igst).toBe(900)
      expect(result.totalGst).toBe(900)
      expect(result.totalAmount).toBe(5900)
    })

    it('returns zero GST for interstate office_rent', () => {
      const result = calculateGst(25000, 'Karnataka', 'Maharashtra', 'office_rent')
      expect(result.gstRate).toBe(0)
      expect(result.isInterstate).toBe(true)
      expect(result.igst).toBe(0)
      expect(result.totalGst).toBe(0)
      expect(result.totalAmount).toBe(25000)
    })
  })

  describe('case insensitive state comparison', () => {
    it('treats states case-insensitively', () => {
      const result1 = calculateGst(10000, 'karnataka', 'KARNATAKA', 'equipment')
      const result2 = calculateGst(10000, 'Karnataka', 'karnataka', 'equipment')
      expect(result1.isInterstate).toBe(result2.isInterstate)
      expect(result1.totalGst).toBe(result2.totalGst)
    })
  })

  describe('default rate when no category', () => {
    it('uses 18% as default', () => {
      const result = calculateGst(10000, 'Karnataka', 'Maharashtra')
      expect(result.gstRate).toBe(18)
      expect(result.isInterstate).toBe(true)
      expect(result.igst).toBe(1800)
    })
  })
})

describe('formatCurrency', () => {
  it('formats currency in INR', () => {
    expect(formatCurrency(1000)).toContain('₹')
    expect(formatCurrency(1000)).toContain('1,000')
  })

  it('formats large numbers with commas', () => {
    expect(formatCurrency(100000)).toContain('1,00,000')
  })

  it('handles zero', () => {
    expect(formatCurrency(0)).toContain('₹0')
  })

  it('handles decimal amounts', () => {
    expect(formatCurrency(1000.50)).toContain('1,000.50')
  })
})

describe('formatDate', () => {
  it('formats date in Indian locale', () => {
    const result = formatDate('2025-01-15')
    expect(result).toContain('15')
    expect(result).toContain('1')
    expect(result).toContain('2025')
  })
})

describe('expenseCategories', () => {
  it('has 10 categories', () => {
    expect(expenseCategories.length).toBe(10)
  })

  it('includes all expected categories', () => {
    const values = expenseCategories.map(c => c.value)
    expect(values).toContain('office_rent')
    expect(values).toContain('equipment')
    expect(values).toContain('travel')
    expect(values).toContain('meals')
    expect(values).toContain('software')
    expect(values).toContain('marketing')
    expect(values).toContain('professional_services')
    expect(values).toContain('utilities')
    expect(values).toContain('office_supplies')
    expect(values).toContain('other')
  })

  it('each category has required fields', () => {
    expenseCategories.forEach(cat => {
      expect(cat).toHaveProperty('value')
      expect(cat).toHaveProperty('label')
      expect(cat).toHaveProperty('rate')
      expect(cat).toHaveProperty('description')
      expect(typeof cat.rate).toBe('number')
    })
  })
})

describe('indianStates', () => {
  it('contains 29 states', () => {
    expect(indianStates.length).toBe(29)
  })

  it('includes major states', () => {
    expect(indianStates).toContain('Karnataka')
    expect(indianStates).toContain('Maharashtra')
    expect(indianStates).toContain('Delhi')
    expect(indianStates).toContain('Tamil Nadu')
  })
})