import { years } from '@/utils/period'
import { FileText, Save } from 'lucide-react'
import { useState, useEffect } from 'react'
import { 
  Calculator, Download, AlertTriangle, 
  CheckCircle, Settings} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import blink from '@/blink/client'
import { formatCurrency, formatDate } from '@/utils/gstCalculation'


const rules = [
  { value: 'rule_37', label: 'Rule 37 - Non-payment to supplier (>180 days)', description: 'ITC reversal for invoices unpaid to supplier beyond 180 days' },
  { value: 'rule_39', label: 'Rule 39 - ISD Distribution', description: 'ITC distribution by Input Service Distributor' },
  { value: 'rule_42', label: 'Rule 42 - Inputs and services', description: 'Common input and service credit' },
  { value: 'rule_43', label: 'Rule 43 - Capital goods', description: 'Common credit allocation over 60 months' },
]

const months = [
  { value: '01', label: 'January' }, { value: '02', label: 'February' },
  { value: '03', label: 'March' }, { value: '04', label: 'April' },
  { value: '05', label: 'May' }, { value: '06', label: 'June' },
  { value: '07', label: 'July' }, { value: '08', label: 'August' },
  { value: '09', label: 'September' }, { value: '10', label: 'October' },
  { value: '11', label: 'November' }, { value: '12', label: 'December' },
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

export default function ITCReversal() {
  const [activeTab, setActiveTab] = useState('calculate')
  const [loading, setLoading] = useState(false)
  const [records, setRecords] = useState<any[]>([])
  const [user, setUser] = useState<any>(null)
  const [calculatedReversal, setCalculatedReversal] = useState<any>(null)
  
  const [formData, setFormData] = useState({
    entity_id: '',
    rule: 'rule_37',
    financial_year: getCurrentFY(),
    period: '',
    supplier_gstin: '',
    invoice_number: '',
    invoice_date: '',
    days_overdue: 0,
    asset_type: 'capital_goods',
    asset_value: 0,
    gst_paid: 0, proportion: 100, interstate: false,
    useful_life_months: 60,
    months_used: 1,
    reversal_date: new Date().toISOString().split('T')[0],
    reason: '',
  })

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        setFormData(prev => ({ ...prev, entity_id: state.user.id || '' }))
      }
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    if (user?.id) fetchRecords()
  }, [user?.id])

  const fetchRecords = async () => {
    try {
      const response = await fetch(`/api/compliance/itc-reversal/records?entity_id=${user?.id}`)
      if (response.ok) {
        const data = await response.json()
        setRecords(data)
      }
    } catch (error) {
      console.error('Error fetching records:', error)
    }
  }



  const handleCalculate = async () => {
    if (!formData.entity_id || !formData.rule || !formData.financial_year) {
      toast.error('Please fill all required fields')
      return
    }

    if (formData.rule === 'rule_37') {
      if (!formData.supplier_gstin || !formData.invoice_number || !formData.invoice_date) {
        toast.error('Please fill all Rule 37 fields')
        return
      }
    }

    setLoading(true)
    try {
      const response = await fetch('/api/compliance/itc-reversal/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, invoice_date: formData.invoice_date || null }),
      })
      
      if (!response.ok) throw new Error(String((await response.json()).detail))
      
      const data = await response.json()
      setCalculatedReversal(data)
      toast.success('ITC reversal calculated!')
      fetchRecords()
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



  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">ITC Reversal Engine</h1>
          <p className="text-gray-600">Calculate ITC reversals per CGST Rules 37, 39, 42, 43</p>
        </div>
        <Badge variant="outline" className="text-sm">
          FY {getCurrentFY()}
        </Badge>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="calculate">
            <Calculator className="h-4 w-4 mr-2" />
            Calculate Reversal
          </TabsTrigger>
          <TabsTrigger value="records">
            <FileText className="h-4 w-4 mr-2" />
            Reversal Records
          </TabsTrigger>
        </TabsList>

        {/* Calculate Tab */}
        <TabsContent value="calculate" className="space-y-6">
          {/* Rule Selection */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5" />
                Select Reversal Rule
              </CardTitle>
              <CardDescription>Choose the CGST rule applicable for your reversal scenario</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {rules.map(rule => (
                  <Card 
                    key={rule.value} 
                    className={`cursor-pointer transition-all ${formData.rule === rule.value ? 'border-blue-500 ring-2 ring-blue-500' : ''}`}
                    onClick={() => setFormData(prev => ({ ...prev, rule: rule.value }))}
                  >
                    <CardHeader>
                      <CardTitle className="text-sm">{rule.label}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-xs text-muted-foreground">{rule.description}</p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Form Fields */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calculator className="h-5 w-5" />
                Calculation Parameters
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <Label htmlFor="entity_id">Entity *</Label>
                  <Select value={formData.entity_id} onValueChange={(v) => setFormData({...formData, entity_id: v})}>
                    <SelectTrigger><SelectValue placeholder="Select entity" /></SelectTrigger>
                    <SelectContent>
                      {/* Entities would be populated from API */}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="financial_year">Financial Year *</Label>
                  <Select value={formData.financial_year} onValueChange={(v) => setFormData({...formData, financial_year: v})}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {years.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="period">Period (MM) *</Label>
                  <Select value={formData.period} onValueChange={(v) => setFormData({...formData, period: v})}>
                    <SelectTrigger><SelectValue placeholder="Select month" /></SelectTrigger>
                    <SelectContent>
                      {months.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="reversal_date">Reversal Date *</Label>
                  <Input
                    id="reversal_date"
                    type="date"
                    value={formData.reversal_date}
                    onChange={(e) => setFormData({...formData, reversal_date: e.target.value})}
                    required
                  />
                </div>
              </div>

              {/* Rule 37 Fields */}
              {formData.rule === 'rule_37' && (
                <div className="border-l-4 border-amber-500 pl-4">
                  <h4 className="font-medium text-amber-800 mb-4 flex items-center gap-2">
                    <AlertTriangle className="h-5 w-5" />
                    Rule 37: Non-payment to Supplier ({'>'}180 days)
                  </h4>
                  <p className="text-sm text-muted-foreground mb-4">
                    ITC must be reversed if payment not made to supplier within 180 days from invoice date.
                    Reversed ITC can be reclaimed once payment is made.
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <Label htmlFor="supplier_gstin">Supplier GSTIN *</Label>
                      <Input
                        id="supplier_gstin"
                        value={formData.supplier_gstin}
                        onChange={(e) => setFormData({...formData, supplier_gstin: e.target.value.toUpperCase()})}
                        placeholder="29AAAAA0000A1Z5"
                        maxLength={15}
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="invoice_number">Invoice Number *</Label>
                      <Input
                        id="invoice_number"
                        value={formData.invoice_number}
                        onChange={(e) => setFormData({...formData, invoice_number: e.target.value})}
                        placeholder="INV-001"
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="invoice_date">Invoice Date *</Label>
                      <Input
                        id="invoice_date"
                        type="date"
                        value={formData.invoice_date}
                        onChange={(e) => setFormData({...formData, invoice_date: e.target.value})}
                        required
                      />
                    </div>
                    <div className="md:col-span-2">
                      <Label htmlFor="reason">Reason for Non-payment</Label>
                      <Input
                        id="reason"
                        value={formData.reason}
                        onChange={(e) => setFormData({...formData, reason: e.target.value})}
                        placeholder="Dispute, cash flow issues, etc."
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <label>Credit basis (INR)
                  <Input id="gst_paid" type="number" min="0.01" step="0.01" value={formData.gst_paid}
                    onChange={e => setFormData({...formData, gst_paid: Number(e.target.value)})} />
                </label>
                <label>{formData.rule === 'rule_37' ? 'Unpaid share' : 'Share to reverse'} (%)
                  <Input id="proportion" type="number" min="0" max="100" step="0.01" value={formData.proportion}
                    onChange={e => setFormData({...formData, proportion: Number(e.target.value)})} />
                </label>
                {formData.rule === 'rule_43' && <label>Months included (1 to 60)
                  <Input id="months_used" type="number" min="1" max="60" value={formData.months_used}
                    onChange={e => setFormData({...formData, months_used: Number(e.target.value)})} />
                </label>}
                <label><input type="checkbox" checked={formData.interstate}
                  onChange={e => setFormData({...formData, interstate: e.target.checked})} /> IGST credit</label>
                {formData.rule !== 'rule_37' && <label>Reason
                  <Input value={formData.reason} onChange={e => setFormData({...formData, reason: e.target.value})} />
                </label>}
              </div>
              <p className="text-sm text-muted-foreground">Estimate only. Enter eligible credit and the share from your records. Excludes interest, cess and annual adjustments.</p>
              <Button 
                onClick={handleCalculate} 
                disabled={loading}
                className="w-full md:w-auto bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700"
                style={{ fontSize: '1.1rem', padding: '1rem 2rem' }}
              >
                {loading ? (
                  <> <span className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></span> Calculating... </> 
                ) : (
                  <> <Calculator className="h-5 w-5 mr-2" /> Calculate Reversal </> 
                )}
              </Button>
            </CardContent>
          </Card>

          {/* Calculated Result */}
          {calculatedReversal && (
            <Card className="bg-green-50 border-green-200">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-green-800">
                  <CheckCircle className="h-5 w-5" />
                  Reversal Calculated
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Card>
                    <CardHeader><CardTitle>CGST Reversed</CardTitle></CardHeader>
                    <CardContent><p className="text-2xl font-bold text-orange-600">{formatCurrency(calculatedReversal.itc_reversed_cgst || 0)}</p></CardContent>
                  </Card>
                  <Card>
                    <CardHeader><CardTitle>SGST Reversed</CardTitle></CardHeader>
                    <CardContent><p className="text-2xl font-bold text-blue-600">{formatCurrency(calculatedReversal.itc_reversed_sgst || 0)}</p></CardContent>
                  </Card>
                  <Card>
                    <CardHeader><CardTitle>IGST Reversed</CardTitle></CardHeader>
                    <CardContent><p className="text-2xl font-bold text-purple-600">{formatCurrency(calculatedReversal.itc_reversed_igst || 0)}</p></CardContent>
                  </Card>
                </div>
                <Card className="bg-white border-2 border-green-500">
                  <CardContent className="p-6 text-center">
                    <p className="text-sm text-muted-foreground">Total ITC Reversed</p>
                    <p className="text-4xl font-bold text-green-700">{formatCurrency(calculatedReversal.total_itc_reversed || 0)}</p>
                  </CardContent>
                </Card>
                <div className="flex flex-wrap gap-4">
                  <Button variant="outline" onClick={() => downloadJSON(calculatedReversal, `itc-reversal-${formData.rule}-${formData.period}.json`)}>
                    <Download className="h-4 w-4 mr-2" />
                    Download JSON
                  </Button>
                  <Button variant="outline">
                    <Save className="h-4 w-4 mr-2" />
                    Save Record
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Records Tab */}
        <TabsContent value="records" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Reversal Records
              </CardTitle>
            </CardHeader>
            <CardContent>
              {records.length === 0 ? (
                <div className="text-center py-12">
                  <Calculator className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No reversal records yet</p>
                  <p className="text-sm text-gray-400 mt-1">Calculate your first reversal from the Calculate tab</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Rule</TableHead>
                      <TableHead>FY</TableHead>
                      <TableHead>Period</TableHead>
                      <TableHead>Asset/Supplier</TableHead>
                      <TableHead className="text-right">Reversed</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {records.map((record) => (
                      <TableRow key={record.id}>
                        <TableCell>
                          <Badge variant={record.rule === 'rule_37' ? 'default' : record.rule === 'rule_42' ? 'secondary' : 'outline'}>
                            {record.rule.replace('_', ' ').toUpperCase()}
                          </Badge>
                        </TableCell>
                        <TableCell>{record.financial_year}</TableCell>
                        <TableCell>{record.period}</TableCell>
                        <TableCell>
                          {record.rule === 'rule_37' ? record.supplier_gstin : record.asset_type}
                        </TableCell>
                        <TableCell className="text-right font-medium text-red-600">
                          {formatCurrency(record.total_itc_reversed)}
                        </TableCell>
                        <TableCell>{formatDate(record.reversal_date)}</TableCell>
                        <TableCell>
                          <Badge variant={record.reviewed ? 'default' : 'secondary'}>
                            {record.reviewed ? 'Reviewed' : 'Pending'}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Button variant="ghost" size="sm" onClick={() => downloadJSON(record, `itc-reversal-${record.id}.json`)}>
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
