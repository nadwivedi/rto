import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { hasBankDetails, upiQrDataUrl } from '../../utils/upi.js'
import { amountInWords } from '../Quotation/quotationPdf'
import { workName, itemVehicle, orderVehicles } from './orderBookUtils'

// The PDF font has no ₹ sign, so amounts print as "Rs. 1,234.00"
const money = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const C = {
  brand: [30, 64, 175], // blue-800
  brandSoft: [239, 246, 255], // blue-50
  ink: [15, 23, 42], // slate-900
  text: [51, 65, 85], // slate-700
  muted: [100, 116, 139], // slate-500
  line: [226, 232, 240], // slate-200
  panel: [248, 250, 252], // slate-50
  green: [21, 128, 61],
  greenSoft: [220, 252, 231],
  red: [190, 18, 60],
  redSoft: [255, 228, 230],
  amber: [180, 83, 9],
  plate: [252, 211, 77], // amber-300, like a number plate
}

const ITEM_STATUS_TEXT = { pending: 'Pending', dispatched: 'At RTO', done: 'Done' }

// Invoice for one Order Book order. `business` is the account (bill name, address, mobiles);
// `payment` is its bank / UPI details from Settings. The UPI QR asks for the balance still due.
export const buildOrderInvoicePdf = async (order, business = {}, payment = null) => {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const M = 14
  const total = Number(order.totalAmount) || 0
  const received = Number(order.received) || 0
  const due = Math.max(total - received, 0)
  const paid = due === 0 && total > 0

  const font = (style, size, color = C.text) => {
    doc.setFont('helvetica', style)
    doc.setFontSize(size)
    doc.setTextColor(...color)
  }

  // ---------- Header: business on the left, INVOICE + number on the right ----------
  doc.setFillColor(...C.brand)
  doc.rect(0, 0, W, 4, 'F')

  const businessName = business.billName || business.name || ''
  const rightW = 62
  const nameMaxW = W - M * 2 - rightW - 6
  let nameSize = 18
  font('bold', nameSize, C.brand)
  while (nameSize > 12 && doc.getTextWidth(businessName) > nameMaxW) {
    nameSize -= 0.5
    doc.setFontSize(nameSize)
  }
  let y = 16
  const nameLines = doc.splitTextToSize(businessName, nameMaxW).slice(0, 2)
  nameLines.forEach((line) => { doc.text(line, M, y); y += nameSize * 0.42 })
  y += 1
  font('normal', 8.8, C.muted)
  const subLines = [
    ...(business.billDescription ? doc.splitTextToSize(business.billDescription, nameMaxW).slice(0, 1) : []),
    ...(business.address ? doc.splitTextToSize(business.address, nameMaxW).slice(0, 2) : []),
  ]
  const contact = [[business.mobile1, business.mobile2].filter(Boolean).join(', '), business.email].filter(Boolean).join('   ')
  if (contact) subLines.push(contact)
  subLines.forEach((line) => { doc.text(line, M, y); y += 4.3 })

  font('bold', 24, C.ink)
  doc.text('INVOICE', W - M, 18, { align: 'right' })
  font('normal', 9, C.muted)
  doc.text('Invoice No.', W - M - rightW + 4, 27)
  doc.text('Date', W - M - rightW + 4, 32.5)
  font('bold', 9, C.ink)
  doc.text(order.orderNumber || '-', W - M, 27, { align: 'right' })
  doc.text(order.orderDate || '-', W - M, 32.5, { align: 'right' })

  // Status pill under the invoice details
  const pill = paid
    ? { text: 'PAID', fg: C.green, bg: C.greenSoft }
    : received > 0
      ? { text: 'PARTLY PAID', fg: C.amber, bg: [254, 243, 199] }
      : { text: 'UNPAID', fg: C.red, bg: C.redSoft }
  font('bold', 8, pill.fg)
  const pillW = doc.getTextWidth(pill.text) + 8
  doc.setFillColor(...pill.bg)
  doc.roundedRect(W - M - pillW, 36, pillW, 6, 3, 3, 'F')
  doc.text(pill.text, W - M - pillW / 2, 40, { align: 'center' })

  y = Math.max(y, 44) + 3
  doc.setDrawColor(...C.line)
  doc.setLineWidth(0.3)
  doc.line(M, y, W - M, y)
  y += 6

  // ---------- Bill to + vehicle cards ----------
  const cardH = 26
  const gap = 6
  const billW = (W - M * 2 - gap) * 0.6
  const vehW = W - M * 2 - gap - billW
  doc.setFillColor(...C.panel)
  doc.roundedRect(M, y, billW, cardH, 2, 2, 'F')
  doc.roundedRect(M + billW + gap, y, vehW, cardH, 2, 2, 'F')

  font('bold', 7.5, C.muted)
  doc.text('BILL TO', M + 4, y + 6)
  font('bold', 11.5, C.ink)
  doc.text(doc.splitTextToSize(order.partyName || order.ownerName || '-', billW - 8)[0], M + 4, y + 12.5)
  font('normal', 8.8, C.text)
  let by = y + 17.5
  if (order.partyName && order.ownerName && order.ownerName !== order.partyName) {
    doc.text(doc.splitTextToSize(`Owner: ${order.ownerName}`, billW - 8)[0], M + 4, by); by += 4.3
  }
  if (order.mobileNumber) doc.text(`Mobile: ${order.mobileNumber}`, M + 4, by)

  const vx = M + billW + gap
  font('bold', 7.5, C.muted)
  doc.text('VEHICLE', vx + 4, y + 6)
  // Number plate: yellow with a dark border
  font('bold', 11.5, C.ink)
  const vehicles = orderVehicles(order)
  const plateText = vehicles.length > 1 ? `${vehicles[0]} +${vehicles.length - 1}` : vehicles[0] || '-'
  const plateW = Math.min(doc.getTextWidth(plateText) + 8, vehW - 8)
  doc.setFillColor(...C.plate)
  doc.setDrawColor(...C.ink)
  doc.setLineWidth(0.6)
  doc.roundedRect(vx + 4, y + 9, plateW, 8, 1.2, 1.2, 'FD')
  doc.text(plateText, vx + 4 + plateW / 2, y + 14.6, { align: 'center' })
  font('normal', 8, C.muted)
  doc.text(`${(order.items || []).length} work item${(order.items || []).length === 1 ? '' : 's'}`, vx + 4, y + 22.5)
  y += cardH + 7

  // ---------- Items ----------
  const items = order.items || []
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [['#', 'Work', 'Validity', 'Status', 'Amount (Rs.)']],
    body: items.map((item, i) => [
      String(i + 1).padStart(2, '0'),
      // With more than one vehicle, each line says which one it is for
      (vehicles.length > 1 ? `${itemVehicle(order, item)} - ` : '') + workName(item) + (item.type !== 'other' && item.label ? `\n${item.label}` : ''),
      item.validFrom || item.validTo ? `${item.validFrom || '-'}\nto ${item.validTo || '-'}` : '-',
      ITEM_STATUS_TEXT[item.status] || '',
      money(item.amount),
    ]),
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9, cellPadding: { top: 3, bottom: 3, left: 3, right: 3 }, textColor: C.text, valign: 'middle' },
    headStyles: { fillColor: C.brand, textColor: 255, fontStyle: 'bold', fontSize: 8.5 },
    alternateRowStyles: { fillColor: C.panel },
    columnStyles: {
      0: { cellWidth: 11, halign: 'center', textColor: C.muted },
      1: { fontStyle: 'bold', textColor: C.ink },
      2: { cellWidth: 34, fontSize: 8.3 },
      3: { cellWidth: 22, halign: 'center', fontSize: 8.3 },
      4: { cellWidth: 32, halign: 'right', fontStyle: 'bold', textColor: C.ink },
    },
    didParseCell: (data) => {
      if (data.section === 'head' && data.column.index === 4) data.cell.styles.halign = 'right'
      if (data.section === 'head' && data.column.index === 3) data.cell.styles.halign = 'center'
      if (data.section === 'body' && data.column.index === 3) {
        const s = items[data.row.index]?.status
        data.cell.styles.textColor = s === 'done' ? C.green : s === 'dispatched' ? C.amber : C.muted
        data.cell.styles.fontStyle = 'bold'
      }
    },
  })
  // Thin rule under the table
  y = doc.lastAutoTable.finalY
  doc.setDrawColor(...C.line)
  doc.setLineWidth(0.3)
  doc.line(M, y, W - M, y)
  y += 6

  const ensure = (h) => { if (y + h > H - 22) { doc.addPage(); y = 20 } }
  ensure(40)

  // ---------- Amount in words (left) + totals (right) ----------
  const totW = 74
  const tx = W - M - totW
  const rows = [['Sub Total', money(total)], ['Received', `- ${money(received)}`]]
  font('normal', 9, C.muted)
  rows.forEach(([k, v], i) => {
    font('normal', 9, C.muted)
    doc.text(k, tx + 4, y + 4 + i * 6.5)
    font('bold', 9, C.ink)
    doc.text(v, W - M - 4, y + 4 + i * 6.5, { align: 'right' })
  })
  const boxY = y + 15
  doc.setFillColor(...(due > 0 ? C.brand : C.green))
  doc.roundedRect(tx, boxY, totW, 11, 1.8, 1.8, 'F')
  font('bold', 9.5, [255, 255, 255])
  doc.text(due > 0 ? 'Balance Due' : 'Paid in Full', tx + 4, boxY + 7.2)
  font('bold', 12, [255, 255, 255])
  doc.text(`Rs. ${money(due)}`, W - M - 4, boxY + 7.4, { align: 'right' })

  const wordsW = W - M * 2 - totW - 8
  font('bold', 7.5, C.muted)
  doc.text('AMOUNT IN WORDS', M, y + 4)
  font('italic', 9, C.ink)
  const words = doc.splitTextToSize(amountInWords(total), wordsW)
  doc.text(words, M, y + 9.5)
  let ly = y + 9.5 + words.length * 4.4 + 3
  if (order.remarks) {
    font('bold', 7.5, C.muted)
    doc.text('NOTES', M, ly + 2)
    font('normal', 8.8, C.text)
    const notes = doc.splitTextToSize(order.remarks, wordsW)
    doc.text(notes, M, ly + 7)
    ly += 7 + notes.length * 4.3
  }
  y = Math.max(boxY + 11, ly) + 8

  // ---------- Payment details (left) + signature (right), pinned to the bottom ----------
  const showPayment = due > 0 && payment && payment.showOnQuotation !== false
  const bank = showPayment && hasBankDetails(payment)
    ? [
        ['A/c Name', payment.accountHolderName || businessName],
        ['Bank', payment.bankName],
        ['A/c No.', payment.accountNumber],
        ['IFSC', payment.ifsc],
        ['Branch', payment.branch],
      ].filter(([, v]) => v)
    : []
  const qr = showPayment && payment.upiId
    ? await upiQrDataUrl({ upiId: payment.upiId, name: payment.accountHolderName || businessName, amount: due, note: order.orderNumber }, 240).catch(() => null)
    : null
  const qrSize = 28
  const boxH = bank.length || qr ? Math.max(bank.length * 5 + 13, qr ? qrSize + 12 : 0, 22) : 0
  const bandH = Math.max(boxH, 26)
  const footerH = 12
  ensure(bandH + footerH)
  const top = Math.max(y, H - footerH - 6 - bandH)

  if (boxH) {
    const boxW = 120
    doc.setDrawColor(...C.line)
    doc.setLineWidth(0.3)
    doc.setFillColor(...C.brandSoft)
    doc.roundedRect(M, top, boxW, boxH, 2, 2, 'FD')
    font('bold', 7.5, C.brand)
    doc.text('PAY TO', M + 4, top + 6)
    const textW = qr ? boxW - qrSize - 12 : boxW - 8
    bank.forEach(([k, v], i) => {
      const ry = top + 12 + i * 5
      font('normal', 8.5, C.muted)
      doc.text(k, M + 4, ry)
      font('bold', 8.5, C.ink)
      doc.text(doc.splitTextToSize(String(v), textW - 22)[0], M + 24, ry)
    })
    if (qr) {
      const qx = M + boxW - qrSize - 4
      doc.setFillColor(255, 255, 255)
      doc.roundedRect(qx - 1, top + 2, qrSize + 2, qrSize + 2, 1, 1, 'F')
      doc.addImage(qr, 'PNG', qx, top + 3, qrSize, qrSize, undefined, 'FAST')
      font('bold', 7, C.ink)
      doc.text('Scan to pay (UPI)', qx + qrSize / 2, top + qrSize + 7, { align: 'center', maxWidth: qrSize + 8 })
      if (!bank.length) {
        font('normal', 8.5, C.muted)
        doc.text('UPI ID', M + 4, top + 12)
        font('bold', 8.5, C.ink)
        doc.text(payment.upiId, M + 24, top + 12)
        font('normal', 8.5, C.muted)
        doc.text('Amount', M + 4, top + 17)
        font('bold', 8.5, C.ink)
        doc.text(`Rs. ${money(due)}`, M + 24, top + 17)
      } else {
        font('normal', 8.5, C.muted)
        doc.text('UPI ID', M + 4, top + 12 + bank.length * 5)
        font('bold', 8.5, C.ink)
        doc.text(doc.splitTextToSize(payment.upiId, textW - 22)[0], M + 24, top + 12 + bank.length * 5)
      }
    }
  }

  const sigW = 58
  const sx = W - M - sigW
  font('bold', 9, C.ink)
  doc.text(doc.splitTextToSize(`For ${businessName}`, sigW), W - M, top + 6, { align: 'right' })
  doc.setDrawColor(...C.muted)
  doc.setLineWidth(0.3)
  doc.line(sx, top + bandH - 6, W - M, top + bandH - 6)
  font('normal', 8.5, C.muted)
  doc.text('Authorised Signatory', W - M, top + bandH - 2, { align: 'right' })

  // ---------- Footer ----------
  const fy = H - 10
  doc.setDrawColor(...C.line)
  doc.line(M, fy - 4, W - M, fy - 4)
  font('bold', 8.5, C.brand)
  doc.text('Thank you for your business!', M, fy)
  font('normal', 7.5, C.muted)
  doc.text('This is a computer generated invoice.', W - M, fy, { align: 'right' })
  doc.setFillColor(...C.brand)
  doc.rect(0, H - 3, W, 3, 'F')

  return doc
}

export const orderInvoiceFileName = (order) =>
  `Invoice-${order.orderNumber || 'Order'}-${(order.vehicleNumber || '').replace(/[^\w]+/g, '')}.pdf`
