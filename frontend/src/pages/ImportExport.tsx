import { Input } from '@/components/ui/input'
import { downloadJSON, getStatusBadge } from '@/utils/files'
import { useState, useEffect } from 'react'
import { 
  
  RefreshCw, AlertTriangle, 
  Settings
  } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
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

export default function ImportExport() {
  const [jobs, setJobs] = useState<ImportExportJob[]>([])
  const [user, setUser] = useState<{id:string} | null>(null)
  const [busy, setBusy] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  useEffect(() => blink.auth.onAuthStateChanged(state => setUser(state.user)), [])
  const fetchJobs = async () => {
    if (!user) return
    try {
      const response = await fetch('/api/compliance/import-export/jobs?entity_id=' + encodeURIComponent(user.id))
      if (!response.ok) throw new Error()
      setJobs(await response.json())
    } catch {
      toast.error('Could not load transfer history')
    }
  }
  useEffect(() => { fetchJobs() }, [user?.id])

  const transfer = async (mode: 'export' | 'import') => {
    if (!user || busy) return
    setBusy(true)
    try {
      const records = mode === 'import' && file ? JSON.parse(await file.text()) : []
      const response = await fetch('/api/compliance/import-export/start', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity_id: user.id, job_type: mode, records })
      })
      if (!response.ok) throw new Error(response.status === 409 ? 'Draft conflict. No changes made.' : 'Check the file format and connection.')
      const result = await response.json()
      if (mode === 'export') downloadJSON(result.records, 'gst-drafts.json')
      toast.success('Drafts processed: ' + result.count)
      await fetchJobs()
    } catch (error) {
      toast.error(String(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Import and export</h1>
      <Tabs defaultValue="transfer" className="space-y-4">
        <TabsList>
          <TabsTrigger value="transfer">GST drafts</TabsTrigger>
          <TabsTrigger value="jobs">History</TabsTrigger>
        </TabsList>
        <TabsContent value="transfer">
          <Card>
            <CardHeader>
              <CardTitle>Local GST draft archive</CardTitle>
              <CardDescription>Includes every registration in this ledger. Keep the JSON file private. Use Bank Reconciliation for CSV statements.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <Button disabled={busy} onClick={() => transfer('export')}>Download drafts</Button>
              <p>Restore a GST Pro archive without overwriting existing drafts. Conflicting records cancel the import.</p>
              <Input type="file" accept=".json" aria-label="Draft archive" onChange={e => setFile(e.target.files?.[0] ?? null)} />
              <Button disabled={busy || !file} onClick={() => transfer('import')}>Restore drafts</Button>
            </CardContent>
          </Card>
        </TabsContent>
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