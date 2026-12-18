import { Wind, BadgeCheck, Landmark, ShieldCheck, MapPin, FileText } from 'lucide-react'

export const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

// Work that can go in an order. `section` = page the finished record shows up in.
export const WORK_TYPES = [
  { key: 'puc', label: 'PUC', icon: Wind, tone: 'bg-amber-50 text-amber-700 ring-amber-100', section: '/puc', months: 6 },
  { key: 'fitness', label: 'Fitness', icon: BadgeCheck, tone: 'bg-rose-50 text-rose-700 ring-rose-100', section: '/fitness', months: 12 },
  { key: 'tax', label: 'Road Tax', icon: Landmark, tone: 'bg-emerald-50 text-emerald-700 ring-emerald-100', section: '/tax', months: 3 },
  { key: 'insurance', label: 'Insurance', icon: ShieldCheck, tone: 'bg-blue-50 text-blue-700 ring-blue-100', section: '/insurance', months: 12 },
  { key: 'gps', label: 'GPS', icon: MapPin, tone: 'bg-indigo-50 text-indigo-700 ring-indigo-100', section: '/gps', months: 12 },
  { key: 'other', label: 'Other work', icon: FileText, tone: 'bg-slate-100 text-slate-700 ring-slate-200', section: null, months: 0 },
]
export const WORK_BY_KEY = Object.fromEntries(WORK_TYPES.map((w) => [w.key, w]))

export const workName = (item) => (item.type === 'other' ? item.label || 'Other work' : WORK_BY_KEY[item.type]?.label || item.type)

// The vehicle a work is for: its own, else the order's main vehicle (older orders)
export const itemVehicle = (order, item) => item.vehicleNumber || order.vehicleNumber || ''

// Every vehicle in the order, main vehicle first
export const orderVehicles = (order) => [...new Set([order.vehicleNumber, ...(order.items || []).map((i) => itemVehicle(order, i))].filter(Boolean))]

export const ITEM_STATUS = {
  pending: { label: 'Not forwarded', cls: 'bg-slate-100 text-slate-600 ring-slate-200' },
  dispatched: { label: 'At RTO', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  done: { label: 'Done', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
}

export const ORDER_STATUS = {
  pending: { label: 'Pending', cls: 'bg-slate-100 text-slate-700' },
  in_progress: { label: 'In progress', cls: 'bg-amber-100 text-amber-800' },
  completed: { label: 'Completed', cls: 'bg-emerald-100 text-emerald-800' },
}

export const rupees = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN')}`

// The app keeps dates as DD-MM-YYYY; <input type="date"> uses YYYY-MM-DD
export const toInput = (ddmmyyyy) => {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(ddmmyyyy || '')
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ''
}
export const fromInput = (yyyymmdd) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyymmdd || '')
  return m ? `${m[3]}-${m[2]}-${m[1]}` : ''
}
const pad = (n) => String(n).padStart(2, '0')
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const todayIso = () => isoOf(new Date())

// Valid-to = valid-from + months - 1 day
export const addMonthsIso = (iso, months) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '')
  if (!m) return ''
  const d = new Date(Number(m[1]), Number(m[2]) - 1 + months, Number(m[3]))
  d.setDate(d.getDate() - 1)
  return isoOf(d)
}

export const readFileAsDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result)
  reader.onerror = () => reject(new Error('Could not read the file'))
  reader.readAsDataURL(file)
})

// Everything the "+ Add work" list offers. The first group is saved into its own section when done;
// the rest is tracked in the order (as 'other' with the work's name).
export const WORK_CATALOG = [
  {
    group: 'Saved to its section when done',
    items: [
      { type: 'insurance', label: 'Insurance' },
      { type: 'puc', label: 'PUC' },
      { type: 'fitness', label: 'Fitness' },
      { type: 'tax', label: 'Road Tax' },
      { type: 'gps', label: 'GPS' },
    ],
  },
  {
    group: 'Vahan',
    items: [
      { type: 'other', label: 'Vehicle Registration' },
      { type: 'other', label: 'Green Tax' },
      { type: 'other', label: 'Professional Tax' },
      { type: 'other', label: 'Speed Governor' },
      { type: 'other', label: 'HSRP Number Plate' },
    ],
  },
  {
    group: 'Permits',
    items: [
      { type: 'other', label: 'National Permit' },
      { type: 'other', label: 'State Permit' },
      { type: 'other', label: 'Bus Permit' },
      { type: 'other', label: 'Temporary Permit' },
      { type: 'other', label: 'Temp Permit (Other State)' },
    ],
  },
  {
    group: 'Sarthi',
    items: [
      { type: 'other', label: 'Driving Licence' },
      { type: 'other', label: 'Learner Licence' },
      { type: 'other', label: 'DL Renewal' },
      { type: 'other', label: 'Vehicle Transfer' },
      { type: 'other', label: 'NOC' },
      { type: 'other', label: 'RC Renewal' },
      { type: 'other', label: 'Duplicate RC' },
      { type: 'other', label: 'HPA' },
      { type: 'other', label: 'HPT' },
    ],
  },
]
