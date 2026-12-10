import QRCode from 'qrcode'

export const UPI_RE = /^[\w.-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/
export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/

// upi://pay link any UPI app understands. With an amount the app opens with it filled in.
export const upiLink = ({ upiId, name, amount, note }) => {
  // encodeURIComponent (not URLSearchParams): some UPI apps show '+' for spaces and want a plain '@'
  const enc = (v) => encodeURIComponent(v).replace(/%40/g, '@')
  const parts = [`pa=${enc(upiId)}`, `pn=${enc(name || upiId)}`]
  if (amount > 0) parts.push(`am=${Number(amount).toFixed(2)}`)
  parts.push('cu=INR')
  if (note) parts.push(`tn=${enc(note.slice(0, 50))}`)
  return `upi://pay?${parts.join('&')}`
}

// QR code image (PNG data URL) for the UPI link, or null if there is no valid UPI ID
export const upiQrDataUrl = async (opts, size = 360) => {
  if (!opts?.upiId || !UPI_RE.test(opts.upiId)) return null
  return QRCode.toDataURL(upiLink(opts), { width: size, margin: 1, errorCorrectionLevel: 'M' })
}

export const hasBankDetails = (p) => Boolean(p && (p.accountNumber || p.bankName || p.ifsc))
