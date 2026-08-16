import { useState, useEffect } from 'react'
import { FileText, Download, PlusCircle, Trash2, Calculator, DollarSign, Percent, Calendar } from 'lucide-react'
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

interface TDSPayment {
  id?: string
  section: string
  deductee_pan: string
  deductee_name: string
  amount_paid: number
  tax_deducted: number
  date_of_payment: string
  date_of_deduction: string
  certificate_number?: string
}

interface TDSReturn {
  id: string
  tan: string
  financial_year: string
  quarter: number
  form_type: string
  return_data: TDSPayment[]
  status: string
  filed_at: string | null
  acknowledgment_no: string | null
  created_at: string
  updated_at: string
}

const tdsSections = [
  { value: '192', label: '192 - Salary' },
  { value: '194A', label: '194A - Interest (other than securities)' },
  { value: '194C', label: '194C - Contractor/Sub-contractor' },
  { value: '194H', label: '194H - Commission/Brokerage' },
  { value: '194I', label: '194I - Rent' },
  { value: '194J', label: '194J - Professional/Technical fees' },
  { value: '194K', label: '194K - Mutual Fund units' },
  { value: '194LA', label: '194LA - Immovable property compensation' },
  { value: '194Q', label: '194Q - Purchase of goods' },
  { value: '194R', label: '194R - Benefits/Perquisites' },
  { value: '194S', label: '194S - Virtual digital assets' },
]

const tdsRates: Record<string, number> = {
  '192': 0, // As per slab
  '194A': 10,
  '194C': 1, // Individual/HUF 1%, Others 2%
  '194H': 5,
  '194I': 10, // Plant/Machinery 2%, Land/Building 10%
  '194J': 10,
  '194K': 10,
  '194LA': 10,
  '194Q': 0.1,
  '194R': 10,
  '194S': 1,
}

const formTypes = [
  { value: '24Q', label: '24Q - Salary TDS' },
  { value: '26Q', label: '26Q - Non-salary TDS' },
  { value: '27Q', label: '27Q - NRI TDS' },
]

const quarters = [
  { value: 1, label: 'Q1 (Apr-Jun)', due: 'Jul 31' },
  { value: 2, label: 'Q2 (Jul-Sep)', due: 'Oct 31' },
  { value: 3, label: 'Q3 (Oct-Dec)', due: 'Jan 31' },
  { value: 4, label: 'Q4 (Jan-Mar)', due: 'May 31' },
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

const getCurrentQuarter = () => {
  const month = new Date().getMonth() + 1
  if (month <= 3) return 4
  if (month <= 6) return 1
  if (month <= 9) return 2
  return 3
}

export default function TDSReturns() {
  const [activeTab, setActiveTab] = useState<'create' | 'history'>('create')
  const [loading, setLoading] = useState(false)
  const [returns, setReturns] = useState<TDSReturn[]>([])
  const [user, setUser] = useState<any>(null)
  
  const [formData, setFormData] = useState({
    tan: '',
    financial_year: getCurrentFY(),
    quarter: getCurrentQuarter(),
    form_type: '26Q',
  })
  
  const [payments, setPayments] = useState<TDSPayment[]>([
    { section: '194J', deductee_pan: '', deductee_name: '', amount_paid: 0, tax_deducted: 0, date_of_payment: '', date_of_deduction: '' }
  ])
  
  const [editingPayment, setEditingPayment] = useState<TDSPayment | null>(null)

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        fetchReturns()
        setFormData(prev => ({ ...prev, tan: state.user.tan || '' }))
      }
    })
    return unsubscribe
  }, [])

  const fetchReturns = async () => {
    try {
      const response = await fetch('/api/compliance/tds/returns')
      if (response.ok) {
        const data = await response.json()
        setReturns(data)
      }
    } catch (error) {
      console.error('Error fetching returns:', error)
    }
  }

  const addPayment = () => {
    setPayments([...payments, { 
      section: '194J', 
      deductee_pan: '', 
      deductee_name: '', 
      amount_paid: 0, 
      tax_deducted: 0, 
      date_of_payment: new Date().toISOString().split('T')[0],
      date_of_deduction: new Date().toISOString().split('T')[0]
    }])
  }

  const removePayment = (index: number) => {
    if (payments.length <= 1) return
    setPayments(payments.filter((_, i) => i !== index))
  }

  const updatePayment = (index: number, field: keyof TDSPayment, value: any) => {
    const newPayments = [...payments]
    const payment = { ...newPayments[index] }
    
    if (field === 'amount_paid' || field === 'tax_deducted') {
      payment[field] = parseFloat(value) || 0
    } else if (field === 'section') {
      payment[field] = value
      // Auto-calculate tax if amount is entered
      const rate = tdsRates[value] || 0
      if (rate > 0 && payment.amount_paid) {
        payment.tax_deducted = Math.round(payment.amount_paid * rate / 100)
      }
    } else {
      payment[field] = value
    }
    
    newPayments[index] = payment
    setPayments(newPayments)
  }

  const calculateTax = (section: string, amount: number) => {
    const rate = tdsRates[section] || 0
    return Math.round(amount * rate / 100)
  }

  const handleSubmit = async () => {
    if (!formData.tan) {
      toast.error('Please enter TAN')
      return
    }
    if (payments.length === 0) {
      toast.error('Add at least one payment')
      return
    }

    // Validate payments
    for (let i = 0; i < payments.length; i++) {
      const p = payments[i]
      if (!p.deductee_pan || !p.deductee_name || !p.amount_paid) {
        toast.error(`Payment ${i + 1}: Please fill all required fields`)
        return
      }
      // Auto-calculate tax if not set
      if (!p.tax_deducted && p.amount_paid) {
        payments[i] = { ...p, tax_deducted: calculateTax(p.section, p.amount_paid) }
      }
    }

    setLoading(true)
    try {
      const response = await fetch('/api/compliance/tds/return', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          payments,
        }),
      })
      
      if (!response.ok) throw new Error('Failed to generate TDS return')
      
      const data = await response.json()
      toast.success('TDS return generated successfully!')
      fetchReturns()
      setPayments([{ section: '194J', deductee_pan: '', deductee_name: '', amount_paid: 0, tax_deducted: 0, date_of_payment: '', date_of_deduction: '' }])
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  const downloadJSON = (data: any, filename: string) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
      draft: 'secondary',
      filed: 'default',
      error: 'destructive',
      pending: 'outline',
    }
    return <Badge variant={variants[status] || 'secondary'}>{status.toUpperCase()}</Badge>
  }

  const totalTax = payments.reduce((sum, p) => sum + (p.tax_deducted || 0), 0)
  const totalAmount = payments.reduce((sum, p) => sum + (p.amount_paid || 0), 0)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">TDS Returns</h1>
          <p className="text-gray-600">Generate TDS returns (Form 24Q, 26Q, 27Q)</p>
        </div>
        <Badge variant="outline" className="text-sm">
          FY {getCurrentFY()}
        </Badge>
      </div>

      <Tabs defaultValue="create" onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="create">Create Return</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>

        {/* Create Return Tab */}
        <TabsContent value="create" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                TDS Return Details
              </CardTitle>
              <CardDescription>
                Enter TAN, select form type and quarter, then add payment details
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-4 border rounded-lg bg-gray-50">
                <div>
                  <Label htmlFor="tan">TAN *</Label>
                  <Input
                    id="tan"
                    value={formData.tan}
                    onChange={(e) => setFormData({...formData, tan: e.target.value.toUpperCase()})}
                    placeholder="BLRD12345A"
                    maxLength={10}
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
                  <Label htmlFor="quarter">Quarter *</Label>
                  <Select value={formData.quarter} onValueChange={(v) => setFormData({...formData, quarter: parseInt(v)})}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {quarters.map(q => (
                        <SelectItem key={q.value} value={q.value}>
                          {q.label} (Due: {q.due})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="form_type">Form Type *</Label>
                  <Select value={formData.form_type} onValueChange={(v) => setFormData({...formData, form_type: v})}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {formTypes.map(f => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Payments Table */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <DollarSign className="h-5 w-5" />
                Payment Details
              </CardTitle>
              <Button variant="outline" size="sm" onClick={addPayment}>
                <PlusCircle className="h-4 w-4 mr-2" />
                Add Payment
              </Button>
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <p className="text-center text-gray-500 py-8">No payments added. Click "Add Payment" to start.</p>
              ) : (
                <div className="space-y-4">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-8">#</TableHead>
                          <TableHead>Section</TableHead>
                          <TableHead>Deductee PAN</TableHead>
                          <TableHead>Deductee Name</TableHead>
                          <TableHead className="text-right">Amount Paid</TableHead>
                          <TableHead className="text-right">Rate</TableHead>
                          <TableHead className="text-right">Tax Deducted</TableHead>
                          <TableHead>Payment Date</TableHead>
                          <TableHead>Deduction Date</TableHead>
                          <TableHead>Certificate No.</TableHead>
                          <TableHead className="w-12"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {payments.map((payment, index) => (
                          <TableRow key={index}>
                            <TableCell className="font-medium">{index + 1}</TableCell>
                            <TableCell>
                              <Select
                                value={payment.section}
                                onValueChange={(v) => updatePayment(index, 'section', v)}
                              >
                                <SelectTrigger className="w-[180px]">
                                  <SelectValue placeholder="Select section" />
                                </SelectTrigger>
                                <SelectContent>
                                  {tdsSections.map(s => (
                                    <SelectItem key={s.value} value={s.value}>
                                      {s.label} ({tdsRates[s.value] || 'Slab'}%)
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell>
                              <Input
                                value={payment.deductee_pan}
                                onChange={(e) => updatePayment(index, 'deductee_pan', e.target.value.toUpperCase())}
                                placeholder="ABCDE1234F"
                                maxLength={10}
                                className="w-[140px]"
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                value={payment.deductee_name}
                                onChange={(e) => updatePayment(index, 'deductee_name', e.target.value)}
                                placeholder="Deductee Name"
                                className="w-[180px]"
                              />
                            </TableCell>
                            <TableCell className="text-right">
                              <Input
                                type="number"
                                step="0.01"
                                value={payment.amount_paid}
                                onChange={(e) => updatePayment(index, 'amount_paid', e.target.value)}
                                placeholder="0.00"
                                className="w-[140px] text-right"
                              />
                            </TableCell>
                            <TableCell className="text-right">
                              <span className="text-sm text-muted-foreground">
                                {tdsRates[payment.section] || 'Slab'}%
                              </span>
                            </TableCell>
                            <TableCell className="text-right">
                              <Input
                                type="number"
                                step="0.01"
                                value={payment.tax_deducted}
                                onChange={(e) => updatePayment(index, 'tax_deducted', e.target.value)}
                                placeholder="Auto-calc"
                                className="w-[140px] text-right font-medium text-blue-600"
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="date"
                                value={payment.date_of_payment}
                                onChange={(e) => updatePayment(index, 'date_of_payment', e.target.value)}
                                className="w-[140px]"
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="date"
                                value={payment.date_of_deduction}
                                onChange={(e) => updatePayment(index, 'date_of_deduction', e.target.value)}
                                className="w-[140px]"
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                value={payment.certificate_number || ''}
                                onChange={(e) => updatePayment(index, 'certificate_number', e.target.value)}
                                placeholder="Cert No."
                                className="w-[120px]"
                              />
                            </TableCell>
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => removePayment(index)}
                                className="text-red-600 hover:text-red-800"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Totals */}
                  <div className="mt-4 p-4 bg-gray-50 rounded-lg flex flex-wrap gap-8 justify-end">
                    <div className="text-right">
                      <p className="text-sm text-muted-foreground">Total Amount</p>
                      <p className="text-xl font-bold">{formatCurrency(totalAmount)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-muted-foreground">Total Tax Deducted</p>
                      <p className="text-xl font-bold text-blue-600">{formatCurrency(totalTax)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-muted-foreground">Payments</p>
                      <p className="text-xl font-bold">{payments.length}</p>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Summary & Actions */}
          <Card>
            <CardHeader>
              <CardTitle>Return Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Form Type</p>
                    <p className="text-xl font-bold">{formData.form_type}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Quarter</p>
                    <p className="text-xl font-bold">
                      {quarters.find(q => q.value === formData.quarter)?.label}
                    </p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Due Date</p>
                    <p className="text-xl font-bold">
                      {quarters.find(q => q.value === formData.quarter)?.due}
                    </p>
                  </CardContent>
                </Card>
              </div>

              <Separator />

              <div className="flex flex-wrap gap-4">
                <Button 
                  onClick={handleSubmit} 
                  disabled={loading || !formData.tan || payments.length === 0}
                  className="bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700"
                  style={{ fontSize: '1.1rem', padding: '1rem 2rem' }}
                >
                  {loading ? (
                    <> <span className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></span> Generating Return... </> 
                  ) : (
                    <> <FileText className="h-5 w-5 mr-2" /> Generate TDS Return </> 
                  )}
                </Button>
                <Button variant="outline" onClick={() => {
                  const data = { ...formData, payments }
                  downloadJSON(data, `tds-${formData.form_type}-${formData.tan}-Q${formData.quarter}.json`)
                }} disabled={payments.length === 0}>
                  <Download className="h-4 w-4 mr-2" />
                  Download JSON
                </Button>
                <Button variant="outline">
                  <FileText className="h-4 w-4 mr-2" />
                  Generate FVU File
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* TDS Rates Reference */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Percent className="h-5 w-5" />
                TDS Rates Reference (FY 2024-25)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Section</TableHead>
                      <TableHead>Nature of Payment</TableHead>
                      <TableHead>Threshold</TableHead>
                      <TableHead>Rate (Resident)</TableHead>
                      <TableHead>Rate (Non-Resident)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[
                      { section: '192', nature: 'Salary', threshold: 'As per slab', resident: 'Slab rates', nonResident: 'Slab rates' },
                      { section: '194A', nature: 'Interest (other than securities)', threshold: '₹40,000 (₹50K senior)', resident: '10%', nonResident: '20%' },
                      { section: '194C', nature: 'Contractor/Sub-contractor', threshold: '₹30,000 (single) ₹1L (aggregate)', resident: '1% (Ind/HUF) / 2% (Others)', nonResident: '20%' },
                      { section: '194H', nature: 'Commission/Brokerage', threshold: '₹15,000', resident: '5%', nonResident: '20%' },
                      { section: '194I', nature: 'Rent - Plant/Machinery', threshold: '₹2,40,000', resident: '2%', nonResident: '20%' },
                      { section: '194I', nature: 'Rent - Land/Building/Furniture', threshold: '₹2,40,000', resident: '10%', nonResident: '20%' },
                      { section: '194J', nature: 'Professional/Technical fees', threshold: '₹30,000', resident: '10%', nonResident: '20%' },
                      { section: '194K', nature: 'Income from MF units', threshold: '₹1,00,000', resident: '10%', nonResident: '20%' },
                      { section: '194LA', nature: 'Compensation on immovable property', threshold: '₹2,50,000', resident: '10%', nonResident: '20%' },
                      { section: '194Q', nature: 'Purchase of goods', threshold: '₹50L', resident: '0.1%', nonResident: 'N/A' },
                      { section: '194R', nature: 'Benefits/Perquisites', threshold: '₹20,000', resident: '10%', nonResident: '20%' },
                      { section: '194S', nature: 'Virtual Digital Assets', threshold: '₹10,000', resident: '1%', nonResident: '20%' },
                    ].map((r, i) => (
                      <TableRow key={i}>
                        <TableCell className="font-mono font-medium">{r.section}</TableCell>
                        <TableCell>{r.nature}</TableCell>
                        <TableCell className="text-sm">{r.threshold}</TableCell>
                        <TableCell className="font-medium text-green-600">{r.resident}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{r.nonResident}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* History Tab */}
        <TabsContent value="history" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calculator className="h-5 w-5" />
                TDS Return History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {returns.length === 0 ? (
                <div className="text-center py-12">
                  <FileText className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No TDS returns generated yet</p>
                  <p className="text-sm text-gray-400 mt-1">Create your first return from the Create tab</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Form Type</TableHead>
                      <TableHead>TAN</TableHead>
                      <TableHead>Financial Year</TableHead>
                      <TableHead>Quarter</TableHead>
                      <TableHead>Payments</TableHead>
                      <TableHead>Total Tax</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {returns.map((ret) => (
                      <TableRow key={ret.id}>
                        <TableCell>
                          <Badge variant={ret.form_type === '24Q' ? 'default' : ret.form_type === '26Q' ? 'secondary' : 'outline'}>
                            {ret.form_type}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-sm">{ret.tan}</TableCell>
                        <TableCell>{ret.financial_year}</TableCell>
                        <TableCell>
                          <Badge variant="secondary">Q{ret.quarter}</Badge>
                        </TableCell>
                        <TableCell>{ret.return_data?.length || 0}</TableCell>
                        <TableCell className="font-medium text-blue-600">
                          {formatCurrency(ret.return_data?.reduce((s: number, p: any) => s + (p.tax_deducted || 0), 0) || 0)}
                        </TableCell>
                        <TableCell>{getStatusBadge(ret.status)}</TableCell>
                        <TableCell>{formatDate(ret.created_at.split('T')[0])}</TableCell>
                        <TableCell>
                          <Button variant="ghost" size="sm" onClick={() => downloadJSON(ret, `tds-${ret.form_type}-${ret.tan}-Q${ret.quarter}.json`)}>
                            <Download className="h-4 w-4" />
                          </Button>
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