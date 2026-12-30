import { copyToClipboard, downloadJSON, getStatusBadge } from '@/utils/files'
import { Package, Plus, Trash2 } from 'lucide-react'
import { useState, useEffect } from 'react'
import { FileText, Download, RefreshCw, CheckCircle, Truck, MapPin, MapPinCheck, AlertTriangle, Save, Copy } from 'lucide-react'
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

interface EWayBillRecord {
  id: string
  eway_bill_no: string
  eway_bill_date: string
  valid_upto: string
  gstin: string
  doc_type: string
  doc_num: string
  doc_date: string
  from_gstin: string
  to_gstin: string
  vehicle_no: string
  distance: number
  tot_inv_val: number
  status: string
  qr_code: string | null
  created_at: string
}

interface EWayBillItem {
  sl_no: number
  prd_desc: string
  hsn_code: string
  qty: number
  unit: string
  unit_price: number
  tot_amt: number
  tax_rate: number
  igst_amt: number
  cgst_amt: number
  sgst_amt: number
  cess_amt: number
}

interface EWayBillDocument {
  version: string
  gen_type: string
  doc_type: string
  doc_num: string
  doc_date: string
  from_gstin: string
  from_trd_name: string
  from_addr1: string
  from_addr2: string
  from_place: string
  from_pincode: string
  from_state_code: string
  to_gstin: string
  to_trd_name: string
  to_addr1: string
  to_addr2: string
  to_place: string
  to_pincode: string
  to_state_code: string
  trans_mode: string
  trans_id: string
  trans_name: string
  trans_doc_no: string
  trans_doc_date: string
  distance: number
  vehicle_no: string
  vehicle_type: string
  item_list: EWayBillItem[]
  tot_inv_val: number
  cgst_val: number
  sgst_val: number
  igst_val: number
  cess_val: number
}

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

export default function EWayBills() {
  const [activeTab, setActiveTab] = useState<'generate' | 'history'>('generate')
  const [loading, setLoading] = useState(false)
  const [records, setRecords] = useState<EWayBillRecord[]>([])
  const [user, setUser] = useState<any>(null)
  const [generatedEWB, setGeneratedEWB] = useState<any>(null)
  
  const [formData, setFormData] = useState({
    gstin: '',
    // From (Supplier)
    from_gstin: '',
    from_trd_name: '',
    from_addr1: '',
    from_addr2: '',
    from_place: '',
    from_pincode: '',
    from_state_code: '',
    // To (Buyer)
    to_gstin: '',
    to_trd_name: '',
    to_addr1: '',
    to_addr2: '',
    to_place: '',
    to_pincode: '',
    to_state_code: '',
    // Transporter
    trans_mode: '1',
    trans_id: '',
    trans_name: '',
    trans_doc_no: '',
    trans_doc_date: '',
    distance: 0,
    vehicle_no: '',
    vehicle_type: 'R',
    // Document
    doc_type: 'INV',
    doc_num: '',
    doc_date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '/'),
    // Items
    items: [] as EWayBillItem[],
  })

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        setFormData(prev => ({ 
          ...prev, 
          gstin: state.user.gstin || '',
          from_gstin: state.user.gstin || '',
          from_trd_name: state.user.name || '',
          from_addr1: state.user.address || '',
          from_place: state.user.city || '',
          from_pincode: state.user.pincode || '',
          from_state_code: state.user.state || '',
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
      const response = await fetch(`/api/compliance/ewaybill/records?gstin=${user?.gstin}`)
      if (response.ok) {
        const data = await response.json()
        setRecords(data)
      }
    } catch (error) {
      console.error('Error fetching E-Way Bill records:', error)
    }
  }

  const addItem = () => {
    setFormData(prev => ({
      ...prev,
      items: [...prev.items, {
        sl_no: prev.items.length + 1,
        prd_desc: '',
        hsn_code: '',
        qty: 1,
        unit: 'NOS',
        unit_price: 0,
        tot_amt: 0,
        tax_rate: 18,
        igst_amt: 0,
        cgst_amt: 0,
        sgst_amt: 0,
        cess_amt: 0,
      }]
    }))
  }

  const removeItem = (index: number) => {
    setFormData(prev => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index).map((item, i) => ({ ...item, sl_no: i + 1 }))
    }))
  }

  const updateItem = (index: number, field: keyof EWayBillItem, value: any) => {
    setFormData(prev => {
      const newItems = [...prev.items]
      const item = { ...newItems[index] }
      
      if (['qty', 'unit_price', 'tax_rate'].includes(field)) {
        item[field] = parseFloat(value) || 0
      } else {
        item[field] = value
      }
      
      // Auto-calculate totals
      const taxable = item.qty * item.unit_price
      item.tot_amt = taxable
      
      const taxAmt = taxable * (item.tax_rate / 100)
      const isInterstate = formData.from_state_code !== formData.to_state_code
      
      if (isInterstate) {
        item.igst_amt = taxAmt
        item.cgst_amt = 0
        item.sgst_amt = 0
      } else {
        item.igst_amt = 0
        item.cgst_amt = taxAmt / 2
        item.sgst_amt = taxAmt / 2
      }
      
      newItems[index] = item
      return { ...prev, items: newItems }
    })
  }

  const calculateTotals = () => {
    let totInvVal = 0
    let cgstVal = 0
    let sgstVal = 0
    let igstVal = 0
    let cessVal = 0
    
    formData.items.forEach(item => {
      totInvVal += item.tot_amt || 0
      igstVal += item.igst_amt || 0
      cgstVal += item.cgst_amt || 0
      sgstVal += item.sgst_amt || 0
      cessVal += item.cess_amt || 0
    })
    
    return { totInvVal, cgstVal, sgstVal, igstVal, cessVal }
  }

  const handleGenerateEWB = async () => {
    if (!formData.from_gstin || !formData.to_gstin || !formData.doc_num || formData.distance <= 0) {
      toast.error('Please fill From/To GSTIN, Document Number, and Distance')
      return
    }
    if (formData.items.length === 0) {
      toast.error('Add at least one item')
      return
    }

    setLoading(true)
    try {
      const totals = calculateTotals()
      
      const docData: EWayBillDocument = {
        version: '1.0',
        gen_type: '1',
        doc_type: formData.doc_type,
        doc_num: formData.doc_num,
        doc_date: formData.doc_date,
        from_gstin: formData.from_gstin,
        from_trd_name: formData.from_trd_name,
        from_addr1: formData.from_addr1,
        from_addr2: formData.from_addr2,
        from_place: formData.from_place,
        from_pincode: formData.from_pincode,
        from_state_code: formData.from_state_code,
        to_gstin: formData.to_gstin,
        to_trd_name: formData.to_trd_name,
        to_addr1: formData.to_addr1,
        to_addr2: formData.to_addr2,
        to_place: formData.to_place,
        to_pincode: formData.to_pincode,
        to_state_code: formData.to_state_code,
        trans_mode: formData.trans_mode,
        trans_id: formData.trans_id,
        trans_name: formData.trans_name,
        trans_doc_no: formData.trans_doc_no,
        trans_doc_date: formData.trans_doc_date,
        distance: formData.distance,
        vehicle_no: formData.vehicle_no,
        vehicle_type: formData.vehicle_type,
        item_list: formData.items,
        tot_inv_val: totals.totInvVal,
        cgst_val: totals.cgstVal,
        sgst_val: totals.sgstVal,
        igst_val: totals.igstVal,
        cess_val: 0,
      }

      const response = await fetch('/api/compliance/ewaybill/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gstin: formData.gstin,
          ewaybill_data: docData
        }),
      })
      
      if (!response.ok) throw new Error('Government registration unavailable. No document was issued.')
      
      const data = await response.json()
      setGeneratedEWB(data)
      fetchRecords()
      toast.success('E-Way Bill generated successfully!')
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">E-Way Bills</h1>
          <p className="text-gray-600">Generate E-Way Bills for goods movement {'>'}₹50,000</p>
        </div>
        <Badge variant="outline" className="text-sm">
          FY {getCurrentFY()}
        </Badge>
      </div>

      <Tabs defaultValue="generate" onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="generate">
            <Truck className="h-4 w-4 mr-2" />
            Generate E-Way Bill
          </TabsTrigger>
          <TabsTrigger value="history">
            <FileText className="h-4 w-4 mr-2" />
            E-Way Bill History
          </TabsTrigger>
        </TabsList>

        {/* Generate Tab */}
        <TabsContent value="generate" className="space-y-6">
          {/* From/To Details */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="h-5 w-5 text-blue-600" />
                  Consignor (From)
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="from_gstin">From GSTIN *</Label>
                  <Input
                    id="from_gstin"
                    value={formData.from_gstin}
                    onChange={(e) => setFormData({...formData, from_gstin: e.target.value.toUpperCase()})}
                    placeholder="29AAAAA0000A1Z5"
                    maxLength={15}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="from_trd_name">Trade Name *</Label>
                  <Input
                    id="from_trd_name"
                    value={formData.from_trd_name}
                    onChange={(e) => setFormData({...formData, from_trd_name: e.target.value})}
                    placeholder="Consignor Name"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="from_addr1">Address Line 1 *</Label>
                  <Input
                    id="from_addr1"
                    value={formData.from_addr1}
                    onChange={(e) => setFormData({...formData, from_addr1: e.target.value})}
                    placeholder="Building/Street"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="from_addr2">Address Line 2</Label>
                  <Input
                    id="from_addr2"
                    value={formData.from_addr2}
                    onChange={(e) => setFormData({...formData, from_addr2: e.target.value})}
                    placeholder="Area/Locality"
                  />
                </div>
                <div>
                  <Label htmlFor="from_place">City/Place *</Label>
                  <Input
                    id="from_place"
                    value={formData.from_place}
                    onChange={(e) => setFormData({...formData, from_place: e.target.value})}
                    placeholder="Bangalore"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="from_pincode">PIN Code *</Label>
                  <Input
                    id="from_pincode"
                    value={formData.from_pincode}
                    onChange={(e) => setFormData({...formData, from_pincode: e.target.value})}
                    placeholder="560001"
                    maxLength={6}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="from_state_code">State Code *</Label>
                  <Select value={formData.from_state_code} onValueChange={(v) => setFormData({...formData, from_state_code: v})}>
                    <SelectTrigger><SelectValue placeholder="Select state" /></SelectTrigger>
                    <SelectContent>
                      {['29', '27', '07', '33', '24', '36', '09', '19', '08', '12', '10'].map(code => (
                        <SelectItem key={code} value={code}>{code}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MapPinCheck className="h-5 w-5 text-green-600" />
                  Consignee (To)
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="to_gstin">To GSTIN *</Label>
                  <Input
                    id="to_gstin"
                    value={formData.to_gstin}
                    onChange={(e) => setFormData({...formData, to_gstin: e.target.value.toUpperCase()})}
                    placeholder="29AAAAA0000A1Z5"
                    maxLength={15}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="to_trd_name">Trade Name *</Label>
                  <Input
                    id="to_trd_name"
                    value={formData.to_trd_name}
                    onChange={(e) => setFormData({...formData, to_trd_name: e.target.value})}
                    placeholder="Consignee Name"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="to_addr1">Address Line 1 *</Label>
                  <Input
                    id="to_addr1"
                    value={formData.to_addr1}
                    onChange={(e) => setFormData({...formData, to_addr1: e.target.value})}
                    placeholder="Building/Street"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="to_addr2">Address Line 2</Label>
                  <Input
                    id="to_addr2"
                    value={formData.to_addr2}
                    onChange={(e) => setFormData({...formData, to_addr2: e.target.value})}
                    placeholder="Area/Locality"
                  />
                </div>
                <div>
                  <Label htmlFor="to_place">City/Place *</Label>
                  <Input
                    id="to_place"
                    value={formData.to_place}
                    onChange={(e) => setFormData({...formData, to_place: e.target.value})}
                    placeholder="Bangalore"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="to_pincode">PIN Code *</Label>
                  <Input
                    id="to_pincode"
                    value={formData.to_pincode}
                    onChange={(e) => setFormData({...formData, to_pincode: e.target.value})}
                    placeholder="560001"
                    maxLength={6}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="to_state_code">State Code *</Label>
                  <Select value={formData.to_state_code} onValueChange={(v) => setFormData({...formData, to_state_code: v})}>
                    <SelectTrigger><SelectValue placeholder="Select state" /></SelectTrigger>
                    <SelectContent>
                      {['29', '27', '07', '33', '24', '36', '09', '19', '08', '12', '10'].map(code => (
                        <SelectItem key={code} value={code}>{code}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Transport & Vehicle Details */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Truck className="h-5 w-5" />
                Transport & Vehicle Details
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
              <div>
                <Label htmlFor="gstin">Your GSTIN *</Label>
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
                <Label htmlFor="doc_type">Document Type</Label>
                <Select value={formData.doc_type} onValueChange={(v) => setFormData({...formData, doc_type: v})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INV">Invoice</SelectItem>
                    <SelectItem value="CRN">Credit Note</SelectItem>
                    <SelectItem value="DBN">Debit Note</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="doc_num">Document No. *</Label>
                <Input
                  id="doc_num"
                  value={formData.doc_num}
                  onChange={(e) => setFormData({...formData, doc_num: e.target.value.toUpperCase()})}
                  placeholder="INV-001"
                  required
                />
              </div>
              <div>
                <Label htmlFor="doc_date">Document Date *</Label>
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
                <Label htmlFor="trans_mode">Transport Mode</Label>
                <Select value={formData.trans_mode} onValueChange={(v) => setFormData({...formData, trans_mode: v})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">Road</SelectItem>
                    <SelectItem value="2">Rail</SelectItem>
                    <SelectItem value="3">Air</SelectItem>
                    <SelectItem value="4">Ship</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="trans_id">Transporter ID / Vehicle No.</Label>
                <Input
                  id="trans_id"
                  value={formData.trans_id}
                  onChange={(e) => setFormData({...formData, trans_id: e.target.value})}
                  placeholder="Transporter ID or Vehicle No."
                />
              </div>
              <div>
                <Label htmlFor="trans_name">Transporter Name</Label>
                <Input
                  id="trans_name"
                  value={formData.trans_name}
                  onChange={(e) => setFormData({...formData, trans_name: e.target.value})}
                  placeholder="Transporter Name"
                />
              </div>
              <div>
                <Label htmlFor="distance">Distance (km) *</Label>
                <Input
                  id="distance"
                  type="number"
                  min="1"
                  value={formData.distance}
                  onChange={(e) => setFormData({...formData, distance: parseFloat(e.target.value) || 0})}
                  placeholder="100"
                  required
                />
              </div>
              <div>
                <Label htmlFor="vehicle_no">Vehicle No. *</Label>
                <Input
                  id="vehicle_no"
                  value={formData.vehicle_no}
                  onChange={(e) => setFormData({...formData, vehicle_no: e.target.value.toUpperCase()})}
                  placeholder="KA01AB1234"
                  required
                />
              </div>
              <div>
                <Label htmlFor="vehicle_type">Vehicle Type</Label>
                <Select value={formData.vehicle_type} onValueChange={(v) => setFormData({...formData, vehicle_type: v})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="R">Regular</SelectItem>
                    <SelectItem value="O">Over Dimensional</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="doc_type">Doc Type</Label>
                <Select value={formData.doc_type} onValueChange={(v) => setFormData({...formData, doc_type: v})}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INV">Invoice</SelectItem>
                    <SelectItem value="CRN">Credit Note</SelectItem>
                    <SelectItem value="DBN">Debit Note</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="doc_num">Doc Number *</Label>
                <Input
                  id="doc_num"
                  value={formData.doc_num}
                  onChange={(e) => setFormData({...formData, doc_num: e.target.value.toUpperCase()})}
                  placeholder="INV-001"
                  required
                />
              </div>
              <div>
                <Label htmlFor="doc_date">Doc Date *</Label>
                <Input
                  id="doc_date"
                  type="text"
                  value={formData.doc_date}
                  onChange={(e) => setFormData({...formData, doc_date: e.target.value})}
                  placeholder="DD/MM/YYYY"
                  required
                />
              </div>
            </CardContent>
          </Card>

          {/* Items */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Package className="h-5 w-5" />
                Items
              </CardTitle>
              <Button variant="outline" size="sm" onClick={addItem}>
                <Plus className="h-4 w-4 mr-2" />
                Add Item
              </Button>
            </CardHeader>
            <CardContent>
              {formData.items.length === 0 ? (
                <div className="text-center py-8">
                  <Package className="h-12 w-12 text-gray-300 mx-auto mb-4" />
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
                          <TableHead className="text-right">Qty</TableHead>
                          <TableHead className="text-right">Unit</TableHead>
                          <TableHead className="text-right">Rate</TableHead>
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
                                placeholder="Product Description"
                                className="w-full"
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                value={item.hsn_code}
                                onChange={(e) => updateItem(index, 'hsn_code', e.target.value)}
                                placeholder="HSN"
                                className="w-[100px]"
                              />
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
                              {formatCurrency(item.tot_amt || item.qty * item.unit_price)}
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
                              {formatCurrency((item.tot_amt || item.qty * item.unit_price) + item.igst_amt + item.cgst_amt + item.sgst_amt + item.cess_amt)}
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
                      <p className="text-sm text-muted-foreground">Total Value</p>
                      <p className="text-xl font-bold">{formatCurrency(calculateTotals().totInvVal)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm text-muted-foreground">Total Tax</p>
                      <p className="text-xl font-bold text-blue-600">{formatCurrency(calculateTotals().igstVal + calculateTotals().cgstVal + calculateTotals().sgstVal)}</p>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Generate E-Way Bill */}
          <Card>
            <CardHeader>
              <CardTitle>Generate E-Way Bill</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-4">
              <Button 
                onClick={handleGenerateEWB} 
                disabled={loading || formData.items.length === 0 || !formData.from_gstin || !formData.to_gstin || formData.distance <= 0}
                className="bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700"
                style={{ fontSize: '1.1rem', padding: '1rem 2rem' }}
              >
                {loading ? (
                  <> <span className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></span> Generating E-Way Bill... </> 
                ) : (
                  <> <Truck className="h-5 w-5 mr-2" /> Generate E-Way Bill </> 
                )}
              </Button>
              <Button variant="outline" onClick={() => {
                const totals = calculateTotals()
                const docData = { ...formData, ...calculateTotals() }
                downloadJSON(docData, `ewaybill-${formData.doc_num}.json`)
              }} disabled={formData.items.length === 0}>
                <Download className="h-4 w-4 mr-2" />
                Download JSON
              </Button>
            </CardContent>
          </Card>

          {/* Generated EWB Display */}
          {generatedEWB && (
            <Card className="bg-green-50 border-green-200">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-green-800">
                  <CheckCircle className="h-5 w-5" />
                  E-Way Bill Generated Successfully
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="p-4 bg-white border rounded-lg">
                    <p className="text-sm text-muted-foreground">E-Way Bill No.</p>
                    <div className="font-mono font-bold text-lg break-all">{generatedEWB.eway_bill_no}</div>
                    <Button variant="ghost" size="sm" onClick={() => copyToClipboard(generatedEWB.eway_bill_no, 'E-Way Bill No.')}>
                      <Copy className="h-4 w-4 mr-1" />
                      Copy
                    </Button>
                  </div>
                  <div className="p-4 bg-white border rounded-lg">
                    <p className="text-sm text-muted-foreground">Generated Date</p>
                    <div className="font-bold">{generatedEWB.eway_bill_date}</div>
                  </div>
                  <div className="p-4 bg-white border rounded-lg">
                    <p className="text-sm text-muted-foreground">Valid Upto</p>
                    <div className="font-bold">{generatedEWB.valid_upto}</div>
                  </div>
                  <div className="p-4 bg-white border rounded-lg">
                    <p className="text-sm text-muted-foreground">Distance</p>
                    <div className="font-bold">{formData.distance} km</div>
                  </div>
                </div>
                
                <Separator />
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <h4 className="font-medium mb-2">Vehicle Details</h4>
                    <div className="p-2 bg-white border rounded text-sm">
                      Vehicle: {formData.vehicle_no} ({formData.vehicle_type === 'R' ? 'Regular' : 'Over Dimensional'})<br/>
                      Transporter: {formData.trans_name || 'Self'}<br/>
                      Mode: {formData.trans_mode === '1' ? 'Road' : formData.trans_mode === '2' ? 'Rail' : 'Air'}
                    </div>
                  </div>
                  <div>
                    <h4 className="font-medium mb-2">QR Code (Base64)</h4>
                    <div className="p-2 bg-white border rounded text-xs font-mono break-all max-h-40 overflow-auto">
                      {generatedEWB.qr_code || 'Not available'}
                    </div>
                    <Button variant="outline" size="sm" onClick={() => copyToClipboard(generatedEWB.qr_code || '', 'QR Code')}>
                      <Copy className="h-4 w-4 mr-1" />
                      Copy QR Code
                    </Button>
                  </div>
                </div>
                
                <div className="flex flex-wrap gap-4">
                  <Button variant="outline" onClick={() => downloadJSON(generatedEWB, `ewaybill-${generatedEWB.eway_bill_no}.json`)}>
                    <Download className="h-4 w-4 mr-2" />
                    Download JSON
                  </Button>
                  <Button variant="outline">
                    <MapPinCheck className="h-4 w-4 mr-2" />
                    Print E-Way Bill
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
                E-Way Bill History
              </CardTitle>
            </CardHeader>
            <CardContent>
              {records.length === 0 ? (
                <div className="text-center py-12">
                  <Truck className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No E-Way Bills generated yet</p>
                  <p className="text-sm text-gray-400 mt-1">Generate your first E-Way Bill from the Generate tab</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>E-Way Bill No.</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Valid Upto</TableHead>
                      <TableHead>From → To</TableHead>
                      <TableHead>Vehicle</TableHead>
                      <TableHead>Distance</TableHead>
                      <TableHead>Value</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {records.map((record) => (
                      <TableRow key={record.id}>
                        <TableCell className="font-mono text-sm max-w-[200px] truncate">{record.eway_bill_no}</TableCell>
                        <TableCell>{formatDate(record.eway_bill_date)}</TableCell>
                        <TableCell>{formatDate(record.valid_upto)}</TableCell>
                        <TableCell>
                          <div className="text-sm">{record.from_gstin?.slice(0, 10)}...</div>
                          <div className="text-xs text-muted-foreground">→</div>
                          <div className="text-sm">{record.to_gstin?.slice(0, 10)}...</div>
                        </TableCell>
                        <TableCell className="font-mono text-sm">{record.vehicle_no}</TableCell>
                        <TableCell>{record.distance} km</TableCell>
                        <TableCell className="font-medium">{formatCurrency(record.tot_inv_val)}</TableCell>
                        <TableCell>{getStatusBadge(record.status)}</TableCell>
                        <TableCell>{formatDate(record.created_at.split('T')[0])}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Button variant="ghost" size="sm" onClick={() => downloadJSON(record, `ewaybill-${record.eway_bill_no}.json`)}>
                              <Download className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => copyToClipboard(record.eway_bill_no, 'E-Way Bill No.')}>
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