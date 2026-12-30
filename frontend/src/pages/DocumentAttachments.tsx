import { CheckCircle } from 'lucide-react'
import { useState, useEffect } from 'react'
import { FileText, Download, Upload, Plus, Trash2, Eye, Paperclip, Filter, Search, AlertTriangle } from 'lucide-react'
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
import { formatDate, formatCurrency } from '@/utils/gstCalculation'

interface DocumentAttachment {
  id: string
  transaction_type: string
  transaction_id: string
  file_name: string
  file_type: string
  file_size: number
  description: string | null
  uploaded_at: string
  uploaded_by: string | null
}

const transactionTypes = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'gstr1', label: 'GSTR-1' },
  { value: 'gstr3b', label: 'GSTR-3B' },
  { value: 'gstr9', label: 'GSTR-9' },
  { value: 'tds', label: 'TDS Return' },
  { value: 'itr', label: 'ITR Filing' },
  { value: 'ewaybill', label: 'E-Way Bill' },
  { value: 'einvoice', label: 'E-Invoice' },
]

export default function DocumentAttachments() {
  const [activeTab, setActiveTab] = useState<'upload' | 'browse'>('upload')
  const [loading, setLoading] = useState(false)
  const [attachments, setAttachments] = useState<DocumentAttachment[]>([])
  const [user, setUser] = useState<any>(null)
  const [filterType, setFilterType] = useState<string>('all')
  const [filterTransaction, setFilterTransaction] = useState<string>('')
  
  const [uploadForm, setUploadForm] = useState({
    transaction_type: 'expense',
    transaction_id: '',
    file: null as File | null,
    description: '',
  })

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
      }
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    if (user?.id) fetchAttachments()
  }, [user?.id])

  const fetchAttachments = async () => {
    try {
      // Fetch from all transaction types
      const response = await fetch(`/api/compliance/attachments/list?user_id=${user?.id}`)
      if (response.ok) {
        const data = await response.json()
        setAttachments(data)
      }
    } catch (error) {
      console.error('Error fetching attachments:', error)
    }
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setUploadForm(prev => ({ ...prev, file }))
    }
  }

  const manage = async (doc: DocumentAttachment, action: 'Preview' | 'Download' | 'Delete') => {
    if (action === 'Delete' && !window.confirm('Delete ' + doc.file_name + '?')) return
    try {
      const response = await fetch('/api/compliance/attachments/' + doc.id + '?user_id=' + encodeURIComponent(user.id),
        { method: action === 'Delete' ? 'DELETE' : 'GET' })
      if (!response.ok) throw new Error()
      if (action === 'Delete') {
        await fetchAttachments()
        return
      }
      const file = await response.blob()
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      if (action === 'Preview' && ['image/png', 'image/jpeg', 'application/pdf', 'application/json'].includes(file.type)) {
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
      } else {
        link.download = doc.file_name
      }
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch {
      toast.error(action + ' failed')
    }
  }

  const handleUpload = async () => {
    if (!uploadForm.file || !uploadForm.transaction_type || !uploadForm.transaction_id) {
      toast.error('Please fill all required fields and select a file')
      return
    }

    // Validate file type
    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/json']
    if (!allowedTypes.includes(uploadForm.file.type)) {
      toast.error('File type not allowed. Use PDF, JPG, PNG, XLSX, or JSON')
      return
    }

    // Validate file size (max 10MB)
    if (uploadForm.file.size > 10 * 1024 * 1024) {
      toast.error('File size exceeds 10MB limit')
      return
    }

    setLoading(true)
    try {
      const base64 = await fileToBase64(uploadForm.file)
      
      const response = await fetch('/api/compliance/attachments/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transaction_type: uploadForm.transaction_type,
          transaction_id: uploadForm.transaction_id,
          file_name: uploadForm.file.name,
          file_type: uploadForm.file.type,
          file_data: base64,
          description: uploadForm.description,
          uploaded_by: user?.id,
        }),
      })
      
      if (!response.ok) throw new Error('Upload failed')
      
      const data = await response.json()
      toast.success('Attachment uploaded successfully!')
      fetchAttachments()
      
      setUploadForm({
        transaction_type: 'expense',
        transaction_id: '',
        file: null,
        description: '',
      })
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.readAsDataURL(file)
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = reject
    })
  }

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
  }

  const getFileIcon = (fileType: string) => {
    if (fileType.includes('pdf')) return '📄'
    if (fileType.includes('image')) return '🖼️'
    if (fileType.includes('spreadsheet') || fileType.includes('excel')) return '📊'
    if (fileType.includes('json')) return '📋'
    return '📎'
  }

  const filteredAttachments = attachments.filter(a => {
    const typeMatch = filterType === 'all' || a.transaction_type === filterType
    const transactionMatch = !filterTransaction || a.transaction_id.includes(filterTransaction)
    return typeMatch && transactionMatch
  })



  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Document Attachments</h1>
          <p className="text-gray-600">Attach supporting documents to transactions for audit trail</p>
        </div>
      </div>

      <Tabs defaultValue="upload" onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="upload">
            <Upload className="h-4 w-4 mr-2" />
            Upload Document
          </TabsTrigger>
          <TabsTrigger value="browse">
            <FileText className="h-4 w-4 mr-2" />
            Browse Attachments
          </TabsTrigger>
        </TabsList>

        {/* Upload Tab */}
        <TabsContent value="upload" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Upload className="h-5 w-5" />
                Upload New Document
              </CardTitle>
              <CardDescription>
                Supported: PDF, JPG, PNG, XLSX, JSON (Max 10MB)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="transaction_type">Transaction Type *</Label>
                  <Select value={uploadForm.transaction_type} onValueChange={(v) => setUploadForm({...uploadForm, transaction_type: v})}>
                    <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                    <SelectContent>
                      {transactionTypes.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="transaction_id">Transaction ID *</Label>
                  <Input
                    id="transaction_id"
                    value={uploadForm.transaction_id}
                    onChange={(e) => setUploadForm({...uploadForm, transaction_id: e.target.value})}
                    placeholder="e.g., exp_1234567890_abc123"
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="description">Description</Label>
                  <Input
                    id="description"
                    value={uploadForm.description}
                    onChange={(e) => setUploadForm({...uploadForm, description: e.target.value})}
                    placeholder="Invoice, Receipt, Contract, etc."
                  />
                </div>
              </div>

              <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
                <Paperclip className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.xlsx,.json"
                  onChange={handleFileSelect}
                  className="hidden"
                  id="attachment-file"
                />
                <Button 
                  variant="outline" 
                  onClick={() => document.getElementById('attachment-file')?.click()}
                  className="w-full"
                  disabled={loading}
                >
                  {uploadForm.file ? (
                    <> <CheckCircle className="h-4 w-4 mr-2 text-green-600" /> {uploadForm.file.name} ({formatFileSize(uploadForm.file.size)}) </> 
                  ) : (
                    <> <Paperclip className="h-4 w-4 mr-2" /> Select File (PDF, JPG, PNG, XLSX, JSON - Max 10MB) </> 
                  )}
                </Button>
                {uploadForm.file && (
                  <p className="text-sm text-green-600 mt-2">{uploadForm.file.name} • {formatFileSize(uploadForm.file.size)}</p>
                )}
              </div>

              <Button 
                onClick={handleUpload} 
                disabled={loading || !uploadForm.file || !uploadForm.transaction_type || !uploadForm.transaction_id}
                className="w-full md:w-auto"
              >
                {loading ? (
                  <> <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span> Uploading... </> 
                ) : (
                  <> <Upload className="h-4 w-4 mr-2" /> Upload Document </> 
                )}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Browse Tab */}
        <TabsContent value="browse" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                All Attachments
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-4 mb-4">
                <Select value={filterType} onValueChange={setFilterType} className="w-[180px]">
                  <SelectTrigger><SelectValue placeholder="Filter by type" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    {transactionTypes.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Input
                  placeholder="Search Transaction ID..."
                  value={filterTransaction}
                  onChange={(e) => setFilterTransaction(e.target.value)}
                  className="w-[250px]"
                />
              </div>

              {filteredAttachments.length === 0 ? (
                <div className="text-center py-12">
                  <FileText className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No attachments found</p>
                  <p className="text-sm text-gray-400 mt-1">Upload your first document or adjust filters</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>File</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Transaction</TableHead>
                      <TableHead>Transaction ID</TableHead>
                      <TableHead>Size</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead>Uploaded</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredAttachments.map((attachment) => (
                      <TableRow key={attachment.id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <span className="text-2xl">{getFileIcon(attachment.file_type)}</span>
                            <div>
                              <p className="font-medium truncate max-w-[200px]">{attachment.file_name}</p>
                              <p className="text-xs text-muted-foreground">{attachment.file_type}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{transactionTypes.find(t => t.value === attachment.transaction_type)?.label || attachment.transaction_type}</Badge>
                        </TableCell>
                        <TableCell>{attachment.transaction_id.slice(0, 20)}...</TableCell>
                        <TableCell className="font-mono text-sm">{attachment.transaction_id}</TableCell>
                        <TableCell className="text-right">{formatFileSize(attachment.file_size)}</TableCell>
                        <TableCell className="text-sm text-muted-foreground max-w-[200px] truncate">
                          {attachment.description || '-'}
                        </TableCell>
                        <TableCell>{formatDate(attachment.uploaded_at.split('T')[0])}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Button variant="ghost" size="sm" onClick={() => manage(attachment, 'Preview')}>
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => manage(attachment, 'Download')}>
                              <Download className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => manage(attachment, 'Delete')}>
                              <Trash2 className="h-4 w-4 text-red-600" />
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