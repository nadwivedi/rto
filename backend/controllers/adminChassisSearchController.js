const mongoose = require('mongoose')
const AdminChassisSearch = require('../models/AdminChassisSearch')
const ApiUsage = require('../models/ApiUsage')
const { searchChassisRaw, cleanChassisNumber, API1_CHASSIS_USAGE_PROVIDER, API3_CHASSIS_USAGE_PROVIDER, API3_USAGE_PROVIDER } = require('../utils/vehicleInfoProvider')
const { recordActivity } = require('../utils/activityLog')

// RC by chassis number for the admin's own use, through the Nikhil API (API 1, uses one call of its limit;
// the default) or ParzivalHub (API 3, costs money per vehicle found). A search is sent once only: no
// automatic retry, and saved results are reused.
const SOURCES = { api1: 'Nikhil API', api3: 'ParzivalHub' }

// Chassis numbers being searched right now: a double click must not pay twice
const running = new Set()

const fail = (res, status, message) => res.status(status).json({ success: false, message })

// POST /api/admin/chassis-search { chassis, force, provider: 'api1' | 'api3' }
exports.search = async (req, res) => {
  const chassis = cleanChassisNumber(req.body?.chassis)
  const provider = req.body?.provider === 'api3' ? 'api3' : 'api1'
  if (chassis.length < 5 || chassis.length > 25) return fail(res, 400, 'Please enter a valid chassis number (e.g. MA3EWDE1S00123456).')
  if (running.has(chassis)) return fail(res, 409, 'This chassis number is already being searched. Please wait.')
  running.add(chassis)
  try {
    if (req.body?.force !== true) {
      const saved = await AdminChassisSearch.findOne({ chassisNumber: chassis, result: 'found' }).sort({ createdAt: -1 }).lean()
      if (saved) return res.json({ success: true, saved: true, data: saved })
    }

    const started = Date.now()
    const reply = await searchChassisRaw(chassis, { provider })
    const row = {
      chassisNumber: chassis,
      ...reply,
      durationMs: Date.now() - started,
      adminEmail: req.admin?.email
    }

    // The search is already paid for: show it even if saving fails
    let data = { ...row, createdAt: new Date() }
    let notSaved = false
    try {
      data = (await AdminChassisSearch.create(row)).toObject()
    } catch (err) {
      notSaved = true
      console.error('Failed to save admin chassis search:', err.message)
    }

    recordActivity(req, {
      action: 'create',
      entity: 'chassis_search',
      entityId: data._id,
      entityName: chassis,
      summary: `Searched RC by chassis ${chassis} on ${SOURCES[row.provider]}: ${row.registrationNumber || row.message || row.result}${row.charged ? ` (₹${row.charged})` : ''}${row.usage?.remaining !== undefined ? ` (${row.usage.remaining} calls left)` : ''}`
    })

    res.json({ success: true, saved: false, notSaved, data })
  } catch (error) {
    console.error('Admin chassis search failed:', error.message)
    fail(res, 500, /is not set up/.test(error.message) ? error.message : 'Search failed. Please try again.')
  } finally {
    running.delete(chassis)
  }
}

// GET /api/admin/chassis-search/usage - the last limits each chassis API reported (no API call):
// { api1: { totalLimit, used, remaining, checkedAt }, api3: { remaining, walletBalance, lastCharge, checkedAt } }
exports.usage = async (req, res) => {
  try {
    const rows = await ApiUsage.find({ provider: { $in: [API1_CHASSIS_USAGE_PROVIDER, API3_CHASSIS_USAGE_PROVIDER, API3_USAGE_PROVIDER] } })
      .select('provider totalLimit used remaining walletBalance lastCharge checkedAt lastVehicleNumber')
      .lean()
    const of = (provider) => rows.find((r) => r.provider === provider) || null
    const api3 = of(API3_CHASSIS_USAGE_PROVIDER)
    const wallet = of(API3_USAGE_PROVIDER)
    res.json({
      success: true,
      data: {
        api1: of(API1_CHASSIS_USAGE_PROVIDER),
        api3: api3 || wallet ? { ...(api3 || {}), walletBalance: wallet?.walletBalance ?? api3?.walletBalance } : null
      }
    })
  } catch (error) {
    console.error('Admin chassis usage failed:', error.message)
    fail(res, 500, 'Failed to load the API limits')
  }
}

// GET /api/admin/chassis-search?page= - newest first, without the replies
exports.list = async (req, res) => {
  try {
    const limit = 20
    const page = Math.max(1, parseInt(req.query.page, 10) || 1)
    const [total, rows] = await Promise.all([
      AdminChassisSearch.countDocuments({}),
      AdminChassisSearch.find({}).select('-replyText').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean()
    ])
    res.json({ success: true, data: rows, pagination: { currentPage: page, totalPages: Math.ceil(total / limit) || 1, totalRecords: total } })
  } catch (error) {
    console.error('Admin chassis search list failed:', error.message)
    fail(res, 500, 'Failed to load earlier searches')
  }
}

// GET /api/admin/chassis-search/:id
exports.getOne = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 400, 'Invalid search')
    const row = await AdminChassisSearch.findById(req.params.id).lean()
    if (!row) return fail(res, 404, 'Search not found')
    res.json({ success: true, saved: true, data: row })
  } catch (error) {
    console.error('Admin chassis search load failed:', error.message)
    fail(res, 500, 'Failed to load the search')
  }
}
