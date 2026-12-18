export const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

export const rupees = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

// Dates go to the server as YYYY-MM-DD and are shown as DD-MM-YYYY, like the rest of the app
const pad = (n) => String(n).padStart(2, '0')
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const todayIso = () => isoDate(new Date())
export const showDate = (iso) => (iso ? iso.split('-').reverse().join('-') : '-')

// Period choices on the page; custom uses the two date boxes
export const PERIODS = [
  { key: 'month', label: 'This month' },
  { key: 'lastMonth', label: 'Last month' },
  { key: 'year', label: 'This year' },
  { key: 'all', label: 'All time' },
  { key: 'custom', label: 'Custom dates' },
]

export const periodRange = (key, custom = {}) => {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth()
  if (key === 'month') return { from: isoDate(new Date(y, m, 1)), to: isoDate(new Date(y, m + 1, 0)) }
  if (key === 'lastMonth') return { from: isoDate(new Date(y, m - 1, 1)), to: isoDate(new Date(y, m, 0)) }
  if (key === 'year') return { from: `${y}-01-01`, to: `${y}-12-31` }
  if (key === 'custom') return { from: custom.from || '', to: custom.to || '' }
  return { from: '', to: '' }
}

export const errorOf = (err, fallback) => err?.response?.data?.message || fallback

// Offered as one-tap types when they are not added yet
export const SUGGESTED_TYPES = ['Office Rent', 'Salary', 'Electricity Bill', 'Petrol / Travel', 'Tea & Snacks', 'Stationery', 'Phone & Internet', 'Printing']
