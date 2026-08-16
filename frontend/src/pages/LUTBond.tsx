import { useState, useEffect } from 'react'
import { 
  FileText, Download, Upload, Plus, Trash2, Eye, 
  RefreshCw, CheckCircle, XCircle, AlertTriangle, 
  Shield, CreditCard, Calendar, DollarSign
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

interface LUTBondRecord {
  id: string
  entity_id: string
  gstin: string
  type: string
  financial_year: string
  bond_number: string | null
  bond_amount: number
  bank_guarantee: Record<string, any> | null
  status: string
  arn: string | null
  arn_date: string | null
  valid_from: string
  valid_upto: string
  created_at: string
  updated_at: string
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

export default function LUTBond() {
  const [activeTab, setActiveTab] = useState<'create' | 'records'>('create')
  const [loading, setLoading] = useState(false)
  const [records, setRecords] = useState<LUTBondRecord[]>([])
  const [user, setUser] = useState<any>(null)
  
  const [formData, setFormData] = useState({
    entity_id: '',
    gstin: '',
    type: 'LUT',
    financial_year: getCurrentFY(),
    bond_number: '',
    bond_amount: 0,
    bank_guarantee: null,
    status: 'draft',
    valid_from: new Date().toISOString().split('T')[0],
    valid_upto: new Date(new Date().getFullYear() + 1, 2, 31).toISOString().split('T')[0],
  })

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        fetchRecords()
        setFormData(prev => ({ ...prev, entity_id: state.user.id || '', gstin: state.user.gstin || '' }))
      }
    })
    return unsubscribe
  }, [])

  const fetchRecords = async () => {
    try {
      const response = await fetch(`/api/compliance/lut-bond/records?entity_id=${user?.id}`)
      if (response.ok) {
        const data = await response.json()
        setRecords(data)
      }
    } catch (error) {
      console.error('Error fetching records:', error)
    }
  }

  const handleCreate = async () => {
    if (!formData.gstin || !formData.financial_year || !formData.type) {
      toast.error('Please fill all required fields')
      return
    }
    if (formData.type === 'Bond' && formData.bond_amount <= 0) {
      toast.error('Enter bond amount for Bond type')
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/compliance/lut-bond/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })
      
      if (!response.ok) throw new Error('Creation failed')
      
      const data = await response.json()
      toast.success(`${formData.type} created successfully!`)
      fetchRecords()
      setFormData({
        entity_id: user?.id || '',
        gstin: user?.gstin || '',
        type: 'LUT',
        financial_year: getCurrentFY(),
        bond_number: '',
        bond_amount: 0,
        bank_guarantee: null,
        status: 'draft',
        valid_from: new Date().toISOString().split('T')[0],
        valid_upto: new Date(new Date().getFullYear() + 1, 2, 31).toISOString().split('T')[0],
      })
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
      submitted: 'default',
      accepted: 'default',
      rejected: 'destructive',
      expired: 'secondary',
    }
    return <Badge variant={variants[status] || 'secondary'}>{status.toUpperCase()}</Badge>
  }

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        fetchRecords()
        setFormData(prev => ({ ...prev, entity_id: state.user.id || '', gstin: state.user.gstin || '' }))
      }
    })
    return unsubscribe
  }, [])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">LUT / Bond Management</h1>
          <p className="text-gray-600">Manage Letter of Undertaking and Bond for export without payment of tax</p>
        </div>
        <Badge variant="outline" className="text-sm">
          FY {getCurrentFY()}
        </Badge>
      </div>

      <Tabs defaultValue="create" onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="create">
            <Plus className="h-4 w-4 mr-2" />
            Create LUT/Bond
          </TabsTrigger>
          <TabsTrigger value="records">
            <FileText className="h-4 w-4 mr-2" />
            Records
          </TabsTrigger>
        </TabsList>

        {/* Create Tab */}
        <TabsContent value="create" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-5 w-5" />
                Create LUT / Bond
              </CardTitle>
              <CardDescription>
                Letter of Undertaking (LUT) for exports without payment of tax. 
                Bond required if not eligible for LUT.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <form onSubmit={(e) => { e.preventDefault(); handleCreate(); }} className="space-y-6 max-w-2xl">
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
                    <Label htmlFor="type">Type *</Label>
                    <Select value={formData.type} onValueChange={(v) => setFormData({...formData, type: v})}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="LUT">LUT - Letter of Undertaking</SelectItem>
                        <SelectItem value="Bond">Bond (with Bank Guarantee)</SelectItem>
                      </SelectContent>
                    </Select>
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
                </div>

                {formData.type === 'Bond' && (
                  <Card className="border-amber-200 bg-amber-50">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-amber-800">
                        <CreditCard className="h-5 w-5" />
                        Bond Details (Required for Bond type)
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor="bond_number">Bond Number</Label>
                        <Input
                          id="bond_number"
                          value={formData.bond_number}
                          onChange={(e) => setFormData({...formData, bond_number: e.target.value})}
                          placeholder="BND-001"
                        />
                      </div>
                      <div>
                        <Label htmlFor="bond_amount">Bond Amount (₹) *</Label>
                        <Input
                          id="bond_amount"
                          type="number"
                          step="0.01"
                          value={formData.bond_amount}
                          onChange={(e) => setFormData({...formData, bond_amount: parseFloat(e.target.value) || 0})}
                          placeholder="1000000"
                          required
                        />
                      </div>
                    </CardContent>
                  </Card>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="valid_from">Valid From *</Label>
                    <Input
                      id="valid_from"
                      type="date"
                      value={formData.valid_from}
                      onChange={(e) => setFormData({...formData, valid_from: e.target.value})}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="valid_upto">Valid Upto *</Label>
                    <Input
                      id="valid_upto"
                      type="date"
                      value={formData.valid_upto}
                      onChange={(e) => setFormData({...formData, valid_upto: e.target.value})}
                      required
                    />
                  </div>
                </div>

                {formData.type === 'Bond' && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <CreditCard className="h-5 w-5" />
                        Bank Guarantee Details
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <Label htmlFor="bg_bank_name">Bank Name</Label>
                        <Input
                          id="bg_bank_name"
                          value={formData.bank_guarantee?.bank_name || ''}
                          onChange={(e) => setFormData({...formData, bank_guarantee: {...formData.bank_guarantee || {}, bank_name: e.target.value}})}
                          placeholder="Bank Name"
                        />
                      </div>
                      <div>
                        <Label htmlFor="bg_guarantee_no">Guarantee Number</Label>
                        <Input
                          id="bg_guarantee_no"
                          value={formData.bank_guarantee?.guarantee_number || ''}
                          onChange={(e) => setFormData({...formData, bank_guarantee: {...formData.bank_guarantee || {}, guarantee_number: e.target.value}})}
                          placeholder="BG Number"
                        />
                      </div>
                      <div>
                        <Label htmlFor="bg_amount">Guarantee Amount (₹)</Label>
                        <Input
                          id="bg_amount"
                          type="number"
                          step="0.01"
                          value={formData.bank_guarantee?.amount || 0}
                          onChange={(e) => setFormData({...formData, bank_guarantee: {...formData.bank_guarantee || {}, amount: parseFloat(e.target.value) || 0}})}
                          placeholder="Guarantee Amount"
                        />
                      </div>
                      <div>
                        <Label htmlFor="bg_valid_upto">Valid Upto</Label>
                        <Input
                          id="bg_valid_upto"
                          type="date"
                          value={formData.bank_guarantee?.valid_upto || ''}
                          onChange={(e) => setFormData({...formData, bank_guarantee: {...formData.bank_guarantee || {}, valid_upto: e.target.value}})}
                        />
                      </div>
                    </CardContent>
                  </Card>
                )}
              </form>

              <Button 
                type="submit" 
                disabled={loading}
                className="w-full md:w-auto bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700"
                style={{ fontSize: '1.1rem', padding: '1rem 2rem' }}
              >
                {loading ? (
                  <> <span className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></span> Creating... </> 
                ) : (
                  <> <Shield className="h-5 w-5 mr-2" /> Create {formData.type} </> 
                )}
              </Button>
            </CardContent>
          </Card>

          {/* LUT vs Bond Comparison */}
          <Card>
            <CardHeader>
              <CardTitle>LUT vs Bond - Quick Guide</CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Criteria</TableHead>
                    <TableHead>LUT (Letter of Undertaking)</TableHead>
                    <TableHead>Bond</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[
                    { criteria: 'Eligibility', lut: 'All registered persons (except notified)', bond: 'If not eligible for LUT' },
                    { criteria: 'Validity', lut: 'Financial year (Apr-Mar)', bond: 'As per bond terms' },
                    { criteria: 'Security', lut: 'No security required', bond: 'Bank guarantee (15% of bond amount)' },
                    { criteria: 'Filing', lut: 'Online in RFD-11', bond: 'Online + physical bond copy' },
                    { criteria: 'Penalty', lut: 'Interest + penalty if misused', bond: 'Bank guarantee encashment' },
                  ].map((row, i) => (
                    <TableRow key={i}>
                      <TableCell className="font-medium">{row.criteria}</TableCell>
                      <TableCell className="text-green-600">{row.lut}</TableCell>
                      <TableCell className="text-blue-600">{row.bond}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Records Tab */}
        <TabsContent value="records" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                LUT / Bond Records
              </CardTitle>
            </CardHeader>
            <CardContent>
              {records.length === 0 ? (
                <div className="text-center py-12">
                  <Shield className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No LUT/Bond records yet</p>
                  <p className="text-sm text-gray-400 mt-1">Create your first LUT/Bond from the Create tab</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Type</TableHead>
                      <TableHead>GSTIN</TableHead>
                      <TableHead>FY</TableHead>
                      <TableHead>Bond No.</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Validity</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {records.map((record) => (
                      <TableRow key={record.id}>
                        <TableCell>
                          <Badge variant={record.type === 'LUT' ? 'default' : 'secondary'}>
                            {record.type}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-sm">{record.gstin}</TableCell>
                        <TableCell>{record.financial_year}</TableCell>
                        <TableCell className="font-mono text-sm">{record.bond_number || '-'}</TableCell>
                        <TableCell className="font-medium">{formatCurrency(record.bond_amount)}</TableCell>
                        <TableCell>
                          <div>{formatDate(record.valid_from)}</div>
                          <div className="text-xs text-muted-foreground">to {formatDate(record.valid_upto)}</div>
                        </TableCell>
                        <TableCell>{getStatusBadge(record.status)}</TableCell>
                        <TableCell>{formatDate(record.created_at.split('T')[0])}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Button variant="ghost" size="sm" onClick={() => downloadJSON(record, `lut-bond-${record.type.toLowerCase()}-${record.gstin}.json`)}>
                              <Download className="h-4 w-4" />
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