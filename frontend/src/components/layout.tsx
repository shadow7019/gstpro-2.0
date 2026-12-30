import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { 
  Calculator, 
  LayoutDashboard, 
  TrendingDown, 
  TrendingUp, 
  Bot, 
  FileText,
  Calendar,
  Shield,
  CreditCard,
  Menu,
  X,
  LogOut,
  User,
  RefreshCw,
  Truck,
  ShieldCheck,
  FileCheck,
  FileText as FileTextIcon,
  Settings,
  Building2,
  Shield as ShieldIcon,
  CreditCard as CreditCardIcon,
  RefreshCw as RefreshCwIcon,
  Truck as TruckIcon,
  ShieldCheck as ShieldCheckIcon,
  FileCheck as FileCheckIcon,
  FileText as FileTextIcon2,
  Settings as SettingsIcon,
  Building2 as Building2Icon,
  Shield as ShieldIcon2,
  CreditCard as CreditCardIcon2,
} from 'lucide-react'
import { Button } from './ui/button'
import { Avatar, AvatarFallback } from './ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu'
import blink, { localMode } from '../blink/client'

interface LayoutProps {
  children: React.ReactNode
  user: any
}

const navigation = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Expenses', href: '/expenses', icon: TrendingDown },
  { name: 'Income', href: '/income', icon: TrendingUp },
  { name: 'Tax Advisor', href: '/tax-advisor', icon: Bot },
  { name: 'Reports', href: '/reports', icon: FileTextIcon },
  { name: 'Compliance', href: '/compliance', icon: ShieldIcon, children: [
    { name: 'Calendar', href: '/compliance/calendar', icon: Calendar },
    { name: 'GSTR-2A/2B Reconciliation', href: '/compliance/gstr2a', icon: RefreshCwIcon },
    { name: 'E-Invoicing (IRN)', href: '/compliance/einvoice', icon: CreditCardIcon },
    { name: 'E-Way Bills', href: '/compliance/ewaybill', icon: TruckIcon },
    { name: 'Document Attachments', href: '/compliance/attachments', icon: FileTextIcon2 },
    { name: 'Entity Management', href: '/compliance/entities', icon: Building2Icon },
    { name: 'Bank Reconciliation', href: '/compliance/bank', icon: ShieldCheckIcon },
    { name: 'Audit Trail', href: '/compliance/audit', icon: ShieldIcon2 },
    { name: 'ITC Reversal', href: '/compliance/itc-reversal', icon: SettingsIcon },
    { name: 'Refund Tracking', href: '/compliance/refund', icon: CreditCardIcon2 },
    { name: 'LUT / Bond', href: '/compliance/lut-bond', icon: ShieldCheckIcon },
    { name: 'Import / Export', href: '/compliance/import-export', icon: SettingsIcon },
    { name: 'ITR Filing', href: '/compliance/itr', icon: CreditCardIcon },
    { name: 'GST Returns', href: '/compliance/gst', icon: FileTextIcon },
    { name: 'TDS Returns', href: '/compliance/tds', icon: CreditCardIcon },
  ]},
]

export default function Layout({ children, user }: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const location = useLocation()

  const handleLogout = () => {
    if ('logout' in blink.auth) blink.auth.logout()
  }

  return (
    <div className="flex h-screen bg-gray-50">
      {/* Mobile sidebar */}
      <div className={`fixed inset-0 z-50 lg:hidden ${sidebarOpen ? 'block' : 'hidden'}`}>
        <div className="fixed inset-0 bg-gray-600/75" onClick={() => setSidebarOpen(false)} />
        <div className="fixed inset-y-0 left-0 flex w-64 flex-col bg-white shadow-xl">
          <div className="flex h-16 items-center justify-between px-6 border-b">
            <div className="flex items-center space-x-3">
              <div className="bg-gradient-to-r from-blue-600 to-purple-600 p-2 rounded-lg">
                <Calculator className="h-6 w-6 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-gray-900">GST Pro</h1>
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setSidebarOpen(false)}>
              <X className="h-5 w-5" />
            </Button>
          </div>
          <nav className="flex-1 px-4 py-6 space-y-2">
            {navigation.map((item) => {
              if (item.children) {
                const isActive = item.children.some(child => location.pathname === child.href)
                return (
                  <div key={item.name}>
                    <div className={`flex items-center space-x-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-blue-50 text-blue-700 border-r-2 border-blue-700'
                        : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                    }`} onClick={() => setSidebarOpen(false)}>
                      <item.icon className="h-5 w-5" />
                      <span>{item.name}</span>
                    </div>
                    <div className="ml-6 mt-1 space-y-1 border-l-2 border-gray-200 pl-3">
                      {item.children.map((child) => {
                        const childActive = location.pathname === child.href
                        return (
                          <Link
                            key={child.name}
                            to={child.href}
                            onClick={() => setSidebarOpen(false)}
                            className={`flex items-center space-x-2 px-2 py-1.5 rounded text-xs font-medium transition-colors ${
                              childActive
                                ? 'bg-blue-50 text-blue-700'
                                : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50'
                            }`}
                          >
                            <child.icon className="h-4 w-4" />
                            <span>{child.name}</span>
                          </Link>
                        )
                      })}
                    </div>
                  </div>
                )
              }
              const isActive = location.pathname === item.href
              return (
                <Link
                  key={item.name}
                  to={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex items-center space-x-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 border-r-2 border-blue-700'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                  }`}
                >
                  <item.icon className="h-5 w-5" />
                  <span>{item.name}</span>
                </Link>
              )
            })}
          </nav>
        </div>
      </div>

      {/* Desktop sidebar */}
      <div className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0">
        <div className="flex flex-col flex-grow bg-white border-r border-gray-200">
          <div className="flex items-center h-16 px-6 border-b border-gray-200">
            <div className="flex items-center space-x-3">
              <div className="bg-gradient-to-r from-blue-600 to-purple-600 p-2 rounded-lg">
                <Calculator className="h-6 w-6 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-gray-900">GST Pro</h1>
                <p className="text-xs text-gray-500">Tax Platform</p>
              </div>
            </div>
          </div>
          <nav className="flex-1 px-4 py-6 space-y-2">
            {navigation.map((item) => {
              if (item.children) {
                const isActive = item.children.some(child => location.pathname === child.href)
                return (
                  <div key={item.name}>
                    <div className={`flex items-center space-x-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-blue-50 text-blue-700 border-r-2 border-blue-700'
                        : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                    }`}>
                      <item.icon className="h-5 w-5" />
                      <span>{item.name}</span>
                    </div>
                    <div className="ml-6 mt-1 space-y-1 border-l-2 border-gray-200 pl-3">
                      {item.children.map((child) => {
                        const childActive = location.pathname === child.href
                        return (
                          <Link
                            key={child.name}
                            to={child.href}
                            className={`flex items-center space-x-2 px-2 py-1.5 rounded text-xs font-medium transition-colors ${
                              childActive
                                ? 'bg-blue-50 text-blue-700'
                                : 'text-gray-500 hover:text-gray-900 hover:bg-gray-50'
                            }`}
                          >
                            <child.icon className="h-4 w-4" />
                            <span>{child.name}</span>
                          </Link>
                        )
                      })}
                    </div>
                  </div>
                )
              }
              const isActive = location.pathname === item.href
              return (
                <Link
                  key={item.name}
                  to={item.href}
                  className={`flex items-center space-x-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 border-r-2 border-blue-700'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                  }`}
                >
                  <item.icon className="h-5 w-5" />
                  <span>{item.name}</span>
                </Link>
              )
            })}
          </nav>
          <div className="p-4 border-t border-gray-200">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="w-full justify-start space-x-3 p-3">
                  <Avatar className="h-8 w-8">
                    <AvatarFallback className="bg-blue-100 text-blue-700">
                      {user?.email?.charAt(0).toUpperCase() || 'U'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1 text-left">
                    <p className="text-sm font-medium text-gray-900 truncate">
                      {user?.displayName || user?.email || 'User'}
                    </p>
                    <p className="text-xs text-gray-500 truncate">{user?.email}</p>
                  </div>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem>
                  <User className="mr-2 h-4 w-4" />
                  Profile
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {!localMode && <DropdownMenuItem onClick={handleLogout}>
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign out
                </DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="flex flex-col flex-1 lg:pl-64">
        {/* Mobile header */}
        <div className="flex items-center justify-between h-16 px-4 bg-white border-b border-gray-200 lg:hidden">
          <Button variant="ghost" size="sm" onClick={() => setSidebarOpen(true)}>
            <Menu className="h-5 w-5" />
          </Button>
          <div className="flex items-center space-x-3">
            <div className="bg-gradient-to-r from-blue-600 to-purple-600 p-1.5 rounded-lg">
              <Calculator className="h-5 w-5 text-white" />
            </div>
            <h1 className="text-lg font-bold text-gray-900">GST Pro</h1>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm">
                <Avatar className="h-8 w-8">
                  <AvatarFallback className="bg-blue-100 text-blue-700">
                    {user?.email?.charAt(0).toUpperCase() || 'U'}
                  </AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem>
                <User className="mr-2 h-4 w-4" />
                Profile
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {!localMode && <DropdownMenuItem onClick={handleLogout}>
                <LogOut className="mr-2 h-4 w-4" />
                Sign out
              </DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Page content */}
        <main className="flex-1 overflow-auto">
          <div className="p-6">
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
