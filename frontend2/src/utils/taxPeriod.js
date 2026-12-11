// DD-MM-YYYY helpers for tax periods (Professional Tax, Green Tax)
export const parseDMY = (s) => {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s || '')
  if (!m) return null
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]))
  return d.getDate() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 ? d : null
}
export const toDMY = (d) => `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`

// Period ending the day before the same date after `months`, e.g. 01-04-2026 + 12 -> 31-03-2027
export const periodEnd = (from, months) => {
  const d = parseDMY(from)
  if (!d) return ''
  return toDMY(new Date(d.getFullYear(), d.getMonth() + months, d.getDate() - 1))
}

export const PERIOD_INVALID = 'Tax To is before Tax From'
export const periodLabel = (from, to) => {
  const a = parseDMY(from)
  const b = parseDMY(to)
  if (!a || !b) return ''
  if (b < a) return PERIOD_INVALID
  const days = Math.round((b - a) / 86400000) + 1
  const months = Math.round(days / 30.44)
  return months >= 1 ? `${months} month${months === 1 ? '' : 's'} (${days} days)` : `${days} day${days === 1 ? '' : 's'}`
}

// What handleDateBlur turns a typed date into (2-digit year -> 20YY), to check it on blur
export const normalizeTypedDate = (value) => {
  const parts = (value || '').split('-')
  return parts.length === 3 && parts[2].length === 2
    ? `${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}-20${parts[2]}`
    : value
}

// Keeps digits and one decimal point
export const amountInput = (v) => v.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1')
