const mongoose = require('mongoose')
const VehicleSearchHistory = require('../models/VehicleSearchHistory')
const RcSearchLog = require('../models/RcSearchLog')
const User = require('../models/User')
const RcSearchUsage = require('../models/RcSearchUsage')
const Lead = require('../models/Lead')
const VehicleRegistration = require('../models/VehicleRegistration')
const { fetchVehicleInfo, PROVIDERS, DEFAULT_PROVIDER } = require('../utils/vehicleInfoProvider')
const { isValidVehicleNumber, INVALID_VEHICLE_MESSAGE } = require('../utils/vehicleNumber')
const { VEHICLE_DOC_TYPES, getVehicleDocuments, matchExpiry, leadPriorityFor } = require('../utils/vehicleExpiry')
const { saveHistoryRecords, canSaveRecords, SAVE_DISABLED_MESSAGE } = require('./vehicleRecordSaveController')

// One row in the admin's search log. Never throws: a failure here must not break the reply.
const logSearch = async (entry) => {
  try {
    await RcSearchLog.create(entry)
  } catch (err) {
    console.error('Failed to log RC search:', err.message)
  }
}

const EXPIRY_FILTERS = ['expired', '30', '60', '90', '180', '365']
const LEAD_FILTERS = ['in', 'notIn']
const SAVED_FILTERS = ['saved', 'notSaved']
// Expiry dates are stored as text, so the expiry / lead filters are applied in memory.
// This caps how many of a user's saved lookups one request will scan.
const HISTORY_SCAN_LIMIT = 5000
const MOVE_TO_LEADS_LIMIT = 1000
const BULK_SAVE_LIMIT = 500
// Everything the history table and the lead builder need, without the heavy rawResponse
const HISTORY_LIST_FIELDS = 'vehicleNumber ownerName mobileNo makerModel status registeredAt insuranceUpto fitnessUpto taxUpto pucUpto searchCount lastSearchedAt createdAt updatedAt rawResponse.MOBILE_NO rawResponse.PUCC_UPTO rawResponse.PUC_UPTO'

/**
 * Controller to fetch vehicle details from external RTO Information API
 * and save search history in MongoDB for the authenticated user.
 * (ONLY CALLED WHEN USER MANUALLY SEARCHES)
 */
const lookupVehicle = async (req, res) => {
  try {
    const rawVno = req.query.vno || req.body.vno || req.params.vno
    if (!rawVno || typeof rawVno !== 'string' || !rawVno.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Vehicle registration number is required (e.g., CG04AB1234).'
      })
    }

    // Clean up registration number: remove spaces and dashes, convert to uppercase
    const cleanVno = rawVno.replace(/[\s-]/g, '').toUpperCase()

    if (cleanVno.length < 4) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid vehicle registration number.'
      })
    }

    // A wrong number (MH14FT1191\, WB7T6123, a mobile number...) is answered here, before any provider call
    if (!isValidVehicleNumber(cleanVno)) {
      return res.status(404).json({ success: false, message: INVALID_VEHICLE_MESSAGE })
    }

    // ── Check User Access & Quota Limits ──
    const targetUserId = req.user?.type === 'staff' ? (req.user?.adminId || req.user?.id) : req.user?.id
    if (!targetUserId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' })
    }

    const userDoc = await User.findById(targetUserId).select('features rcSearchLimit rcSearchCount rcProvider')
    if (!userDoc) {
      return res.status(404).json({ success: false, message: 'User account not found' })
    }

    if (!userDoc.features?.rcDetails) {
      return res.status(403).json({
        success: false,
        message: 'RC Details feature is not enabled for your account. Please contact admin.'
      })
    }

    const currentLimit = userDoc.rcSearchLimit || 0
    const currentCount = userDoc.rcSearchCount || 0
    const remaining = currentLimit - currentCount

    if (remaining <= 0) {
      return res.status(403).json({
        success: false,
        limitExhausted: true,
        message: `RC search limit exhausted (0 limits left). Total lifetime searches: ${currentCount}. Please contact admin to increase your limit.`,
        rcSearchLimit: currentLimit,
        rcSearchCount: currentCount,
        rcSearchRemaining: 0
      })
    }

    const provider = PROVIDERS[userDoc.rcProvider] ? userDoc.rcProvider : DEFAULT_PROVIDER
    const startedAt = Date.now()
    const logBase = { userId: targetUserId, staffId: req.user?.staffId || undefined, vehicleNumber: cleanVno, provider }
    let result
    try {
      result = await fetchVehicleInfo(cleanVno, { userId: targetUserId, staffId: req.user?.staffId, provider, via: 'User search' })
    } catch (err) {
      const { status, body } = lookupErrorReply(err)
      await logSearch({ ...logBase, retries: err.retries || undefined, result: 'unavailable', message: String(err.detail || err.message || '').slice(0, 300), statusCode: status, replyBody: body, durationMs: Date.now() - startedAt })
      return res.status(status).json(body)
    }
    if (!result.found) {
      const body = { success: false, message: result.message }
      await logSearch({ ...logBase, servedBy: result.servedBy, retries: result.retries || undefined, result: 'not_found', message: result.message, statusCode: 404, replyBody: body, durationMs: Date.now() - startedAt })
      return res.status(404).json(body)
    }
    const parsedData = result.data

    let savedRecord = null
    // Save or update in search history for authenticated user
    if (req.user?.id) {
      try {
        savedRecord = await VehicleSearchHistory.findOneAndUpdate(
          { userId: req.user.id, vehicleNumber: cleanVno },
          {
            $set: {
              ownerName: parsedData.OWNER_NAME || '',
              mobileNo: parsedData.MOBILE_NO || '',
              makerModel: `${parsedData.MAKER_DESC || ''} ${parsedData.MAKER_MODEL || ''}`.trim(),
              status: parsedData.STATUS || 'ACTIVE',
              registeredAt: parsedData.REGISTERED_AT || '',
              insuranceUpto: parsedData.INSURANCE_UPTO || '',
              fitnessUpto: parsedData.FIT_UPTO || '',
              taxUpto: parsedData.TAX_UPTO || '',
              pucUpto: parsedData.PUCC_UPTO || parsedData.PUC_UPTO || '',
              rawResponse: parsedData,
              lastSearchedAt: new Date()
            },

            $inc: { searchCount: 1 }
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        )
      } catch (dbErr) {
        console.error('Failed to save vehicle search history to database:', dbErr.message)
      }
    }

    // ── Increment user's lifetime search count, only when the provider used one of our credits ──
    const charged = result.charged !== false
    let updatedUser = null
    if (charged) {
      updatedUser = await User.findByIdAndUpdate(
        targetUserId,
        { $inc: { rcSearchCount: 1 } },
        { new: true }
      ).select('rcSearchLimit rcSearchCount')

      // Day-wise usage for the admin's Vehicle API Sales page
      await RcSearchUsage.recordSearch(targetUserId)
    }

    const newLimit = updatedUser?.rcSearchLimit || currentLimit
    const newCount = updatedUser?.rcSearchCount || (charged ? currentCount + 1 : currentCount)
    const newRemaining = Math.max(0, newLimit - newCount)

    const body = {
      success: true,
      message: 'Vehicle details fetched successfully',
      data: parsedData,
      isLiveApi: true,
      rcSearchLimit: newLimit,
      rcSearchCount: newCount,
      rcSearchRemaining: newRemaining,
      historyMeta: savedRecord ? {
        _id: savedRecord._id,
        vehicleNumber: savedRecord.vehicleNumber,
        lastSearchedAt: savedRecord.lastSearchedAt,
        searchCount: savedRecord.searchCount
      } : null
    }
    await logSearch({
      ...logBase,
      servedBy: result.servedBy,
      retries: result.retries || undefined,
      mobileRetries: result.mobileRetries || undefined,
      result: 'found',
      charged,
      ownerName: parsedData.OWNER_NAME || '',
      makerModel: `${parsedData.MAKER_DESC || ''} ${parsedData.MAKER_MODEL || ''}`.trim(),
      response: parsedData,
      statusCode: 200,
      replyBody: body,
      durationMs: Date.now() - startedAt
    })
    return res.status(200).json(body)
  } catch (error) {
    const { status, body } = lookupErrorReply(error)
    return res.status(status).json(body)
  }
}

// The reply a failed lookup gets. Provider trouble (empty wallet, bad key, API down) is for the admin,
// who gets an alert; the user only hears that the service is unavailable.
const lookupErrorReply = (error) => {
  if (error.providerUnavailable) {
    return { status: 503, body: { success: false, message: error.message } }
  }
  console.error('Error fetching vehicle details:', error?.response?.data || error.message)
  const status = error.response ? error.response.status : 500
  const msg =
    error.response?.data?.message ||
    error.response?.data?.error ||
    error.message ||
    'Failed to fetch vehicle details from RTO server'
  return { status: status === 404 ? 404 : 500, body: { success: false, message: msg, error: error.message } }
}

/**
 * Check whether this user has looked up a vehicle before (NO external API call).
 * Returns only light metadata so it can run while the user types.
 */
const checkSearchedVehicle = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Unauthorized' })
    }
    const cleanVno = String(req.params.vno || '').replace(/[\s-]/g, '').toUpperCase()
    if (!cleanVno) {
      return res.status(400).json({ success: false, message: 'Vehicle number required' })
    }
    const record = await VehicleSearchHistory.findOne({ userId: req.user.id, vehicleNumber: cleanVno })
      .select('vehicleNumber ownerName makerModel searchCount lastSearchedAt updatedAt')
      .lean()

    if (!record) {
      return res.status(200).json({ success: true, found: false, vehicleNumber: cleanVno })
    }
    return res.status(200).json({
      success: true,
      found: true,
      data: {
        _id: record._id,
        vehicleNumber: record.vehicleNumber,
        ownerName: record.ownerName || '',
        makerModel: record.makerModel || '',
        searchCount: record.searchCount || 1,
        lastSearchedAt: record.lastSearchedAt || record.updatedAt
      }
    })
  } catch (error) {
    console.error('Error checking searched vehicle:', error)
    return res.status(500).json({ success: false, message: 'Failed to check search history' })
  }
}

/**
 * Get saved vehicle details from MongoDB by vehicle number (NO external API call)
 */
const getSavedVehicleByVno = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Unauthorized' })
    }

    const rawVno = req.params.vno || req.query.vno
    if (!rawVno) {
      return res.status(400).json({ success: false, message: 'Vehicle number required' })
    }

    const cleanVno = rawVno.replace(/[\s-]/g, '').toUpperCase()
    const record = await VehicleSearchHistory.findOne({
      userId: req.user.id,
      vehicleNumber: cleanVno
    }).lean()

    if (!record || !record.rawResponse) {
      return res.status(404).json({
        success: false,
        message: 'No saved search record found in database for this vehicle number.'
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Vehicle details loaded from database',
      data: record.rawResponse,
      isSavedData: true,
      historyMeta: {
        _id: record._id,
        vehicleNumber: record.vehicleNumber,
        lastSearchedAt: record.lastSearchedAt || record.updatedAt,
        searchCount: record.searchCount
      }
    })
  } catch (error) {
    console.error('Error fetching saved vehicle:', error)
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch saved vehicle details',
      error: error.message
    })
  }
}

// Mongo query for a user's saved lookups, narrowed by the search box
const buildHistoryQuery = (userId, rawSearch, searchType = 'all') => {
  const search = String(rawSearch || '').trim()
  const query = { userId }

  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const regex = new RegExp(escaped, 'i')

    // For vehicle number, also strip spaces/dashes so "CG 04 AB 1234" matches "CG04AB1234"
    const cleanSearch = search.replace(/[\s-]/g, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const cleanRegex = new RegExp(cleanSearch, 'i')

    if (searchType === 'vehicleNumber') {
      // Match either cleaned (CG04AB1234) or original input
      query.$or = [
        { vehicleNumber: cleanRegex },
        { vehicleNumber: regex }
      ]
    } else if (searchType === 'ownerName') {
      query.ownerName = regex
    } else if (searchType === 'rtoLocation') {
      // registeredAt is a top-level flat field saved from API response
      query.registeredAt = regex
    } else if (searchType === 'mobileNo') {
      query.mobileNo = regex
    } else {
      // "all" — search across all top-level string fields (reliable, no Mixed path queries)
      query.$or = [
        { vehicleNumber: cleanRegex },
        { vehicleNumber: regex },
        { ownerName: regex },
        { mobileNo: regex },
        { makerModel: regex },
        { registeredAt: regex }
      ]
    }
  }

  return query
}

// Expiry / lead filters sent by the history page (query string or request body)
const readHistoryFilters = (source = {}) => {
  const docType = VEHICLE_DOC_TYPES.includes(source.docType) ? source.docType : 'all'
  const expiry = EXPIRY_FILTERS.includes(String(source.expiry)) ? String(source.expiry) : 'any'
  const leadFilter = LEAD_FILTERS.includes(source.leadFilter) ? source.leadFilter : 'all'
  const savedFilter = SAVED_FILTERS.includes(source.savedFilter) ? source.savedFilter : 'all'
  // The client sends its local date so "expired" matches the user's calendar, not the server's
  const today = /^\d{4}-\d{2}-\d{2}$/.test(source.today || '') ? source.today : new Date().toISOString().slice(0, 10)
  return {
    docType,
    expiry,
    leadFilter,
    savedFilter,
    today,
    isActive: docType !== 'all' || expiry !== 'any' || leadFilter !== 'all' || savedFilter !== 'all'
  }
}

// Lead already made for each vehicle number: { _id, status, isOpen }. An open lead wins over a closed one.
const findLeadsByVehicle = async (userId, vehicleNumbers) => {
  const byVehicle = new Map()
  if (!vehicleNumbers.length) return byVehicle

  const leads = await Lead.find({ userId, vehicleNumber: { $in: vehicleNumbers } })
    .select('vehicleNumber status createdAt')
    .sort({ createdAt: -1 })
    .lean()

  leads.forEach((lead) => {
    const isOpen = Lead.OPEN_STATUSES.includes(lead.status)
    const current = byVehicle.get(lead.vehicleNumber)
    if (!current || (isOpen && !current.isOpen)) {
      byVehicle.set(lead.vehicleNumber, { _id: lead._id, status: lead.status, isOpen })
    }
  })
  return byVehicle
}

// Vehicle numbers that are already saved in the user's Vehicle Registration
const findSavedVehicles = async (userId, vehicleNumbers) => {
  if (!vehicleNumbers.length) return new Set()
  const vehicles = await VehicleRegistration.find({ userId, registrationNumber: { $in: vehicleNumbers } })
    .select('registrationNumber')
    .lean()
  return new Set(vehicles.map(vehicle => vehicle.registrationNumber))
}

// Adds what the page shows next to each record: parsed document expiries, its lead, if any,
// and whether it is already saved to Vehicle Registration
const annotateHistory = async (userId, records, today) => {
  const vehicleNumbers = records.map(record => record.vehicleNumber)
  const [leads, savedVehicles] = await Promise.all([
    findLeadsByVehicle(userId, vehicleNumbers),
    findSavedVehicles(userId, vehicleNumbers)
  ])
  return records.map(record => ({
    ...record,
    documents: getVehicleDocuments(record, today),
    lead: leads.get(record.vehicleNumber) || null,
    saved: savedVehicles.has(record.vehicleNumber)
  }))
}

// All saved lookups that pass the expiry / lead filters. With an expiry filter on, the ones expiring first come first.
const scanHistory = async (userId, query, filters) => {
  const records = await VehicleSearchHistory.find(query)
    .select(HISTORY_LIST_FIELDS)
    .sort({ lastSearchedAt: -1 })
    .limit(HISTORY_SCAN_LIMIT)
    .lean()

  const matches = []
  for (const record of await annotateHistory(userId, records, filters.today)) {
    if (filters.leadFilter === 'in' && !record.lead?.isOpen) continue
    if (filters.leadFilter === 'notIn' && record.lead?.isOpen) continue
    if (filters.savedFilter === 'saved' && !record.saved) continue
    if (filters.savedFilter === 'notSaved' && record.saved) continue

    const matched = matchExpiry(record.documents, filters)
    if (!matched) continue
    matches.push({ record, soonest: matched.map(doc => doc.expiryDate).sort()[0] || '' })
  }

  if (filters.docType !== 'all' || filters.expiry !== 'any') {
    matches.sort((a, b) => a.soonest.localeCompare(b.soonest))
  }
  return matches.map(match => match.record)
}

/**
 * Get paginated full search history for user.
 * Optional filters: docType (Insurance | Fitness | Tax | PUC), expiry (expired | 30 | 60 | 90 | 180 | 365 days),
 * leadFilter (in | notIn lead management), savedFilter (saved | notSaved to Vehicle Registration).
 */
const getSearchHistory = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Unauthorized' })
    }

    const page = Math.max(1, parseInt(req.query.page) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20))
    const query = buildHistoryQuery(req.user.id, req.query.search, req.query.searchType)
    const filters = readHistoryFilters(req.query)

    let total
    let records
    if (filters.isActive) {
      const matches = await scanHistory(req.user.id, query, filters)
      total = matches.length
      records = matches.slice((page - 1) * limit, page * limit)
    } else {
      total = await VehicleSearchHistory.countDocuments(query)
      const pageRecords = await VehicleSearchHistory.find(query)
        .sort({ lastSearchedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
      records = await annotateHistory(req.user.id, pageRecords, filters.today)
    }

    const targetUserId = req.user?.type === 'staff' ? (req.user?.adminId || req.user?.id) : req.user?.id
    const userDoc = await User.findById(targetUserId).select('features rcSearchLimit rcSearchCount').lean()
    const quotaLimit = userDoc?.rcSearchLimit || 0
    const quotaCount = userDoc?.rcSearchCount || 0
    const quotaRemaining = Math.max(0, quotaLimit - quotaCount)

    return res.status(200).json({
      success: true,
      data: records,
      quota: {
        rcDetailsEnabled: !!userDoc?.features?.rcDetails,
        rcSearchLimit: quotaLimit,
        rcSearchCount: quotaCount,
        rcSearchRemaining: quotaRemaining,
        limitExhausted: quotaRemaining <= 0
      },
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1
      }
    })
  } catch (error) {
    console.error('Error fetching search history:', error)
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch vehicle search history',
      error: error.message
    })
  }
}

// Lead for one saved lookup, or null when the vehicle has no document with an expiry date to make a lead for
const buildLeadFromHistory = (record, filters) => {
  // The lead is for the document chosen in the filter; with "All" it is for whichever matching document expires first
  const byExpiry = (a, b) => a.expiryDate.localeCompare(b.expiryDate)
  const matched = matchExpiry(record.documents, filters) || []
  const soonest = [...matched].sort(byExpiry)[0] || [...record.documents].sort(byExpiry)[0]
  const leadType = filters.docType !== 'all' ? filters.docType : soonest?.type
  if (!leadType) return null

  const primary = record.documents.find(doc => doc.type === leadType)
  const mobile = String(record.mobileNo || record.rawResponse?.MOBILE_NO || '').trim()

  return {
    name: record.ownerName || record.vehicleNumber,
    // The lookup often masks the mobile number; only keep a full one
    mobile: /^[0-9]{10}$/.test(mobile) ? mobile : '',
    vehicleNumber: record.vehicleNumber,
    leadType,
    expiryDate: primary?.expiryDate || '',
    documents: record.documents.map(({ type, expiryDate }) => ({ type, expiryDate })),
    priority: primary ? leadPriorityFor(primary.daysLeft) : 'warm',
    source: 'RC Search',
    notes: [record.makerModel, record.registeredAt].filter(Boolean).join(' · '),
    status: 'new'
  }
}

/**
 * Turn saved lookups into leads (Lead Management).
 * Body: { ids: [...] } for picked rows, or { selectAll: true, search, searchType } for everything matching
 * the filters; plus docType / expiry / leadFilter / today as used on the history page.
 * A vehicle that already has an open lead is skipped, so moving twice never makes duplicates.
 */
const moveHistoryToLeads = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Unauthorized' })
    }

    const filters = readHistoryFilters(req.body)
    let records

    if (req.body.selectAll === true) {
      const query = buildHistoryQuery(req.user.id, req.body.search, req.body.searchType)
      records = await scanHistory(req.user.id, query, filters)
    } else {
      const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).filter(id => mongoose.isValidObjectId(id))
      if (!ids.length) {
        return res.status(400).json({ success: false, message: 'Select at least one vehicle to move' })
      }
      const picked = await VehicleSearchHistory.find({ userId: req.user.id, _id: { $in: ids } })
        .select(HISTORY_LIST_FIELDS)
        .lean()
      records = await annotateHistory(req.user.id, picked, filters.today)
    }

    if (records.length > MOVE_TO_LEADS_LIMIT) {
      return res.status(400).json({
        success: false,
        message: `You can move up to ${MOVE_TO_LEADS_LIMIT} vehicles at a time. Narrow the filters and try again.`
      })
    }

    const leads = []
    let alreadyInLeads = 0
    let noExpiryDate = 0
    records.forEach((record) => {
      if (record.lead?.isOpen) {
        alreadyInLeads++
        return
      }
      const lead = buildLeadFromHistory(record, filters)
      if (!lead) {
        noExpiryDate++
        return
      }
      leads.push({ ...lead, userId: req.user.id })
    })

    if (leads.length) await Lead.insertMany(leads)

    return res.status(200).json({
      success: true,
      moved: leads.length,
      alreadyInLeads,
      noExpiryDate
    })
  } catch (error) {
    console.error('Error moving search history to leads:', error)
    return res.status(500).json({ success: false, message: 'Failed to move vehicles to lead management' })
  }
}

/**
 * Save saved lookups into Vehicle Registration, Fitness, Insurance and PUC (NO API call).
 * Body: { ids: [...] } for picked rows, or { selectAll: true, search, searchType } plus the history filters.
 * Vehicles that are already saved are skipped.
 */
const saveHistoryToRecords = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Unauthorized' })
    }
    if (!(await canSaveRecords(req.user.id))) {
      return res.status(403).json({ success: false, message: SAVE_DISABLED_MESSAGE })
    }

    let ids
    if (req.body.selectAll === true) {
      const query = buildHistoryQuery(req.user.id, req.body.search, req.body.searchType)
      const matches = await scanHistory(req.user.id, query, readHistoryFilters(req.body))
      ids = matches.filter(record => !record.saved).map(record => record._id)
    } else {
      ids = (Array.isArray(req.body.ids) ? req.body.ids : []).filter(id => mongoose.isValidObjectId(id))
      if (!ids.length) {
        return res.status(400).json({ success: false, message: 'Select at least one vehicle to save' })
      }
    }

    if (ids.length > BULK_SAVE_LIMIT) {
      return res.status(400).json({
        success: false,
        message: `You can save up to ${BULK_SAVE_LIMIT} vehicles at a time. Narrow the filters and try again.`
      })
    }

    const records = await VehicleSearchHistory.find({ userId: req.user.id, _id: { $in: ids } })
      .select('vehicleNumber rawResponse')
      .lean()
    const { saved, alreadySaved, failed } = await saveHistoryRecords(req.user.id, records)

    return res.status(200).json({ success: true, saved, alreadySaved, failed })
  } catch (error) {
    console.error('Error saving search history to records:', error)
    return res.status(500).json({ success: false, message: 'Failed to save vehicle records' })
  }
}

/**
 * Get specific search history entry by ID (includes cached rawResponse) (NO external API call)
 */
const getHistoryById = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Unauthorized' })
    }

    const record = await VehicleSearchHistory.findOne({
      _id: req.params.id,
      userId: req.user.id
    }).lean()

    if (!record || !record.rawResponse) {
      return res.status(404).json({
        success: false,
        message: 'Search history record not found'
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Vehicle details loaded from database record',
      data: record.rawResponse,
      isSavedData: true,
      historyMeta: {
        _id: record._id,
        vehicleNumber: record.vehicleNumber,
        lastSearchedAt: record.lastSearchedAt || record.updatedAt,
        searchCount: record.searchCount
      }
    })
  } catch (error) {
    console.error('Error fetching search history by id:', error)
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch history details',
      error: error.message
    })
  }
}

/**
 * Delete a single search history record
 */
const deleteHistoryItem = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Unauthorized' })
    }

    const result = await VehicleSearchHistory.findOneAndDelete({
      _id: req.params.id,
      userId: req.user.id
    })

    if (!result) {
      return res.status(404).json({
        success: false,
        message: 'Record not found or already deleted'
      })
    }

    return res.status(200).json({
      success: true,
      message: 'Search record deleted successfully'
    })
  } catch (error) {
    console.error('Error deleting search history item:', error)
    return res.status(500).json({
      success: false,
      message: 'Failed to delete search record',
      error: error.message
    })
  }
}

/**
 * Clear all search history records for user
 */
const clearSearchHistory = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Unauthorized' })
    }

    const result = await VehicleSearchHistory.deleteMany({ userId: req.user.id })

    return res.status(200).json({
      success: true,
      message: `Cleared ${result.deletedCount} search records from history`
    })
  } catch (error) {
    console.error('Error clearing search history:', error)
    return res.status(500).json({
      success: false,
      message: 'Failed to clear search history',
      error: error.message
    })
  }
}

/**
 * Get RC search quota status for authenticated user
 */
const getQuotaStatus = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Unauthorized' })
    }

    const targetUserId = req.user.type === 'staff' ? (req.user.adminId || req.user.id) : req.user.id
    const userDoc = await User.findById(targetUserId).select('features rcSearchLimit rcSearchCount').lean()

    if (!userDoc) {
      return res.status(404).json({ success: false, message: 'User not found' })
    }

    const rcDetailsEnabled = !!userDoc.features?.rcDetails
    const rcSearchLimit = userDoc.rcSearchLimit || 0
    const rcSearchCount = userDoc.rcSearchCount || 0
    const rcSearchRemaining = Math.max(0, rcSearchLimit - rcSearchCount)

    return res.status(200).json({
      success: true,
      data: {
        rcDetailsEnabled,
        rcSearchLimit,
        rcSearchCount,
        rcSearchRemaining,
        limitExhausted: rcSearchRemaining <= 0
      }
    })
  } catch (error) {
    console.error('Error getting quota status:', error)
    return res.status(500).json({ success: false, message: 'Failed to retrieve quota status' })
  }
}

const { generateRcCardPDF } = require('../utils/rcCardGenerator')

// POST /api/vehicle-info/rc-pdf  { data: <vehicle details> } -> RC card style PDF (no API credit used)
const downloadRcPdf = async (req, res) => {
  try {
    const data = req.body && req.body.data
    if (!data || typeof data !== 'object' || !data.REGN_NO) {
      return res.status(400).json({ success: false, message: 'Vehicle data is required' })
    }
    const pdf = await generateRcCardPDF(data)
    const fname = `RC-${String(data.REGN_NO).replace(/[^A-Za-z0-9]/g, '')}.pdf`
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${fname}"`)
    return res.send(pdf)
  } catch (error) {
    console.error('Error generating RC PDF:', error)
    return res.status(500).json({ success: false, message: 'Failed to generate RC PDF' })
  }
}

// GET /api/vehicle-info/history/:id/rc-pdf -> RC card PDF from saved record (NO API call)
const downloadHistoryRcPdf = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Unauthorized' })
    }
    const record = await VehicleSearchHistory.findOne({
      _id: req.params.id,
      userId: req.user.id
    }).lean()
    if (!record || !record.rawResponse) {
      return res.status(404).json({ success: false, message: 'Search history record not found' })
    }
    const data = { REGN_NO: record.vehicleNumber, ...record.rawResponse }
    const pdf = await generateRcCardPDF(data)
    const fname = `RC-${String(data.REGN_NO).replace(/[^A-Za-z0-9]/g, '')}.pdf`
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${fname}"`)
    return res.send(pdf)
  } catch (error) {
    console.error('Error generating history RC PDF:', error)
    return res.status(500).json({ success: false, message: 'Failed to generate RC PDF' })
  }
}

const { generateParticularPDF } = require('../utils/particularGenerator')

// POST /api/vehicle-info/particular-pdf  { data: <vehicle details> } -> Vahan "Vehicle Particulars" PDF (no API credit used)
const downloadParticularPdf = async (req, res) => {
  try {
    const data = req.body && req.body.data
    if (!data || typeof data !== 'object' || !data.REGN_NO) {
      return res.status(400).json({ success: false, message: 'Vehicle data is required' })
    }
    const pdf = await generateParticularPDF(data)
    const fname = `${String(data.REGN_NO).replace(/[^A-Za-z0-9]/g, '')} Particular.pdf`
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${fname}"`)
    return res.send(pdf)
  } catch (error) {
    console.error('Error generating Particular PDF:', error)
    return res.status(500).json({ success: false, message: 'Failed to generate Particular PDF' })
  }
}

// GET /api/vehicle-info/history/:id/particular-pdf -> Vehicle Particulars PDF from saved record (NO API call)
const downloadHistoryParticularPdf = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Unauthorized' })
    }
    const record = await VehicleSearchHistory.findOne({
      _id: req.params.id,
      userId: req.user.id
    }).lean()
    if (!record || !record.rawResponse) {
      return res.status(404).json({ success: false, message: 'Search history record not found' })
    }
    const data = { REGN_NO: record.vehicleNumber, ...record.rawResponse }
    const pdf = await generateParticularPDF(data)
    const fname = `${String(data.REGN_NO).replace(/[^A-Za-z0-9]/g, '')} Particular.pdf`
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${fname}"`)
    return res.send(pdf)
  } catch (error) {
    console.error('Error generating history Particular PDF:', error)
    return res.status(500).json({ success: false, message: 'Failed to generate Particular PDF' })
  }
}

module.exports = {
  downloadRcPdf,
  downloadParticularPdf,
  downloadHistoryParticularPdf,
  downloadHistoryRcPdf,
  lookupVehicle,
  getSavedVehicleByVno,
  checkSearchedVehicle,
  getSearchHistory,
  moveHistoryToLeads,
  saveHistoryToRecords,
  getHistoryById,
  deleteHistoryItem,
  clearSearchHistory,
  getQuotaStatus
}
