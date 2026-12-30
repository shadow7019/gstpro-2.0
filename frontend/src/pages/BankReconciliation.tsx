import { Building2 } from 'lucide-react'
import { useState, useEffect } from 'react'
import { 
  FileText, Upload, Plus, Eye, 
  RefreshCw, 
  Link2} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { toast } from 'sonner'
import blink from '@/blink/client'
import { formatDate, formatCurrency } from '@/utils/gstCalculation'

interface BankAccount {
  id: string
  entity_id: string
  bank_name: string
  account_name: string
  account_number: string
  ifsc: string
  account_type: string
  opening_balance: number
  current_balance: number
  is_active: boolean
}

interface BankTransaction {
  id: string
  entity_id: string
  account_id: string
  date: string
  description: string
  debit: number
  credit: number
  balance: number
  reference: string | null
  cheque_no: string | null
}


interface ReconciliationMatchDetail {
  id: string
  bank_transaction_id: string
  gst_transaction_type: string
  gst_transaction_id: string
  match_type: string
  confidence: number
  matched_at: string
  matched_by: string | null
  bank_date: string
  bank_description: string
  bank_debit: number
  bank_credit: number
}

export default function BankReconciliation() {
  const [activeTab, setActiveTab] = useState('accounts')
  const [loading, setLoading] = useState(false)
  const [accounts, setAccounts] = useState<BankAccount[]>([])
  const [transactions, setTransactions] = useState<BankTransaction[]>([])
  const [matches, setMatches] = useState<ReconciliationMatchDetail[]>([])
  const [user, setUser] = useState<any>(null)
  const [selectedAccount, setSelectedAccount] = useState<string>('')
  
  const [accountForm, setAccountForm] = useState({
    entity_id: '',
    bank_name: '',
    account_name: '',
    account_number: '',
    ifsc: '',
    account_type: 'current',
    opening_balance: 0,
  })

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        setAccountForm(prev => ({ ...prev, entity_id: state.user.id || '' }))
      }
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    if (user?.id) fetchAccounts()
  }, [user?.id])

  const fetchAccounts = async () => {
    try {
      const response = await fetch(`/api/compliance/bank/accounts?entity_id=${user?.id}`)
      if (response.ok) {
        const data = await response.json()
        setAccounts(data)
        if (data.length > 0 && !selectedAccount) {
          setSelectedAccount(data[0].id)
        }
      }
    } catch (error) {
      console.error('Error fetching accounts:', error)
    }
  }

  const fetchTransactions = async () => {
    if (!selectedAccount) return
    try {
      const response = await fetch(`/api/compliance/bank/transactions?account_id=${selectedAccount}`)
      if (response.ok) {
        const data = await response.json()
        setTransactions(data)
      }
    } catch (error) {
      console.error('Error fetching transactions:', error)
    }
  }

  const undoMatch = async (id: string) => {
    try {
      const response = await fetch('/api/compliance/bank/matches/' + id + '?account_id=' + selectedAccount,
        { method: 'DELETE' })
      if (!response.ok) throw new Error('Could not remove match')
      await Promise.all([fetchMatches(), fetchTransactions()])
      toast.success('Match removed')
    } catch (error) {
      toast.error(String(error))
    }
  }

  const fetchMatches = async () => {
    if (!selectedAccount) return
    try {
      const response = await fetch(`/api/compliance/bank/reconciliation-matches?entity_id=${user?.id}&account_id=${selectedAccount}`)
      if (response.ok) {
        const data = await response.json()
        setMatches(data)
      }
    } catch (error) {
      console.error('Error fetching matches:', error)
    }
  }



  useEffect(() => {
    fetchTransactions()
    fetchMatches()
  }, [selectedAccount, user?.id])

  const handleCreateAccount = async () => {
    if (!accountForm.bank_name || !accountForm.account_name || !accountForm.account_number || !accountForm.ifsc) {
      toast.error('Please fill all required fields')
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/compliance/bank/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(accountForm),
      })
      
      if (!response.ok) throw new Error('Failed to create account')
      
      toast.success('Bank account created!')
      fetchAccounts()
      setAccountForm({
        entity_id: user?.id || '',
        bank_name: '',
        account_name: '',
        account_number: '',
        ifsc: '',
        account_type: 'current',
        opening_balance: 0,
      })
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  const [statement, setStatement] = useState<File | null>(null)
  const [days, setDays] = useState(3)
  const [amount, setAmount] = useState(0)

  const handleImportStatement = async () => {
    if (!statement || !selectedAccount || statement.size > 5242880) {
      toast.error('Select an account and a CSV file up to 5 MiB')
      return
    }
    setLoading(true)
    try {
      const response = await fetch('/api/compliance/bank/import-statement', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity_id: user.id, account_id: selectedAccount, csv_text: await statement.text() })
      })
      const data = await response.json()
      if (!response.ok) throw new Error(String(data.detail))
      toast.success('Imported ' + data.count + ' transactions')
      setStatement(null)
      fetchTransactions()
    } catch (error) {
      toast.error(String(error))
    } finally {
      setLoading(false)
    }
  }

  const handleAutoReconcile = async () => {
    if (!selectedAccount) {
      toast.error('Select an account first')
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/compliance/bank/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity_id: user?.id,
          account_id: selectedAccount,
          tolerance_days: days,
          amount_tolerance: amount,
        }),
      })
      
      if (!response.ok) throw new Error('Reconciliation failed')
      
      const data = await response.json()
      toast.success(`Reconciled ${data.matches?.length || 0} transactions!`)
      fetchMatches()
      fetchTransactions()
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  const handleManualMatch = async (bankTxnId: string, debit: number) => {
    try {
      const kind = debit ? 'expenses' : 'income'
      const result = await fetch('/api/' + kind)
      if (!result.ok) throw new Error('Unable to load ledger')
      const rows = await result.json()
      if (!rows.length) throw new Error('No entries available')
      const labels = rows.map((row: any, i: number) => [i + 1, row.date, row.description, formatCurrency(row.gst_calculation.total_amount)].join('  '))
      const choice = window.prompt('Enter the matching row number:\n' + labels.join('\n'))
      if (!choice) return
      const entry = rows[Number(choice) - 1]
      if (!entry) throw new Error('Invalid row')
      const response = await fetch('/api/compliance/bank/match', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bank_id: bankTxnId, ledger_id: entry.id, entity_id: user.id, account_id: selectedAccount })
      })
      if (!response.ok) throw new Error('Match unavailable or already recorded')
      toast.success('Transactions matched!')
      fetchMatches()
      fetchTransactions()
    } catch (error: any) {
      toast.error(error.message)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Bank Reconciliation</h1>
          <p className="text-gray-600">Import statements, match transactions with GST records</p>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="accounts">
            <Building2 className="h-4 w-4 mr-2" />
            Accounts
          </TabsTrigger>
          <TabsTrigger value="import">
            <Upload className="h-4 w-4 mr-2" />
            Import Statement
          </TabsTrigger>
          <TabsTrigger value="reconcile">
            <RefreshCw className="h-4 w-4 mr-2" />
            Reconcile
          </TabsTrigger>
          <TabsTrigger value="matches">
            <Link2 className="h-4 w-4 mr-2" />
            Matches
          </TabsTrigger>
        </TabsList>

        {/* Accounts Tab */}
        <TabsContent value="accounts" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Building2 className="h-5 w-5" />
                Bank Accounts
              </CardTitle>
              <Button variant="outline" size="sm" onClick={() => setActiveTab('import')}>
                <Upload className="h-4 w-4 mr-2" />
                Import Statement
              </Button>
            </CardHeader>
            <CardContent>
              {accounts.length === 0 ? (
                <div className="text-center py-12">
                  <Building2 className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No bank accounts configured</p>
                  <Button onClick={() => setActiveTab('accounts')} className="mt-4">
                    <Plus className="h-4 w-4 mr-2" />
                    Add Bank Account
                  </Button>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Bank</TableHead>
                      <TableHead>Account Name</TableHead>
                      <TableHead>Account No.</TableHead>
                      <TableHead>IFSC</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Opening Balance</TableHead>
                      <TableHead>Current Balance</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {accounts.map((account) => (
                      <TableRow key={account.id}>
                        <TableCell className="font-medium">{account.bank_name}</TableCell>
                        <TableCell>{account.account_name}</TableCell>
                        <TableCell className="font-mono text-sm">{account.account_number}</TableCell>
                        <TableCell className="font-mono text-sm">{account.ifsc}</TableCell>
                        <TableCell>
                          <Badge variant={account.account_type === 'current' ? 'default' : 'secondary'}>
                            {account.account_type}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">{formatCurrency(account.opening_balance)}</TableCell>
                        <TableCell className="text-right font-medium">{formatCurrency(account.current_balance)}</TableCell>
                        <TableCell>
                          <Badge variant={account.is_active ? 'default' : 'secondary'}>
                            {account.is_active ? 'Active' : 'Inactive'}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Button variant="ghost" size="sm" onClick={() => setSelectedAccount(account.id)}>
                            <Eye className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {/* Add Account Form */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Plus className="h-5 w-5" />
                Add Bank Account
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => { e.preventDefault(); handleCreateAccount(); }} className="space-y-6 max-w-2xl">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="bank_name">Bank Name *</Label>
                    <Input
                      id="bank_name"
                      value={accountForm.bank_name}
                      onChange={(e) => setAccountForm({...accountForm, bank_name: e.target.value})}
                      placeholder="HDFC Bank, ICICI Bank, etc."
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="account_name">Account Name *</Label>
                    <Input
                      id="account_name"
                      value={accountForm.account_name}
                      onChange={(e) => setAccountForm({...accountForm, account_name: e.target.value})}
                      placeholder="Current Account, Savings Account"
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="account_number">Account Number *</Label>
                    <Input
                      id="account_number"
                      value={accountForm.account_number}
                      onChange={(e) => setAccountForm({...accountForm, account_number: e.target.value})}
                      placeholder="1234567890"
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="ifsc">IFSC Code *</Label>
                    <Input
                      id="ifsc"
                      value={accountForm.ifsc}
                      onChange={(e) => setAccountForm({...accountForm, ifsc: e.target.value.toUpperCase()})}
                      placeholder="HDFC0001234"
                      maxLength={11}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="account_type">Account Type *</Label>
                    <Select value={accountForm.account_type} onValueChange={(v) => setAccountForm({...accountForm, account_type: v})}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="current">Current Account</SelectItem>
                        <SelectItem value="savings">Savings Account</SelectItem>
                        <SelectItem value="cc">Cash Credit</SelectItem>
                        <SelectItem value="od">Overdraft</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="opening_balance">Opening Balance</Label>
                    <Input
                      id="opening_balance"
                      type="number"
                      step="0.01"
                      value={accountForm.opening_balance}
                      onChange={(e) => setAccountForm({...accountForm, opening_balance: parseFloat(e.target.value) || 0})}
                      placeholder="0.00"
                    />
                  </div>
                </div>
                <Button 
                  type="submit" 
                  onClick={(e) => { e.preventDefault(); handleCreateAccount(); }}
                  disabled={loading}
                  className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
                >
                  {loading ? (
                    <> <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span> Creating... </> 
                  ) : (
                    <> <Plus className="h-4 w-4 mr-2" /> Add Bank Account </> 
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Import Statement Tab */}
        <TabsContent value="import" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Upload className="h-5 w-5" />
                Import Bank Statement
              </CardTitle>
              <CardDescription>
                Upload CSV/Excel bank statement to import transactions
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="import_account">Select Account *</Label>
                  <Select value={selectedAccount} onValueChange={setSelectedAccount}>
                    <SelectTrigger><SelectValue placeholder="Select bank account" /></SelectTrigger>
                    <SelectContent>
                      {accounts.map(a => <SelectItem key={a.id} value={a.id}>{a.bank_name} - {a.account_name} ({a.account_number})</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="file_type">File Type</Label>
                  <p>CSV (UTF-8)</p>
                </div>
              </div>

              <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center">
                <FileText className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <input
                  type="file"
                  accept=".csv"
                  onChange={e => { setStatement(e.target.files?.[0] ?? null); e.target.value = "" }}
                  className="hidden"
                  id="statement-file"
                />
                <Button 
                  variant="outline" 
                  onClick={() => document.getElementById('statement-file')?.click()}
                  className="w-full"
                >
                  <Upload className="h-4 w-4 mr-2" />
                  {statement?.name || 'Select CSV file'}
                </Button>
                <p className="text-sm text-muted-foreground mt-2">Expected columns: Date, Description, Debit, Credit, Balance, Reference, Cheque No</p>
              </div>

              <Button disabled={loading || !statement} onClick={handleImportStatement} className="w-full md:w-auto">
                <Upload className="h-4 w-4 mr-2" />
                Import Statement
              </Button>
            </CardContent>
          </Card>

          {/* Sample Format */}
          <Card>
            <CardHeader>
              <CardTitle>Expected CSV Format</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="bg-gray-100 p-4 rounded font-mono text-sm overflow-x-auto">
                <pre>{`Date,Description,Debit,Credit,Balance,Reference,Cheque No
2024-01-15,Salary Credit,0,50000,50000,SAL-JAN-2024,
2024-01-16,Office Rent,25000,0,25000,RENT-JAN,
2024-01-17,Client Payment,0,75000,100000,INV-001,
2024-01-18,Vendor Payment,30000,0,70000,PAY-001,CHQ-12345`}</pre>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Reconcile Tab */}
        <TabsContent value="reconcile" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <RefreshCw className="h-5 w-5" />
                Auto-Reconcile
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="reconcile_account">Select Account *</Label>
                  <Select value={selectedAccount} onValueChange={setSelectedAccount}>
                    <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                    <SelectContent>
                      {accounts.map(a => <SelectItem key={a.id} value={a.id}>{a.bank_name} - {a.account_name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="tolerance_days">Date Tolerance (days)</Label>
                  <Input
                    id="tolerance_days"
                    type="number"
                    min="0"
                    max="30"
                    value={days} onChange={e => setDays(Number(e.target.value))}
                  />
                </div>
                <div>
                  <Label htmlFor="amount_tolerance">Amount Tolerance (₹)</Label>
                  <Input
                    id="amount_tolerance"
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={amount} onChange={e => setAmount(Number(e.target.value))}
                  />
                </div>
              </div>

              <Button 
                onClick={handleAutoReconcile} 
                disabled={loading || !selectedAccount}
                className="bg-gradient-to-r from-green-600 to-blue-600 hover:from-green-700 hover:to-blue-700"
              >
                {loading ? (
                  <> <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span> Reconciling... </> 
                ) : (
                  <> <RefreshCw className="h-4 w-4 mr-2" /> Auto-Reconcile </> 
                )}
              </Button>

              {/* Transactions to Reconcile */}
              {transactions.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Bank Transactions ({transactions.length})</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Date</TableHead>
                            <TableHead>Description</TableHead>
                            <TableHead className="text-right">Debit</TableHead>
                            <TableHead className="text-right">Credit</TableHead>
                            <TableHead className="text-right">Balance</TableHead>
                            <TableHead>Reference</TableHead>
                            <TableHead>Actions</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {transactions.slice(0, 50).map((txn) => (
                            <TableRow key={txn.id}>
                              <TableCell>{formatDate(txn.date)}</TableCell>
                              <TableCell className="text-sm">{txn.description}</TableCell>
                              <TableCell className="text-right text-red-600">
                                {txn.debit > 0 ? formatCurrency(txn.debit) : '-'}
                              </TableCell>
                              <TableCell className="text-right text-green-600">
                                {txn.credit > 0 ? formatCurrency(txn.credit) : '-'}
                              </TableCell>
                              <TableCell className="text-right font-medium">{formatCurrency(txn.balance)}</TableCell>
                              <TableCell className="text-sm">{txn.reference || '-'}</TableCell>
                              <TableCell>
                                <Button variant="ghost" size="sm" onClick={() => handleManualMatch(txn.id, txn.debit)}>
                                  <Link2 className="h-4 w-4" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </CardContent>
</Card>
                )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Matches Tab */}
        <TabsContent value="matches" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Link2 className="h-5 w-5" />
                Reconciliation Matches
              </CardTitle>
              <Button variant="outline" size="sm" onClick={fetchMatches}>
                <RefreshCw className="h-4 w-4 mr-2" />
                Refresh
              </Button>
            </CardHeader>
            <CardContent>
              {matches.length === 0 ? (
                <div className="text-center py-12">
                  <Link2 className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No matches found</p>
                  <p className="text-sm text-gray-400 mt-1">Run auto-reconcile or create manual matches</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Bank Date</TableHead>
                      <TableHead>Bank Description</TableHead>
                      <TableHead className="text-right">Bank Debit</TableHead>
                      <TableHead className="text-right">Bank Credit</TableHead>
                      <TableHead>GST Type</TableHead>
                      <TableHead>Match Type</TableHead>
                      <TableHead>Confidence</TableHead>
                      <TableHead>Matched</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {matches.map((match) => (
                      <TableRow key={match.id}>
                        <TableCell>{formatDate(match.bank_date)}</TableCell>
                        <TableCell className="text-sm">{match.bank_description}</TableCell>
                        <TableCell className="text-right text-red-600">
                          {match.bank_debit > 0 ? formatCurrency(match.bank_debit) : '-'}
                        </TableCell>
                        <TableCell className="text-right text-green-600">
                          {match.bank_credit > 0 ? formatCurrency(match.bank_credit) : '-'}
                        </TableCell>
                        <TableCell>
                          <Badge variant={match.gst_transaction_type === 'expense' ? 'secondary' : 'default'}>
                            {match.gst_transaction_type}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={match.match_type === 'auto' ? 'default' : 'secondary'}>
                            {match.match_type}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Progress value={match.confidence} className="w-24 h-2" />
                          <span className="text-sm ml-2">{match.confidence}%</span>
                        </TableCell>
                        <TableCell>{formatDate(match.matched_at.split('T')[0])}
                          <Button variant="outline" size="sm" onClick={() => undoMatch(match.id)}>Undo match</Button>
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