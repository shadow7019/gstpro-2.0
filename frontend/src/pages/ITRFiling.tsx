import { useState, useEffect } from 'react'
import { FileText, Calculator, Download, Save, AlertTriangle, CheckCircle, Info } from 'lucide-react'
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
import { formatCurrency } from '@/utils/gstCalculation'

interface ITRFormType {
  value: string
  label: string
  description: string
}

interface TaxRegime {
  value: 'old' | 'new'
  label: string
}

interface ITROldRegimeCalculation {
  gross_total_income: number
  sec_80c: number
  sec_80ccc: number
  sec_80ccd: number
  sec_80d: number
  sec_80dd: number
  sec_80e: number
  sec_80g: number
  sec_80tta: number
  sec_80ttb: number
  total_deductions: number
  net_taxable_income: number
  tax_payable: number
  rebate_87a: number
  tax_after_rebate: number
  surcharge: number
  cess: number
  total_tax_liability: number
  advance_tax_paid: number
  tds_tcs: number
  self_assessment_tax: number
  refund_or_payable: number
}

interface ITRNewRegimeCalculation {
  gross_total_income: number
  standard_deduction: number
  sec_80ccd_2: number
  sec_80cch: number
  total_deductions: number
  net_taxable_income: number
  tax_payable: number
  rebate_87a: number
  tax_after_rebate: number
  surcharge: number
  cess: number
  total_tax_liability: number
  advance_tax_paid: number
  tds_tcs: number
  self_assessment_tax: number
  refund_or_payable: number
}

interface ITRCalculationResponse {
  regime: 'old' | 'new'
  form_type: string
  old_regime: ITROldRegimeCalculation
  new_regime: ITRNewRegimeCalculation
  recommended_regime: 'old' | 'new'
  tax_savings: number
  json_data: any
}

interface ITRFiling {
  id: string
  form_type: string
  financial_year: string
  assessment_year: string
  regime: string
  pan: string
  name: string
  status: string
  created_at: string
}

const itrForms: ITRFormType[] = [
  { value: 'ITR-1', label: 'ITR-1 (Sahaj)', description: 'Salary/Pension income up to ₹50L' },
  { value: 'ITR-2', label: 'ITR-2', description: 'Capital gains, multiple houses, foreign income' },
  { value: 'ITR-3', label: 'ITR-3', description: 'Business/Profession income' },
  { value: 'ITR-4', label: 'ITR-4 (Sugam)', description: 'Presumptive taxation for freelancers/small business' },
]

const taxRegimes: TaxRegime[] = [
  { value: 'new', label: 'New Tax Regime (Default)' },
  { value: 'old', label: 'Old Tax Regime' },
]

const currentFY = '2024-25'
const currentAY = '2025-26'

export default function ITRFiling() {
  const [activeTab, setActiveTab] = useState<'calculate' | 'filings'>('calculate')
  const [loading, setLoading] = useState(false)
  const [calculation, setCalculation] = useState<ITRCalculationResponse | null>(null)
  const [filings, setFilings] = useState<ITRFiling[]>([])
  const [user, setUser] = useState<any>(null)
  
  const [formData, setFormData] = useState({
    form_type: 'ITR-4',
    financial_year: currentFY,
    assessment_year: currentAY,
    regime: 'new' as 'old' | 'new',
    pan: '',
    aadhaar: '',
    name: '',
    dob: '',
    mobile: '',
    email: '',
    address: '',
    city: '',
    state: 'Karnataka',
    pincode: '',
  })

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        fetchFilings()
        // Pre-fill user data
        setFormData(prev => ({
          ...prev,
          pan: state.user.pan || '',
          aadhaar: state.user.aadhaar || '',
          name: state.user.name || '',
          email: state.user.email || '',
        }))
      }
    })
    return unsubscribe
  }, [])

  const fetchFilings = async () => {
    try {
      const data = await blink.db.itrFilings?.list?.({ orderBy: { createdAt: 'desc' } }) || []
      setFilings(data as ITRFiling[])
    } catch (error) {
      console.error('Error fetching filings:', error)
    }
  }

  const handleCalculate = async () => {
    if (!formData.pan || !formData.name || !formData.dob) {
      toast.error('Please fill in PAN, Name, and Date of Birth')
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/compliance/itr/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })
      
      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.detail || 'Calculation failed')
      }
      
      const data = await response.json()
      setCalculation(data)
      toast.success('ITR calculated successfully!')
    } catch (error: any) {
      toast.error(error.message || 'Failed to calculate ITR')
    } finally {
      setLoading(false)
    }
  }

  const renderTaxSlabs = (regime: 'old' | 'new') => {
    if (regime === 'old') {
      return [
        { slab: 'Up to ₹2.5L', rate: 'Nil' },
        { slab: '₹2.5L - ₹5L', rate: '5%' },
        { slab: '₹5L - ₹10L', rate: '20%' },
        { slab: 'Above ₹10L', rate: '30%' },
      ]
    } else {
      return [
        { slab: 'Up to ₹3L', rate: 'Nil' },
        { slab: '₹3L - ₹7L', rate: '5%' },
        { slab: '₹7L - ₹10L', rate: '10%' },
        { slab: '₹10L - ₹12L', rate: '15%' },
        { slab: '₹12L - ₹15L', rate: '20%' },
        { slab: 'Above ₹15L', rate: '30%' },
      ]
    }
  }

  const renderDeductionRow = (label: string, key: keyof ITROldRegimeCalculation, value: number, max?: number) => (
    <tr>
      <td className="py-2">{label}</td>
      <td className="py-2 text-right font-medium">{formatCurrency(value)}</td>
      {max && <td className="py-2 text-sm text-muted-foreground">Max: {formatCurrency(max)}</td>}
    </tr>
  )

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">ITR Filing</h1>
          <p className="text-gray-600">Calculate and file your Income Tax Return</p>
        </div>
        <Badge className="bg-blue-100 text-blue-800 text-sm" variant="default">
          A.Y. {currentAY}
        </Badge>
      </div>

      {/* Form & Calculation */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calculator className="h-5 w-5" />
            ITR Tax Calculator
          </CardTitle>
          <CardDescription>
            Select form type, enter details, and calculate tax for both regimes
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => { e.preventDefault(); handleCalculate(); }} className="space-y-6">
            {/* Form Selection */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="form_type">ITR Form *</Label>
                <Select value={formData.form_type} onValueChange={(v) => setFormData({...formData, form_type: v})}>
                  <SelectTrigger><SelectValue placeholder="Select ITR form" /></SelectTrigger>
                  <SelectContent>
                    {itrForms.map(f => (
                      <SelectItem key={f.value} value={f.value}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-1">
                  {itrForms.find(f => f.value === formData.form_type)?.description}
                </p>
              </div>
              
              <div>
                <Label htmlFor="financial_year">Financial Year *</Label>
                <Select value={formData.financial_year} onValueChange={(v) => setFormData({...formData, financial_year: v})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="2023-24">2023-24</SelectItem>
                    <SelectItem value="2024-25">2024-25</SelectItem>
                    <SelectItem value="2025-26">2025-26</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              
              <div>
                <Label htmlFor="regime">Preferred Regime</Label>
                <Select value={formData.regime} onValueChange={(v) => setFormData({...formData, regime: v as 'old' | 'new'})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {taxRegimes.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <Separator />

            {/* Personal Details */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <Label htmlFor="pan">PAN *</Label>
                <Input id="pan" value={formData.pan} onChange={(e) => setFormData({...formData, pan: e.target.value.toUpperCase()})} placeholder="ABCDE1234F" maxLength={10} required />
              </div>
              <div>
                <Label htmlFor="aadhaar">Aadhaar</Label>
                <Input id="aadhaar" value={formData.aadhaar} onChange={(e) => setFormData({...formData, aadhaar: e.target.value})} placeholder="1234 5678 9012" maxLength={14} />
              </div>
              <div>
                <Label htmlFor="name">Full Name *</Label>
                <Input id="name" value={formData.name} onChange={(e) => setFormData({...formData, name: e.target.value})} placeholder="John Doe" required />
              </div>
              <div>
                <Label htmlFor="dob">Date of Birth *</Label>
                <Input id="dob" type="date" value={formData.dob} onChange={(e) => setFormData({...formData, dob: e.target.value})} required />
              </div>
              <div>
                <Label htmlFor="mobile">Mobile *</Label>
                <Input id="mobile" value={formData.mobile} onChange={(e) => setFormData({...formData, mobile: e.target.value})} placeholder="9876543210" maxLength={10} required />
              </div>
              <div>
                <Label htmlFor="email">Email *</Label>
                <Input id="email" type="email" value={formData.email} onChange={(e) => setFormData({...formData, email: e.target.value})} placeholder="john@example.com" required />
              </div>
              <div className="md:col-span-2">
                <Label htmlFor="address">Address</Label>
                <Input id="address" value={formData.address} onChange={(e) => setFormData({...formData, address: e.target.value})} placeholder="123 Main Street" />
              </div>
              <div>
                <Label htmlFor="city">City</Label>
                <Input id="city" value={formData.city} onChange={(e) => setFormData({...formData, city: e.target.value})} placeholder="Bangalore" />
              </div>
              <div>
                <Label htmlFor="state">State</Label>
                <Select value={formData.state} onValueChange={(v) => setFormData({...formData, state: v})}>
                  <SelectTrigger><SelectValue placeholder="Select state" /></SelectTrigger>
                  <SelectContent>
                    {['Karnataka', 'Maharashtra', 'Delhi', 'Tamil Nadu', 'Gujarat', 'Telangana', 'Uttar Pradesh', 'West Bengal', 'Rajasthan', 'Kerala', 'Other'].map(s => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="pincode">PIN Code</Label>
                <Input id="pincode" value={formData.pincode} onChange={(e) => setFormData({...formData, pincode: e.target.value})} placeholder="560001" maxLength={6} />
              </div>
            </div>

            <Button type="submit" disabled={loading} className="w-full md:w-auto bg-gradient-to-r from-green-600 to-blue-600 hover:from-green-700 hover:to-blue-700" style={{ fontSize: '1.1rem', padding: '1rem 2rem' }}>
              {loading ? (
                <> <span className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></span> Calculating... </> 
              ) : (
                <> <Calculator className="h-5 w-5 mr-2" /> Calculate Tax & Generate ITR </> 
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Calculation Results */}
      {calculation && (
        <div className="space-y-6">
          {/* Regime Comparison */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Badge variant={calculation.recommended_regime === 'new' ? 'default' : 'secondary'} className="mr-2">
                  Recommended: {calculation.recommended_regime.toUpperCase()} Regime
                </Badge>
                Tax Comparison
              </CardTitle>
              <CardDescription>
                {calculation.recommended_regime === 'new' 
                  ? `New regime saves you ${formatCurrency(calculation.tax_savings)}` 
                  : `Old regime saves you ${formatCurrency(calculation.tax_savings)}`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Old Regime */}
                <div className="p-4 border rounded-lg bg-gray-50">
                  <h4 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Badge variant="secondary">Old Regime</Badge>
                    Total Tax: {formatCurrency(calculation.old_regime.total_tax_liability)}
                  </h4>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between"><span>Gross Income</span><span className="font-medium">{formatCurrency(calculation.old_regime.gross_total_income)}</span></div>
                    <div className="flex justify-between"><span>Total Deductions</span><span className="font-medium">-{formatCurrency(calculation.old_regime.total_deductions)}</span></div>
                    <div className="flex justify-between"><span>Net Taxable Income</span><span className="font-medium">{formatCurrency(calculation.old_regime.net_taxable_income)}</span></div>
                    <Separator />
                    <div className="flex justify-between"><span>Tax Payable</span><span>{formatCurrency(calculation.old_regime.tax_payable)}</span></div>
                    <div className="flex justify-between text-green-600"><span>Rebate 87A</span><span>-{formatCurrency(calculation.old_regime.rebate_87a)}</span></div>
                    <div className="flex justify-between"><span>Tax After Rebate</span><span className="font-medium">{formatCurrency(calculation.old_regime.tax_after_rebate)}</span></div>
                    <div className="flex justify-between"><span>Surcharge</span><span>{formatCurrency(calculation.old_regime.surcharge)}</span></div>
                    <div className="flex justify-between"><span>Cess (4%)</span><span>{formatCurrency(calculation.old_regime.cess)}</span></div>
                    <Separator />
                    <div className="flex justify-between text-lg font-bold"><span>Total Tax Liability</span><span>{formatCurrency(calculation.old_regime.total_tax_liability)}</span></div>
                  </div>
                </div>

                {/* New Regime */}
                <div className="p-4 border rounded-lg bg-blue-50">
                  <h4 className="font-semibold text-gray-900 mb-4 flex items-center gap-2">
                    <Badge variant="default">New Regime</Badge>
                    Total Tax: {formatCurrency(calculation.new_regime.total_tax_liability)}
                  </h4>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between"><span>Gross Income</span><span className="font-medium">{formatCurrency(calculation.new_regime.gross_total_income)}</span></div>
                    <div className="flex justify-between"><span>Standard Deduction</span><span className="font-medium">-{formatCurrency(calculation.new_regime.standard_deduction)}</span></div>
                    <div className="flex justify-between"><span>Other Deductions</span><span className="font-medium">-{formatCurrency(calculation.new_regime.sec_80ccd_2 + calculation.new_regime.sec_80cch)}</span></div>
                    <div className="flex justify-between"><span>Net Taxable Income</span><span className="font-medium">{formatCurrency(calculation.new_regime.net_taxable_income)}</span></div>
                    <Separator />
                    <div className="flex justify-between"><span>Tax Payable</span><span>{formatCurrency(calculation.new_regime.tax_payable)}</span></div>
                    <div className="flex justify-between text-green-600"><span>Rebate 87A</span><span>-{formatCurrency(calculation.new_regime.rebate_87a)}</span></div>
                    <div className="flex justify-between"><span>Tax After Rebate</span><span className="font-medium">{formatCurrency(calculation.new_regime.tax_after_rebate)}</span></div>
                    <div className="flex justify-between"><span>Surcharge</span><span>{formatCurrency(calculation.new_regime.surcharge)}</span></div>
                    <div className="flex justify-between"><span>Cess (4%)</span><span>{formatCurrency(calculation.new_regime.cess)}</span></div>
                    <Separator />
                    <div className="flex justify-between text-lg font-bold"><span>Total Tax Liability</span><span>{formatCurrency(calculation.new_regime.total_tax_liability)}</span></div>
                  </div>
                </div>
              </div>

              {/* Tax Slabs */}
              <Separator className="my-6" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h5 className="font-medium mb-3">Old Regime Slabs (FY 2024-25)</h5>
                  <Table className="text-sm">
                    <TableHeader><TableRow><TableHead>Income Slab</TableHead><TableHead>Rate</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {renderTaxSlabs('old').map((s, i) => (
                        <TableRow key={i}><TableCell>{s.slab}</TableCell><TableCell>{s.rate}</TableCell></TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div>
                  <h5 className="font-medium mb-3">New Regime Slabs (FY 2024-25)</h5>
                  <Table className="text-sm">
                    <TableHeader><TableRow><TableHead>Income Slab</TableHead><TableHead>Rate</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {renderTaxSlabs('new').map((s, i) => (
                        <TableRow key={i}><TableCell>{s.slab}</TableCell><TableCell>{s.rate}</TableCell></TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Deductions Detail (Old Regime) */}
          <Card>
            <CardHeader>
              <CardTitle>Deductions Breakdown (Old Regime)</CardTitle>
              <CardDescription>Chapter VI-A deductions claimed</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader><TableRow><TableHead>Section</TableHead><TableHead>Description</TableHead><TableHead>Amount</TableHead><TableHead>Limit</TableHead></TableRow></TableHeader>
                <TableBody>
                  {[
                    { section: '80C', desc: 'PPF, EPF, ELSS, Life Insurance, Tuition', value: calculation.old_regime.sec_80c, limit: 150000 },
                    { section: '80CCC', desc: 'Pension Fund', value: calculation.old_regime.sec_80ccc, limit: 150000 },
                    { section: '80CCD(1)', desc: 'NPS Contribution', value: calculation.old_regime.sec_80ccd, limit: 150000 },
                    { section: '80D', desc: 'Health Insurance Premium', value: calculation.old_regime.sec_80d, limit: 25000 },
                    { section: '80DD', desc: 'Disabled Dependent', value: calculation.old_regime.sec_80dd, limit: 75000 },
                    { section: '80E', desc: 'Education Loan Interest', value: calculation.old_regime.sec_80e, limit: 'No limit' },
                    { section: '80G', desc: 'Donations', value: calculation.old_regime.sec_80g, limit: 'Varies' },
                    { section: '80TTA', desc: 'Savings Account Interest', value: calculation.old_regime.sec_80tta, limit: 10000 },
                    { section: '80TTB', desc: 'Senior Citizen Interest', value: calculation.old_regime.sec_80ttb, limit: 50000 },
                  ].map((d, i) => (
                    <TableRow key={i}>
                      <TableCell className="font-medium">{d.section}</TableCell>
                      <TableCell className="text-sm">{d.desc}</TableCell>
                      <TableCell className="font-medium">{formatCurrency(d.value)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{d.limit}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-gray-50 font-bold">
                    <TableCell colSpan={2}>Total Deductions</TableCell>
                    <TableCell>{formatCurrency(calculation.old_regime.total_deductions)}</TableCell>
                    <TableCell>₹1,50,000 (80C cap)</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {/* Actions */}
          <Card>
            <CardContent className="flex flex-wrap gap-4">
              <Button variant="outline" onClick={() => {
                const blob = new Blob([JSON.stringify(calculation.json_data, null, 2)], { type: 'application/json' })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url
                a.download = `itr-${formData.pan}-${formData.financial_year}.json`
                a.click()
                URL.revokeObjectURL(url)
              }}>
                <Download className="h-4 w-4 mr-2" />
                Download JSON
              </Button>
              <Button variant="outline">
                <FileText className="h-4 w-4 mr-2" />
                Generate XML (ITR Utility)
              </Button>
              <Button variant="outline">
                <Save className="h-4 w-4 mr-2" />
                Save as Draft
              </Button>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Previous Filings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Previous Filings
          </CardTitle>
        </CardHeader>
        <CardContent>
          {filings.length === 0 ? (
            <p className="text-center text-gray-500 py-8">No previous ITR filings found</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Form Type</TableHead>
                  <TableHead>Financial Year</TableHead>
                  <TableHead>Assessment Year</TableHead>
                  <TableHead>Regime</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filings.map((filing) => (
                  <TableRow key={filing.id}>
                    <TableCell>{filing.form_type}</TableCell>
                    <TableCell>{filing.financial_year}</TableCell>
                    <TableCell>{filing.assessment_year}</TableCell>
                    <TableCell>
                      <Badge variant={filing.regime === 'new' ? 'default' : 'secondary'}>
                        {filing.regime.toUpperCase()}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={filing.status === 'filed' ? 'default' : 'secondary'}>
                        {filing.status}
                      </Badge>
                    </TableCell>
                    <TableCell>{new Date(filing.created_at).toLocaleDateString('en-IN')}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}