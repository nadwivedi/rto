import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

// The PDF font has no ₹ sign, so amounts print as "Rs. 1,234.00"
const money = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const formatDMY = (iso) => {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${d}-${m}-${y}`
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
const belowHundred = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`)
const belowThousand = (n) => {
  const h = Math.floor(n / 100)
  const r = n % 100
  return [h ? `${ONES[h]} Hundred` : '', r ? belowHundred(r) : ''].filter(Boolean).join(' ')
}
// Indian system: crore, lakh, thousand
const wholeToWords = (n) => {
  if (n === 0) return 'Zero'
  const parts = []
  const crore = Math.floor(n / 10000000)
  const lakh = Math.floor((n % 10000000) / 100000)
  const thousand = Math.floor((n % 100000) / 1000)
  const rest = n % 1000
  if (crore) parts.push(`${wholeToWords(crore)} Crore`)
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`)
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`)
  if (rest) parts.push(belowThousand(rest))
  return parts.join(' ')
}
export const amountInWords = (amount) => {
  const rupees = Math.floor(amount || 0)
  const paise = Math.round(((amount || 0) - rupees) * 100)
  return `Rupees ${wholeToWords(rupees)}${paise ? ` and ${belowHundred(paise)} Paise` : ''} Only`
}

// Builds the quotation PDF. `business` is the logged-in account (bill name, address, mobiles).
export const buildQuotationPdf = (q, business = {}) => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const M = 14
  const accent = [39, 55, 79]

  // Business header
  doc.setFillColor(...accent)
  doc.rect(0, 0, pageW, 30, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(17)
  doc.text(business.billName || business.name || 'Quotation', M, 12)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  const sub = [business.billDescription, business.address].filter(Boolean).join('  |  ')
  if (sub) doc.text(doc.splitTextToSize(sub, pageW - M * 2 - 50)[0], M, 18)
  const contact = [[business.mobile1, business.mobile2].filter(Boolean).join(', '), business.email].filter(Boolean).join('  |  ')
  if (contact) doc.text(`Contact: ${contact}`, M, 24)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.text('QUOTATION', pageW - M, 13, { align: 'right' })

  // Quotation details (right) and party (left)
  doc.setTextColor(30, 41, 59)
  let y = 40
  doc.setFontSize(9)
  doc.setFont('helvetica', 'bold')
  doc.text('QUOTATION TO', M, y)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text(q.partyName || '', M, y + 6)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  let py = y + 11
  if (q.address) {
    const lines = doc.splitTextToSize(q.address, 95)
    doc.text(lines, M, py)
    py += lines.length * 4.5
  }
  if (q.mobile) { doc.text(`Mobile: ${q.mobile}`, M, py); py += 4.5 }

  const details = [
    ['Quotation No.', q.quotationNumber || ''],
    ['Date', formatDMY(q.quotationDate)],
    ...(q.vehicleNumber ? [['Vehicle No.', q.vehicleNumber]] : []),
    ...(q.validUntil ? [['Valid Until', formatDMY(q.validUntil)]] : []),
  ]
  details.forEach(([k, v], i) => {
    doc.setFont('helvetica', 'normal')
    doc.text(k, pageW - M - 62, y + i * 6)
    doc.setFont('helvetica', 'bold')
    doc.text(v, pageW - M, y + i * 6, { align: 'right' })
  })

  y = Math.max(py, y + details.length * 6) + 4
  if (q.subject) {
    doc.setFont('helvetica', 'bold')
    doc.text('Subject: ', M, y)
    doc.setFont('helvetica', 'normal')
    const lines = doc.splitTextToSize(q.subject, pageW - M * 2 - 16)
    doc.text(lines, M + 15, y)
    y += lines.length * 4.5 + 2
  }

  const showVehicle = (q.items || []).some((it) => it.vehicleNumber)
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [['#', 'Description', ...(showVehicle ? ['Vehicle No.'] : []), 'Qty', 'Rate (Rs.)', 'Amount (Rs.)']],
    body: (q.items || []).map((it, i) => [
      i + 1, it.description, ...(showVehicle ? [it.vehicleNumber || ''] : []), it.qty, money(it.rate), money(it.amount),
    ]),
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 2.2, textColor: [30, 41, 59], lineColor: [203, 213, 225] },
    headStyles: { fillColor: accent, textColor: 255, fontStyle: 'bold' },
    columnStyles: showVehicle
      ? { 0: { cellWidth: 9, halign: 'center' }, 2: { cellWidth: 30 }, 3: { cellWidth: 13, halign: 'center' }, 4: { cellWidth: 27, halign: 'right' }, 5: { cellWidth: 30, halign: 'right' } }
      : { 0: { cellWidth: 9, halign: 'center' }, 2: { cellWidth: 13, halign: 'center' }, 3: { cellWidth: 27, halign: 'right' }, 4: { cellWidth: 30, halign: 'right' } },
  })

  y = doc.lastAutoTable.finalY + 4
  const ensure = (h) => { if (y + h > pageH - 20) { doc.addPage(); y = 20 } }
  ensure(24)
  const totals = [['Sub Total', money(q.subTotal)], ...(q.discount ? [['Discount', `- ${money(q.discount)}`]] : [])]
  doc.setFontSize(9)
  totals.forEach(([k, v]) => {
    doc.setFont('helvetica', 'normal')
    doc.text(k, pageW - M - 62, y)
    doc.text(v, pageW - M, y, { align: 'right' })
    y += 5.5
  })
  doc.setFillColor(241, 245, 249)
  doc.rect(pageW - M - 66, y - 4, 66, 8, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.5)
  doc.text('Total', pageW - M - 62, y + 1.5)
  doc.text(`Rs. ${money(q.totalAmount)}`, pageW - M - 2, y + 1.5, { align: 'right' })
  y += 10
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(9)
  const words = doc.splitTextToSize(amountInWords(q.totalAmount), pageW - M * 2)
  doc.text(words, M, y)
  y += words.length * 4.5 + 4

  const block = (title, text) => {
    if (!text) return
    const lines = doc.splitTextToSize(text, pageW - M * 2)
    ensure(lines.length * 4.5 + 8)
    doc.setFont('helvetica', 'bold')
    doc.text(title, M, y)
    doc.setFont('helvetica', 'normal')
    doc.text(lines, M, y + 5)
    y += lines.length * 4.5 + 9
  }
  block('Notes', q.notes)
  block('Terms & Conditions', q.terms)

  ensure(22)
  y = Math.max(y + 6, pageH - 36)
  doc.setFont('helvetica', 'bold')
  doc.text(`For ${business.billName || business.name || ''}`, pageW - M, y, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.text('Authorised Signatory', pageW - M, y + 16, { align: 'right' })

  return doc
}

export const quotationFileName = (q) => `${q.quotationNumber || 'Quotation'}-${(q.partyName || '').replace(/[^\w]+/g, '_')}.pdf`
