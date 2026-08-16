import { useState, useEffect } from 'react'
import { 
  FileText, Download, Upload, Plus, Trash2, Eye, 
  RefreshCw, CheckCircle, XCircle, AlertTriangle, 
  Clock, DollarSign, Search, Filter
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { toast } from 'sonner'
import blink from '@/blink/client'
import { formatCurrency, formatDate } from '@/utils/gstCalculation'

interface RefundApplication {
  id: string
  entity_id: string
  gstin: string
  refund_type: string
  financial_year: string
  period: string
  claim_amount: number
  refund_reason: string
  bank_account: Record<string, any>
  status: string
  arn: string | null
  arn_date: string | null
  acknowledgment_date: string | null
  processing_officer: string | null
  sanctioned_amount: number
  sanctioned_date: string | null
  payment_date: string | null
  rejection_reason: string | null
  created_at: string
  updated_at: string
}

const refundTypes = [
  { value: 'EXP', label: 'EXP - Export of goods/services (without payment of tax)' },
  { value: 'INV', label: 'INV - Inverted duty structure' },
  { value: 'EXC', label: 'EXC - Excess payment of tax' },
  { value: 'OTH', label: 'OTH - Others (Assessment, appeal, etc.)' },
]

const getCurrentFY = () => {
  const now = new Date()
  const month = now.getMonth() + 1
  const year = now.getFullYear()
  if (month >= 4) {
    return `${year}-${String(year + 1).slice(-2)}`
  }
  return `${year - 1}-${String(year).slice(-2)}`
}

export default function RefundTracking() {
  const [activeTab, setActiveTab] = useState<'apply' | 'track'>('apply')
  const [loading, setLoading] = useState(false)
  const [applications, setApplications] = useState<RefundApplication[]>([])
  const [user, setUser] = useState<any>(null)
  
  const [formData, setFormData] = useState({
    entity_id: '',
    gstin: '',
    refund_type: 'EXP',
    financial_year: getCurrentFY(),
    period: '',
    claim_amount: 0,
    refund_reason: '',
    bank_account: {
      account_number: '',
      ifsc: '',
      bank_name: '',
      account_holder: '',
    },
  })

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        fetchApplications()
        setFormData(prev => ({ ...prev, entity_id: state.user.id || '', gstin: state.user.gstin || '' }))
      }
    })
    return unsubscribe
  }, [])

  const fetchApplications = async () => {
    try {
      const response = await fetch(`/api/compliance/refund/applications?entity_id=${user?.id}`)
      if (response.ok) {
        const data = await response.json()
        setApplications(data)
      }
    } catch (error) {
      console.error('Error fetching applications:', error)
    }
  }

  const handleApply = async () => {
    if (!formData.gstin || !formData.claim_amount || !formData.refund_reason) {
      toast.error('Please fill all required fields')
      return
    }
    if (!formData.bank_account.account_number || !formData.bank_account.ifsc) {
      toast.error('Please fill bank account details')
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/compliance/refund/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })
      
      if (!response.ok) throw new Error('Application failed')
      
      const data = await response.json()
      toast.success(`Refund application submitted! ARN: ${data.arn}`)
      fetchApplications()
      setFormData({
        entity_id: user?.id || '',
        gstin: user?.gstin || '',
        refund_type: 'EXP',
        financial_year: getCurrentFY(),
        period: '',
        claim_amount: 0,
        refund_reason: '',
        bank_account: {
          account_number: '',
          ifsc: '',
          bank_name: '',
          account_holder: '',
        },
      })
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
      draft: 'secondary',
      submitted: 'default',
      processing: 'default',
      sanctioned: 'default',
      rejected: 'destructive',
      paid: 'default',
    }
    return <Badge variant={variants[status] || 'secondary'}>{status.toUpperCase()}</Badge>
  }

  const getRefundTypeLabel = (type: string) => {
    return refundTypes.find(t => t.value === type)?.label || type
  }

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        fetchApplications()
        setFormData(prev => ({ ...prev, entity_id: state.user.id || '', gstin: state.user.gstin || '' }))
      }
    })
    return unsubscribe
  }, [])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Refund Tracking (RFD-01)</h1>
          <p className="text-gray-600">Apply and track GST refund applications</p>
        </div>
        <Badge variant="outline" className="text-sm">
          FY {getCurrentFY()}
        </Badge>
      </div>

      <Tabs defaultValue="apply" onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="apply">
            <Plus className="h-4 w-4 mr-2" />
            Apply for Refund
          </TabsTrigger>
          <TabsTrigger value="track">
            <FileText className="h-4 w-4 mr-2" />
            Track Applications
          </TabsTrigger>
        </TabsList>

        {/* Apply Tab */}
        <TabsContent value="apply" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Plus className="h-5 w-5" />
                New Refund Application (RFD-01)
              </CardTitle>
              <CardDescription>
                File refund claim for exports, inverted duty, excess payment, or other reasons
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <form onSubmit={(e) => { e.preventDefault(); handleApply(); }} className="space-y-6 max-w-3xl">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="gstin">GSTIN *</Label>
                    <Input
                      id="gstin"
                      value={formData.gstin}
                      onChange={(e) => setFormData({...formData, gstin: e.target.value.toUpperCase()})}
                      placeholder="29AAAAA0000A1Z5"
                      maxLength={15}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="financial_year">Financial Year *</Label>
                    <Select value={formData.financial_year} onValueChange={(v) => setFormData({...formData, financial_year: v})}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="2022-23">2022-23</SelectItem>
                        <SelectItem value="2023-24">2023-24</SelectItem>
                        <SelectItem value="2024-25">2024-25</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="refund_type">Refund Type *</Label>
                    <Select value={formData.refund_type} onValueChange={(v) => setFormData({...formData, refund_type: v})}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {refundTypes.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="period">Period *</Label>
                    <Input
                      id="period"
                      value={formData.period}
                      onChange={(e) => setFormData({...formData, period: e.target.value})}
                      placeholder="e.g., Jan 2024, Q1 2024-25"
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="claim_amount">Claim Amount (₹) *</Label>
                    <Input
                      id="claim_amount"
                      type="number"
                      step="0.01"
                      min="0"
                      value={formData.claim_amount}
                      onChange={(e) => setFormData({...formData, claim_amount: parseFloat(e.target.value) || 0})}
                      placeholder="0.00"
                      required
                    />
                  </div>
                </div>

                <Separator />

                <div>
                  <Label htmlFor="refund_reason">Reason for Refund *</Label>
                  <textarea
                    id="refund_reason"
                    value={formData.refund_reason}
                    onChange={(e) => setFormData({...formData, refund_reason: e.target.value})}
                    placeholder="Describe the reason for refund claim (e.g., Export of services without payment of tax, Inverted duty structure on product X, etc.)"
                    rows={4}
                    className="w-full rounded-md border border-gray-300 p-2"
                    required
                  />
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Building2 className="h-5 w-5" />
                      Bank Account Details (for refund credit)
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div>
                      <Label htmlFor="bank_name">Bank Name *</Label>
                      <Input
                        id="bank_name"
                        value={formData.bank_account.bank_name}
                        onChange={(e) => setFormData({...formData, bank_account: {...formData.bank_account, bank_name: e.target.value}})}
                        placeholder="HDFC Bank"
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="account_number">Account Number *</Label>
                      <Input
                        id="account_number"
                        value={formData.bank_account.account_number}
                        onChange={(e) => setFormData({...formData, bank_account: {...formData.bank_account, account_number: e.target.value}})}
                        placeholder="1234567890"
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="ifsc">IFSC Code *</Label>
                      <Input
                        id="ifsc"
                        value={formData.bank_account.ifsc}
                        onChange={(e) => setFormData({...formData, bank_account: {...formData.bank_account, ifsc: e.target.value.toUpperCase()}})}
                        placeholder="HDFC0001234"
                        maxLength={11}
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="account_holder">Account Holder Name *</Label>
                      <Input
                        id="account_holder"
                        value={formData.bank_account.account_holder}
                        onChange={(e) => setFormData({...formData, bank_account: {...formData.bank_account, account_holder: e.target.value}})}
                        placeholder="As per bank records"
                        required
                      />
                    </div>
                  </CardContent>
                </Card>

                <Button 
                  type="submit" 
                  disabled={loading}
                  className="w-full md:w-auto bg-gradient-to-r from-green-600 to-blue-600 hover:from-green-700 hover:to-blue-700"
                  style={{ fontSize: '1.1rem', padding: '1rem 2rem' }}
                >
                  {loading ? (
                    <> <span className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></span> Submitting Application... </> 
                  ) : (
                    <> <FileText className="h-5 w-5 mr-2" /> Submit RFD-01 Application </> 
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Refund Types Reference */}
          <Card>
            <CardHeader>
              <CardTitle>Refund Types Reference</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Typical Timeline</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[
                    { code: 'EXP', category: 'Export', desc: 'Export of goods/services without payment of tax (LUT/Bond)', timeline: '60 days' },
                    { code: 'INV', category: 'Inverted Duty', desc: 'Input tax rate higher than output tax rate', timeline: '90 days' },
                    { code: 'EXC', category: 'Excess Payment', desc: 'Excess tax paid due to error/duplicate payment', timeline: '60 days' },
                    { code: 'OTH', category: 'Others', desc: 'Assessment, appeal, provisional assessment, etc.', timeline: 'Varies' },
                  ].map((r, i) => (
                    <TableRow key={i}>
                      <TableCell className="font-mono font-medium">{r.code}</TableCell>
                      <TableCell><Badge variant="outline">{r.category}</Badge></TableCell>
                      <TableCell className="text-sm">{r.desc}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{r.timeline}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Track Tab */}
        <TabsContent value="track" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Refund Applications
              </CardTitle>
              <Button variant="outline" size="sm" onClick={fetchApplications}>
                <RefreshCw className="h-4 w-4 mr-2" />
                Refresh
              </Button>
            </CardHeader>
            <CardContent>
              {applications.length === 0 ? (
                <div className="text-center py-12">
                  <FileText className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No refund applications yet</p>
                  <p className="text-sm text-gray-400 mt-1">Submit your first refund application from the Apply tab</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>ARN</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>FY</TableHead>
                      <TableHead>Period</TableHead>
                      <TableHead>Claim Amount</TableHead>
                      <TableHead>Sanctioned</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {applications.map((app) => (
                      <TableRow key={app.id}>
                        <TableCell className="font-mono text-sm max-w-[180px] truncate">{app.arn || 'Pending'}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{getRefundTypeLabel(app.refund_type)}</Badge>
                        </TableCell>
                        <TableCell>{app.financial_year}</TableCell>
                        <TableCell>{app.period}</TableCell>
                        <TableCell className="font-medium">{formatCurrency(app.claim_amount)}</TableCell>
                        <TableCell className="font-medium text-green-600">{formatCurrency(app.sanctioned_amount)}</TableCell>
                        <TableCell>{getStatusBadge(app.status)}</TableCell>
                        <TableCell>{formatDate(app.created_at.split('T')[0])}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Button variant="ghost" size="sm" onClick={() => downloadJSON(app, `refund-${app.arn || app.id}.json`)}>
                              <Download className="h-4 w-4" />
                            </Button>
                            {app.status === 'sanctioned' && app.payment_date && (
                              <Badge variant="default" className="text-xs">Paid: {formatDate(app.payment_date)}</Badge>
                            )}
                            {app.status === 'rejected' && app.rejection_reason && (
                              <Badge variant="destructive" className="text-xs" title={app.rejection_reason}>Rejected</Badge>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

