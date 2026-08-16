import { useState, useEffect } from 'react'
import { 
  FileText, Download, Search, Filter, Shield, 
  Eye, AlertTriangle, CheckCircle, Clock, 
  User, Database, Edit, Trash2, Plus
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
import { formatDate } from '@/utils/gstCalculation'

interface AuditLog {
  id: string
  entity_id: string
  user_id: string | null
  action: string
  resource_type: string
  resource_id: string
  old_values: Record<string, any> | null
  new_values: Record<string, any> | null
  ip_address: string | null
  user_agent: string | null
  timestamp: string
}

const actions = [
  { value: 'create', label: 'Create' },
  { value: 'update', label: 'Update' },
  { value: 'delete', label: 'Delete' },
  { value: 'view', label: 'View' },
  { value: 'export', label: 'Export' },
  { value: 'generate', label: 'Generate' },
  { value: 'file', label: 'File' },
  { value: 'login', label: 'Login' },
  { value: 'logout', label: 'Logout' },
]

const resourceTypes = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'gstr1', label: 'GSTR-1' },
  { value: 'gstr3b', label: 'GSTR-3B' },
  { value: 'gstr9', label: 'GSTR-9' },
  { value: 'tds', label: 'TDS Return' },
  { value: 'itr', label: 'ITR Filing' },
  { value: 'ewaybill', label: 'E-Way Bill' },
  { value: 'einvoice', label: 'E-Invoice' },
  { value: 'entity', label: 'Entity' },
  { value: 'attachment', label: 'Attachment' },
  { value: 'bank_account', label: 'Bank Account' },
  { value: 'bank_transaction', label: 'Bank Transaction' },
  { value: 'reconciliation_match', label: 'Reconciliation Match' },
  { value: 'audit_log', label: 'Audit Log' },
]

export default function AuditTrail() {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [loading, setLoading] = useState(false)
  const [totalCount, setTotalCount] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)
  const [user, setUser] = useState<any>(null)
  
  const [filterAction, setFilterAction] = useState<string>('all')
  const [filterResource, setFilterResource] = useState<string>('all')
  const [filterUser, setFilterUser] = useState<string>('')
  const [dateFrom, setDateFrom] = useState<string>('')
  const [dateTo, setDateTo] = useState<string>('')
  const [searchTerm, setSearchTerm] = useState<string>('')

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        fetchLogs()
      }
    })
    return unsubscribe
  }, [])

  const fetchLogs = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      params.append('entity_id', user?.id || '')
      params.append('page', page.toString())
      params.append('limit', pageSize.toString())
      if (filterAction !== 'all') params.append('action', filterAction)
      if (filterResource !== 'all') params.append('resource_type', filterResource)
      if (filterUser) params.append('user_id', filterUser)
      if (dateFrom) params.append('date_from', dateFrom)
      if (dateTo) params.append('date_to', dateTo)
      if (searchTerm) params.append('search', searchTerm)

      const response = await fetch(`/api/compliance/audit-logs?${params.toString()}`)
      if (response.ok) {
        const data = await response.json()
        setLogs(data.logs || data)
        setTotalCount(data.total || data.length)
      }
    } catch (error) {
      console.error('Error fetching audit logs:', error)
      toast.error('Failed to fetch audit logs')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        fetchLogs()
      }
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    fetchLogs()
  }, [page, pageSize, filterAction, filterResource, filterUser, dateFrom, dateTo, searchTerm, user?.id])

  const downloadLogs = () => {
    const csv = [
      ['ID', 'Timestamp', 'User', 'Action', 'Resource', 'Resource ID', 'IP Address', 'Old Values', 'New Values'],
      ...logs.map(log => [
        log.id,
        log.timestamp,
        log.user_id || 'System',
        log.action,
        log.resource_type,
        log.resource_id,
        log.ip_address || '',
        JSON.stringify(log.old_values || {}),
        JSON.stringify(log.new_values || {}),
      ])
    ].map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n')

    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `audit-logs-${new Date().toISOString().split('T')[0]}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const getActionBadge = (action: string) => {
    const variants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
      create: 'default',
      update: 'secondary',
      delete: 'destructive',
      view: 'outline',
      export: 'secondary',
      generate: 'default',
      file: 'default',
      login: 'default',
      logout: 'secondary',
    }
    return <Badge variant={variants[action] || 'secondary'}>{action.toUpperCase()}</Badge>
  }

  const getResourceBadge = (resource: string) => {
    const variants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
      expense: 'secondary',
      income: 'default',
      gstr1: 'default',
      gstr3b: 'secondary',
      gstr9: 'destructive',
      tds: 'outline',
      itr: 'default',
      ewaybill: 'secondary',
      einvoice: 'default',
      entity: 'destructive',
      attachment: 'outline',
      bank_account: 'secondary',
      bank_transaction: 'default',
      reconciliation_match: 'outline',
      audit_log: 'destructive',
    }
    return <Badge variant={variants[resource] || 'secondary'}>{resource.toUpperCase()}</Badge>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Audit Trail</h1>
          <p className="text-gray-600">Immutable log of all system activities for compliance</p>
        </div>
        <Button variant="outline" onClick={downloadLogs}>
          <Download className="h-4 w-4 mr-2" />
          Export CSV
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Filter className="h-5 w-5" />
            Filters
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <Label htmlFor="filter_action">Action</Label>
              <Select value={filterAction} onValueChange={setFilterAction}>
                <SelectTrigger><SelectValue placeholder="All actions" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Actions</SelectItem>
                  {actions.map(a => <SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="filter_resource">Resource Type</Label>
              <Select value={filterResource} onValueChange={setFilterResource}>
                <SelectTrigger><SelectValue placeholder="All resources" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Resources</SelectItem>
                  {resourceTypes.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="filter_user">User ID</Label>
              <Input
                id="filter_user"
                placeholder="Enter user ID"
                value={filterUser}
                onChange={(e) => setFilterUser(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="date_from">From Date</Label>
              <Input
                id="date_from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="date_to">To Date</Label>
              <Input
                id="date_to"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4">
            <Input
              placeholder="Search resource ID, description..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="flex-1 min-w-[300px]"
            />
            <Button onClick={() => { setPage(1); fetchLogs(); }} disabled={loading}>
              <Search className="h-4 w-4 mr-2" />
              {loading ? 'Searching...' : 'Search'}
            </Button>
            <Button variant="outline" onClick={() => {
              setFilterAction('all')
              setFilterResource('all')
              setFilterUser('')
              setDateFrom('')
              setDateTo('')
              setSearchTerm('')
              setPage(1)
              fetchLogs()
            }}>
              <RefreshCw className="h-4 w-4 mr-2" />
              Clear Filters
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-blue-100 rounded-lg">
                <Database className="h-6 w-6 text-blue-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Logs</p>
                <p className="text-2xl font-bold">{totalCount}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-green-100 rounded-lg">
                <Edit className="h-6 w-6 text-green-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Creates</p>
                <p className="text-2xl font-bold">{logs.filter(l => l.action === 'create').length}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-amber-100 rounded-lg">
                <AlertTriangle className="h-6 w-6 text-amber-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Updates</p>
                <p className="text-2xl font-bold">{logs.filter(l => l.action === 'update').length}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-red-100 rounded-lg">
                <Trash2 className="h-6 w-6 text-red-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Deletes</p>
                <p className="text-2xl font-bold">{logs.filter(l => l.action === 'delete').length}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Logs Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Audit Logs
          </CardTitle>
          <div className="flex items-center gap-2">
            <Select value={pageSize} onValueChange={(v) => { setPageSize(parseInt(v)); setPage(1); fetchLogs(); }}>
              <SelectTrigger className="w-[120px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="25">25 per page</SelectItem>
                <SelectItem value="50">50 per page</SelectItem>
                <SelectItem value="100">100 per page</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {logs.length === 0 ? (
            <div className="text-center py-12">
              <Shield className="h-12 w-12 text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500">No audit logs found</p>
              <p className="text-sm text-gray-400 mt-1">Adjust filters or wait for activity</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">#</TableHead>
                    <TableHead className="w-40">Timestamp</TableHead>
                    <TableHead className="w-24">User</TableHead>
                    <TableHead className="w-24">Action</TableHead>
                    <TableHead className="w-28">Resource</TableHead>
                    <TableHead className="w-40">Resource ID</TableHead>
                    <TableHead className="w-32">IP Address</TableHead>
                    <TableHead>Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((log, index) => (
                    <TableRow key={log.id}>
                      <TableCell className="text-sm text-muted-foreground">
                        {(page - 1) * pageSize + index + 1}
                      </TableCell>
                      <TableCell className="text-sm font-mono">
                        {formatDate(log.timestamp.split('T')[0])}
                        <div className="text-xs text-muted-foreground">
                          {new Date(log.timestamp).toLocaleTimeString()}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">
                        {log.user_id ? (
                          <div className="font-mono text-xs">{log.user_id.slice(0, 12)}...</div>
                        ) : (
                          <span className="text-muted-foreground text-xs">System</span>
                        )}
                      </TableCell>
                      <TableCell>{getActionBadge(log.action)}</TableCell>
                      <TableCell>{getResourceBadge(log.resource_type)}</TableCell>
                      <TableCell className="font-mono text-xs max-w-[180px] truncate">
                        {log.resource_id}
                      </TableCell>
                      <TableCell className="text-xs font-mono text-muted-foreground">
                        {log.ip_address || '-'}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {log.old_values && (
                            <Button variant="ghost" size="sm" onClick={() => toast.info('Old values modal not implemented')}>
                              <Eye className="h-3 w-3 mr-1" />
                              Old
                            </Button>
                          )}
                          {log.new_values && (
                            <Button variant="ghost" size="sm" onClick={() => toast.info('New values modal not implemented')}>
                              <Eye className="h-3 w-3 mr-1" />
                              New
                            </Button>
                          )}
</div>
                     </TableCell>
                    </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="flex items-center justify-between mt-4">
                <p className="text-sm text-muted-foreground">
                  Page {page} of {Math.ceil(totalCount / pageSize)} • {totalCount} total records
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(Math.ceil(totalCount / pageSize), p + 1))} disabled={page >= Math.ceil(totalCount / pageSize)}>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
</div>
            </div>
            )}
          </CardContent>
</Card>
      </div>
  )
}