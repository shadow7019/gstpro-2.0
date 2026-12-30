const user = { id: 'local', displayName: 'Local ledger', email: 'Local device' }
type Row = Record<string, unknown>

export async function request(path: string, method = 'GET', data?: Row) {
  const response = await fetch('/api/' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  })
  if (!response.ok) throw new Error('Local API returned ' + response.status)
  return response.json()
}

function ledger(path: 'expenses' | 'income') {
  const party = path === 'expenses' ? 'vendor' : 'client'
  return {
    async list(options?: { limit?: number, orderBy?: Row }) {
      const rows = await request(path)
      return rows.sort((a: Row, b: Row) => String(b.created_at).localeCompare(String(a.created_at)))
        .slice(0, options?.limit).map(({ gst_calculation, ...entry }: Row) =>
          Object.fromEntries(Object.entries({ ...entry, ...(gst_calculation as Row), userId: user.id })
            .map(([key, value]) => [key.replace(/_([a-z])/g, (_, c) => c.toUpperCase()), value])))
    },
    create(row: Row) {
      return request(path, 'POST', {
        date: row.date, description: row.description, category: row.category,
        vendor_gstin: row.vendorGstin, base_amount: row.baseAmount, user_state: row.userState, invoice_number: row.invoiceNumber,
        [party + '_name']: row[party + 'Name'], [party + '_state']: row[party + 'State']
      })
    },
    delete(id: string) {
      return request(path + '/' + encodeURIComponent(id), 'DELETE')
    }
  }
}

export const localClient = {
  auth: {
    onAuthStateChanged(listener: (state: { user: typeof user, isLoading: boolean }) => void) {
      listener({ user, isLoading: false })
      return () => {}
    }
  },
  db: {
    expenses: ledger('expenses'),
    income: ledger('income'),
    taxConsultations: { list: () => request('tax-advice/history') },
    itrFilings: { list: () => request('compliance/itr/filings') }
  }
}
