import { afterEach, describe, expect, it, vi } from 'vitest'
import { localClient } from '../src/blink/local'

afterEach(() => vi.unstubAllGlobals())

describe('local ledger', () => {
  it('displays nested GST amounts and applies limits after ordering', async () => {
    const data = [{ created_at: '2025-01-01' },
      { created_at: '2026-01-01', gst_calculation: { total_gst: 18, total_amount: 118 } }]
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(data)))
    const rows = await localClient.db.income.list({ limit: 1 })
    expect(rows).toEqual([{ createdAt: '2026-01-01', totalGst: 18, totalAmount: 118, userId: 'local' }])
  })

  it('sends only input fields for server calculation', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({}))
    vi.stubGlobal('fetch', fetch)
    await localClient.db.expenses.create({ baseAmount: 100, totalGst: 999, vendorState: 'Goa' })
    expect(fetch.mock.calls[0][0]).toBe('/api/expenses')
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ base_amount: 100, vendor_state: 'Goa' })
  })

  it('rejects unsuccessful deletions', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })))
    await expect(localClient.db.income.delete('missing')).rejects.toThrow('404')
  })
})
