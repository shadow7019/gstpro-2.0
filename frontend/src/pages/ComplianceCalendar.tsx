import { FileText } from 'lucide-react'
import { useState, useEffect } from 'react'
import { 
  Calendar, 
  Clock, 
  AlertTriangle, 
  CheckCircle, 
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Shield,
  CreditCard,
  TrendingUp,
  DollarSign
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import blink from '@/blink/client'
import { formatDate } from '@/utils/gstCalculation'

interface ComplianceEvent {
  id: string
  event_type: string
  title: string
  description: string
  due_date: string
  financial_year: string
  period: string
  is_recurring: boolean
  recurrence_pattern: string | null
  gstin: string | null
  tan: string | null
  pan: string | null
  completed: boolean
  completed_at: string | null
  created_at: string
}

interface ComplianceCalendarResponse {
  events: ComplianceEvent[]
  upcoming: ComplianceEvent[]
  overdue: ComplianceEvent[]
}

const eventTypeConfig: Record<string, { icon: any; color: string; bgColor: string }> = {
  'GSTR-1': { icon: FileText, color: 'text-blue-600', bgColor: 'bg-blue-50' },
  'GSTR-3B': { icon: CreditCard, color: 'text-green-600', bgColor: 'bg-green-50' },
  'GSTR-9': { icon: Shield, color: 'text-purple-600', bgColor: 'bg-purple-50' },
  'GSTR-9C': { icon: Shield, color: 'text-purple-800', bgColor: 'bg-purple-100' },
  'ITR Filing': { icon: DollarSign, color: 'text-amber-600', bgColor: 'bg-amber-50' },
  'Advance Tax': { icon: TrendingUp, color: 'text-orange-600', bgColor: 'bg-orange-50' },
  'TDS Return': { icon: FileText, color: 'text-indigo-600', bgColor: 'bg-indigo-50' },
  'TDS Payment': { icon: CreditCard, color: 'text-indigo-800', bgColor: 'bg-indigo-100' },
  'GST Payment': { icon: CreditCard, color: 'text-green-800', bgColor: 'bg-green-100' },
  'Tax Audit': { icon: Shield, color: 'text-red-600', bgColor: 'bg-red-50' },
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

export default function ComplianceCalendar() {
  const [activeTab, setActiveTab] = useState<'calendar' | 'list' | 'upcoming'>('calendar')

  const handleTabChange = (value: 'calendar' | 'list' | 'upcoming') => {
    setActiveTab(value)
  }
  const [events, setEvents] = useState<ComplianceEvent[]>([])
  const [upcoming, setUpcoming] = useState<ComplianceEvent[]>([])
  const [overdue, setOverdue] = useState<ComplianceEvent[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedFY, setSelectedFY] = useState(getCurrentFY())
  const [filterType, setFilterType] = useState<string>('all')
  const [currentMonth, setCurrentMonth] = useState(new Date())
  const [user, setUser] = useState<any>(null)

  useEffect(() => {
    const unsubscribe = blink.auth.onAuthStateChanged((state: { user: any }) => {
      setUser(state.user)
      if (state.user) {
        fetchCalendar()
      }
    })
    return unsubscribe
  }, [])

  const fetchCalendar = async () => {
    setLoading(true)
    try {
      const response = await fetch(`/api/compliance/calendar?financial_year=${selectedFY}`)
      if (response.ok) {
        const data: ComplianceCalendarResponse = await response.json()
        setEvents(data.events)
        setUpcoming(data.upcoming)
        setOverdue(data.overdue)
      }
    } catch (error) {
      console.error('Error fetching calendar:', error)
      toast.error('Failed to load compliance calendar')
    } finally {
      setLoading(false)
    }
  }

  const handleGenerate = async () => {
    if (!user) {
      toast.error('Please sign in')
      return
    }
    setLoading(true)
    try {
      const response = await fetch('/api/compliance/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          financial_year: selectedFY,
          gstin: user.gstin,
          tan: user.tan,
          pan: user.pan,
        }),
      })
      if (!response.ok) throw new Error('Failed to generate calendar')
      const data: ComplianceCalendarResponse = await response.json()
      setEvents(data.events)
      setUpcoming(data.upcoming)
      setOverdue(data.overdue)
      toast.success('Compliance calendar generated successfully!')
    } catch (error: any) {
      toast.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  const handleComplete = async (eventId: string) => {
    try {
      const response = await fetch(`/api/compliance/calendar/${eventId}/complete`, {
        method: 'PATCH',
      })
      if (!response.ok) throw new Error('Failed to update event')
      
      setEvents(events.map(e => 
        e.id === eventId ? { ...e, completed: true, completed_at: new Date().toISOString() } : e
      ))
      setUpcoming(upcoming.filter(e => e.id !== eventId))
      setOverdue(overdue.filter(e => e.id !== eventId))
      toast.success('Marked as completed!')
    } catch (error: any) {
      toast.error(error.message)
    }
  }

  const handleRegenerate = async () => {
    if (!user) return
    await handleGenerate()
  }

  const prevMonth = () => {
    setCurrentMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
  }

  const nextMonth = () => {
    setCurrentMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
  }

  const getDaysInMonth = (date: Date) => {
    const year = date.getFullYear()
    const month = date.getMonth()
    const firstDay = new Date(year, month, 1).getDay()
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    return { firstDay, daysInMonth }
  }
  const { firstDay, daysInMonth } = getDaysInMonth(currentMonth)

  const getEventsForDay = (day: number) => {
    const dateStr = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day).toISOString().split('T')[0]
    return events.filter(e => e.due_date === dateStr)
  }

  const isToday = (day: number) => {
    const today = new Date()
    return day === today.getDate() && 
           currentMonth.getMonth() === today.getMonth() && 
           currentMonth.getFullYear() === today.getFullYear()
  }

  const filteredEvents = events.filter(e => {
    if (filterType === 'all') return true
    return e.event_type === filterType
  })

  const eventTypes = [...new Set(events.map(e => e.event_type))]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Compliance Calendar</h1>
          <p className="text-gray-600">Track all your GST, TDS, and Income Tax deadlines</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Select value={selectedFY} onValueChange={setSelectedFY} className="w-[180px]">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="2022-23">2022-23</SelectItem>
              <SelectItem value="2023-24">2023-24</SelectItem>
              <SelectItem value="2024-25">2024-25</SelectItem>
              <SelectItem value="2025-26">2025-26</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={handleRegenerate} disabled={loading}>
            <RefreshCw className="h-4 w-4 mr-2" />
            Regenerate
          </Button>
          <Button onClick={handleGenerate} disabled={loading || !user}>
            <Calendar className="h-4 w-4 mr-2" />
            Generate Calendar
          </Button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-red-100 rounded-lg">
                <AlertTriangle className="h-6 w-6 text-red-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Overdue</p>
                <p className="text-2xl font-bold text-red-600">{overdue.length}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-amber-100 rounded-lg">
                <Clock className="h-6 w-6 text-amber-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Due This Week</p>
                <p className="text-2xl font-bold text-amber-600">
                  {upcoming.filter(e => {
                    const due = new Date(e.due_date)
                    const week = new Date()
                    week.setDate(week.getDate() + 7)
                    return due <= week && !e.completed
                  }).length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-4">
              <div className="p-3 bg-blue-100 rounded-lg">
                <Calendar className="h-6 w-6 text-blue-600" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Due This Month</p>
                <p className="text-2xl font-bold text-blue-600">
                  {upcoming.filter(e => {
                    const due = new Date(e.due_date)
                    const monthStart = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1)
                    const monthEnd = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0)
                    return due >= monthStart && due <= monthEnd && !e.completed
                  }).length}
                </p>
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
                <p className="text-sm text-muted-foreground">Completed</p>
                <p className="text-2xl font-bold text-green-600">
                  {events.filter(e => e.completed).length}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="calendar" onValueChange={handleTabChange} className="space-y-4">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="calendar">
            <Calendar className="h-4 w-4 mr-2" />
            Calendar View
          </TabsTrigger>
          <TabsTrigger value="upcoming">
            <Clock className="h-4 w-4 mr-2" />
            Upcoming
          </TabsTrigger>
          <TabsTrigger value="list">
            <FileText className="h-4 w-4 mr-2" />
            All Events
          </TabsTrigger>
        </TabsList>

        {/* Calendar View */}
        <TabsContent value="calendar" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>
                {currentMonth.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
              </CardTitle>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={prevMonth}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button variant="outline" size="sm" onClick={nextMonth}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {(
                <div className="grid grid-cols-7 gap-0.5">
                  {/* Day Headers */}
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                    <div key={day} className="p-2 text-center text-sm font-medium text-muted-foreground">
                      {day}
                    </div>
                  ))}
                  
                  {/* Empty cells before first day */}
                  {Array.from({ length: firstDay }, (_, i) => (
                    <div key={i} className="min-h-[100px] p-2 bg-gray-50" />
                  ))}
                  
                  {/* Days */}
                  {Array.from({ length: daysInMonth }, (_, i) => {
                    const day = i + 1
                    const dayEvents = getEventsForDay(day)
                    const today = isToday(day)
                    
                    return (
                      <div 
                        key={day} 
                        className={`min-h-[100px] p-2 border rounded-lg relative transition-colors ${
                          today ? 'bg-blue-50 border-blue-200' : 'bg-white hover:bg-gray-50'
                        }`}
                      >
                        <div className={`text-sm font-medium ${today ? 'text-blue-600' : 'text-gray-900'}`}>
                          {day}
                        </div>
                        {dayEvents.length > 0 && (
                          <div className="mt-1 space-y-1 max-h-[80px] overflow-y-auto">
                            {dayEvents.slice(0, 3).map(event => {
                              const config = eventTypeConfig[event.event_type] || { color: 'text-gray-600', bgColor: 'bg-gray-100' }
                              const Icon = config.icon
                              return (
                                <div 
                                  key={event.id} 
                                  className={`flex items-center gap-1 px-1 py-0.5 rounded text-xs truncate ${config.bgColor} ${config.color}`}
                                  title={event.title}
                                >
                                  <Icon className="h-3 w-3 flex-shrink-0" />
                                  <span className="truncate">{event.title}</span>
                                  {event.completed && <CheckCircle className="h-3 w-3 flex-shrink-0 text-green-600" />}
                                </div>
                              )
                            })}
                            {dayEvents.length > 3 && (
                              <div className="text-xs text-muted-foreground text-center mt-1">
                                +{dayEvents.length - 3} more
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Upcoming View */}
        <TabsContent value="upcoming" className="space-y-4">
          {/* Overdue */}
          {overdue.length > 0 && (
            <Card className="border-red-200">
              <CardHeader className="bg-red-50">
                <CardTitle className="flex items-center gap-2 text-red-800">
                  <AlertTriangle className="h-5 w-5" />
                  Overdue ({overdue.length})
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {overdue.map(event => {
                    const config = eventTypeConfig[event.event_type] || { color: 'text-gray-600', bgColor: 'bg-gray-100' }
                    const Icon = config.icon
                    const daysOverdue = Math.ceil((new Date().getTime() - new Date(event.due_date).getTime()) / (1000 * 60 * 60 * 24))
                    return (
                      <div key={event.id} className="flex items-center justify-between p-3 bg-red-50 border border-red-200 rounded-lg">
                        <div className="flex items-center gap-3">
                          <div className={`p-2 rounded ${config.bgColor} ${config.color}`}>
                            <Icon className="h-5 w-5" />
                          </div>
                          <div>
                            <p className="font-medium">{event.title}</p>
                            <p className="text-sm text-muted-foreground">{event.description}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <Badge variant="destructive">{daysOverdue} days overdue</Badge>
                          <Badge variant="secondary">{event.period}</Badge>
                          <Badge variant="outline">{event.event_type}</Badge>
                          {!event.completed && (
                            <Button size="sm" onClick={() => handleComplete(event.id)}>
                              <CheckCircle className="h-4 w-4 mr-1" />
                              Complete
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Due This Week */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-amber-800">
                <Clock className="h-5 w-5" />
                Due This Week
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {upcoming
                  .filter(e => {
                    const due = new Date(e.due_date)
                    const week = new Date()
                    week.setDate(week.getDate() + 7)
                    return due <= week && !e.completed
                  })
                  .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())
                  .map(event => {
                    const config = eventTypeConfig[event.event_type] || { color: 'text-gray-600', bgColor: 'bg-gray-100' }
                    const Icon = config.icon
                    const daysUntil = Math.ceil((new Date(event.due_date).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))
                    return (
                      <div key={event.id} className="flex items-center justify-between p-3 bg-amber-50 border border-amber-200 rounded-lg">
                        <div className="flex items-center gap-3">
                          <div className={`p-2 rounded ${config.bgColor} ${config.color}`}>
                            <Icon className="h-5 w-5" />
                          </div>
                          <div>
                            <p className="font-medium">{event.title}</p>
                            <p className="text-sm text-muted-foreground">{event.description}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <Badge variant={daysUntil <= 1 ? 'destructive' : daysUntil <= 3 ? 'secondary' : 'default'}>
                            {daysUntil <= 0 ? 'Due today' : daysUntil === 1 ? 'Due tomorrow' : `In ${daysUntil} days`}
                          </Badge>
                          <Badge variant="secondary">{event.period}</Badge>
                          <Badge variant="outline">{event.event_type}</Badge>
                          {!event.completed && (
                            <Button size="sm" onClick={() => handleComplete(event.id)}>
                              <CheckCircle className="h-4 w-4 mr-1" />
                              Complete
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                {upcoming.filter(e => {
                  const due = new Date(e.due_date)
                  const week = new Date()
                  week.setDate(week.getDate() + 7)
                  return due > week || e.completed
                }).length === upcoming.length && (
                  <p className="text-center text-gray-500 py-4">No deadlines this week</p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Due This Month */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-blue-800">
                <Calendar className="h-5 w-5" />
                Due This Month
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {upcoming
                  .filter(e => {
                    const due = new Date(e.due_date)
                    const monthStart = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1)
                    const monthEnd = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0)
                    return due >= monthStart && due <= monthEnd && !e.completed
                  })
                  .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())
                  .map(event => {
                    const config = eventTypeConfig[event.event_type] || { color: 'text-gray-600', bgColor: 'bg-gray-100' }
                    const Icon = config.icon
                    const daysUntil = Math.ceil((new Date(event.due_date).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))
                    return (
                      <div key={event.id} className="flex items-center justify-between p-3 bg-blue-50 border border-blue-200 rounded-lg">
                        <div className="flex items-center gap-3">
                          <div className={`p-2 rounded ${config.bgColor} ${config.color}`}>
                            <Icon className="h-5 w-5" />
                          </div>
                          <div>
                            <p className="font-medium">{event.title}</p>
                            <p className="text-sm text-muted-foreground">{event.description}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <Badge variant={daysUntil <= 7 ? 'secondary' : 'default'}>
                            {daysUntil} days
                          </Badge>
                          <Badge variant="secondary">{event.period}</Badge>
                          <Badge variant="outline">{event.event_type}</Badge>
                          {!event.completed && (
                            <Button size="sm" onClick={() => handleComplete(event.id)}>
                              <CheckCircle className="h-4 w-4 mr-1" />
                              Complete
                            </Button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                {upcoming.filter(e => {
                  const due = new Date(e.due_date)
                  const monthStart = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1)
                  const monthEnd = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0)
                  return !(due >= monthStart && due <= monthEnd && !e.completed)
                }).length === upcoming.length && (
                  <p className="text-center text-gray-500 py-4">No deadlines this month</p>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* All Events List */}
        <TabsContent value="list" className="space-y-4">
          <div className="flex flex-wrap gap-4 mb-4">
            <Select value={filterType} onValueChange={setFilterType} className="w-[200px]">
              <SelectTrigger><SelectValue placeholder="Filter by type" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                {eventTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <Card>
            <CardContent>
              {filteredEvents.length === 0 ? (
                <div className="text-center py-12">
                  <Calendar className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">No compliance events found</p>
                  <p className="text-sm text-gray-400 mt-1">Generate calendar or adjust filters</p>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Event</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead>Period</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredEvents
                      .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())
                      .map(event => {
                        const config = eventTypeConfig[event.event_type] || { color: 'text-gray-600', bgColor: 'bg-gray-100' }
                        const Icon = config.icon
                        const isOverdue = new Date(event.due_date) < new Date() && !event.completed
                        return (
                          <TableRow key={event.id} className={isOverdue && !event.completed ? 'bg-red-50' : ''}>
                            <TableCell>
                              <div className="flex items-center gap-3">
                                <div className={`p-2 rounded ${config.bgColor} ${config.color}`}>
                                  <Icon className="h-5 w-5" />
                                </div>
                                <div>
                                  <p className="font-medium">{event.title}</p>
                                  <p className="text-sm text-muted-foreground">{event.description}</p>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline">{event.event_type}</Badge>
                            </TableCell>
                            <TableCell>
                              <div>
                                <p className={isOverdue && !event.completed ? 'text-red-600 font-medium' : ''}>
                                  {formatDate(event.due_date)}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {isOverdue && !event.completed ? 'OVERDUE' : event.completed ? 'COMPLETED' : 'PENDING'}
                                </p>
                              </div>
                            </TableCell>
                            <TableCell>{event.period}</TableCell>
                            <TableCell>
                              {event.completed ? (
                                <Badge variant="default" className="flex items-center gap-1">
                                  <CheckCircle className="h-3 w-3" /> Completed
                                </Badge>
                              ) : isOverdue ? (
                                <Badge variant="destructive">Overdue</Badge>
                              ) : (
                                <Badge variant="secondary">Pending</Badge>
                              )}
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-2">
                                {!event.completed && (
                                  <Button size="sm" variant="outline" onClick={() => handleComplete(event.id)}>
                                    <CheckCircle className="h-3 w-3 mr-1" />
                                    Complete
                                  </Button>
                                )}
                                {event.completed && (
                                  <Badge variant="secondary" className="text-xs">
                                    {event.completed_at ? formatDate(event.completed_at.split('T')[0]) : 'Done'}
                                  </Badge>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        )
                      })}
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