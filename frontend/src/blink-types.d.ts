/// <reference types="@blinkdotnew/sdk" />

interface ExpenseRecord {
  id: string
  userId: string
  date: string
  description: string
  category: string
  baseAmount: number
  vendorName: string
  vendorState: string
  userState: string
  invoiceNumber: string
  gstRate: number
  cgst: number
  sgst: number
  igst: number
  totalGst: number
  totalAmount: number
  isInterstate: boolean
  createdAt: string
  updatedAt: string
}

interface IncomeRecord {
  id: string
  userId: string
  date: string
  description: string
  baseAmount: number
  clientName: string
  clientState: string
  userState: string
  invoiceNumber: string
  gstRate: number
  cgst: number
  sgst: number
  igst: number
  totalGst: number
  totalAmount: number
  isInterstate: boolean
  createdAt: string
  updatedAt: string
}

interface TaxConsultationRecord {
  id: string
  userId: string
  sessionId: string
  query: string
  response: string
  createdAt: string
}

declare module '@blinkdotnew/sdk' {
  interface BlinkClient {
    db: {
      expenses: {
        list: (options?: { orderBy?: { createdAt: 'asc' | 'desc' }; limit?: number }) => Promise<ExpenseRecord[]>
        create: (data: Omit<ExpenseRecord, 'id'>) => Promise<ExpenseRecord>
        delete: (id: string) => Promise<void>
      }
      income: {
        list: (options?: { orderBy?: { createdAt: 'asc' | 'desc' }; limit?: number }) => Promise<IncomeRecord[]>
        create: (data: Omit<IncomeRecord, 'id'>) => Promise<IncomeRecord>
        delete: (id: string) => Promise<void>
      }
      taxConsultations: {
        list: (options?: { orderBy?: { createdAt: 'asc' | 'desc' }; limit?: number }) => Promise<TaxConsultationRecord[]>
        create: (data: Omit<TaxConsultationRecord, 'id'>) => Promise<TaxConsultationRecord>
      }
    }
    ai: {
      generateText: (options: { prompt: string; model: string; maxTokens: number }) => Promise<{ text: string }>
    }
    auth: {
      onAuthStateChanged: (callback: (state: { user: { id: string } | null }) => void) => () => void
      login: () => Promise<void>
      logout: () => Promise<void>
    }
  }
  function createClient(config: { projectId: string; authRequired: boolean }): BlinkClient
}