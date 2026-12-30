import { useState, useEffect } from 'react'
import { FileText, Upload, RefreshCw, CheckCircle, XCircle, AlertTriangle, Download, Search, Filter } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Progress } from '@/components/ui/progress'
import { toast } from 'sonner'
import blink from '@/blink/client'
import { formatCurrency, formatDate } from '@/utils/gstCalculation'

interface GSTR2AInvoice {
  id: string
  supplier_gstin: string
  supplier_name: string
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
  pos: string
  matched: boolean
  match_type: string
  matched_purchase_id: string
  discrepancy_notes: string
}

interface ReconciliationResult {
  period: string
  total_gstr2a_invoices: number
  total_purchase_invoices: number
  matched_count: number
  unmatched_gstr2a: number
  unmatched_purchase: number
  matched_value: number
  unmatched_gstr2a_value: number
  unmatched_purchase_value: number
  discrepancies: any[]
  matched_invoices: any[]
  unmatched_gstr2a_invoices: any[]
  unmatched_purchase_invoices: any[]
}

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

export default function GSTR2AReconciliation() {
  const [activeTab, setActiveTab] = useState<'upload' | 'reconcile' | 'history'>('upload')
  const [loading, setLoading] = useState(false)
  const [gstr2aData, setGstr2aData] = useState<GSTR2AInvoice[]>([])
  const [gstr2bData, setGstr2bData] = useState<any>(null)
  const [reconciliation, setReconciliation] = useState<ReconciliationResult | null>(null)
  const [history, setHistory] = useState<any[]>([])
  const [user, setUser] = useState<any>(null)
  
  const [uploadForm, setUploadForm] = useState({
    gstin: '',
    fp: getCurrentFP(),
    financial_year: getCurrentFY(),
    file: null as File | null,
  })

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        setUploadForm(prev => ({ ...prev, gstin: state.user.gstin || '' }))
      }
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    if (user?.id) fetchHistory()
  }, [user?.id])

  const fetchHistory = async () => {
    try {
      const response = await fetch(`/api/compliance/reconciliation/history?gstin=${user?.gstin}`)
      if (response.ok) {
        const data = await response.json()
        setHistory(data)
      }
    } catch (error) {
      console.error('Error fetching history:', error)
    }
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setUploadForm(prev => ({ ...prev, file }))
    }
  }

  const handleGSTR2AUpload = async () => {
    if (!uploadForm.file || !uploadForm.gstin) {
      toast.error('Please select GSTIN and JSON file')
      return
    }
    
    if (!uploadForm.file.name.endsWith('.json')) {
      toast.error('Please upload a JSON file')
      return
    }

    setLoading(true)
    try {
      const text = await uploadForm.file.text()
      const jsonData = JSON.parse(text)
      
      const response = await fetch('/api/compliance/gstr2a/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gstin: uploadForm.gstin,
          fp: uploadForm.fp,
          financial_year: uploadForm.financial_year,
          json_data: jsonData
        }),
      })
      
      if (!response.ok) throw new Error('Upload failed')
      
      const data = await response.json()
      toast.success(`GSTR-2A uploaded: ${data.total_invoices} invoices, ₹${data.total_value.toLocaleString()}`)
      fetchReconciliation()
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  const handleGSTR2BUpload = async () => {
    if (!uploadForm.file || !uploadForm.gstin) {
      toast.error('Please select GSTIN and JSON file')
      return
    }

    setLoading(true)
    try {
      const text = await uploadForm.file.text()
      const jsonData = JSON.parse(text)
      
      const response = await fetch('/api/compliance/gstr2b/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gstin: uploadForm.gstin,
          fp: uploadForm.fp,
          financial_year: uploadForm.financial_year,
          json_data: jsonData
        }),
      })
      
      if (!response.ok) throw new Error('Upload failed')
      
      const data = await response.json()
      setGstr2bData(data)
      toast.success(`GSTR-2B uploaded: ITC Eligible ₹${data.itc_eligible.toLocaleString()}`)
      fetchReconciliation()
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  const fetchReconciliation = async () => {
    if (!user?.gstin) return
    try {
      const response = await fetch(`/api/compliance/reconcile?gstin=${user.gstin}&fp=${uploadForm.fp}&financial_year=${uploadForm.financial_year}`, {
        method: 'POST'
      })
      if (response.ok) {
        const data = await response.json()
        setReconciliation(data)
      }
    } catch (error) {
      console.error('Error fetching reconciliation:', error)
    }
  }

  const runReconciliation = async () => {
    if (!user?.gstin) {
      toast.error('Please sign in')
      return
    }
    setLoading(true)
    try {
      const response = await fetch('/api/compliance/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gstin: user.gstin,
          fp: uploadForm.fp,
          financial_year: uploadForm.financial_year
        }),
      })
      if (!response.ok) throw new Error('Reconciliation failed')
      const data = await response.json()
      setReconciliation(data)
      toast.success('Reconciliation completed!')
      fetchHistory()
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

  const getMatchBadge = (matched: boolean, type?: string) => {
    if (matched) {
      return <Badge variant="default" className="flex items-center gap-1"><CheckCircle className="h-3 w-3" /> {type || 'Matched'}</Badge>
    }
    return <Badge variant="destructive" className="flex items-center gap-1"><XCircle className="h-3 w-3" /> Unmatched</Badge>
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">GSTR-2A/2B Reconciliation</h1>
          <p className="text-gray-600">Upload GSTR-2A/2B JSON from GST portal and reconcile with purchase register</p>
        </div>
        <Badge variant="outline" className="text-sm">
          FY {getCurrentFY()}
        </Badge>
      </div>

      <Tabs defaultValue="upload" onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="upload">
            <Upload className="h-4 w-4 mr-2" />
            Upload & Reconcile
          </TabsTrigger>
          <TabsTrigger value="reconcile">
            <RefreshCw className="h-4 w-4 mr-2" />
            Results
          </TabsTrigger>
          <TabsTrigger value="history">
            <FileText className="h-4 w-4 mr-2" />
            History
          </TabsTrigger>
        </TabsList>

        {/* Upload Tab */}
        <TabsContent value="upload" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Upload className="h-5 w-5" />
                Upload GSTR-2A / GSTR-2B
              </CardTitle>
              <CardDescription>
                Download JSON from GST portal (Returns Dashboard {'>'} GSTR-2A/2B {'>'} Download JSON)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 border rounded-lg bg-gray-50">
                <div>
                  <Label htmlFor="gstin">GSTIN *</Label>
                  <Input
                    id="gstin"
                    value={uploadForm.gstin}
                    onChange={(e) => setUploadForm({...uploadForm, gstin: e.target.value.toUpperCase()})}
                    placeholder="29AAAAA0000A1Z5"
                    maxLength={15}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="fp">Return Period (MMYYYY) *</Label>
                  <Select value={uploadForm.fp} onValueChange={(v) => setUploadForm({...uploadForm, fp: v})}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {months.map(m => (
                        <SelectItem key={m.value} value={`${m.value}${uploadForm.financial_year.split('-')[1] || new Date().getFullYear()}`}>
                          {m.label} {uploadForm.financial_year.split('-')[1] || new Date().getFullYear()}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="financial_year">Financial Year *</Label>
                  <Select value={uploadForm.financial_year} onValueChange={(v) => setUploadForm({...uploadForm, financial_year: v})}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="2023-24">2023-24</SelectItem>
                      <SelectItem value="2024-25">2024-25</SelectItem>
                      <SelectItem value="2025-26">2025-26</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* GSTR-2A Upload */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <FileText className="h-5 w-5 text-blue-600" />
                      GSTR-2A (Auto-populated)
                    </CardTitle>
                    <CardDescription>
                      Monthly/Quarterly auto-populated from supplier GSTR-1
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
                      <Upload className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                      <input
                        type="file"
                        accept=".json"
                        onChange={handleFileSelect}
                        className="hidden"
                        id="gstr2a-file"
                      />
                      <Button 
                        variant="outline" 
                        onClick={() => document.getElementById('gstr2a-file')?.click()}
                        className="w-full"
                        disabled={loading}
                      >
                        Select GSTR-2A JSON File
                      </Button>
                      {uploadForm.file && (
                        <p className="text-sm text-green-600">{uploadForm.file.name}</p>
                      )}
                    </div>
                    <Button 
                      onClick={handleGSTR2AUpload} 
                      disabled={loading || !uploadForm.file || !uploadForm.gstin}
                      className="w-full"
                    >
                      {loading ? (
                        <> <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span> Uploading GSTR-2A... </> 
                      ) : (
                        <> <Upload className="h-4 w-4 mr-2" /> Upload GSTR-2A </> 
                      )}
                    </Button>
                  </CardContent>
                </Card>

                {/* GSTR-2B Upload */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <FileText className="h-5 w-5 text-green-600" />
                      GSTR-2B (ITC Eligibility)
                    </CardTitle>
                    <CardDescription>
                      Static statement for ITC eligibility (generated 14th of next month)
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
                      <input
                        type="file"
                        accept=".json"
                        onChange={handleFileSelect}
                        className="hidden"
                        id="gstr2b-file"
                      />
                      <Button 
                        variant="outline" 
                        onClick={() => document.getElementById('gstr2b-file')?.click()}
                        className="w-full"
                        disabled={loading}
                      >
                        Select GSTR-2B JSON File
                      </Button>
                      {uploadForm.file && (
                        <p className="text-sm text-green-600">{uploadForm.file.name}</p>
                      )}
                    </div>
                    <Button 
                      onClick={handleGSTR2BUpload} 
                      disabled={loading || !uploadForm.file || !uploadForm.gstin}
                      className="w-full"
                    >
                      {loading ? (
                        <> <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span> Uploading GSTR-2B... </> 
                      ) : (
                        <> <Upload className="h-4 w-4 mr-2" /> Upload GSTR-2B </> 
                      )}
                    </Button>
                  </CardContent>
                </Card>
              </div>

              {/* Run Reconciliation */}
              {gstr2bData && (
                <Card className="bg-blue-50 border-blue-200">
                  <CardContent className="flex flex-wrap items-center justify-between gap-4 p-6">
                    <div>
                      <h4 className="font-medium text-blue-800">Ready for Reconciliation</h4>
                      <p className="text-sm text-blue-700 mt-1">Both GSTR-2A and GSTR-2B uploaded. Run reconciliation against your purchase register.</p>
                    </div>
                    <Button 
                      onClick={runReconciliation} 
                      disabled={loading}
                      className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
                    >
                      {loading ? (
                        <> <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span> Running Reconciliation... </> 
                      ) : (
                        <> <RefreshCw className="h-4 w-4 mr-2" /> Run Reconciliation </> 
                      )}
                    </Button>
                  </CardContent>
                </Card>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Results Tab */}
        <TabsContent value="reconcile" className="space-y-6">
          {reconciliation ? (
            <div className="space-y-6">
              {/* Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">GSTR-2A Invoices</p>
                    <p className="text-2xl font-bold">{reconciliation.total_gstr2a_invoices}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Purchase Invoices</p>
                    <p className="text-2xl font-bold">{reconciliation.total_purchase_invoices}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Matched</p>
                    <p className="text-2xl font-bold text-green-600">{reconciliation.matched_count}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Unmatched (GSTR-2A)</p>
                    <p className="text-2xl font-bold text-amber-600">{reconciliation.unmatched_gstr2a}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Unmatched (Purchase)</p>
                    <p className="text-2xl font-bold text-red-600">{reconciliation.unmatched_purchase}</p>
                  </CardContent>
                </Card>
              </div>

              <Separator />

              {/* Value Summary */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card>
                  <CardContent className="p-4">
                    <p className="text-sm text-muted-foreground">Matched Value</p>
                    <p className="text-3xl font-bold text-green-600">{formatCurrency(reconciliation.matched_value)}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader><CardTitle>Unmatched GSTR-2A</CardTitle></CardHeader>
                  <CardContent>
                    <p className="text-3xl font-bold text-amber-600">{formatCurrency(reconciliation.unmatched_gstr2a_value)}</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader><CardTitle>Unmatched Purchase</CardTitle></CardHeader>
                  <CardContent>
                    <p className="text-3xl font-bold text-red-600">{formatCurrency(reconciliation.unmatched_purchase_value)}</p>
                  </CardContent>
                </Card>
              </div>

              {/* Match Rate Progress */}
              <Card>
                <CardHeader>
                  <CardTitle>Match Rate</CardTitle>
                  <CardDescription>
                    {reconciliation.total_gstr2a_invoices > 0 
                      ? `${((reconciliation.matched_count / reconciliation.total_gstr2a_invoices) * 100).toFixed(1)}%`
                      : '0%'}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Progress 
                    value={reconciliation.total_gstr2a_invoices > 0 
                      ? (reconciliation.matched_count / reconciliation.total_gstr2a_invoices) * 100 
                      : 0} 
                    className="h-4" 
                  />
                </CardContent>
              </Card>

              {/* Tabs for detailed views */}
              <Tabs defaultValue="matched" className="space-y-4">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="matched">Matched ({reconciliation.matched_count})</TabsTrigger>
                  <TabsTrigger value="unmatched-gstr2a">GSTR-2A Only ({reconciliation.unmatched_gstr2a})</TabsTrigger>
                  <TabsTrigger value="unmatched-purchase">Purchase Only ({reconciliation.unmatched_purchase})</TabsTrigger>
                </TabsList>

                <TabsContent value="matched">
                  <Card>
                    <CardContent>
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Invoice No.</TableHead>
                              <TableHead>Date</TableHead>
                              <TableHead>Supplier</TableHead>
                              <TableHead>Type</TableHead>
                              <TableHead>Rate</TableHead>
                              <TableHead>Taxable</TableHead>
                              <TableHead>GST</TableHead>
                              <TableHead>Match Type</TableHead>
                              <TableHead>Tax Diff</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {reconciliation.matched_invoices.slice(0, 100).map((m: any, i: number) => (
                              <TableRow key={i}>
                                <TableCell className="font-mono text-sm">{m.gstr2a?.invoice_number}</TableCell>
                                <TableCell className="text-sm">{formatDate(m.gstr2a?.invoice_date)}</TableCell>
                                <TableCell className="text-sm">{m.gstr2a?.supplier_name}</TableCell>
                                <TableCell><Badge variant={(m.gstr2a?.invoice_type === 'B2B' ? 'default' : 'secondary')}>{m.gstr2a?.invoice_type}</Badge></TableCell>
                                <TableCell className="text-sm">{m.gstr2a?.rate}%</TableCell>
                                <TableCell className="text-sm">{formatCurrency(m.gstr2a?.taxable_value)}</TableCell>
                                <TableCell className="text-sm">{formatCurrency(m.gstr2a?.total_tax)}</TableCell>
                                <TableCell><Badge variant="default">{m.match_type}</Badge></TableCell>
                                <TableCell className={m.tax_diff > 1 ? 'text-red-600' : 'text-green-600'}>{formatCurrency(m.tax_diff)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="unmatched-gstr2a">
                  <Card>
                    <CardContent>
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Invoice No.</TableHead>
                              <TableHead>Date</TableHead>
                              <TableHead>Supplier GSTIN</TableHead>
                              <TableHead>Supplier Name</TableHead>
                              <TableHead>Type</TableHead>
                              <TableHead>Rate</TableHead>
                              <TableHead>Taxable</TableHead>
                              <TableHead>Total GST</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {reconciliation.unmatched_gstr2a_invoices.slice(0, 100).map((inv: any, i: number) => (
                              <TableRow key={i}>
                                <TableCell className="font-mono text-sm">{inv.invoice_number}</TableCell>
                                <TableCell className="text-sm">{formatDate(inv.invoice_date)}</TableCell>
                                <TableCell className="font-mono text-sm">{inv.supplier_gstin}</TableCell>
                                <TableCell className="text-sm">{inv.supplier_name}</TableCell>
                                <TableCell><Badge variant="secondary">{inv.invoice_type}</Badge></TableCell>
                                <TableCell className="text-sm">{inv.rate}%</TableCell>
                                <TableCell className="text-sm">{formatCurrency(inv.taxable_value)}</TableCell>
                                <TableCell className="text-sm font-medium">{formatCurrency(inv.cgst + inv.sgst + inv.igst)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>

                <TabsContent value="unmatched-purchase">
                  <Card>
                    <CardContent>
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Invoice No.</TableHead>
                              <TableHead>Date</TableHead>
                              <TableHead>Vendor</TableHead>
                              <TableHead>Category</TableHead>
                              <TableHead>Type</TableHead>
                              <TableHead>Taxable</TableHead>
                              <TableHead>Total GST</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {reconciliation.unmatched_purchase_invoices.slice(0, 100).map((inv: any, i: number) => (
                              <TableRow key={i}>
                                <TableCell className="font-mono text-sm">{inv.invoice_number}</TableCell>
                                <TableCell className="text-sm">{formatDate(inv.date)}</TableCell>
                                <TableCell className="text-sm">{inv.vendor_name || '-'}</TableCell>
                                <TableCell className="text-sm">{inv.category}</TableCell>
                                <TableCell><Badge variant="secondary">{inv.gst_calculation?.is_interstate ? 'IGST' : 'CGST+SGST'}</Badge></TableCell>
                                <TableCell className="text-sm">{formatCurrency(inv.taxable_value)}</TableCell>
                                <TableCell className="text-sm font-medium">{formatCurrency(inv.total_gst)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </CardContent>
                  </Card>
                </TabsContent>
              </Tabs>

              {/* Discrepancies */}
              {reconciliation.discrepancies && reconciliation.discrepancies.length > 0 && (
                <Card className="border-amber-200">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-amber-800">
                      <AlertTriangle className="h-5 w-5" />
                      Tax Discrepancies ({reconciliation.discrepancies.length})
                    </CardTitle>
                    <CardDescription>Matched invoices with tax amount differences</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Invoice No.</TableHead>
                            <TableHead>Supplier</TableHead>
                            <TableHead>GSTR-2A Tax</TableHead>
                            <TableHead>Purchase Tax</TableHead>
                            <TableHead>Difference</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {reconciliation.discrepancies.slice(0, 50).map((d: any, i: number) => (
                            <TableRow key={i}>
                              <TableCell className="font-mono text-sm">{d.gstr2a?.invoice_number}</TableCell>
                              <TableCell className="text-sm">{d.gstr2a?.supplier_name}</TableCell>
                              <TableCell className="text-sm">{formatCurrency(d.gstr2a?.total_tax)}</TableCell>
                              <TableCell className="text-sm">{formatCurrency(d.purchase?.total_tax)}</TableCell>
                              <TableCell className="text-sm font-bold text-red-600">{formatCurrency(d.tax_diff)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Actions */}
              <div className="flex flex-wrap gap-4">
                <Button variant="outline" onClick={() => downloadJSON(reconciliation, `reconciliation-${uploadForm.fp}.json`)}>
                  <Download className="h-4 w-4 mr-2" />
                  Download JSON
                </Button>
                <Button variant="outline">
                  <Download className="h-4 w-4 mr-2" />
                  Download Excel Report
                </Button>
              </div>
            </div>
          ) : (
            <div className="text-center py-12">
              <RefreshCw className="h-12 w-12 text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500">No reconciliation results yet</p>
              <p className="text-sm text-gray-400 mt-1">Upload GSTR-2A/2B and run reconciliation from the Upload tab</p>
            </div>
          )}
        </TabsContent>

        {/* History Tab */}
        <TabsContent value="history" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Reconciliation History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <div className="text-center py-12">
                  <FileText className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No reconciliation history</p>
                  <p className="text-sm text-gray-400 mt-1">Run your first reconciliation to see history</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Period</TableHead>
                      <TableHead>GSTR-2A Invoices</TableHead>
                      <TableHead>Purchase Invoices</TableHead>
                      <TableHead>Matched</TableHead>
                      <TableHead>Match Rate</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.map((h: any) => (
                      <TableRow key={h.id}>
                        <TableCell>{h.fp}</TableCell>
                        <TableCell>{h.result_data?.total_gstr2a_invoices}</TableCell>
                        <TableCell>{h.result_data?.total_purchase_invoices}</TableCell>
                        <TableCell>{h.result_data?.matched_count}</TableCell>
                        <TableCell>
                          {h.result_data?.total_gstr2a_invoices > 0 
                            ? `${((h.result_data?.matched_count / h.result_data?.total_gstr2a_invoices) * 100).toFixed(1)}%`
                            : '0%'}
                        </TableCell>
                        <TableCell>{formatDate(h.created_at.split('T')[0])}</TableCell>
                        <TableCell>
                          <Button variant="ghost" size="sm" onClick={() => downloadJSON(h.result_data, `reconciliation-${h.fp}.json`)}>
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