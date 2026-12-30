import { Star, UserPlus } from 'lucide-react'
import { useState, useEffect } from 'react'
import { 
  Building2, Plus, Trash2, CheckCircle, XCircle, 
  Shield, Users, 
  Copy} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import blink from '@/blink/client'
import { formatDate } from '@/utils/gstCalculation'

interface BusinessEntity {
  id: string
  name: string
  trade_name: string | null
  gstin: string
  pan: string
  address: string
  city: string
  state: string
  pincode: string
  phone: string | null
  email: string | null
  is_default: boolean
  is_active: boolean
  created_at: string
  updated_at: string
}

interface EntityUserAccess {
  id: string
  ca_name: string
  ca_email: string
  ca_firm?: string
  invited_at: string
  status: string
  delivery?: string
  entity_id: string
  role?: string
  permissions: string[]
  created_at: string
}

export default function EntityManagement() {
  const [activeTab, setActiveTab] = useState('list')
  const [loading, setLoading] = useState(false)
  const [entities, setEntities] = useState<BusinessEntity[]>([])
  const [accessRecords, setAccessRecords] = useState<EntityUserAccess[]>([])
  
  const [formData, setFormData] = useState({
    name: '',
    trade_name: '',
    gstin: '',
    pan: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    phone: '',
    email: '',
  })
  
  const [accessForm, setAccessForm] = useState({
    ca_user_id: '',
    ca_name: '',
    ca_email: '',
    ca_firm: '',
    ca_membership_no: '',
    entity_id: '',
    role: 'accountant',
    permissions: ['view', 'export', 'generate'] as string[],
  })

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      if (state.user) {
        fetchEntities()
        fetchAccess()
      }
    })
    return unsubscribe
  }, [])

  const fetchEntities = async () => {
    try {
      const response = await fetch('/api/compliance/entities')
      if (response.ok) {
        const data = await response.json()
        setEntities(data)
      }
    } catch (error) {
      console.error('Error fetching entities:', error)
    }
  }

  const fetchAccess = async () => {
    try {
      const response = await fetch('/api/compliance/ca/access')
      if (response.ok) {
        const data = await response.json()
        setAccessRecords(data)
      }
    } catch (error) {
      console.error('Error fetching access:', error)
    }
  }

  const handleCreateEntity = async () => {
    if (!formData.name || !formData.gstin || !formData.pan || !formData.address || !formData.city || !formData.state || !formData.pincode) {
      toast.error('Please fill all required fields')
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/compliance/entities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      })
      
      if (!response.ok) throw new Error('Failed to create entity')
      
      toast.success('Entity created successfully!')
      fetchEntities()
      setFormData({
        name: '', trade_name: '', gstin: '', pan: '', address: '', city: '', state: '', pincode: '', phone: '', email: '',
      })
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  const handleSetDefault = async (entityId: string) => {
    try {
      const response = await fetch(`/api/compliance/entities/${entityId}/set-default`, {
        method: 'PATCH',
      })
      if (!response.ok) throw new Error('Failed to set default')
      toast.success('Default entity updated')
      fetchEntities()
    } catch (error: any) {
      toast.error(error.message)
    }
  }

  const handleDeleteEntity = async (entityId: string) => {
    if (!confirm('Are you sure you want to deactivate this entity?')) return
    
    try {
      const response = await fetch(`/api/compliance/entities/${entityId}`, {
        method: 'DELETE',
      })
      if (!response.ok) throw new Error('Failed to delete entity')
      toast.success('Entity deactivated')
      fetchEntities()
    } catch (error: any) {
      toast.error(error.message)
    }
  }

  const handleInviteCA = async () => {
    if (!accessForm.ca_name || !accessForm.ca_email || !accessForm.entity_id) {
      toast.error('Please fill CA Name, Email, and select Entity')
      return
    }

    setLoading(true)
    try {
      const response = await fetch('/api/compliance/ca/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(accessForm),
      })
      
      if (!response.ok) throw new Error('Failed to invite CA')
      
      toast.success('Invitation saved locally. No email was sent.')
      fetchAccess()
      setAccessForm({
        ca_user_id: '',
        ca_name: '',
        ca_email: '',
        ca_firm: '',
        ca_membership_no: '',
        entity_id: '',
        role: 'accountant',
        permissions: ['view', 'export', 'generate'],
      })
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  const notifyReviewer = async (access: EntityUserAccess) => {
    if (!window.confirm('Send an email invitation to ' + access.ca_email + '?')) return
    try {
      const response = await fetch('/api/compliance/ca/access/' + access.id + '/notify', { method: 'POST' })
      const data = await response.json()
      if (!response.ok) throw new Error(data.detail)
      toast.success(data.message)
    } catch (error) {
      toast.error(String(error))
    } finally {
      fetchAccess()
    }
  }

  const handleRevokeAccess = async (accessId: string) => {
    if (!confirm('Are you sure you want to revoke this access?')) return
    
    try {
      const response = await fetch(`/api/compliance/ca/access/${accessId}/revoke`, {
        method: 'PATCH',
      })
      if (!response.ok) throw new Error('Failed to revoke access')
      toast.success('Access revoked')
      fetchAccess()
    } catch (error: any) {
      toast.error(error.message)
    }
  }

  const copyGSTIN = (gstin: string) => {
    navigator.clipboard.writeText(gstin)
    toast.success('GSTIN copied to clipboard')
  }

  const states = [
    'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa',
    'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala',
    'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland',
    'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
    'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Delhi'
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Entity Management</h1>
          <p className="text-gray-600">Manage multiple business entities/GSTINs</p>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="list">
            <Building2 className="h-4 w-4 mr-2" />
            Entities
          </TabsTrigger>
          <TabsTrigger value="create">
            <Plus className="h-4 w-4 mr-2" />
            Add Entity
          </TabsTrigger>
          <TabsTrigger value="access">
            <Users className="h-4 w-4 mr-2" />
            CA Access
          </TabsTrigger>
        </TabsList>

        {/* Entities List */}
        <TabsContent value="list" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="h-5 w-5" />
                Business Entities
              </CardTitle>
              <CardDescription>Manage multiple GSTINs under one account</CardDescription>
            </CardHeader>
            <CardContent>
              {entities.length === 0 ? (
                <div className="text-center py-12">
                  <Building2 className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No entities configured</p>
                  <p className="text-sm text-gray-400 mt-1">Add your first business entity from the Create tab</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Trade Name</TableHead>
                      <TableHead>GSTIN</TableHead>
                      <TableHead>PAN</TableHead>
                      <TableHead>State</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Default</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {entities.map((entity) => (
                      <TableRow key={entity.id}>
                        <TableCell className="font-medium">{entity.name}</TableCell>
                        <TableCell>{entity.trade_name || '-'}</TableCell>
                        <TableCell className="font-mono text-sm">
                          <div className="flex items-center gap-2">
                            <span className="max-w-[180px] truncate">{entity.gstin}</span>
                            <Button variant="ghost" size="sm" onClick={() => copyGSTIN(entity.gstin)}>
                              <Copy className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-sm">{entity.pan}</TableCell>
                        <TableCell>{entity.state}</TableCell>
                        <TableCell>
                          <Badge variant={entity.is_active ? 'default' : 'secondary'}>
                            {entity.is_active ? 'Active' : 'Inactive'}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {entity.is_default ? (
                            <Badge variant="default" className="flex items-center gap-1">
                              <CheckCircle className="h-3 w-3" /> Default
                            </Badge>
                          ) : (
                            <Button variant="ghost" size="sm" onClick={() => handleSetDefault(entity.id)}>
                              <Star className="h-4 w-4 mr-1" />
                              Set Default
                            </Button>
                          )}
                        </TableCell>
                        <TableCell>{formatDate(entity.created_at.split('T')[0])}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {!entity.is_default && (
                              <Button variant="ghost" size="sm" onClick={() => handleSetDefault(entity.id)}>
                                <Star className="h-4 w-4 mr-1" />
                                Default
                              </Button>
                            )}
                            <Button variant="ghost" size="sm" onClick={() => handleDeleteEntity(entity.id)}>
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

          {/* Quick Stats */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-blue-100 rounded-lg">
                    <Building2 className="h-6 w-6 text-blue-600" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Total Entities</p>
                    <p className="text-2xl font-bold">{entities.length}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-green-100 rounded-lg">
                    <CheckCircle className="h-6 w-6 text-green-600" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Active</p>
                    <p className="text-2xl font-bold">{entities.filter(e => e.is_active).length}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-amber-100 rounded-lg">
                    <Shield className="h-6 w-6 text-amber-600" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">With CA Access</p>
                    <p className="text-2xl font-bold">
                      {new Set(accessRecords.map(a => a.entity_id)).size}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Create Entity Tab */}
        <TabsContent value="create" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Plus className="h-5 w-5" />
                Add New Entity
              </CardTitle>
              <CardDescription>Register a new business entity/GSTIN</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => { e.preventDefault(); handleCreateEntity(); }} className="space-y-6 max-w-2xl">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="name">Legal Name *</Label>
                    <Input
                      id="name"
                      value={formData.name}
                      onChange={(e) => setFormData({...formData, name: e.target.value})}
                      placeholder="Company Legal Name"
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="trade_name">Trade Name</Label>
                    <Input
                      id="trade_name"
                      value={formData.trade_name}
                      onChange={(e) => setFormData({...formData, trade_name: e.target.value})}
                      placeholder="Brand/Trade Name"
                    />
                  </div>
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
                    <Label htmlFor="pan">PAN *</Label>
                    <Input
                      id="pan"
                      value={formData.pan}
                      onChange={(e) => setFormData({...formData, pan: e.target.value.toUpperCase()})}
                      placeholder="ABCDE1234F"
                      maxLength={10}
                      required
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Label htmlFor="address">Address *</Label>
                    <Input
                      id="address"
                      value={formData.address}
                      onChange={(e) => setFormData({...formData, address: e.target.value})}
                      placeholder="Building, Street, Area"
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="city">City *</Label>
                    <Input
                      id="city"
                      value={formData.city}
                      onChange={(e) => setFormData({...formData, city: e.target.value})}
                      placeholder="Bangalore"
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="state">State *</Label>
                    <Select value={formData.state} onValueChange={(v) => setFormData({...formData, state: v})}>
                      <SelectTrigger><SelectValue placeholder="Select state" /></SelectTrigger>
                      <SelectContent>
                        {states.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="pincode">PIN Code *</Label>
                    <Input
                      id="pincode"
                      value={formData.pincode}
                      onChange={(e) => setFormData({...formData, pincode: e.target.value})}
                      placeholder="560001"
                      maxLength={6}
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="phone">Phone</Label>
                    <Input
                      id="phone"
                      value={formData.phone}
                      onChange={(e) => setFormData({...formData, phone: e.target.value})}
                      placeholder="+91 9876543210"
                    />
                  </div>
                  <div>
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({...formData, email: e.target.value})}
                      placeholder="contact@company.com"
                    />
                  </div>
                </div>

                <Button 
                  type="submit" 
                  disabled={loading}
                  className="w-full md:w-auto bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
                  style={{ fontSize: '1.1rem', padding: '1rem 2rem' }}
                >
                  {loading ? (
                    <> <span className="animate-spin rounded-full h-5 w-5 border-b-2 border-white mr-2"></span> Creating... </> 
                  ) : (
                    <> <Plus className="h-5 w-5 mr-2" /> Create Entity </> 
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        {/* CA Access Tab */}
        <TabsContent value="access" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                Invite CA / Accountant
              </CardTitle>
              <CardDescription>Grant read-only or generate access to your CA</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <form onSubmit={(e) => { e.preventDefault(); handleInviteCA(); }} className="space-y-6 max-w-2xl">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="ca_name">CA Name *</Label>
                    <Input
                      id="ca_name"
                      value={accessForm.ca_name}
                      onChange={(e) => setAccessForm({...accessForm, ca_name: e.target.value})}
                      placeholder="CA Name"
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="ca_email">CA Email *</Label>
                    <Input
                      id="ca_email"
                      type="email"
                      value={accessForm.ca_email}
                      onChange={(e) => setAccessForm({...accessForm, ca_email: e.target.value})}
                      placeholder="ca@firm.com"
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="ca_firm">Firm Name</Label>
                    <Input
                      id="ca_firm"
                      value={accessForm.ca_firm}
                      onChange={(e) => setAccessForm({...accessForm, ca_firm: e.target.value})}
                      placeholder="Firm Name"
                    />
                  </div>
                  <div>
                    <Label htmlFor="ca_membership_no">Membership No.</Label>
                    <Input
                      id="ca_membership_no"
                      value={accessForm.ca_membership_no}
                      onChange={(e) => setAccessForm({...accessForm, ca_membership_no: e.target.value})}
                      placeholder="ICAI Membership No."
                    />
                  </div>
                  <div>
                    <Label htmlFor="entity_id">Entity *</Label>
                    <Select value={accessForm.entity_id} onValueChange={(v) => setAccessForm({...accessForm, entity_id: v})}>
                      <SelectTrigger><SelectValue placeholder="Select entity" /></SelectTrigger>
                      <SelectContent>
                        {entities.map(e => <SelectItem key={e.id} value={e.id}>{e.name} ({e.gstin})</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label htmlFor="role">Role *</Label>
                    <Select value={accessForm.role} onValueChange={(v) => setAccessForm({...accessForm, role: v})}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="accountant">Accountant (View, Export, Generate)</SelectItem>
                        <SelectItem value="viewer">Viewer (Read-only)</SelectItem>
                        <SelectItem value="admin">Admin (Full Access)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div>
                  <Label>Permissions</Label>
                  <div className="flex flex-wrap gap-4">
                    {['view', 'export', 'generate', 'file'].map(perm => (
                      <label key={perm} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={accessForm.permissions.includes(perm)}
                          onChange={(e) => setAccessForm(prev => ({
                            ...prev,
                            permissions: e.target.checked 
                              ? [...prev.permissions, perm]
                              : prev.permissions.filter(p => p !== perm)
                          }))}
                          className="rounded border-gray-300"
                        />
                        <span className="capitalize">{perm}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <Button 
                  type="submit" 
                  disabled={loading}
                  className="bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700"
                >
                  {loading ? (
                    <> <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></span> Inviting... </> 
                  ) : (
                    <> <UserPlus className="h-5 w-5 mr-2" /> Invite CA </> 
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Existing Access Records */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                Active CA Access
              </CardTitle>
            </CardHeader>
            <CardContent>
              {accessRecords.length === 0 ? (
                <div className="text-center py-12">
                  <Users className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No CA access granted yet</p>
                  <p className="text-sm text-gray-400 mt-1">Invite your CA from the form above</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>CA Name</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Firm</TableHead>
                      <TableHead>Entity</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Permissions</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Invited</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {accessRecords.map((access) => (
                      <TableRow key={access.id}>
                        <TableCell className="font-medium">{access.ca_name}</TableCell>
                        <TableCell>{access.ca_email}</TableCell>
                        <TableCell>{access.ca_firm || '-'}</TableCell>
                        <TableCell>
                          {entities.find(e => e.id === access.entity_id)?.name || access.entity_id}
                        </TableCell>
                        <TableCell>
                          <Badge variant={access.role === 'admin' ? 'default' : access.role === 'accountant' ? 'secondary' : 'outline'}>
                            {access.role || 'Accountant'}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {access.permissions.map((p: string) => (
                              <Badge key={p} variant="outline" className="text-xs">{p}</Badge>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={access.status === 'active' ? 'default' : access.status === 'pending' ? 'secondary' : 'destructive'}>
                            {access.status}
                          </Badge>
                        </TableCell>
                        <TableCell>{formatDate(access.invited_at.split('T')[0])}</TableCell>
                        <TableCell>
                          {access.status !== 'revoked' && (
                            <Button variant="ghost" size="sm" onClick={() => handleRevokeAccess(access.id)}>
                              <XCircle className="h-4 w-4 text-red-600" />
                              Revoke
                            </Button>
                          )}
                          {access.status === 'pending' && (
                            access.delivery ? <Badge variant="secondary">Email {access.delivery}</Badge> :
                            <Button variant="outline" size="sm" onClick={() => notifyReviewer(access)}>Send email</Button>
                          )}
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