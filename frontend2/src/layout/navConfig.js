import {
  LayoutDashboard, ClipboardCheck, Search, ScanLine, Fingerprint,
  Car, ShieldCheck, BadgeCheck, Landmark, Leaf, Briefcase, Wind, MapPin, Gauge,
  Globe2, FileText, Bus, Timer, Truck,
  IdCard, ArrowLeftRight, FileCheck2, RefreshCw, FileSignature,
  ClipboardList, Users, Wallet, Receipt, PhoneCall, FileSpreadsheet, BarChart3, LineChart, MessageCircle, Target, UserCheck, CalendarClock, ReceiptIndianRupee,
} from 'lucide-react'
import { routeToSectionKey } from '../utils/sectionConfig'

// `feature`: shown only when the admin switched that feature on for the account.
// `bottom`: already one tap away in the mobile bottom bar, so the mobile drawer leaves it out.
export const navSections = [
  {
    title: 'Main',
    items: [
      { name: 'Dashboard', path: '/', icon: LayoutDashboard, bottom: true },
      { name: 'Order Book', path: '/order-book', icon: ClipboardCheck, bottom: true },
      { name: 'Renewals', path: '/renewals', icon: CalendarClock },
      { name: 'Chassis to RC', path: '/chassis-to-rc', icon: Fingerprint, feature: 'chassisToRc' },
    ],
  },
  {
    title: 'Insurance',
    items: [
      { name: 'Insurance', path: '/insurance', icon: ShieldCheck, bottom: true },
      { name: 'Insurance Report', path: '/insurance/reports', icon: LineChart },
    ],
  },
  {
    title: 'Vahan',
    items: [
      { name: 'Vehicle Registration', path: '/vehicle-registration', icon: Car },
      { name: 'Fitness', path: '/fitness', icon: BadgeCheck },
      { name: 'Road Tax', path: '/tax', icon: Landmark },
      { name: 'PUC', path: '/puc', icon: Wind },
      { name: 'GPS', path: '/gps', icon: MapPin },
      { name: 'Green Tax', path: '/green-tax', icon: Leaf },
      { name: 'Professional Tax', path: '/professional-tax', icon: Briefcase },
      { name: 'Speed Governor', path: '/speed-governor', icon: Gauge },
    ],
  },
  {
    title: 'Permits',
    items: [
      { name: 'National Permit', path: '/national-permit', icon: Globe2 },
      { name: 'State Permit', path: '/state-permit', icon: FileText },
      { name: 'Bus Permit', path: '/bus-permit', icon: Bus },
      { name: 'Temporary Permit', path: '/temporary-permit', icon: Timer },
      { name: 'Temp Permit (Other State)', path: '/temporary-permit-other-state', icon: Truck },
    ],
  },
  {
    title: 'Sarthi',
    items: [
      { name: 'Driving Licence', path: '/driving', icon: IdCard, bottom: true },
      { name: 'Vehicle Transfer', path: '/vehicle-transfer', icon: ArrowLeftRight },
      { name: 'NOC', path: '/noc', icon: FileCheck2 },
      { name: 'RC Renewal', path: '/registration-renewal', icon: RefreshCw },
      { name: 'HPA / HPT', path: '/hpa-hpt', icon: FileSignature },
      { name: 'RTO Forms', path: '/forms', icon: ClipboardList, feature: 'forms' },
    ],
  },
  {
    title: 'Accounts',
    items: [
      { name: 'Party', path: '/party', icon: Users },
      { name: 'Money Received', path: '/money-received', icon: Wallet },
      { name: 'Expenses', path: '/expenses', icon: ReceiptIndianRupee },
      { name: 'Dealer Bill', path: '/dealer-bill', icon: Receipt },
      { name: 'Cashflow Report', path: '/cashflow-report', icon: BarChart3 },
    ],
  },
  {
    title: 'More',
    items: [
      { name: 'WhatsApp', path: '/whatsapp', icon: MessageCircle, ownerOnly: true },
      { name: 'Leads', path: '/leads', icon: Target },
      { name: 'Payment Follow-up', path: '/payment-follow-up', icon: PhoneCall },
      { name: 'Quotation', path: '/quotation', icon: FileSpreadsheet },
      { name: 'KYC Zone', path: '/kyc', icon: UserCheck },
      { name: 'RC Lookup', path: '/vehicle-details', icon: Search, feature: 'rcDetails', bottom: true },
      { name: 'HSRP', path: '/hsrp', icon: ScanLine, feature: 'hsrp' },
    ],
  },
]

export const bottomNavItems = [
  { name: 'Home', path: '/', icon: LayoutDashboard },
  { name: 'Orders', path: '/order-book', icon: ClipboardCheck },
  { name: 'RC Lookup', path: '/vehicle-details', icon: Search, feature: 'rcDetails' },
  { name: 'Insurance', path: '/insurance', icon: ShieldCheck },
  { name: 'DL', path: '/driving', icon: IdCard },
]

// Same rules the routes use: admin-switched features, and the sections a staff login may open
export const canSee = (item, user) => {
  if (item.feature && !user?.features?.[item.feature]) return false
  if (user?.type === 'staff') {
    if (item.ownerOnly) return false
    const key = routeToSectionKey[item.path]
    if (key && user?.sections?.[key] === false) return false
  }
  return true
}

export const isActivePath = (pathname, path) =>
  path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`)

// Page title for the mobile top bar
export const titleFor = (pathname) => {
  // Most specific match wins, so /insurance/reports is titled "Insurance Report", not "Insurance"
  let best = null
  for (const s of navSections) {
    for (const item of s.items) {
      if (item.path !== '/' && isActivePath(pathname, item.path) && (!best || item.path.length > best.path.length)) best = item
    }
  }
  if (best) return best.name
  if (pathname === '/vehicle-search-history' || pathname === '/vehicle-details/history') return 'Search History'
  if (pathname.startsWith('/vehicle-ledger')) return 'Vehicle Ledger'
  if (pathname === '/setting') return 'Settings'
  return 'RTO Sarthi'
}
