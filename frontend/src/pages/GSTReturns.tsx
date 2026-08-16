import { useState, useEffect } from 'react'
import { FileText, Download, RefreshCw, CheckCircle, Clock, AlertTriangle, TrendingUp } from 'lucide-react'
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

interface GSTR1Item {
  gstin: string
  trade_name: string
  invoice_number: string
  invoice_date: string
  invoice_value: number
  place_of_supply: string
  reverse_charge: boolean
  invoice_type: string
  rate: number
  taxable_value: number
  cgst: number
  sgst: number
  igst: number
  cess: number
}

interface GSTReturn {
  id: string
  return_type: string
  gstin: string
  fp: string
  financial_year: string
  return_data: any
  status: string
  filed_at: string | null
  acknowledgment_no: string | null
  created_at: string
  updated_at: string
}

interface GSTR1Response {
  id: string
  gstin: string
  fp: string
  financial_year: string
  total_invoices: number
  total_value: number
  total_taxable: number
  total_cgst: number
  total_sgst: number
  total_igst: number
  items: GSTR1Item[]
  status: string
}

const gstReturnTypes = [
  { value: 'GSTR-1', label: 'GSTR-1', description: 'Outward supplies return (Monthly/Quarterly)' },
  { value: 'GSTR-3B', label: 'GSTR-3B', description: 'Monthly summary return with tax payment' },
  { value: 'GSTR-9', label: 'GSTR-9', description: 'Annual return' },
  { value: 'GSTR-9C', label: 'GSTR-9C', description: 'GST Audit report (Turnover over 2Cr)' },
]

const months = [
  { value: '01', label: 'January' }, { value: '02', label: 'February' },
  { value: '03', label: 'March' }, { value: '04', label: 'April' },
  { value: '05', label: 'May' }, { value: '06', label: 'June' },
  { value: '07', label: 'July' }, { value: '08', label: 'August' },
  { value: '09', label: 'September' }, { value: '10', label: 'October' },
  { value: '11', label: 'November' }, { value: '12', label: 'December' },
]

const getCurrentFP = () => {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const year = now.getFullYear()
  return `${month}${year}`
}

const getCurrentFY = () => {
  const now = new Date()
  const month = now.getMonth() + 1
  const year = now.getFullYear()
  if (month >= 4) {
    return `${year}-${String(year + 1).slice(-2)}`
  }
  return `${year - 1}-${String(year).slice(-2)}`
}

export default function GSTReturns() {
  const [activeTab, setActiveTab] = useState<'gstr1' | 'gstr3b' | 'gstr9' | 'history'>('gstr1')
  const [loading, setLoading] = useState(false)
  const [gstr1Data, setGstr1Data] = useState<GSTR1Response | null>(null)
  const [gstr3bData, setGstr3bData] = useState<any>(null)
  const [gstr9Data, setGstr9Data] = useState<any>(null)
  const [returns, setReturns] = useState<GSTReturn[]>([])
  const [user, setUser] = useState<any>(null)
  
  const [gstr1Form, setGstr1Form] = useState({
    gstin: '',
    fp: getCurrentFP(),
    financial_year: getCurrentFY(),
  })
  
  const [gstr3bForm, setGstr3bForm] = useState({
    gstin: '',
    fp: getCurrentFP(),
    financial_year: getCurrentFY(),
  })
  
  const [gstr9Form, setGstr9Form] = useState({
    gstin: '',
    financial_year: getCurrentFY(),
  })

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        fetchReturns()
        setGstr1Form(prev => ({ ...prev, gstin: state.user.gstin || '' }))
        setGstr3bForm(prev => ({ ...prev, gstin: state.user.gstin || '' }))
        setGstr9Form(prev => ({ ...prev, gstin: state.user.gstin || '' }))
      }
    })
    return unsubscribe
  }, [])

  const fetchReturns = async () => {
    try {
      const response = await fetch('/api/compliance/gst/returns')
      if (response.ok) {
        const data = await response.json()
        setReturns(data)
      }
    } catch (error) {
      console.error('Error fetching returns:', error)
    }
  }

  const handleGSTR1 = async () => {
    if (!gstr1Form.gstin) {
      toast.error('Please enter GSTIN')
      return
    }
    setLoading(true)
    try {
      const response = await fetch('/api/compliance/gst/gstr1', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(gstr1Form),
      })
      if (!response.ok) throw new Error('Failed to generate GSTR-1')
      const data = await response.json()
      setGstr1Data(data)
      toast.success('GSTR-1 generated successfully!')
      fetchReturns()
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  const handleGSTR3B = async () => {
    if (!gstr3bForm.gstin) {
      toast.error('Please enter GSTIN')
      return
    }
    setLoading(true)
    try {
      const response = await fetch('/api/compliance/gst/gstr3b', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(gstr3bForm),
      })
      if (!response.ok) throw new Error('Failed to generate GSTR-3B')
      const data = await response.json()
      setGstr3bData(data)
      toast.success('GSTR-3B generated successfully!')
      fetchReturns()
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  const handleGSTR9 = async () => {
    if (!gstr9Form.gstin) {
      toast.error('Please enter GSTIN')
      return
    }
    setLoading(true)
    try {
      const response = await fetch('/api/compliance/gst/gstr9', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(gstr9Form),
      })
      if (!response.ok) throw new Error('Failed to generate GSTR-9')
      const data = await response.json()
      setGstr9Data(data)
      toast.success('GSTR-9 generated successfully!')
      fetchReturns()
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">GST Returns</h1>
          <p className="text-gray-600">Generate and manage GST returns (GSTR-1, GSTR-3B, GSTR-9)</p>
        </div>
        <Badge variant="outline" className="text-sm">
          FY {getCurrentFY()}
        </Badge>
      </div>

      <Tabs defaultValue="gstr1" onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="gstr1">GSTR-1</TabsTrigger>
          <TabsTrigger value="gstr3b">GSTR-3B</TabsTrigger>
          <TabsTrigger value="gstr9">GSTR-9</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>

        {/* GSTR-1 Tab */}
        <TabsContent value="gstr1" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                GSTR-1: Outward Supplies Return
              </CardTitle>
              <CardDescription>
                Monthly/Quarterly return for details of outward supplies of goods/services
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {/* Form */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 border rounded-lg bg-gray-50">
                <div>
                  <Label htmlFor="gstin">GSTIN *</Label>
                  <Input
                    id="gstin"
                    value={gstr1Form.gstin}
                    onChange={(e) => setGstr1Form({...gstr1Form, gstin: e.target.value.toUpperCase()})}
                    placeholder="29AAAAA0000A1Z5"
                    maxLength={15}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="fp">Return Period (MMYYYY) *</Label>
                  <Select value={gstr1Form.fp} onValueChange={(v) => setGstr1Form({...gstr1Form, fp: v})}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {months.map(m => (
                        <SelectItem key={m.value} value={`${m.value}${gstr1Form.financial_year.split('-')[1] || new Date().getFullYear()}`}>
                          {m.label} {gstr1Form.financial_year.split('-')[1] || new Date().getFullYear()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="financial_year">Financial Year *</Label>
                  <Select value={gstr1Form.financial_year} onValueChange={(v) => setGstr1Form({...gstr1Form, financial_year: v})}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="2023-24">2023-24</SelectItem>
                      <SelectItem value="2024-25">2024-25</SelectItem>
                      <SelectItem value="2025-26">2025-26</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Button 
                onClick={handleGSTR1} 
                disabled={loading || !gstr1Form.gstin}
                className="w-full md:w-auto"
              >
                {loading ? (
                  <> <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span> Generating GSTR-1... </> 
                ) : (
                  <> <FileText className="h-4 w-4 mr-2" /> Generate GSTR-1 </> 
                )}
              </Button>

              {/* Results */}
              {gstr1Data && (
                <div className="space-y-6">
                  <Separator />
                  <div className="flex flex-wrap gap-4">
                    <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
                      <h4 className="font-semibold text-green-800">GSTR-1 Generated Successfully</h4>
                      <p className="text-sm text-green-700 mt-1">Return ID: {gstr1Data.id.slice(0, 8)}...</p>
                    </div>
                  </div>

                  {/* Summary Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">Total Invoices</p>
                        <p className="text-2xl font-bold">{gstr1Data.total_invoices}</p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">Total Invoice Value</p>
                        <p className="text-2xl font-bold text-green-600">{formatCurrency(gstr1Data.total_value)}</p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">Total Taxable Value</p>
                        <p className="text-2xl font-bold">{formatCurrency(gstr1Data.total_taxable)}</p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">Total GST</p>
                        <p className="text-2xl font-bold text-blue-600">{formatCurrency(gstr1Data.total_cgst + gstr1Data.total_sgst + gstr1Data.total_igst)}</p>
                      </CardContent>
                    </Card>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">CGST</p>
                        <p className="text-2xl font-bold text-orange-600">{formatCurrency(gstr1Data.total_cgst)}</p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">SGST</p>
                        <p className="text-2xl font-bold text-blue-600">{formatCurrency(gstr1Data.total_sgst)}</p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">IGST</p>
                        <p className="text-2xl font-bold text-purple-600">{formatCurrency(gstr1Data.total_igst)}</p>
                      </CardContent>
                    </Card>
                  </div>

                  {/* Invoice Details Table */}
                  <Card>
                    <CardHeader>
                      <CardTitle>Invoice Details ({gstr1Data.items.length})</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Invoice No.</TableHead>
                              <TableHead>Date</TableHead>
                              <TableHead>Trade Name</TableHead>
                              <TableHead>Place of Supply</TableHead>
                              <TableHead>Type</TableHead>
                              <TableHead>Rate</TableHead>
                              <TableHead>Taxable</TableHead>
                              <TableHead>CGST</TableHead>
                              <TableHead>SGST</TableHead>
                              <TableHead>IGST</TableHead>
                              <TableHead>Total</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {gstr1Data.items.slice(0, 50).map((item, i) => (
                              <TableRow key={i}>
                                <TableCell className="font-mono text-sm">{item.invoice_number}</TableCell>
                                <TableCell className="text-sm">{formatDate(item.invoice_date)}</TableCell>
                                <TableCell className="text-sm">{item.trade_name}</TableCell>
                                <TableCell className="text-sm">{item.place_of_supply}</TableCell>
                                <TableCell>
                                  <Badge variant={item.invoice_type === 'B2B' ? 'default' : 'secondary'}>
                                    {item.invoice_type}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-sm">{item.rate}%</TableCell>
                                <TableCell className="text-sm">{formatCurrency(item.taxable_value)}</TableCell>
                                <TableCell className="text-sm">{formatCurrency(item.cgst)}</TableCell>
                                <TableCell className="text-sm">{formatCurrency(item.sgst)}</TableCell>
                                <TableCell className="text-sm">{formatCurrency(item.igst)}</TableCell>
                                <TableCell className="text-sm font-medium">{formatCurrency(item.invoice_value)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </CardContent>
                  </Card>

                  <div className="flex flex-wrap gap-4">
                    <Button variant="outline" onClick={() => downloadJSON(gstr1Data, `gstr1-${gstr1Form.gstin}-${gstr1Form.fp}.json`)}>
                      <Download className="h-4 w-4 mr-2" />
                      Download JSON
                    </Button>
                    <Button variant="outline">
                      <Download className="h-4 w-4 mr-2" />
                      Download CSV (Excel)
                    </Button>
                    <Button variant="outline">
                      <FileText className="h-4 w-4 mr-2" />
                      Generate Excel Template
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* GSTR-3B Tab */}
        <TabsContent value="gstr3b" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                GSTR-3B: Monthly Summary Return
              </CardTitle>
              <CardDescription>
                Monthly summary return with tax payment (Due 20th of next month)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 border rounded-lg bg-gray-50">
                <div>
                  <Label htmlFor="gstin3b">GSTIN *</Label>
                  <Input
                    id="gstin3b"
                    value={gstr3bForm.gstin}
                    onChange={(e) => setGstr3bForm({...gstr3bForm, gstin: e.target.value.toUpperCase()})}
                    placeholder="29AAAAA0000A1Z5"
                    maxLength={15}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="fp3b">Return Period (MMYYYY) *</Label>
                  <Select value={gstr3bForm.fp} onValueChange={(v) => setGstr3bForm({...gstr3bForm, fp: v})}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {months.map(m => (
                        <SelectItem key={m.value} value={`${m.value}${gstr3bForm.financial_year.split('-')[1] || new Date().getFullYear()}`}>
                          {m.label} {gstr3bForm.financial_year.split('-')[1] || new Date().getFullYear()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="financial_year3b">Financial Year *</Label>
                  <Select value={gstr3bForm.financial_year} onValueChange={(v) => setGstr3bForm({...gstr3bForm, financial_year: v})}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="2023-24">2023-24</SelectItem>
                      <SelectItem value="2024-25">2024-25</SelectItem>
                      <SelectItem value="2025-26">2025-26</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Button 
                onClick={handleGSTR3B} 
                disabled={loading || !gstr3bForm.gstin}
                className="w-full md:w-auto"
              >
                {loading ? (
                  <> <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span> Generating GSTR-3B... </> 
                ) : (
                  <> <FileText className="h-4 w-4 mr-2" /> Generate GSTR-3B </> 
                )}
              </Button>

              {gstr3bData && (
                <div className="space-y-6">
                  <Separator />
                  <div className="flex flex-wrap gap-4">
                    <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
                      <h4 className="font-semibold text-green-800">GSTR-3B Generated Successfully</h4>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">Total Outward Supplies</p>
                        <p className="text-2xl font-bold">{formatCurrency(gstr3bData.data.taxable_outward + gstr3bData.data.zero_rated_outward + gstr3bData.data.exempt_outward)}</p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">Total ITC Available</p>
                        <p className="text-2xl font-bold text-green-600">{formatCurrency(gstr3bData.data.itc_available)}</p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">Net Tax Liability</p>
                        <p className="text-2xl font-bold text-red-600">{formatCurrency(gstr3bData.data.total_liability)}</p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">ITC Utilized</p>
                        <p className="text-2xl font-bold">{formatCurrency(gstr3bData.data.itc_net)}</p>
                      </CardContent>
                    </Card>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Card>
                      <CardHeader><CardTitle>Tax Liability Breakdown</CardTitle></CardHeader>
                      <CardContent className="space-y-2">
                        <div className="flex justify-between"><span>IGST</span><span className="font-medium">{formatCurrency(gstr3bData.data.igst_liability)}</span></div>
                        <div className="flex justify-between"><span>CGST</span><span className="font-medium">{formatCurrency(gstr3bData.data.cgst_liability)}</span></div>
                        <div className="flex justify-between"><span>SGST</span><span className="font-medium">{formatCurrency(gstr3bData.data.sgst_liability)}</span></div>
                        <Separator />
                        <div className="flex justify-between text-lg font-bold"><span>Total</span><span>{formatCurrency(gstr3bData.data.total_liability)}</span></div>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader><CardTitle>Outward Supplies</CardTitle></CardHeader>
                      <CardContent className="space-y-2">
                        <div className="flex justify-between"><span>Taxable</span><span>{formatCurrency(gstr3bData.data.taxable_outward)}</span></div>
                        <div className="flex justify-between"><span>Zero Rated</span><span>{formatCurrency(gstr3bData.data.zero_rated_outward)}</span></div>
                        <div className="flex justify-between"><span>Exempt</span><span>{formatCurrency(gstr3bData.data.exempt_outward)}</span></div>
                        <Separator />
                        <div className="flex justify-between font-bold"><span>Total</span><span>{formatCurrency(gstr3bData.data.total_outward)}</span></div>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader><CardTitle>Input Tax Credit</CardTitle></CardHeader>
                      <CardContent className="space-y-2">
                        <div className="flex justify-between"><span>ITC Available</span><span>{formatCurrency(gstr3bData.data.itc_available)}</span></div>
                        <div className="flex justify-between"><span>ITC Reversed</span><span>{formatCurrency(gstr3bData.data.itc_reversed)}</span></div>
                        <Separator />
                        <div className="flex justify-between font-bold text-green-600"><span>Net ITC</span><span>{formatCurrency(gstr3bData.data.itc_net)}</span></div>
                      </CardContent>
                    </Card>
                  </div>

                  <div className="flex flex-wrap gap-4">
                    <Button variant="outline" onClick={() => downloadJSON(gstr3bData, `gstr3b-${gstr3bForm.gstin}-${gstr3bForm.fp}.json`)}>
                      <Download className="h-4 w-4 mr-2" />
                      Download JSON
                    </Button>
                    <Button variant="outline">
                      <FileText className="h-4 w-4 mr-2" />
                      Generate Challan (PMT-06)
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* GSTR-9 Tab */}
        <TabsContent value="gstr9" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                GSTR-9: Annual Return
              </CardTitle>
              <CardDescription>
                Annual return due by 31st December (Audit u/s 35 if turnover over 2Cr)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 border rounded-lg bg-gray-50">
                <div>
                  <Label htmlFor="gstin9">GSTIN *</Label>
                  <Input
                    id="gstin9"
                    value={gstr9Form.gstin}
                    onChange={(e) => setGstr9Form({...gstr9Form, gstin: e.target.value.toUpperCase()})}
                    placeholder="29AAAAA0000A1Z5"
                    maxLength={15}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="financial_year9">Financial Year *</Label>
                  <Select value={gstr9Form.financial_year} onValueChange={(v) => setGstr9Form({...gstr9Form, financial_year: v})}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="2022-23">2022-23</SelectItem>
                      <SelectItem value="2023-24">2023-24</SelectItem>
                      <SelectItem value="2024-25">2024-25</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Button 
                onClick={handleGSTR9} 
                disabled={loading || !gstr9Form.gstin}
                className="w-full md:w-auto"
              >
                {loading ? (
                  <> <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span> Generating GSTR-9... </> 
                ) : (
                  <> <FileText className="h-4 w-4 mr-2" /> Generate GSTR-9 </> 
                )}
              </Button>

              {gstr9Data && (
                <div className="space-y-6">
                  <Separator />
                  <div className="flex flex-wrap gap-4">
                    <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
                      <h4 className="font-semibold text-green-800">GSTR-9 Generated Successfully</h4>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">B2B Supplies</p>
                        <p className="text-2xl font-bold">{formatCurrency(gstr9Data.data.b2b_supplies)}</p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">B2C Supplies</p>
                        <p className="text-2xl font-bold">{formatCurrency(gstr9Data.data.b2c_supplies)}</p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">Export Supplies</p>
                        <p className="text-2xl font-bold">{formatCurrency(gstr9Data.data.export_supplies)}</p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-sm text-muted-foreground">Total ITC</p>
                        <p className="text-2xl font-bold text-green-600">{formatCurrency(gstr9Data.data.total_itc)}</p>
                      </CardContent>
                    </Card>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Card>
                      <CardHeader><CardTitle>ITC Breakdown</CardTitle></CardHeader>
                      <CardContent className="space-y-2">
                        <div className="flex justify-between"><span>Inputs</span><span>{formatCurrency(gstr9Data.data.itc_on_inputs)}</span></div>
                        <div className="flex justify-between"><span>Capital Goods</span><span>{formatCurrency(gstr9Data.data.itc_on_capital_goods)}</span></div>
                        <div className="flex justify-between"><span>Input Services</span><span>{formatCurrency(gstr9Data.data.itc_on_input_services)}</span></div>
                        <Separator />
                        <div className="flex justify-between font-bold"><span>Total ITC</span><span>{formatCurrency(gstr9Data.data.total_itc)}</span></div>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader><CardTitle>Tax Paid</CardTitle></CardHeader>
                      <CardContent className="space-y-2">
                        <div className="flex justify-between"><span>Cash</span><span>{formatCurrency(gstr9Data.data.tax_paid_cash)}</span></div>
                        <div className="flex justify-between"><span>ITC</span><span>{formatCurrency(gstr9Data.data.tax_paid_itc)}</span></div>
                        <Separator />
                        <div className="flex justify-between font-bold"><span>Total</span><span>{formatCurrency(gstr9Data.data.tax_paid_cash + gstr9Data.data.tax_paid_itc)}</span></div>
                      </CardContent>
                    </Card>
                  </div>

                  <div className="flex flex-wrap gap-4">
                    <Button variant="outline" onClick={() => downloadJSON(gstr9Data, `gstr9-${gstr9Form.gstin}-${gstr9Form.financial_year}.json`)}>
                      <Download className="h-4 w-4 mr-2" />
                      Download JSON
                    </Button>
                    <Button variant="outline">
                      <AlertTriangle className="h-4 w-4 mr-2 text-amber-600" />
                      GSTR-9C (Audit) if Turnover over 2Cr
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* History Tab */}
        <TabsContent value="history" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5" />
                Return Filing History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {returns.length === 0 ? (
                <div className="text-center py-12">
                  <FileText className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No GST returns generated yet</p>
                  <p className="text-sm text-gray-400 mt-1">Generate your first return from the tabs above</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Return Type</TableHead>
                      <TableHead>GSTIN</TableHead>
                      <TableHead>Period</TableHead>
                      <TableHead>Financial Year</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {returns.map((ret) => (
                      <TableRow key={ret.id}>
                        <TableCell>
                          <Badge variant={ret.return_type === 'GSTR-1' ? 'default' : ret.return_type === 'GSTR-3B' ? 'secondary' : 'outline'}>
                            {ret.return_type}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-sm">{ret.gstin}</TableCell>
                        <TableCell>{ret.fp}</TableCell>
                        <TableCell>{ret.financial_year}</TableCell>
                        <TableCell>{getStatusBadge(ret.status)}</TableCell>
                        <TableCell>{formatDate(ret.created_at.split('T')[0])}</TableCell>
                        <TableCell>
                          <Button variant="ghost" size="sm" onClick={() => downloadJSON(ret.return_data, `${ret.return_type.toLowerCase()}-${ret.gstin}-${ret.fp}.json`)}>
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