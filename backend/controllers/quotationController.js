const mongoose = require('mongoose')
const Quotation = require('../models/Quotation')
const QuotationCounter = require('../models/QuotationCounter')
const Party = require('../models/Party')
const { STATUSES } = Quotation

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const cleanDate = (value) => (DATE_RE.test(value || '') ? value : '')
const round2 = (n) => Math.round(n * 100) / 100
const toNum = (value) => {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? round2(n) : 0
}
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Indian financial year (April to March) of a YYYY-MM-DD date, e.g. 2027-02-10 -> '2026-27'
const financialYearOf = (iso) => {
  const [y, m] = iso.split('-').map(Number)
  const start = m >= 4 ? y : y - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}
const formatNumber = (fy, seq) => `Qt-${fy}-${String(seq).padStart(4, '0')}`

// Takes the next number of that financial year (atomic, so two quotations never share a number)
const takeNextNumber = async (userId, fy) => {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const counter = await QuotationCounter.findOneAndUpdate(
        { userId, financialYear: fy },
        { $inc: { seq: 1 } },
        { new: true, upsert: true }
      )
      return counter.seq
    } catch (error) {
      // Two first-of-the-year quotations at the same moment: the second upsert hits the unique index; retry
      if (error.code !== 11000 || attempt) throw error
    }
  }
}

const sendError = (res, error, fallbackMessage) => {
  if (error.name === 'CastError') return res.status(400).json({ success: false, message: 'Invalid id' })
  if (error.name === 'ValidationError') {
    const message = Object.values(error.errors).map(e => e.message).join(', ')
    return res.status(400).json({ success: false, message })
  }
  res.status(500).json({ success: false, message: fallbackMessage })
}

// Reads the editable fields. Returns { fields } or { error }.
const readFields = async (body, userId) => {
  let partyId = null
  let partyName = String(body.partyName || '').trim()
  let mobile = String(body.mobile || '').trim()
  let address = String(body.address || '').trim()
  if (body.partyId) {
    if (!mongoose.Types.ObjectId.isValid(body.partyId)) return { error: 'Invalid party' }
    const party = await Party.findOne({ _id: body.partyId, userId }).select('partyName mobile address').lean()
    if (!party) return { error: 'Party not found' }
    partyId = party._id
    partyName = party.partyName
    if (!mobile) mobile = party.mobile || ''
    if (!address) address = party.address || ''
  }
  if (!partyName) return { error: 'Please select a party' }

  const quotationDate = cleanDate(body.quotationDate)
  if (!quotationDate) return { error: 'Please enter the quotation date' }

  const items = (Array.isArray(body.items) ? body.items : [])
    .map((item) => {
      const qty = toNum(item.qty === '' || item.qty == null ? 1 : item.qty)
      const rate = toNum(item.rate)
      return {
        description: String(item.description || '').trim(),
        vehicleNumber: String(item.vehicleNumber || '').trim(),
        qty,
        rate,
        amount: round2(qty * rate)
      }
    })
    .filter((item) => item.description)
  if (!items.length) return { error: 'Add at least one item with a description' }

  const subTotal = round2(items.reduce((sum, item) => sum + item.amount, 0))
  const discount = Math.min(toNum(body.discount), subTotal)

  return {
    fields: {
      partyId,
      partyName,
      mobile,
      address,
      vehicleNumber: String(body.vehicleNumber || '').trim(),
      quotationDate,
      validUntil: cleanDate(body.validUntil),
      subject: String(body.subject || '').trim(),
      items,
      subTotal,
      discount,
      totalAmount: round2(subTotal - discount),
      notes: String(body.notes || '').trim(),
      terms: String(body.terms || '').trim()
    }
  }
}

exports.getQuotations = async (req, res) => {
  try {
    const filter = { userId: req.user.id }
    if (req.query.partyId && mongoose.Types.ObjectId.isValid(req.query.partyId)) filter.partyId = req.query.partyId
    if (STATUSES.includes(req.query.status)) filter.status = req.query.status
    if (/^\d{4}-\d{2}$/.test(req.query.financialYear || '')) filter.financialYear = req.query.financialYear
    const search = String(req.query.search || '').trim()
    if (search) {
      const rx = { $regex: escapeRegex(search), $options: 'i' }
      filter.$or = [{ quotationNumber: rx }, { partyName: rx }, { mobile: rx }, { subject: rx }, { vehicleNumber: rx }, { 'items.vehicleNumber': rx }]
    }
    const quotations = await Quotation.find(filter).sort({ quotationDate: -1, seq: -1 }).limit(1000).lean()
    res.status(200).json({ success: true, data: quotations })
  } catch (error) {
    console.error('Error fetching quotations:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch quotations' })
  }
}

// Number the next quotation of that date's financial year will get (nothing is reserved)
exports.getNextNumber = async (req, res) => {
  try {
    const date = cleanDate(req.query.date) || new Date().toISOString().slice(0, 10)
    const fy = financialYearOf(date)
    const counter = await QuotationCounter.findOne({ userId: req.user.id, financialYear: fy }).lean()
    res.status(200).json({ success: true, data: { quotationNumber: formatNumber(fy, (counter?.seq || 0) + 1), financialYear: fy } })
  } catch (error) {
    console.error('Error getting next quotation number:', error)
    res.status(500).json({ success: false, message: 'Failed to get quotation number' })
  }
}

exports.getQuotation = async (req, res) => {
  try {
    const quotation = await Quotation.findOne({ _id: req.params.id, userId: req.user.id }).lean()
    if (!quotation) return res.status(404).json({ success: false, message: 'Quotation not found' })
    res.status(200).json({ success: true, data: quotation })
  } catch (error) {
    console.error('Error fetching quotation:', error)
    sendError(res, error, 'Failed to fetch quotation')
  }
}

exports.createQuotation = async (req, res) => {
  try {
    const { fields, error } = await readFields(req.body, req.user.id)
    if (error) return res.status(400).json({ success: false, message: error })

    const financialYear = financialYearOf(fields.quotationDate)
    const seq = await takeNextNumber(req.user.id, financialYear)
    const quotation = await Quotation.create({
      ...fields,
      userId: req.user.id,
      financialYear,
      seq,
      quotationNumber: formatNumber(financialYear, seq)
    })
    res.status(201).json({ success: true, data: quotation })
  } catch (error) {
    console.error('Error creating quotation:', error)
    sendError(res, error, 'Failed to create quotation')
  }
}

// The quotation number never changes once given
exports.updateQuotation = async (req, res) => {
  try {
    const { fields, error } = await readFields(req.body, req.user.id)
    if (error) return res.status(400).json({ success: false, message: error })

    const quotation = await Quotation.findOne({ _id: req.params.id, userId: req.user.id })
    if (!quotation) return res.status(404).json({ success: false, message: 'Quotation not found' })
    Object.assign(quotation, fields)
    if (STATUSES.includes(req.body.status)) quotation.status = req.body.status
    await quotation.save()
    res.status(200).json({ success: true, data: quotation })
  } catch (error) {
    console.error('Error updating quotation:', error)
    sendError(res, error, 'Failed to update quotation')
  }
}

exports.updateStatus = async (req, res) => {
  try {
    if (!STATUSES.includes(req.body.status)) return res.status(400).json({ success: false, message: 'Invalid status' })
    const quotation = await Quotation.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      { $set: { status: req.body.status } },
      { new: true }
    )
    if (!quotation) return res.status(404).json({ success: false, message: 'Quotation not found' })
    res.status(200).json({ success: true, data: quotation })
  } catch (error) {
    console.error('Error updating quotation status:', error)
    sendError(res, error, 'Failed to update status')
  }
}

exports.deleteQuotation = async (req, res) => {
  try {
    const result = await Quotation.deleteOne({ _id: req.params.id, userId: req.user.id })
    if (!result.deletedCount) return res.status(404).json({ success: false, message: 'Quotation not found' })
    res.status(200).json({ success: true, message: 'Quotation deleted' })
  } catch (error) {
    console.error('Error deleting quotation:', error)
    sendError(res, error, 'Failed to delete quotation')
  }
}

exports.financialYearOf = financialYearOf
exports.formatNumber = formatNumber
