const fs = require('fs')
const path = require('path')
const mongoose = require('mongoose')
const Order = require('../models/Order')
const OrderCounter = require('../models/OrderCounter')
const Party = require('../models/Party')
const Puc = require('../models/Puc')
const Fitness = require('../models/Fitness')
const Tax = require('../models/Tax')
const Insurance = require('../models/Insurance')
const Gps = require('../models/Gps')
const pucController = require('./pucController')
const fitnessController = require('./fitnessController')
const taxController = require('./taxController')
const insuranceController = require('./insuranceController')
const gpsController = require('./gpsController')

const ITEM_TYPES = ['puc', 'fitness', 'tax', 'insurance', 'gps', 'other']

// Work that ends up as a record in its own section. 'other' (transfer, NOC ...) stays in the order only.
const SECTIONS = {
  puc: { model: Puc, modelName: 'Puc', create: (...a) => pucController.createPuc(...a) },
  fitness: { model: Fitness, modelName: 'Fitness', create: (...a) => fitnessController.createFitness(...a) },
  tax: { model: Tax, modelName: 'Tax', create: (...a) => taxController.createTax(...a) },
  insurance: { model: Insurance, modelName: 'Insurance', create: (...a) => insuranceController.createInsurance(...a) },
  gps: { model: Gps, modelName: 'Gps', create: (...a) => gpsController.createGps(...a) }
}

const uploadsDir = path.join(__dirname, '..', 'uploads', 'order-documents')

const DATE_RE = /^\d{2}-\d{2}-\d{4}$/

const todayString = () => {
  const now = new Date(Date.now() + 5.5 * 60 * 60 * 1000) // India date
  const dd = String(now.getUTCDate()).padStart(2, '0')
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0')
  return `${dd}-${mm}-${now.getUTCFullYear()}`
}

const isValidId = (id) => mongoose.Types.ObjectId.isValid(String(id || ''))

const saveDocument = ({ dataUrl, orderNumber, userId, originalName }) => {
  if (!dataUrl || typeof dataUrl !== 'string') return null
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp)|application\/pdf);base64,(.+)$/)
  if (!match) return null
  const mimeType = match[1]
  const ext = mimeType === 'application/pdf' ? 'pdf' : mimeType.split('/')[1].replace('jpeg', 'jpg')
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true })
  const safe = String(orderNumber || 'order').replace(/[^a-zA-Z0-9]/g, '')
  const filename = `order-${safe}-${userId}-${Date.now()}.${ext}`
  fs.writeFileSync(path.join(uploadsDir, filename), Buffer.from(match[2], 'base64'))
  return { relativePath: `/uploads/order-documents/${filename}`, mimeType, originalName: originalName || filename }
}

// Runs a section's own create handler, so the record gets the same checks, status and
// "older record is renewed" handling as one added from that section's page.
const runCreate = (handler, user, body) => new Promise((resolve) => {
  const res = {
    statusCode: 200,
    status (code) { this.statusCode = code; return this },
    json (data) { resolve({ status: this.statusCode, data }) }
  }
  Promise.resolve(handler({ user, body, params: {}, query: {} }, res))
    .catch((err) => resolve({ status: 500, data: { success: false, message: err.message } }))
})

const nextOrderNumber = async (userId) => {
  const counter = await OrderCounter.findOneAndUpdate(
    { userId },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  )
  return `ORD-${String(counter.seq).padStart(4, '0')}`
}

const plate = (v) => String(v || '').replace(/[\s-]/g, '').toUpperCase()

// The vehicle a work is for: its own, else the order's main vehicle
const vehicleOf = (order, item) => item.vehicleNumber || order.vehicleNumber

// First vehicle named on the works sent, used as the order's main vehicle when none is sent
const firstItemVehicle = (items) => (Array.isArray(items) ? plate(items.find((i) => plate(i?.vehicleNumber))?.vehicleNumber) : '')

// Items sent from the form: [{ type, label, amount, vehicleNumber }]; a blank vehicle means the order's main vehicle
const cleanItems = (items) => {
  if (!Array.isArray(items)) return { error: 'Add at least one work item' }
  const out = []
  for (const raw of items) {
    const type = String(raw?.type || '').toLowerCase()
    if (!ITEM_TYPES.includes(type)) return { error: `Unknown work type: ${raw?.type}` }
    const amount = Number(raw?.amount)
    if (!Number.isFinite(amount) || amount < 0) return { error: 'Each work item needs an amount (0 or more)' }
    const label = String(raw?.label || '').trim()
    if (type === 'other' && !label) return { error: 'Write the name of the work for "Other"' }
    out.push({ ...(raw?._id && isValidId(raw._id) ? { _id: raw._id } : {}), type, label, amount, vehicleNumber: plate(raw?.vehicleNumber) })
  }
  if (out.length === 0) return { error: 'Add at least one work item' }
  return { items: out }
}

const resolveParty = async (userId, partyId) => {
  if (!partyId) return { partyId: null, partyName: '' }
  if (!isValidId(partyId)) return { error: 'Invalid party' }
  const party = await Party.findOne({ _id: partyId, userId }).select('partyName').lean()
  if (!party) return { error: 'Party not found' }
  return { partyId: party._id, partyName: party.partyName }
}

const receivedLeft = (order) =>
  Math.max(0, (Number(order.received) || 0) - order.items.reduce((sum, i) => sum + (Number(i.paidApplied) || 0), 0))

const counts = (order) => {
  const c = { pending: 0, dispatched: 0, done: 0 }
  order.items.forEach((i) => { c[i.status] = (c[i.status] || 0) + 1 })
  return c
}

const present = (order) => {
  const o = order.toObject ? order.toObject() : order
  return { ...o, itemCounts: counts(o), receivedLeft: receivedLeft(o), due: Math.max(0, (o.totalAmount || 0) - (o.received || 0)) }
}

// GET /api/orders?status=&itemStatus=&search=&page=&limit=
exports.listOrders = async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id)
    const page = Math.max(1, parseInt(req.query.page, 10) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20))
    const filter = { userId }

    if (['pending', 'in_progress', 'completed'].includes(req.query.status)) filter.status = req.query.status
    if (['pending', 'dispatched', 'done'].includes(req.query.itemStatus)) filter['items.status'] = req.query.itemStatus
    if (ITEM_TYPES.includes(req.query.type)) filter['items.type'] = req.query.type
    if (req.query.partyId && isValidId(req.query.partyId)) filter.partyId = new mongoose.Types.ObjectId(req.query.partyId)

    const search = String(req.query.search || '').trim()
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
      filter.$or = [{ orderNumber: rx }, { vehicleNumber: rx }, { 'items.vehicleNumber': rx }, { partyName: rx }, { ownerName: rx }, { mobileNumber: rx }]
    }

    const [orders, total, summary] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Order.countDocuments(filter),
      Order.aggregate([
        { $match: { userId } },
        { $unwind: '$items' },
        {
          $group: {
            _id: null,
            pendingItems: { $sum: { $cond: [{ $eq: ['$items.status', 'pending'] }, 1, 0] } },
            dispatchedItems: { $sum: { $cond: [{ $eq: ['$items.status', 'dispatched'] }, 1, 0] } },
            doneItems: { $sum: { $cond: [{ $eq: ['$items.status', 'done'] }, 1, 0] } },
            pendingValue: { $sum: { $cond: [{ $ne: ['$items.status', 'done'] }, '$items.amount', 0] } }
          }
        }
      ])
    ])

    const orderCounts = await Order.aggregate([
      { $match: { userId } },
      { $group: { _id: '$status', count: { $sum: 1 }, total: { $sum: '$totalAmount' }, received: { $sum: '$received' } } }
    ])
    const byStatus = { pending: 0, in_progress: 0, completed: 0 }
    let totalValue = 0
    let totalReceived = 0
    orderCounts.forEach((r) => {
      byStatus[r._id] = r.count
      totalValue += r.total || 0
      totalReceived += r.received || 0
    })

    res.json({
      success: true,
      data: orders.map(present),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      summary: {
        orders: byStatus,
        items: summary[0] ? { pending: summary[0].pendingItems, dispatched: summary[0].dispatchedItems, done: summary[0].doneItems } : { pending: 0, dispatched: 0, done: 0 },
        pendingValue: summary[0]?.pendingValue || 0,
        totalValue,
        totalReceived
      }
    })
  } catch (error) {
    console.error('Error listing orders:', error)
    res.status(500).json({ success: false, message: 'Error loading orders' })
  }
}

// GET /api/orders/:id
exports.getOrder = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(404).json({ success: false, message: 'Order not found' })
    const order = await Order.findOne({ _id: req.params.id, userId: req.user.id })
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' })
    res.json({ success: true, data: present(order) })
  } catch (error) {
    console.error('Error loading order:', error)
    res.status(500).json({ success: false, message: 'Error loading order' })
  }
}

const PAYMENT_MODES = ['Cash', 'UPI', 'Bank']

// POST /api/orders  { partyId, vehicleNumber, ownerName, mobileNumber, orderDate, items, received, paymentMode, remarks }
exports.createOrder = async (req, res) => {
  try {
    const { partyId, vehicleNumber, ownerName, mobileNumber, orderDate, items, received, paymentMode, remarks } = req.body || {}
    if (paymentMode && !PAYMENT_MODES.includes(paymentMode)) return res.status(400).json({ success: false, message: 'Payment mode must be Cash, UPI or Bank' })
    const vno = plate(vehicleNumber) || firstItemVehicle(items)
    if (!vno) return res.status(400).json({ success: false, message: 'Vehicle number is required' })
    if (orderDate && !DATE_RE.test(orderDate)) return res.status(400).json({ success: false, message: 'Order date must be DD-MM-YYYY' })

    const cleaned = cleanItems(items)
    if (cleaned.error) return res.status(400).json({ success: false, message: cleaned.error })

    const party = await resolveParty(req.user.id, partyId)
    if (party.error) return res.status(400).json({ success: false, message: party.error })

    const total = cleaned.items.reduce((s, i) => s + i.amount, 0)
    const got = Number(received) || 0
    if (got < 0 || got > total) return res.status(400).json({ success: false, message: 'Received amount must be between 0 and the order total' })

    const order = await Order.create({
      userId: req.user.id,
      orderNumber: await nextOrderNumber(req.user.id),
      orderDate: orderDate || todayString(),
      partyId: party.partyId,
      partyName: party.partyName,
      vehicleNumber: vno,
      ownerName: String(ownerName || '').trim(),
      mobileNumber: String(mobileNumber || '').trim(),
      items: cleaned.items.map((i) => ({ ...i, vehicleNumber: i.vehicleNumber || vno })),
      received: got,
      // Only kept when money came in
      paymentMode: got > 0 ? paymentMode || 'Cash' : undefined,
      remarks: String(remarks || '').trim()
    })

    res.status(201).json({ success: true, message: `Order ${order.orderNumber} created`, data: present(order) })
  } catch (error) {
    console.error('Error creating order:', error)
    res.status(500).json({ success: false, message: 'Error creating order' })
  }
}

// PUT /api/orders/:id  - same fields as create. Finished work cannot be removed or re-priced.
exports.updateOrder = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(404).json({ success: false, message: 'Order not found' })
    const order = await Order.findOne({ _id: req.params.id, userId: req.user.id })
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' })

    const { partyId, vehicleNumber, ownerName, mobileNumber, orderDate, items, received, paymentMode, remarks } = req.body || {}
    if (paymentMode && !PAYMENT_MODES.includes(paymentMode)) return res.status(400).json({ success: false, message: 'Payment mode must be Cash, UPI or Bank' })

    const mainVehicle = plate(vehicleNumber) || firstItemVehicle(items) || order.vehicleNumber
    if (!mainVehicle) return res.status(400).json({ success: false, message: 'Vehicle number is required' })

    if (items !== undefined) {
      const cleaned = cleanItems(items)
      if (cleaned.error) return res.status(400).json({ success: false, message: cleaned.error })
      const incoming = new Map(cleaned.items.filter((i) => i._id).map((i) => [String(i._id), i]))

      for (const existing of order.items) {
        if (existing.status !== 'done') continue
        const next = incoming.get(String(existing._id))
        if (!next) return res.status(400).json({ success: false, message: 'Finished work cannot be removed from the order' })
        if (next.type !== existing.type || next.amount !== existing.amount) {
          return res.status(400).json({ success: false, message: 'Finished work cannot be changed' })
        }
      }

      const kept = new Map(order.items.map((i) => [String(i._id), i]))
      order.items = cleaned.items.map((i) => {
        const old = i._id && kept.get(String(i._id))
        if (!old) return { type: i.type, label: i.label, amount: i.amount, vehicleNumber: i.vehicleNumber || mainVehicle }
        // Finished work keeps its vehicle: its record was already made for it
        if (old.status !== 'done') {
          old.type = i.type
          old.amount = i.amount
          old.vehicleNumber = i.vehicleNumber || mainVehicle
        }
        old.label = i.label
        return old
      })
    }

    order.vehicleNumber = mainVehicle
    if (orderDate !== undefined) {
      if (orderDate && !DATE_RE.test(orderDate)) return res.status(400).json({ success: false, message: 'Order date must be DD-MM-YYYY' })
      order.orderDate = orderDate || order.orderDate
    }
    if (partyId !== undefined) {
      const party = await resolveParty(req.user.id, partyId)
      if (party.error) return res.status(400).json({ success: false, message: party.error })
      order.partyId = party.partyId
      order.partyName = party.partyName
    }
    if (ownerName !== undefined) order.ownerName = String(ownerName || '').trim()
    if (mobileNumber !== undefined) order.mobileNumber = String(mobileNumber || '').trim()
    if (remarks !== undefined) order.remarks = String(remarks || '').trim()

    const total = order.items.reduce((s, i) => s + (Number(i.amount) || 0), 0)
    if (received !== undefined) {
      const got = Number(received) || 0
      const applied = order.items.reduce((s, i) => s + (Number(i.paidApplied) || 0), 0)
      if (got < applied) return res.status(400).json({ success: false, message: `₹${applied} is already put on finished work; received cannot be less than that` })
      if (got > total) return res.status(400).json({ success: false, message: 'Received cannot be more than the order total' })
      order.received = got
      if (got === 0) order.paymentMode = undefined
      else if (paymentMode) order.paymentMode = paymentMode
      else if (!order.paymentMode) order.paymentMode = 'Cash'
    } else if (order.received > total) {
      return res.status(400).json({ success: false, message: 'Order total cannot be less than the amount received' })
    }

    await order.save()
    res.json({ success: true, message: 'Order updated', data: present(order) })
  } catch (error) {
    console.error('Error updating order:', error)
    res.status(500).json({ success: false, message: 'Error updating order' })
  }
}

// DELETE /api/orders/:id - records already made in PUC / Fitness ... stay there
exports.deleteOrder = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return res.status(404).json({ success: false, message: 'Order not found' })
    const order = await Order.findOneAndDelete({ _id: req.params.id, userId: req.user.id })
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' })
    res.json({ success: true, message: `Order ${order.orderNumber} deleted` })
  } catch (error) {
    console.error('Error deleting order:', error)
    res.status(500).json({ success: false, message: 'Error deleting order' })
  }
}

const findItem = async (req, res) => {
  if (!isValidId(req.params.id) || !isValidId(req.params.itemId)) {
    res.status(404).json({ success: false, message: 'Order not found' })
    return {}
  }
  const order = await Order.findOne({ _id: req.params.id, userId: req.user.id })
  const item = order?.items.id(req.params.itemId)
  if (!order || !item) {
    res.status(404).json({ success: false, message: 'Order work not found' })
    return {}
  }
  return { order, item }
}

// PATCH /api/orders/:id/items/:itemId/dispatch  { dispatched: true|false, dispatchDate, note }
exports.setDispatch = async (req, res) => {
  try {
    const { order, item } = await findItem(req, res)
    if (!order) return
    if (item.status === 'done') return res.status(400).json({ success: false, message: 'This work is already done' })

    const { dispatched = true, dispatchDate, note } = req.body || {}
    if (dispatched) {
      if (dispatchDate && !DATE_RE.test(dispatchDate)) return res.status(400).json({ success: false, message: 'Dispatch date must be DD-MM-YYYY' })
      item.status = 'dispatched'
      item.dispatchedAt = new Date()
      item.dispatchDate = dispatchDate || todayString()
      item.dispatchNote = String(note || '').trim()
    } else {
      item.status = 'pending'
      item.dispatchedAt = undefined
      item.dispatchDate = undefined
      item.dispatchNote = ''
    }
    await order.save()
    res.json({ success: true, message: dispatched ? 'Marked as forwarded' : 'Moved back to pending', data: present(order) })
  } catch (error) {
    console.error('Error updating dispatch:', error)
    res.status(500).json({ success: false, message: 'Error updating dispatch' })
  }
}

// PATCH /api/orders/:id/items/:itemId/done
// { validFrom, validTo, documentBase64, documentName, policyNumber, insuranceCompany, receiptNo, note }
// Saves the document, then adds the record to its section (PUC, Fitness ...) with this order's number.
exports.markDone = async (req, res) => {
  try {
    const { order, item } = await findItem(req, res)
    if (!order) return
    if (item.status === 'done') return res.status(400).json({ success: false, message: 'This work is already done' })

    const { validFrom, validTo, documentBase64, documentName, policyNumber, insuranceCompany, receiptNo, note } = req.body || {}
    const section = SECTIONS[item.type]

    if (section) {
      if (!validFrom || !validTo) return res.status(400).json({ success: false, message: 'Valid from and expiry date are required' })
      if (!DATE_RE.test(validFrom) || !DATE_RE.test(validTo)) return res.status(400).json({ success: false, message: 'Dates must be DD-MM-YYYY' })
    } else if ((validFrom && !DATE_RE.test(validFrom)) || (validTo && !DATE_RE.test(validTo))) {
      return res.status(400).json({ success: false, message: 'Dates must be DD-MM-YYYY' })
    }
    if (documentBase64 && !/^data:(image\/(jpeg|jpg|png|webp)|application\/pdf);base64,/.test(documentBase64)) {
      return res.status(400).json({ success: false, message: 'Document must be a PDF, JPG, PNG or WEBP' })
    }

    const saved = saveDocument({ dataUrl: documentBase64, orderNumber: order.orderNumber, userId: req.user.id, originalName: documentName })

    // Received money not yet used goes into this record's "paid"; the rest stays as its balance
    const amount = Number(item.amount) || 0
    const paid = Math.min(amount, receivedLeft(order))
    const balance = amount - paid

    let record = null
    if (section) {
      const vehicle = vehicleOf(order, item)
      // Owner name is for the main vehicle; another vehicle's record goes in the party's name
      const owner = vehicle === order.vehicleNumber ? order.ownerName || order.partyName : order.partyName || order.ownerName
      const common = {
        vehicleNumber: vehicle,
        mobileNumber: order.mobileNumber,
        partyId: order.partyId ? String(order.partyId) : undefined,
        date: todayString()
      }
      let body
      if (item.type === 'tax') {
        body = {
          ...common,
          ownerName: owner,
          receiptNo: receiptNo || '',
          taxAmount: amount,
          totalAmount: amount,
          paidAmount: paid,
          balanceAmount: balance,
          taxFrom: validFrom,
          taxTo: validTo,
          roadTaxDocument: saved?.relativePath
        }
      } else if (item.type === 'insurance') {
        body = {
          ...common,
          policyHolderName: owner,
          policyNumber: policyNumber || '',
          insuranceCompany: insuranceCompany || '',
          issueDate: todayString(),
          validFrom,
          validTo,
          totalFee: amount,
          paid,
          balance,
          insuranceDocument: saved?.relativePath
        }
      } else {
        body = {
          ...common,
          ownerName: owner,
          validFrom,
          validTo,
          totalFee: amount,
          paid,
          balance,
          [`${item.type}DocumentBase64`]: documentBase64 || undefined,
          [`${item.type}DocumentName`]: documentName || undefined
        }
      }

      const result = await runCreate(section.create, req.user, body)
      if (result.status >= 300 || !result.data?.success || !result.data?.data?._id) {
        return res.status(result.status >= 400 && result.status < 500 ? result.status : 500).json({
          success: false,
          message: result.data?.message || 'Could not add the record to its section'
        })
      }
      record = result.data.data
      await section.model.updateOne({ _id: record._id, userId: req.user.id }, { $set: { orderId: order._id, orderNumber: order.orderNumber } })
    }

    item.status = 'done'
    item.doneAt = new Date()
    if (!item.dispatchedAt) item.dispatchedAt = item.doneAt
    item.validFrom = validFrom || ''
    item.validTo = validTo || ''
    item.doneNote = String(note || '').trim()
    if (item.type === 'insurance') {
      item.policyNumber = String(policyNumber || '').trim()
      item.insuranceCompany = String(insuranceCompany || '').trim()
    }
    if (item.type === 'tax') item.receiptNo = String(receiptNo || '').trim()
    if (saved) {
      item.document = saved.relativePath
      item.documentName = saved.originalName
      item.documentType = saved.mimeType
    }
    if (record) {
      item.recordId = record._id
      item.recordModel = section.modelName
      item.paidApplied = paid
    }
    await order.save()

    res.json({
      success: true,
      message: section ? `Work done. Added to ${item.type === 'tax' ? 'Road Tax' : section.modelName} with order ${order.orderNumber}` : 'Work done',
      data: present(order)
    })
  } catch (error) {
    console.error('Error marking order work done:', error)
    res.status(500).json({ success: false, message: 'Error saving the work' })
  }
}

exports._test = { cleanItems, vehicleOf, receivedLeft, runCreate, todayString }
