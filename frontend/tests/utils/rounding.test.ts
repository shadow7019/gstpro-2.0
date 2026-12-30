import { expect, it } from 'vitest'
import { calculateGst } from '../../src/utils/gstCalculation'

it('keeps odd paise and rounds half a paisa up', () => {
  expect(calculateGst(0.25, 'Delhi', 'Delhi')).toMatchObject({
    cgst: 0.02, sgst: 0.03, totalGst: 0.05, totalAmount: 0.30
  })
})
