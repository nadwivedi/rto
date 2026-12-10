import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { hasBankDetails, upiQrDataUrl } from '../../utils/upi.js'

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

// Builds the quotation PDF. `business` is the account (bill name, address, mobiles);
// `payment` is its bank / UPI details from Settings, printed at the bottom with a scan-to-pay QR.
export const buildQuotationPdf = async (q, business = {}, payment = null) => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const M = 14
  const accent = [39, 55, 79]

  // Business header. The name gets the left side up to the QUOTATION word: it shrinks to fit,
  // and a very long name wraps onto a second line (the header grows instead of overlapping).
  const businessName = business.billName || business.name || ''
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  const titleW = doc.getTextWidth('QUOTATION')
  const nameMaxW = pageW - M * 2 - titleW - 10
  let nameSize = 17
  doc.setFontSize(nameSize)
  while (nameSize > 12 && doc.getTextWidth(businessName) > nameMaxW) {
    nameSize -= 0.5
    doc.setFontSize(nameSize)
  }
  const nameLines = doc.splitTextToSize(businessName, nameMaxW).slice(0, 2)
  const nameLineH = nameSize * 0.45
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  const sub = [business.billDescription, business.address].filter(Boolean).join('  |  ')
  const subLines = sub ? doc.splitTextToSize(sub, nameMaxW).slice(0, 2) : []
  const contact = [[business.mobile1, business.mobile2].filter(Boolean).join(', '), business.email].filter(Boolean).join('  |  ')
  const contactLines = contact ? doc.splitTextToSize(`Contact: ${contact}`, nameMaxW).slice(0, 1) : []
  const headerH = Math.max(30, 7 + nameLines.length * nameLineH + (subLines.length + contactLines.length) * 4.5 + 5)

  doc.setFillColor(...accent)
  doc.rect(0, 0, pageW, headerH, 'F')
  doc.setTextColor(255, 255, 255)
  let hy = 12
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(nameSize)
  nameLines.forEach((line, i) => doc.text(line, M, hy + i * nameLineH))
  hy += (nameLines.length - 1) * nameLineH + 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  ;[...subLines, ...contactLines].forEach((line) => { doc.text(line, M, hy); hy += 4.5 })
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.text('QUOTATION', pageW - M, 13, { align: 'right' })

  // Quotation details (right) and party (left)
  doc.setTextColor(30, 41, 59)
  let y = headerH + 10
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

  // Payment details (left) and signature (right) share the bottom band of the page
  const showPayment = payment && payment.showOnQuotation !== false
  const bank = showPayment && hasBankDetails(payment)
    ? [
        ['A/c Name', payment.accountHolderName || businessName],
        ['Bank', payment.bankName],
        ['A/c No.', payment.accountNumber],
        ['IFSC', payment.ifsc],
        ['Branch', payment.branch],
      ].filter(([, v]) => v)
    : []
  const qr = showPayment
    ? await upiQrDataUrl({ upiId: payment.upiId, name: payment.accountHolderName || businessName, amount: q.totalAmount, note: q.quotationNumber }, 240).catch(() => null)
    : null
  const qrSize = 30
  const boxH = bank.length || qr ? Math.max(bank.length * 5 + 12, qr ? qrSize + 14 : 0) : 0
  const bandH = Math.max(boxH, 26)
  ensure(bandH + 4)
  const top = Math.max(y + 4, pageH - 14 - bandH)

  if (boxH) {
    const boxW = 118
    doc.setDrawColor(203, 213, 225)
    doc.setFillColor(248, 250, 252)
    doc.roundedRect(M, top, boxW, boxH, 2, 2, 'FD')
    doc.setTextColor(30, 41, 59)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.text('PAYMENT DETAILS', M + 4, top + 6)
    doc.setFontSize(8.5)
    const textW = qr ? boxW - qrSize - 14 : boxW - 8
    bank.forEach(([k, v], i) => {
      const ly = top + 12 + i * 5
      doc.setFont('helvetica', 'normal')
      doc.setTextColor(100, 116, 139)
      doc.text(k, M + 4, ly)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(30, 41, 59)
      doc.text(doc.splitTextToSize(String(v), textW - 18)[0], M + 22, ly)
    })
    if (qr) {
      const qx = M + boxW - qrSize - 4
      doc.addImage(qr, 'PNG', qx, top + 3, qrSize, qrSize, undefined, 'FAST')
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(7.5)
      doc.text('Scan & pay with any UPI app', qx + qrSize / 2, top + qrSize + 6, { align: 'center', maxWidth: qrSize + 8 })
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(7)
      doc.text(payment.upiId, qx + qrSize / 2, top + qrSize + 9.5, { align: 'center', maxWidth: qrSize + 8 })
      if (!bank.length) {
        doc.setFontSize(8.5)
        doc.setFont('helvetica', 'normal')
        doc.setTextColor(100, 116, 139)
        doc.text('UPI ID', M + 4, top + 12)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(30, 41, 59)
        doc.text(payment.upiId, M + 22, top + 12)
        doc.setFont('helvetica', 'normal')
        doc.text(`Amount: Rs. ${money(q.totalAmount)}`, M + 4, top + 18)
      }
    }
  }

  doc.setTextColor(30, 41, 59)
  doc.setFontSize(9)
  doc.setFont('helvetica', 'bold')
  const sigW = boxH ? pageW - M * 2 - 124 : 90
  doc.text(doc.splitTextToSize(`For ${businessName}`, sigW), pageW - M, top + 6, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.text('Authorised Signatory', pageW - M, top + bandH - 2, { align: 'right' })

  return doc
}

export const quotationFileName = (q) => `${q.quotationNumber || 'Quotation'}-${(q.partyName || '').replace(/[^\w]+/g, '_')}.pdf`
