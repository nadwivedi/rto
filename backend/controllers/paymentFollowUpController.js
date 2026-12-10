const mongoose = require('mongoose')
const PaymentFollowUp = require('../models/PaymentFollowUp')
const Party = require('../models/Party')
const { OPEN_STATUSES, CLOSED_STATUSES } = PaymentFollowUp

const ALL_STATUSES = [...OPEN_STATUSES, ...CLOSED_STATUSES]
const BUCKETS = ['all', 'today', 'overdue', 'payment_overdue', 'upcoming', 'unscheduled', 'open', 'paid', 'cancelled']
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// The client sends its local date so "today" matches the user's calendar, not the server's.
const resolveToday = (value) => (DATE_RE.test(value || '') ? value : new Date().toISOString().slice(0, 10))
const cleanDate = (value) => (DATE_RE.test(value || '') ? value : '')
const cleanTime = (value) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(value || '') ? value : '')
const toAmount = (value) => {
  if (value === '' || value == null) return null
  const n = Number(value)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}
const balanceOf = (doc) => Math.max(0, (doc.amount || 0) - (doc.receivedAmount || 0))

const bucketFilter = (bucket, today) => {
  const open = { status: { $in: OPEN_STATUSES } }
  switch (bucket) {
    case 'today':
      return { ...open, nextFollowUpDate: today }
    case 'overdue':
      return { ...open, nextFollowUpDate: { $ne: '', $lt: today } }
    case 'payment_overdue':
      return { ...open, promiseDate: { $ne: '', $lt: today } }
    case 'upcoming':
      return { ...open, nextFollowUpDate: { $gt: today } }
    case 'unscheduled':
      return { ...open, nextFollowUpDate: '' }
    case 'open':
      return open
    case 'paid':
      return { status: 'paid' }
    case 'cancelled':
      return { status: 'cancelled' }
    default:
      return {}
  }
}

const sendError = (res, error, fallbackMessage) => {
  if (error.name === 'CastError') {
    return res.status(400).json({ success: false, message: 'Invalid id' })
  }
  if (error.name === 'ValidationError') {
    const message = Object.values(error.errors).map(e => e.message).join(', ')
    return res.status(400).json({ success: false, message })
  }
  res.status(500).json({ success: false, message: fallbackMessage })
}

// Reads the editable fields and the party they belong to. Returns { fields } or { error }.
const readFields = async (body, userId) => {
  const amount = toAmount(body.amount)
  if (amount == null || amount <= 0) return { error: 'Please enter the amount to collect' }

  let partyId = null
  let partyName = String(body.partyName || '').trim()
  let mobile = String(body.mobile || '').trim()
  if (body.partyId) {
    if (!mongoose.Types.ObjectId.isValid(body.partyId)) return { error: 'Invalid party' }
    const party = await Party.findOne({ _id: body.partyId, userId }).select('partyName mobile').lean()
    if (!party) return { error: 'Party not found' }
    partyId = party._id
    partyName = party.partyName
    if (!mobile) mobile = party.mobile || ''
  }
  if (!partyName) return { error: 'Please select a party' }
  if (mobile && !/^[0-9]{10}$/.test(mobile)) return { error: 'Mobile number must be 10 digits' }

  const nextFollowUpDate = cleanDate(body.nextFollowUpDate)
  return {
    fields: {
      partyId,
      partyName,
      mobile,
      vehicleNumber: String(body.vehicleNumber || '').trim(),
      purpose: String(body.purpose || '').trim(),
      amount,
      promiseDate: cleanDate(body.promiseDate),
      notes: String(body.notes || '').trim(),
      nextFollowUpDate,
      nextFollowUpTime: nextFollowUpDate ? cleanTime(body.nextFollowUpTime) : ''
    }
  }
}

// List for one tab, plus tab counts and money totals
exports.getPaymentFollowUps = async (req, res) => {
  try {
    const today = resolveToday(req.query.today)
    const bucket = BUCKETS.includes(req.query.bucket) ? req.query.bucket : 'all'

    const base = { userId: new mongoose.Types.ObjectId(req.user.id) }
    if (req.query.partyId && mongoose.Types.ObjectId.isValid(req.query.partyId)) {
      base.partyId = new mongoose.Types.ObjectId(req.query.partyId)
    }
    const search = String(req.query.search || '').trim()
    if (search) {
      const rx = { $regex: escapeRegex(search), $options: 'i' }
      base.$or = [{ partyName: rx }, { mobile: rx }, { vehicleNumber: rx }, { purpose: rx }]
    }

    const conditions = [bucketFilter(bucket, today)]
    if (ALL_STATUSES.includes(req.query.status)) conditions.push({ status: req.query.status })
    const filter = { ...base, $and: conditions }

    let sort = { nextFollowUpDate: 1, nextFollowUpTime: 1, createdAt: -1 }
    if (bucket === 'payment_overdue') sort = { promiseDate: 1, createdAt: -1 }
    if (bucket === 'paid' || bucket === 'cancelled') sort = { statusChangedAt: -1, updatedAt: -1 }
    if (bucket === 'all') sort = { createdAt: -1 }

    const balanceExpr = { $max: [0, { $subtract: ['$amount', '$receivedAmount'] }] }
    const sumBalance = (match) => PaymentFollowUp.aggregate([
      { $match: { ...base, ...match } },
      { $group: { _id: null, total: { $sum: balanceExpr } } }
    ])

    const [items, totalsOpen, totalsOverdue, totalsDueToday, totalsReceived, ...counts] = await Promise.all([
      PaymentFollowUp.find(filter).sort(sort).limit(1000).lean(),
      sumBalance(bucketFilter('open', today)),
      sumBalance(bucketFilter('payment_overdue', today)),
      sumBalance({ status: { $in: OPEN_STATUSES }, promiseDate: today }),
      PaymentFollowUp.aggregate([
        { $match: base },
        { $group: { _id: null, total: { $sum: '$receivedAmount' } } }
      ]),
      ...BUCKETS.map(b => PaymentFollowUp.countDocuments({ ...base, ...bucketFilter(b, today) }))
    ])

    res.status(200).json({
      success: true,
      data: items,
      counts: Object.fromEntries(BUCKETS.map((b, i) => [b, counts[i]])),
      totals: {
        pending: totalsOpen[0]?.total || 0,
        overdue: totalsOverdue[0]?.total || 0,
        dueToday: totalsDueToday[0]?.total || 0,
        received: totalsReceived[0]?.total || 0
      }
    })
  } catch (error) {
    console.error('Error fetching payment follow-ups:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch payment follow-ups' })
  }
}

exports.getPaymentFollowUp = async (req, res) => {
  try {
    const item = await PaymentFollowUp.findOne({ _id: req.params.id, userId: req.user.id }).lean()
    if (!item) return res.status(404).json({ success: false, message: 'Payment follow-up not found' })
    res.status(200).json({ success: true, data: item })
  } catch (error) {
    console.error('Error fetching payment follow-up:', error)
    sendError(res, error, 'Failed to fetch payment follow-up')
  }
}

exports.createPaymentFollowUp = async (req, res) => {
  try {
    const { fields, error } = await readFields(req.body, req.user.id)
    if (error) return res.status(400).json({ success: false, message: error })

    const item = await PaymentFollowUp.create({
      ...fields,
      userId: req.user.id,
      status: fields.promiseDate ? 'promised' : 'pending'
    })
    res.status(201).json({ success: true, data: item })
  } catch (error) {
    console.error('Error creating payment follow-up:', error)
    sendError(res, error, 'Failed to create payment follow-up')
  }
}

exports.updatePaymentFollowUp = async (req, res) => {
  try {
    const { fields, error } = await readFields(req.body, req.user.id)
    if (error) return res.status(400).json({ success: false, message: error })

    const item = await PaymentFollowUp.findOne({ _id: req.params.id, userId: req.user.id })
    if (!item) return res.status(404).json({ success: false, message: 'Payment follow-up not found' })
    if (fields.amount < item.receivedAmount) {
      return res.status(400).json({ success: false, message: `Amount cannot be less than the ₹${item.receivedAmount} already received` })
    }

    Object.assign(item, fields)
    if (CLOSED_STATUSES.includes(item.status)) {
      item.nextFollowUpDate = ''
      item.nextFollowUpTime = ''
    }
    // Raising the amount above what was received re-opens a paid entry
    if (item.status === 'paid' && balanceOf(item) > 0) {
      item.status = 'partially_paid'
      item.statusChangedAt = new Date()
    }
    await item.save()
    res.status(200).json({ success: true, data: item })
  } catch (error) {
    console.error('Error updating payment follow-up:', error)
    sendError(res, error, 'Failed to update payment follow-up')
  }
}

// Log a call/visit: what happened, money received now, new promise date and the next follow-up
exports.addCall = async (req, res) => {
  try {
    const item = await PaymentFollowUp.findOne({ _id: req.params.id, userId: req.user.id })
    if (!item) return res.status(404).json({ success: false, message: 'Payment follow-up not found' })

    const amountReceived = toAmount(req.body.amountReceived) || 0
    if (amountReceived < 0) return res.status(400).json({ success: false, message: 'Received amount cannot be negative' })
    if (amountReceived > balanceOf(item)) {
      return res.status(400).json({ success: false, message: `Received amount is more than the balance of ₹${balanceOf(item)}` })
    }

    item.receivedAmount = Math.round((item.receivedAmount + amountReceived) * 100) / 100
    const fullyPaid = balanceOf(item) === 0

    let status = ALL_STATUSES.includes(req.body.status) ? req.body.status : item.status
    if (fullyPaid) status = 'paid'
    else if (status === 'paid') status = 'partially_paid'
    else if (amountReceived > 0 && status === 'pending') status = 'partially_paid'

    const closing = CLOSED_STATUSES.includes(status)
    const promiseDate = cleanDate(req.body.promiseDate)
    const nextFollowUpDate = closing ? '' : cleanDate(req.body.nextFollowUpDate)
    const nextFollowUpTime = nextFollowUpDate ? cleanTime(req.body.nextFollowUpTime) : ''

    item.calls.push({
      date: cleanDate(req.body.date) || resolveToday(req.body.today),
      note: String(req.body.note || '').trim(),
      outcome: String(req.body.outcome || '').trim(),
      amountReceived,
      promiseDate,
      nextFollowUpDate,
      nextFollowUpTime
    })
    if (promiseDate) item.promiseDate = promiseDate
    item.nextFollowUpDate = nextFollowUpDate
    item.nextFollowUpTime = nextFollowUpTime
    if (status !== item.status) {
      item.status = status
      item.statusChangedAt = new Date()
    }
    await item.save()
    res.status(200).json({ success: true, data: item })
  } catch (error) {
    console.error('Error logging payment follow-up call:', error)
    sendError(res, error, 'Failed to save follow-up')
  }
}

// Change only the status. Marking paid records the remaining balance as received.
exports.updateStatus = async (req, res) => {
  try {
    const { status } = req.body
    if (!ALL_STATUSES.includes(status)) return res.status(400).json({ success: false, message: 'Invalid status' })

    const item = await PaymentFollowUp.findOne({ _id: req.params.id, userId: req.user.id })
    if (!item) return res.status(404).json({ success: false, message: 'Payment follow-up not found' })

    if (status === 'paid') {
      const balance = balanceOf(item)
      if (balance > 0) {
        item.calls.push({ date: resolveToday(req.body.today), outcome: 'Paid', note: 'Marked as fully paid', amountReceived: balance })
        item.receivedAmount = item.amount
      }
    } else if (item.status === 'paid' && !CLOSED_STATUSES.includes(status) && balanceOf(item) === 0) {
      return res.status(400).json({ success: false, message: 'This payment is fully received. Edit the amount to re-open it.' })
    }
    if (CLOSED_STATUSES.includes(status)) {
      item.nextFollowUpDate = ''
      item.nextFollowUpTime = ''
    }
    item.status = status
    item.statusChangedAt = new Date()
    await item.save()
    res.status(200).json({ success: true, data: item })
  } catch (error) {
    console.error('Error updating payment follow-up status:', error)
    sendError(res, error, 'Failed to update status')
  }
}

exports.deletePaymentFollowUp = async (req, res) => {
  try {
    const result = await PaymentFollowUp.deleteOne({ _id: req.params.id, userId: req.user.id })
    if (!result.deletedCount) return res.status(404).json({ success: false, message: 'Payment follow-up not found' })
    res.status(200).json({ success: true, message: 'Payment follow-up deleted' })
  } catch (error) {
    console.error('Error deleting payment follow-up:', error)
    sendError(res, error, 'Failed to delete payment follow-up')
  }
}
