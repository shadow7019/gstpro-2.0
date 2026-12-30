import { Plus, ShoppingCart, Trash2, User } from 'lucide-react'
import { useState, useEffect } from 'react'
import { FileText, Download, RefreshCw, CheckCircle, CreditCard, Barcode, Copy, AlertTriangle, Shield } from 'lucide-react'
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

interface IRNRecord {
  id: string
  irn: string
  ack_no: string
  ack_date: string
  gstin: string
  invoice_number: string
  invoice_date: string
  invoice_value: number
  status: string
  created_at: string
}

interface EInvoiceItem {
  sl_no: number
  prd_desc: string
  is_servc: string
  hsn_code: string
  qty: number
  unit: string
  unit_price: number
  tot_amt: number
  discount: number
  pre_tax_val: number
  tax_rate: number
  igst_amt: number
  cgst_amt: number
  sgst_amt: number
  cess_amt: number
  state_cess_amt: number
  other_amt: number
  tot_item_val: number
}

interface EInvoiceDocument {
  version: string
  tran_type: string
  doc_type: string
  doc_num: string
  doc_date: string
  reverse_charge: string
  igst_on_intra_state: string
  supp_gstin: string
  supp_name: string
  supp_addr1: string
  supp_addr2: string
  supp_place: string
  supp_state_code: string
  supp_pincode: string
  buyer_gstin: string
  buyer_name: string
  buyer_addr1: string
  buyer_addr2: string
  buyer_place: string
  buyer_state_code: string
  buyer_pincode: string
  dispatch_from_gstin: string
  dispatch_from_name: string
  dispatch_from_addr1: string
  dispatch_from_addr2: string
  dispatch_from_place: string
  dispatch_from_state_code: string
  dispatch_from_pincode: string
  ship_to_gstin: string
  ship_to_name: string
  ship_to_addr1: string
  ship_to_addr2: string
  ship_to_place: string
  ship_to_state_code: string
  ship_to_pincode: string
  item_list: EInvoiceItem[]
  tot_inv_val: number
  ecm_ref_no: string
  ecm_supp_ref: string
  ecm_supp_date: string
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
const currentAY = '2025-26'

export default function EInvoicing() {
  const [activeTab, setActiveTab] = useState<'generate' | 'history'>('generate')
  const [loading, setLoading] = useState(false)
  const [irnRecords, setIrnRecords] = useState<IRNRecord[]>([])
  const [user, setUser] = useState<any>(null)
  const [generatedIRN, setGeneratedIRN] = useState<any>(null)
  
  const [formData, setFormData] = useState({
    gstin: '',
    // Supplier (auto-filled from user)
    supp_gstin: '',
    supp_name: '',
    supp_addr1: '',
    supp_addr2: '',
    supp_place: '',
    supp_state_code: '',
    supp_pincode: '',
    // Buyer
    buyer_gstin: 'URP',
    buyer_name: '',
    buyer_addr1: '',
    buyer_addr2: '',
    buyer_place: '',
    buyer_state_code: '',
    buyer_pincode: '',
    // Document
    doc_type: 'INV',
    doc_num: '',
    doc_date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '/'),
    reverse_charge: 'N',
    // Items
    items: [] as EInvoiceItem[],
}
  )

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        setFormData(prev => ({ 
          ...prev, 
          gstin: state.user.gstin || '',
          supp_gstin: state.user.gstin || '',
          supp_name: state.user.name || '',
          supp_addr1: state.user.address || '',
          supp_place: state.user.city || '',
          supp_state_code: state.user.state || '',
          supp_pincode: state.user.pincode || '',
        }))
      }
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    if (user?.id) fetchRecords()
  }, [user?.id])

  const fetchRecords = async () => {
    try {
      const response = await fetch(`/api/compliance/einvoice/irns?gstin=${user?.gstin}`)
      if (response.ok) {
        const data = await response.json()
        setIrnRecords(data)
      }
    } catch (error) {
      console.error('Error fetching IRN records:', error)
    }
  }

  const addItem = () => {
    setFormData(prev => ({
      ...prev,
      items: [...prev.items, {
        sl_no: prev.items.length + 1,
        prd_desc: '',
        is_servc: 'N',
        hsn_code: '',
        qty: 1,
        unit: 'NOS',
        unit_price: 0,
        tot_amt: 0,
        discount: 0,
        pre_tax_val: 0,
        tax_rate: 18,
        igst_amt: 0,
        cgst_amt: 0,
        sgst_amt: 0,
        cess_amt: 0,
        state_cess_amt: 0,
        other_amt: 0,
        tot_item_val: 0,
      }]
    }));
  }

  const removeItem = (index: number) => {
    setFormData(prev => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index).map((item, i) => ({ ...item, sl_no: i + 1 }))
    }))
  }

  const updateItem = (index: number, field: keyof EInvoiceItem, value: any) => {
    setFormData(prev => {
      const newItems = [...prev.items]
      const item = { ...newItems[index], [field]: value }
      
      if (['qty', 'unit_price', 'discount', 'tax_rate'].includes(field)) {
        Object.assign(item, { [field]: parseFloat(value) || 0 })
      }
      
      // Auto-calculate totals
      const taxable = (item.qty * item.unit_price) - item.discount
      item.pre_tax_val = taxable
      item.tot_amt = taxable
      
      const taxAmt = taxable * (item.tax_rate / 100)
      const isInterstate = formData.supp_state_code !== formData.buyer_state_code
      
      if (isInterstate) {
        item.igst_amt = taxAmt
        item.cgst_amt = 0
        item.sgst_amt = 0
      } else {
        item.igst_amt = 0
        item.cgst_amt = taxAmt / 2
        item.sgst_amt = taxAmt / 2
      }
      
      item.tot_item_val = taxable + taxAmt + item.cess_amt + item.state_cess_amt + item.other_amt
      
      newItems[index] = item
      return { ...prev, items: newItems }
    })
  }

  const calculateTotals = () => {
    let totInvVal = 0
    formData.items.forEach(item => {
      totInvVal += item.tot_item_val || 0
    })
    return totInvVal
  }

  const handleGenerateIRN = async () => {
    if (!formData.supp_gstin || !formData.doc_num || !formData.buyer_name) {
      toast.error('Please fill Supplier GSTIN, Invoice Number, and Buyer Name')
      return
    }
    if (formData.items.length === 0) {
      toast.error('Add at least one item')
      return
    }

    setLoading(true)
    try {
      // Prepare document
      const docData: EInvoiceDocument = {
        version: '1.1',
        tran_type: 'REG',
        doc_type: formData.doc_type,
        doc_num: formData.doc_num,
        doc_date: formData.doc_date,
        reverse_charge: formData.reverse_charge,
        igst_on_intra_state: 'N',
        supp_gstin: formData.supp_gstin,
        supp_name: formData.supp_name,
        supp_addr1: formData.supp_addr1,
        supp_addr2: formData.supp_addr2,
        supp_place: formData.supp_place,
        supp_state_code: formData.supp_state_code,
        supp_pincode: formData.supp_pincode,
        buyer_gstin: formData.buyer_gstin,
        buyer_name: formData.buyer_name,
        buyer_addr1: formData.buyer_addr1,
        buyer_addr2: formData.buyer_addr2,
        buyer_place: formData.buyer_place,
        buyer_state_code: formData.buyer_state_code,
        buyer_pincode: formData.buyer_pincode,
        dispatch_from_gstin: formData.supp_gstin,
        dispatch_from_name: formData.supp_name,
        dispatch_from_addr1: formData.supp_addr1,
        dispatch_from_addr2: formData.supp_addr2,
        dispatch_from_place: formData.supp_place,
        dispatch_from_state_code: formData.supp_state_code,
        dispatch_from_pincode: formData.supp_pincode,
        ship_to_gstin: formData.buyer_gstin,
        ship_to_name: formData.buyer_name,
        ship_to_addr1: formData.buyer_addr1,
        ship_to_addr2: formData.buyer_addr2,
        ship_to_place: formData.buyer_place,
        ship_to_state_code: formData.buyer_state_code,
        ship_to_pincode: formData.buyer_pincode,
        item_list: formData.items,
        tot_inv_val: calculateTotals(),
        ecm_ref_no: '',
        ecm_supp_ref: '',
        ecm_supp_date: '',
      }

      const response = await fetch('/api/compliance/einvoice/generate-irn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gstin: formData.gstin,
          invoice_data: docData
        }),
      })
      
      if (!response.ok) throw new Error('Government registration unavailable. No document was issued.')
      
      const data = await response.json()
      setGeneratedIRN(data)
      fetchRecords()
      toast.success('IRN generated successfully!')
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text)
    toast.success(`${label} copied to clipboard`)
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
      generated: 'default',
      cancelled: 'destructive',
      draft: 'secondary',
    }
    return <Badge variant={variants[status] || 'secondary'}>{status.toUpperCase()}</Badge>
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">E-Invoicing (IRN)</h1>
          <p className="text-gray-600">Generate Invoice Reference Numbers (IRN) for B2B invoices {'>'}₹500</p>
        </div>
        <Badge variant="outline" className="text-sm">
          FY {getCurrentFY()}
        </Badge>
      </div>

      <Tabs defaultValue="generate" onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="generate">
            <CreditCard className="h-4 w-4 mr-2" />
            Generate IRN
          </TabsTrigger>
          <TabsTrigger value="history">
            <FileText className="h-4 w-4 mr-2" />
            IRN History
          </TabsTrigger>
        </TabsList>

        {/* Generate IRN Tab */}
        <TabsContent value="generate" className="space-y-6">
          {/* Supplier Details */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-5 w-5" />
                Supplier Details (Auto-filled from profile)
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <Label htmlFor="supp_gstin">Supplier GSTIN *</Label>
                <Input
                  id="supp_gstin"
                  value={formData.supp_gstin}
                  onChange={(e) => setFormData({...formData, supp_gstin: e.target.value.toUpperCase()})}
                  placeholder="29AAAAA0000A1Z5"
                  maxLength={15}
                  required
                />
              </div>
              <div>
                <Label htmlFor="supp_name">Supplier Name *</Label>
                <Input
                  id="supp_name"
                  value={formData.supp_name}
                  onChange={(e) => setFormData({...formData, supp_name: e.target.value})}
                  placeholder="Company Name"
                  required
                />
              </div>
              <div>
                <Label htmlFor="supp_addr1">Address Line 1 *</Label>
                <Input
                  id="supp_addr1"
                  value={formData.supp_addr1}
                  onChange={(e) => setFormData({...formData, supp_addr1: e.target.value})}
                  placeholder="Building/Street"
                  required
                />
              </div>
              <div>
                <Label htmlFor="supp_addr2">Address Line 2</Label>
                <Input
                  id="supp_addr2"
                  value={formData.supp_addr2}
                  onChange={(e) => setFormData({...formData, supp_addr2: e.target.value})}
                  placeholder="Area/Locality"
                />
              </div>
              <div>
                <Label htmlFor="supp_place">City/Place *</Label>
                <Input
                  id="supp_place"
                  value={formData.supp_place}
                  onChange={(e) => setFormData({...formData, supp_place: e.target.value})}
                  placeholder="Bangalore"
                  required
                />
              </div>
              <div>
                <Label htmlFor="supp_state_code">State Code *</Label>
                <Select value={formData.supp_state_code} onValueChange={(v) => setFormData({...formData, supp_state_code: v})}>
                  <SelectTrigger><SelectValue placeholder="Select state" /></SelectTrigger>
                  <SelectContent>
                    {['29', '27', '07', '33', '24', '36', '09', '19', '08', '12', '10'].map(code => (
                      <SelectItem key={code} value={code}>{code}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="supp_pincode">PIN Code *</Label>
                <Input
                  id="supp_pincode"
                  value={formData.supp_pincode}
                  onChange={(e) => setFormData({...formData, supp_pincode: e.target.value})}
                  placeholder="560001"
                  maxLength={6}
                  required
                />
              </div>
            </CardContent>
          </Card>

          {/* Document Details */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Document Details
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label htmlFor="doc_type">Document Type *</Label>
                <Select value={formData.doc_type} onValueChange={(v) => setFormData({...formData, doc_type: v})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INV">INV - Invoice</SelectItem>
                    <SelectItem value="CRN">CRN - Credit Note</SelectItem>
                    <SelectItem value="DBN">DBN - Debit Note</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="doc_num">Invoice Number *</Label>
                <Input
                  id="doc_num"
                  value={formData.doc_num}
                  onChange={(e) => setFormData({...formData, doc_num: e.target.value.toUpperCase()})}
                  placeholder="INV-001"
                  required
                />
              </div>
              <div>
                <Label htmlFor="doc_date">Invoice Date *</Label>
                <Input
                  id="doc_date"
                  type="text"
                  value={formData.doc_date}
                  onChange={(e) => setFormData({...formData, doc_date: e.target.value})}
                  placeholder="DD/MM/YYYY"
                  required
                />
              </div>
              <div>
                <Label htmlFor="reverse_charge">Reverse Charge</Label>
                <Select value={formData.reverse_charge} onValueChange={(v) => setFormData({...formData, reverse_charge: v})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="N">No</SelectItem>
                    <SelectItem value="Y">Yes</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {/* Buyer Details */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="h-5 w-5" />
                Buyer Details
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <Label htmlFor="buyer_gstin">Buyer GSTIN *</Label>
                <Input
                  id="buyer_gstin"
                  value={formData.buyer_gstin}
                  onChange={(e) => setFormData({...formData, buyer_gstin: e.target.value.toUpperCase()})}
                  placeholder="URP (Unregistered) or 29AAAAA0000A1Z5"
                  required
                />
              </div>
              <div>
                <Label htmlFor="buyer_name">Buyer Name *</Label>
                <Input
                  id="buyer_name"
                  value={formData.buyer_name}
                  onChange={(e) => setFormData({...formData, buyer_name: e.target.value})}
                  placeholder="Buyer Name"
                  required
                />
              </div>
              <div>
                <Label htmlFor="buyer_addr1">Address Line 1</Label>
                <Input
                  id="buyer_addr1"
                  value={formData.buyer_addr1}
                  onChange={(e) => setFormData({...formData, buyer_addr1: e.target.value})}
                  placeholder="Building/Street"
                />
              </div>
              <div>
                <Label htmlFor="buyer_addr2">Address Line 2</Label>
                <Input
                  id="buyer_addr2"
                  value={formData.buyer_addr2}
                  onChange={(e) => setFormData({...formData, buyer_addr2: e.target.value})}
                  placeholder="Area/Locality"
                />
              </div>
              <div>
                <Label htmlFor="buyer_place">City/Place</Label>
                <Input
                  id="buyer_place"
                  value={formData.buyer_place}
                  onChange={(e) => setFormData({...formData, buyer_place: e.target.value})}
                  placeholder="Bangalore"
                />
              </div>
              <div>
                <Label htmlFor="buyer_state_code">State Code</Label>
                <Select value={formData.buyer_state_code} onValueChange={(v) => setFormData({...formData, buyer_state_code: v})}>
                  <SelectTrigger><SelectValue placeholder="Select state" /></SelectTrigger>
                  <SelectContent>
                    {['29', '27', '07', '33', '24', '36', '09', '19', '08', '12', '10', '96'].map(code => (
                      <SelectItem key={code} value={code}>{code} {code === '96' ? '(URP/Foreign)' : ''}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="buyer_pincode">PIN Code</Label>
                <Input
                  id="buyer_pincode"
                  value={formData.buyer_pincode}
                  onChange={(e) => setFormData({...formData, buyer_pincode: e.target.value})}
                  placeholder="560001"
                  maxLength={6}
                />
              </div>
            </CardContent>
          </Card>

          {/* Invoice Items */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <ShoppingCart className="h-5 w-5" />
                Invoice Items
              </CardTitle>
              <Button variant="outline" size="sm" onClick={addItem}>
                <Plus className="h-4 w-4 mr-2" />
                Add Item
              </Button>
            </CardHeader>
            <CardContent>
              {formData.items.length === 0 ? (
                <div className="text-center py-8">
                  <ShoppingCart className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No items added. Click "Add Item" to start.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-8">#</TableHead>
                          <TableHead>Description</TableHead>
                          <TableHead>HSN</TableHead>
                          <TableHead className="text-center">Type</TableHead>
                          <TableHead className="text-right">Qty</TableHead>
                          <TableHead className="text-right">Unit</TableHead>
                          <TableHead className="text-right">Rate</TableHead>
                          <TableHead className="text-right">Disc</TableHead>
                          <TableHead className="text-right">Tax%</TableHead>
                          <TableHead className="text-right">Taxable</TableHead>
                          <TableHead className="text-right">IGST</TableHead>
                          <TableHead className="text-right">CGST</TableHead>
                          <TableHead className="text-right">SGST</TableHead>
                          <TableHead className="text-right">Total</TableHead>
                          <TableHead className="w-12"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {formData.items.map((item, index) => (
                          <TableRow key={index}>
                            <TableCell className="font-medium">{item.sl_no}</TableCell>
                            <TableCell>
                              <Input
                                value={item.prd_desc}
                                onChange={(e) => updateItem(index, 'prd_desc', e.target.value)}
                                placeholder="Product/Service Description"
                                className="w-full"
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                value={item.hsn_code}
                                onChange={(e) => updateItem(index, 'hsn_code', e.target.value)}
                                placeholder="HSN/SAC"
                                className="w-[100px]"
                              />
                            </TableCell>
                            <TableCell className="text-center">
                              <Select value={item.is_servc} onValueChange={(v) => updateItem(index, 'is_servc', v)}>
                                <SelectTrigger className="w-[70px]"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Y">Service</SelectItem>
                                  <SelectItem value="N">Goods</SelectItem>
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell className="text-right">
                              <Input
                                type="number"
                                step="0.01"
                                value={item.qty}
                                onChange={(e) => updateItem(index, 'qty', e.target.value)}
                                className="w-[80px] text-right"
                              />
                            </TableCell>
                            <TableCell className="text-center">
                              <Input
                                value={item.unit}
                                onChange={(e) => updateItem(index, 'unit', e.target.value)}
                                className="w-[70px] text-center"
                              />
                            </TableCell>
                            <TableCell className="text-right">
                              <Input
                                type="number"
                                step="0.01"
                                value={item.unit_price}
                                onChange={(e) => updateItem(index, 'unit_price', e.target.value)}
                                className="w-[100px] text-right"
                              />
                            </TableCell>
                            <TableCell className="text-right">
                              <Input
                                type="number"
                                step="0.01"
                                value={item.discount}
                                onChange={(e) => updateItem(index, 'discount', e.target.value)}
                                className="w-[80px] text-right"
                              />
                            </TableCell>
                            <TableCell className="text-center">
                              <Input
                                type="number"
                                step="0.01"
                                value={item.tax_rate}
                                onChange={(e) => updateItem(index, 'tax_rate', e.target.value)}
                                className="w-[70px] text-center"
                              />
                            </TableCell>
                            <TableCell className="text-right font-medium">
                              {formatCurrency(item.pre_tax_val || (item.qty * item.unit_price - item.discount))}
                            </TableCell>
                            <TableCell className="text-right">
                              {formatCurrency(item.igst_amt)}
                            </TableCell>
                            <TableCell className="text-right">
                              {formatCurrency(item.cgst_amt)}
                            </TableCell>
                            <TableCell className="text-right">
                              {formatCurrency(item.sgst_amt)}
                            </TableCell>
                            <TableCell className="text-right font-medium">
                              {formatCurrency(item.tot_item_val)}
                            </TableCell>
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => removeItem(index)}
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
                  <div className="mt-4 flex justify-end gap-8">
                    <div className="text-right">
                      <p className="text-sm text-muted-foreground">Total Items</p>
                      <p className="text-xl font-bold">{formData.items.length}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-muted-foreground">Total Invoice Value</p>
                      <p className="text-xl font-bold text-green-600">{formatCurrency(calculateTotals())}</p>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Generate IRN */}
          <Card>
            <CardHeader>
              <CardTitle>Generate IRN</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-4">
              <Button 
                onClick={handleGenerateIRN} 
                disabled={loading || formData.items.length === 0}
                className="bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700"
                style={{ fontSize: '1.1rem', padding: '1rem 2rem' }}
              >
                {loading ? (
                  <> <span className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></span> Generating IRN... </> 
                ) : (
                  <> <CreditCard className="h-5 w-5 mr-2" /> Generate IRN </> 
                )}
              </Button>
              <Button variant="outline" onClick={() => {
                const docData = { ...formData, tot_inv_val: calculateTotals() }
                downloadJSON(docData, `einvoice-${formData.doc_num}.json`)
              }} disabled={formData.items.length === 0}>
                <Download className="h-4 w-4 mr-2" />
                Download JSON
              </Button>
            </CardContent>
          </Card>

          {/* Generated IRN Display */}
          {generatedIRN && (
            <Card className="bg-green-50 border-green-200">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-green-800">
                  <CheckCircle className="h-5 w-5" />
                  IRN Generated Successfully
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-4 bg-white border rounded-lg">
                    <p className="text-sm text-muted-foreground">IRN</p>
                    <div className="font-mono font-bold text-lg break-all">{generatedIRN.irn}</div>
                    <Button variant="ghost" size="sm" onClick={() => copyToClipboard(generatedIRN.irn, 'IRN')}>
                      <Copy className="h-4 w-4 mr-1" />
                      Copy
                    </Button>
                  </div>
                  <div className="p-4 bg-white border rounded-lg">
                    <p className="text-sm text-muted-foreground">Acknowledgment No.</p>
                    <div className="font-mono font-bold">{generatedIRN.ack_no}</div>
                    <Button variant="ghost" size="sm" onClick={() => copyToClipboard(generatedIRN.ack_no, 'Acknowledgment No.')}>
                      <Copy className="h-4 w-4 mr-1" />
                      Copy
                    </Button>
                  </div>
                  <div className="p-4 bg-white border rounded-lg">
                    <p className="text-sm text-muted-foreground">Acknowledgment Date</p>
                    <div className="font-bold">{generatedIRN.ack_date}</div>
                  </div>
                </div>
                
                <Separator />
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <h4 className="font-medium mb-2">Signed Invoice (Base64)</h4>
                    <div className="p-2 bg-white border rounded text-xs font-mono break-all max-h-40 overflow-auto">
                      {generatedIRN.signed_invoice}
                    </div>
                    <Button variant="outline" size="sm" onClick={() => copyToClipboard(generatedIRN.signed_invoice, 'Signed Invoice')}>
                      <Copy className="h-4 w-4 mr-1" />
                      Copy Signed Invoice
                    </Button>
                  </div>
                  <div>
                    <h4 className="font-medium mb-2">Signed QR Code (Base64)</h4>
                    <div className="p-2 bg-white border rounded text-xs font-mono break-all max-h-40 overflow-auto">
                      {generatedIRN.signed_qr_code}
                    </div>
                    <Button variant="outline" size="sm" onClick={() => copyToClipboard(generatedIRN.signed_qr_code, 'Signed QR Code')}>
                      <Copy className="h-4 w-4 mr-1" />
                      Copy QR Code
                    </Button>
                  </div>
                </div>
                
                <div className="flex flex-wrap gap-4">
                  <Button variant="outline" onClick={() => downloadJSON(generatedIRN, `irn-${generatedIRN.irn}.json`)}>
                    <Download className="h-4 w-4 mr-2" />
                    Download IRN JSON
                  </Button>
                  <Button variant="outline">
                    <Barcode className="h-4 w-4 mr-2" />
                    Generate QR Image
                  </Button>
                  <Button variant="outline">
                    <FileText className="h-4 w-4 mr-2" />
                    Download PDF
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* History Tab */}
        <TabsContent value="history" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                IRN History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {irnRecords.length === 0 ? (
                <div className="text-center py-12">
                  <CreditCard className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No IRN records generated yet</p>
                  <p className="text-sm text-gray-400 mt-1">Generate your first IRN from the Generate tab</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>IRN</TableHead>
                      <TableHead>Ack No.</TableHead>
                      <TableHead>Invoice No.</TableHead>
                      <TableHead>Invoice Date</TableHead>
                      <TableHead>Value</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {irnRecords.map((record) => (
                      <TableRow key={record.id}>
                        <TableCell className="font-mono text-sm max-w-[200px] truncate">{record.irn}</TableCell>
                        <TableCell className="font-mono text-sm">{record.ack_no}</TableCell>
                        <TableCell className="font-mono text-sm">{record.invoice_number}</TableCell>
                        <TableCell>{formatDate(record.invoice_date)}</TableCell>
                        <TableCell className="font-medium">{formatCurrency(record.invoice_value)}</TableCell>
                        <TableCell>{getStatusBadge(record.status)}</TableCell>
                        <TableCell>{formatDate(record.created_at.split('T')[0])}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Button variant="ghost" size="sm" onClick={() => downloadJSON(record, `irn-${record.irn}.json`)}>
                              <Download className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => copyToClipboard(record.irn, 'IRN')}>
                              <Copy className="h-4 w-4" />
                            </Button>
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