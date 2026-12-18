import { addDays, todayISO } from '../Leads/leadUtils'

export const TERMS_KEY = 'quotationDefaultTerms'
export const DEFAULT_TERMS = 'Rates are valid till the date mentioned above.\nGovernment fees and taxes are as per actual.\nWork starts after the documents and advance are received.'

// One tap adds the service as an item
export const QUICK_SERVICES = [
  'Fitness Renewal', 'National Permit', 'State Permit', 'Road Tax', 'Insurance', 'PUC',
  'Vehicle Transfer', 'HPA / HPT', 'NOC', 'Driving Licence', 'GPS', 'Speed Governor',
]

export const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
export const numInput = (v) => v.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1')
export const round2 = (n) => Math.round(n * 100) / 100
// Same rule as the backend: April to March
export const fyOf = (iso) => {
  const [y, m] = iso.split('-').map(Number)
  const start = m >= 4 ? y : y - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}

// YYYY-MM-DD plus n days
export const plusDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d + n)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

export const itemAmount = (it) => round2((Number(it.qty === '' ? 1 : it.qty) || 0) * (Number(it.rate) || 0))

export const EMPTY_ITEM = { description: '', vehicleNumber: '', qty: '1', rate: '' }
export const emptyForm = () => ({
  partyId: '', partyName: '', mobile: '', address: '', vehicleNumber: '',
  quotationDate: todayISO(), validUntil: addDays(15), subject: '',
  items: [{ ...EMPTY_ITEM }],
  // Discount typed as ₹ or %; the ₹ value is what gets saved
  discountMode: 'amount', discountInput: '',
  notes: '',
  terms: localStorage.getItem(TERMS_KEY) ?? DEFAULT_TERMS,
})

export const computeTotals = (form) => {
  const subTotal = round2(form.items.reduce((sum, it) => sum + itemAmount(it), 0))
  const value = Number(form.discountInput) || 0
  const raw = form.discountMode === 'percent' ? (subTotal * Math.min(value, 100)) / 100 : value
  const discount = round2(Math.min(raw, subTotal))
  return { subTotal, discount, total: round2(subTotal - discount) }
}
