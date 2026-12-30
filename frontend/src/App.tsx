import { lazy, Suspense, useState, useEffect } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import { Toaster } from 'sonner'
import blink from './blink/client'
import Layout from './components/layout'
import LoadingScreen from './components/LoadingScreen'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const Expenses = lazy(() => import('./pages/Expenses'))
const Income = lazy(() => import('./pages/Income'))
const TaxAdvisor = lazy(() => import('./pages/TaxAdvisor'))
const Reports = lazy(() => import('./pages/Reports'))
const ITRFiling = lazy(() => import('./pages/ITRFiling'))
const GSTReturns = lazy(() => import('./pages/GSTReturns'))
const TDSReturns = lazy(() => import('./pages/TDSReturns'))
const ComplianceCalendar = lazy(() => import('./pages/ComplianceCalendar'))
const GSTR2AReconciliation = lazy(() => import('./pages/GSTR2AReconciliation'))
const EInvoicing = lazy(() => import('./pages/EInvoicing'))
const EWayBills = lazy(() => import('./pages/EWayBills'))
const DocumentAttachments = lazy(() => import('./pages/DocumentAttachments'))
const EntityManagement = lazy(() => import('./pages/EntityManagement'))
const BankReconciliation = lazy(() => import('./pages/BankReconciliation'))
const AuditTrail = lazy(() => import('./pages/AuditTrail'))
const ITCReversal = lazy(() => import('./pages/ITCReversal'))
const RefundTracking = lazy(() => import('./pages/RefundTracking'))
const LUTBond = lazy(() => import('./pages/LUTBond'))
const ImportExport = lazy(() => import('./pages/ImportExport'))

function App() {
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: any) => {
      setUser(state.user)
      setLoading(state.isLoading)
    })
    return unsubscribe
  }, [])

  if (loading) {
    return <LoadingScreen />
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-purple-50 flex items-center justify-center">
        <div className="max-w-md w-full mx-auto p-8">
          <div className="text-center">
            <div className="bg-gradient-to-r from-blue-600 to-purple-600 p-4 rounded-2xl inline-block mb-6">
              <svg className="h-12 w-12 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
              </svg>
            </div>
            <h1 className="text-3xl font-bold text-gray-900 mb-2">GST Pro</h1>
            <p className="text-gray-600 mb-8">Automated GST & Tax Platform for Indian Businesses</p>
            <button
              onClick={() => 'login' in blink.auth && blink.auth.login()}
              className="w-full bg-gradient-to-r from-blue-600 to-purple-600 text-white py-3 px-6 rounded-lg font-medium hover:from-blue-700 hover:to-purple-700 transition-all duration-200"
            >
              Sign In to Continue
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <Router>
      <div className="min-h-screen bg-gray-50">
        <Toaster position="top-right" />
        <Layout user={user}>
          <Suspense fallback={<LoadingScreen />}>
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/expenses" element={<Expenses />} />
            <Route path="/income" element={<Income />} />
            <Route path="/tax-advisor" element={<TaxAdvisor />} />
            <Route path="/reports" element={<Reports />} />
            {/* Compliance Routes */}
            <Route path="/compliance/calendar" element={<ComplianceCalendar />} />
            <Route path="/compliance/itr" element={<ITRFiling />} />
            <Route path="/compliance/gst" element={<GSTReturns />} />
            <Route path="/compliance/tds" element={<TDSReturns />} />
            <Route path="/compliance/gstr2a" element={<GSTR2AReconciliation />} />
            <Route path="/compliance/einvoice" element={<EInvoicing />} />
            <Route path="/compliance/ewaybill" element={<EWayBills />} />
            <Route path="/compliance/attachments" element={<DocumentAttachments />} />
            <Route path="/compliance/entities" element={<EntityManagement />} />
            <Route path="/compliance/bank" element={<BankReconciliation />} />
            <Route path="/compliance/audit" element={<AuditTrail />} />
            <Route path="/compliance/itc-reversal" element={<ITCReversal />} />
            <Route path="/compliance/refund" element={<RefundTracking />} />
            <Route path="/compliance/lut-bond" element={<LUTBond />} />
            <Route path="/compliance/import-export" element={<ImportExport />} />
          </Routes>
          </Suspense>
        </Layout>
      </div>
    </Router>
  )
}

export default App
