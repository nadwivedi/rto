// Shared helpers for the Payment Follow-up page. Date helpers come from the Leads page.
export {
  API_URL, ICON_PATHS, addDays, daysFromToday, focusNextOnEnter, followUpLabel, followUpTone,
  formatDate, formatTime, initials, inputCls, labelCls, todayISO, toISODate,
} from '../Leads/leadUtils'

// Keep in sync with backend/models/PaymentFollowUp.js
export const PAY_STATUSES = [
  { value: 'pending', label: 'Pending', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
  { value: 'promised', label: 'Promised to Pay', short: 'Promised', cls: 'bg-violet-50 text-violet-700 ring-violet-200' },
  { value: 'partially_paid', label: 'Partially Paid', short: 'Part Paid', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  { value: 'not_reachable', label: 'Not Reachable', cls: 'bg-orange-50 text-orange-700 ring-orange-200' },
  { value: 'disputed', label: 'Disputed', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
  { value: 'paid', label: 'Paid', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  { value: 'cancelled', label: 'Cancelled', cls: 'bg-stone-100 text-stone-600 ring-stone-200' },
]
export const payStatusInfo = (value) => PAY_STATUSES.find((s) => s.value === value) || PAY_STATUSES[0]
export const isClosedPay = (value) => value === 'paid' || value === 'cancelled'

export const PAY_TABS = [
  { key: 'all', label: 'All' },
  { key: 'today', label: 'Today' },
  { key: 'overdue', label: 'Follow-up Overdue', alert: true },
  { key: 'payment_overdue', label: 'Payment Overdue', alert: true },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'unscheduled', label: 'Not Scheduled' },
  { key: 'paid', label: 'Paid' },
  { key: 'cancelled', label: 'Cancelled' },
]

export const balanceOf = (item) => Math.max(0, (item.amount || 0) - (item.receivedAmount || 0))
export const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

// Label + colour for the date the party promised to pay
export const promiseLabel = (item) => {
  if (!item.promiseDate) return { text: 'No date given', cls: 'text-slate-400' }
  if (isClosedPay(item.status)) return { text: formatDateShort(item.promiseDate), cls: 'text-slate-400' }
  const [y, m, d] = item.promiseDate.split('-').map(Number)
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  const diff = Math.round((new Date(y, m - 1, d) - now) / 86400000)
  if (diff < 0) return { text: `${formatDateShort(item.promiseDate)} · ${Math.abs(diff)}d late`, cls: 'text-rose-600' }
  if (diff === 0) return { text: 'Due today', cls: 'text-violet-700' }
  if (diff === 1) return { text: 'Due tomorrow', cls: 'text-slate-700' }
  return { text: `${formatDateShort(item.promiseDate)} · in ${diff}d`, cls: 'text-slate-600' }
}
const formatDateShort = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

export const EMPTY_PAY_FORM = {
  partyId: '', partyName: '', mobile: '', vehicleNumber: '', purpose: '', amount: '',
  promiseDate: '', nextFollowUpDate: '', nextFollowUpTime: '', notes: '',
}
export const EMPTY_CALL = {
  status: '', note: '', amountReceived: '', promiseDate: '', nextFollowUpDate: '', nextFollowUpTime: '',
}
