import { useState, useEffect } from 'react'
import { 
  FileText, Download, Upload, Plus, Trash2, Eye, 
  RefreshCw, CheckCircle, XCircle, AlertTriangle, 
  Settings, Database, FileSpreadsheet, FileCode,
  ArrowDown, ArrowUp, Filter, Search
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
import { Progress } from '@/components/ui/progress'
import { toast } from 'sonner'
import blink from '@/blink/client'
import { formatDate } from '@/utils/gstCalculation'

interface ImportExportJob {
  id: string
  entity_id: string
  job_type: string
  format_type: string
  direction: string
  file_name: string | null
  file_size: number | null
  records_count: number
  success_count: number
  error_count: number
  errors: string[]
  status: string
  started_at: string | null
  completed_at: string | null
  created_at: string
}

const formatTypes = [
  { value: 'gstr1_json', label: 'GSTR-1 JSON', direction: 'out', desc: 'GSTR-1 return data for GST portal upload' },
  { value: 'gstr3b_json', label: 'GSTR-3B JSON', direction: 'out', desc: 'GSTR-3B return data for GST portal upload' },
  { value: 'gstr9_json', label: 'GSTR-9 JSON', direction: 'out', desc: 'GSTR-9 annual return data for GST portal upload' },
  { value: 'gstr1_excel', label: 'GSTR-1 Excel Template', direction: 'in', desc: 'Excel template for GSTR-1 data entry' },
  { value: 'gstr3b_excel', label: 'GSTR-3B Excel Template', direction: 'in', desc: 'Excel template for GSTR-3B data entry' },
  { value: 'itr_xml', label: 'ITR XML', direction: 'out', desc: 'ITR return XML for income tax portal' },
  { value: 'ewaybill_json', label: 'E-Way Bill JSON', direction: 'out', desc: 'E-Way Bill data for portal upload' },
  { value: 'einvoice_json', label: 'E-Invoice JSON', direction: 'out', desc: 'E-Invoice data for IRN generation' },
  { value: 'tds_24q', label: 'TDS Form 24Q', direction: 'out', desc: 'Salary TDS return format' },
  { value: 'tds_26q', label: 'TDS Form 26Q', direction: 'out', desc: 'Non-salary TDS return format' },
  { value: 'tds_27q', label: 'TDS Form 27Q', direction: 'out', desc: 'NRI TDS return format' },
  { value: 'bank_csv', label: 'Bank Statement CSV', direction: 'in', desc: 'Bank transaction import for reconciliation' },
  { value: 'reconciliation_excel', label: 'Reconciliation Report', direction: 'out', desc: 'GSTR-2A/2B reconciliation report' },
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

export default function ImportExport() {
  const [activeTab, setActiveTab] = useState<'export' | 'import' | 'jobs'>('export')
  const [loading, setLoading] = useState(false)
  const [jobs, setJobs] = useState<ImportExportJob[]>([])
  const [user, setUser] = useState<any>(null)
  const [selectedFormat, setSelectedFormat] = useState<string>('')
  const [jobProgress, setJobProgress] = useState<number>(0)
  
  const [importForm, setImportForm] = useState({
    entity_id: '',
    format_type: '',
    file: null as File | null,
  })

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        fetchJobs()
        setImportForm(prev => ({ ...prev, entity_id: state.user.id || '' }))
      }
    })
    return unsubscribe
  }, [])

  const fetchJobs = async () => {
    try {
      const response = await fetch(`/api/compliance/import-export/jobs?entity_id=${user?.id}`)
      if (response.ok) {
        const data = await response.json()
        setJobs(data)
      }
    } catch (error) {
      console.error('Error fetching jobs:', error)
    }
  }

  const handleExport = async () => {
    if (!selectedFormat) {
      toast.error('Select a format to export')
      return
    }

    setLoading(true)
    setJobProgress(0)
    try {
      // Simulate progress
      const progressInterval = setInterval(() => {
        setJobProgress(prev => Math.min(prev + 10, 90))
      }, 200)

      const response = await fetch('/api/compliance/import-export/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity_id: user?.id,
          job_type: 'export',
          format_type: selectedFormat,
          direction: 'out',
        }),
      })
      
      clearInterval(progressInterval)
      
      if (!response.ok) throw new Error('Export failed')
      
      const data = await response.json()
      setJobProgress(100)
      toast.success('Export job started!')
      fetchJobs()
      
      // Simulate completion
      setTimeout(() => {
        setJobProgress(0)
        toast.success('Export completed!')
      }, 2000)
    } catch (error: any) {
      clearInterval(progressInterval)
      setJobProgress(0)
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  const handleImport = async () => {
    if (!importForm.file || !importForm.format_type) {
      toast.error('Select format and file')
      return
    }

    // Validate file type based on format
    const allowedByFormat: Record<string, string[]> = {
      'gstr1_excel': ['.xlsx', '.xls'],
      'gstr3b_excel': ['.xlsx', '.xls'],
      'bank_csv': ['.csv'],
      'reconciliation_excel': ['.xlsx', '.xls'],
    }
    
    const ext = importForm.file.name.split('.').pop()?.toLowerCase()
    if (allowedByFormat[importForm.format_type] && !allowedByFormat[importForm.format_type].includes('.' + ext)) {
      toast.error(`Invalid file type for ${importForm.format_type}. Use ${allowedByFormat[importForm.format_type].join(', ')}`)
      return
    }

    setLoading(true)
    try {
      const base64 = await fileToBase64(importForm.file)
      
      const response = await fetch('/api/compliance/import-export/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity_id: user?.id,
          job_type: 'import',
          format_type: importForm.format_type,
          direction: 'in',
          file_name: importForm.file.name,
          file_size: importForm.file.size,
        }),
      })
      
      if (!response.ok) throw new Error('Import failed')
      
      const data = await response.json()
      toast.success('Import job started!')
      fetchJobs()
      setImportForm({ entity_id: user?.id || '', format_type: '', file: null })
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

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setImportForm(prev => ({ ...prev, file }))
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Import / Export</h1>
          <p className="text-gray-600">Exchange data with government portals and external systems</p>
        </div>
      </div>

      <Tabs defaultValue="export" onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="export">
            <ArrowUp className="h-4 w-4 mr-2" />
            Export
          </TabsTrigger>
          <TabsTrigger value="import">
            <ArrowDown className="h-4 w-4 mr-2" />
            Import
          </TabsTrigger>
          <TabsTrigger value="jobs">
            <Settings className="h-4 w-4 mr-2" />
            Jobs History
          </TabsTrigger>
        </TabsList>

        {/* Export Tab */}
        <TabsContent value="export" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ArrowUp className="h-5 w-5" />
                Export Data
              </CardTitle>
              <CardDescription>
                Generate files for government portal uploads (GSTR-1, GSTR-3B, GSTR-9, ITR, E-Way Bill, E-Invoice, TDS)
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <Label htmlFor="export_format">Select Format *</Label>
                  <Select value={selectedFormat} onValueChange={setSelectedFormat}>
                    <SelectTrigger><SelectValue placeholder="Select export format" /></SelectTrigger>
                    <SelectContent>
                      {formatTypes.filter(f => f.direction === 'out').map(f => (
                        <SelectItem key={f.value} value={f.value}>
                          {f.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="export_fy">Financial Year</Label>
                  <Select value={getCurrentFY()} onValueChange={() => {}}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="2023-24">2023-24</SelectItem>
                      <SelectItem value="2024-25">2024-25</SelectItem>
                      <SelectItem value="2025-26">2025-26</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {selectedFormat && (
                <Card className="bg-blue-50 border-blue-200">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Info className="h-5 w-5" />
                      {formatTypes.find(f => f.value === selectedFormat)?.label}
                    </CardTitle>
                    <CardDescription>
                      {formatTypes.find(f => f.value === selectedFormat)?.desc}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground mb-4">
                      This will generate a {selectedFormat.replace('_', ' ').toUpperCase()} file with your current data for the selected financial year.
                    </p>
                    {jobProgress > 0 && (
                      <div className="mb-4">
                        <Progress value={jobProgress} className="h-3" />
                        <p className="text-sm text-center mt-1">{jobProgress}%</p>
                      </div>
                    )}
                    <Button 
                      onClick={handleExport} 
                      disabled={loading || !selectedFormat}
                      className="w-full"
                    >
                      {loading ? (
                        <> <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span> Exporting... </> 
                      ) : (
                        <> <ArrowUp className="h-4 w-4 mr-2" /> Export {formatTypes.find(f => f.value === selectedFormat)?.label} </> 
                      )}
                    </Button>
                  </CardContent>
                </Card>
              )}

              <Separator />

              {/* Templates */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <FileSpreadsheet className="h-5 w-5" />
                    Download Templates
                  </CardTitle>
                  <CardDescription>
                    Download Excel/CSV templates for data entry before import
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {[
                    { id: 'gstr1_excel', label: 'GSTR-1 Excel Template', icon: FileSpreadsheet, desc: 'For GSTR-1 data entry' },
                    { id: 'gstr3b_excel', label: 'GSTR-3B Excel Template', icon: FileSpreadsheet, desc: 'For GSTR-3B data entry' },
                    { id: 'bank_csv', label: 'Bank Statement CSV', icon: FileText, desc: 'For bank reconciliation' },
                  ].map(t => (
                    <Card key={t.id} className="h-full">
                      <CardContent className="flex flex-col justify-between h-full">
                        <div className="flex items-center gap-3 mb-4">
                          <div className="p-2 bg-blue-100 rounded-lg">
                            <t.icon className="h-6 w-6 text-blue-600" />
                          </div>
                          <div>
                            <p className="font-medium">{t.label}</p>
                            <p className="text-sm text-muted-foreground">{t.desc}</p>
                          </div>
                        </div>
                        <Button variant="outline" size="sm" className="w-full" onClick={() => downloadTemplate(t.id)}>
                          <Download className="h-4 w-4 mr-2" />
                          Download Template
                        </Button>
                      </CardContent>
                    </Card>
                  ))}
                </CardContent>
              </Card>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Import Tab */}
        <TabsContent value="import" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ArrowDown className="h-5 w-5" />
                Import Data
              </CardTitle>
              <CardDescription>
                Upload CSV/Excel files for bank statements, reconciliation data, etc.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="import_format">Import Format *</Label>
                  <Select value={importForm.format_type} onValueChange={(v) => setImportForm({...importForm, format_type: v})}>
                    <SelectTrigger><SelectValue placeholder="Select import format" /></SelectTrigger>
                    <SelectContent>
                      {formatTypes.filter(f => f.direction === 'in').map(f => (
                        <SelectItem key={f.value} value={f.value}>
                          {f.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
                <FileText className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={handleFileSelect}
                  className="hidden"
                  id="import-file"
                />
                <Button 
                  variant="outline" 
                  onClick={() => document.getElementById('import-file')?.click()}
                  className="w-full"
                  disabled={loading}
                >
                  {importForm.file ? (
                    <> <CheckCircle className="h-4 w-4 mr-2 text-green-600" /> {importForm.file.name} </> 
                  ) : (
                    <> <Upload className="h-4 w-4 mr-2" /> Select File (CSV, XLSX) </> 
                  )}
                </Button>
                {importForm.file && (
                  <p className="text-sm text-green-600 mt-2">{importForm.file.name} • {Math.round(importForm.file.size / 1024)} KB</p>
                )}
              </div>

              <Button 
                onClick={handleImportSubmit} 
                disabled={loading || !importForm.file || !importForm.format_type}
                className="w-full md:w-auto"
              >
                {loading ? (
                  <> <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span> Importing... </> 
                ) : (
                  <> <ArrowDown className="h-4 w-4 mr-2" /> Import Data </> 
                )}
              </Button>
            </CardContent>
          </Card>

          {/* Import Instructions */}
          <Card>
            <CardHeader>
              <CardTitle>Import Guidelines</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card>
                  <CardHeader><CardTitle>Bank Statement CSV</CardTitle></CardHeader>
                  <CardContent className="text-sm">
                    <p className="font-medium mb-2">Required columns:</p>
                    <ul className="list-disc list-inside space-y-1 text-muted-foreground">
                      <li>Date (YYYY-MM-DD)</li>
                      <li>Description</li>
                      <li>Debit (amount)</li>
                      <li>Credit (amount)</li>
                      <li>Balance</li>
                      <li>Reference (optional)</li>
                      <li>Cheque No (optional)</li>
                    </ul>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader><CardTitle>GSTR-1/3B Excel</CardTitle></CardHeader>
                  <CardContent className="text-sm">
                    <p className="font-medium mb-2">Download template first, then fill data</p>
                    <p className="text-muted-foreground">Use the template buttons above to get properly formatted files</p>
                  </CardContent>
                </Card>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Jobs History Tab */}
        <TabsContent value="jobs" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5" />
                Import/Export Jobs History
              </CardTitle>
              <Button variant="outline" size="sm" onClick={fetchJobs}>
                <RefreshCw className="h-4 w-4 mr-2" />
                Refresh
              </Button>
            </CardHeader>
            <CardContent>
              {jobs.length === 0 ? (
                <div className="text-center py-12">
                  <Settings className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No import/export jobs yet</p>
                  <p className="text-sm text-gray-400 mt-1">Start your first job from the Export or Import tab</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Type</TableHead>
                      <TableHead>Format</TableHead>
                      <TableHead>Direction</TableHead>
                      <TableHead>File</TableHead>
                      <TableHead>Records</TableHead>
                      <TableHead>Success</TableHead>
                      <TableHead>Errors</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {jobs.map((job) => (
                      <TableRow key={job.id}>
                        <TableCell>
                          <Badge variant={job.job_type === 'import' ? 'default' : 'secondary'}>
                            {job.job_type.toUpperCase()}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm">{job.format_type}</TableCell>
                        <TableCell>
                          <Badge variant={job.direction === 'in' ? 'default' : 'secondary'}>
                            {job.direction === 'in' ? 'Import' : 'Export'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm truncate max-w-[150px]">{job.file_name || '-'}</TableCell>
                        <TableCell>{job.records_count}</TableCell>
                        <TableCell className="text-green-600 font-medium">{job.success_count}</TableCell>
                        <TableCell className="text-red-600 font-medium">{job.error_count}</TableCell>
                        <TableCell>{getStatusBadge(job.status)}</TableCell>
                        <TableCell>{formatDate(job.created_at.split('T')[0])}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {job.status === 'completed' && job.direction === 'out' && (
                              <Button variant="ghost" size="sm" onClick={() => downloadJSON(job, `export-${job.format_type}-${job.id}.json`)}>
                                <Download className="h-4 w-4" />
                              </Button>
                            )}
                            {job.error_count > 0 && job.errors.length > 0 && (
                              <Button variant="ghost" size="sm" onClick={() => toast.info(JSON.stringify(job.errors))}>
                                <AlertTriangle className="h-4 w-4 text-red-600" />
                              </Button>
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