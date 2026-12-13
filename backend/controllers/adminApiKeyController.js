const mongoose = require('mongoose')
const ApiKey = require('../models/ApiKey')
const ApiKeySale = require('../models/ApiKeySale')
const { PAID_EXPR, salePaid, parsePaid } = require('../utils/salePayment')
const ApiKeyCall = require('../models/ApiKeyCall')
const User = require('../models/User')
const { logError, getUserFriendlyError, getSimplifiedTimestamp } = require('../utils/errorLogger')
const { recordActivity } = require('../utils/activityLog')
const { KEY_PROVIDERS: PROVIDERS, DEFAULT_PROVIDER, CHASSIS_PROVIDERS, chassisProvider: chassisProviderOf } = require('../utils/vehicleInfoProvider')

const IST = 'Asia/Kolkata'

const sendError = (res, req, error, status = 500) => {
  logError(error, req)
  const userError = getUserFriendlyError(error)
  res.status(status).json({
    success: false,
    message: userError.message,
    errors: userError.details,
    errorCount: userError.errorCount,
    timestamp: getSimplifiedTimestamp()
  })
}

const badRequest = (res, message) =>
  res.status(400).json({
    success: false,
    message,
    errors: [message],
    errorCount: 1,
    timestamp: getSimplifiedTimestamp()
  })

const notFound = (res, message = 'API key not found') => res.status(404).json({ success: false, message })

const roundMoney = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100

const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: IST })

// 'YYYY-MM-DD' moved by a number of days
const shiftDate = (iso, days) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

const isDateKey = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || '')

// What a key opens: Vehicle RC (/api/v1/vehicle-info) or Chassis to RC (/api/v1/chassis-to-vehicle)
const KEY_PRODUCTS = { rc: 'Vehicle RC', chassis: 'Chassis to RC' }
const isChassisKey = (key) => key.product === 'chassis'

const withRemaining = (key) => ({
  ...key,
  remaining: Math.max(0, (key.callLimit || 0) - (key.callCount || 0))
})

// '+91 98765-43210' -> '9876543210'; resolves to { value } or { error }
const readMobile = (raw) => {
  let digits = String(raw || '').replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  if (!digits) return { error: 'Please enter the mobile number' }
  if (!/^[6-9]\d{9}$/.test(digits)) return { error: 'Please enter a valid 10-digit mobile number' }
  return { value: digits }
}

// Optional email; resolves to { value } (empty when not given) or { error }
const readEmail = (raw) => {
  const value = String(raw || '').trim().toLowerCase()
  if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return { error: 'Please enter a valid email address' }
  return { value }
}

// Validates the optional user link; resolves to { userId } or { error }
const readUserId = async (userId) => {
  if (!userId) return { userId: null }
  if (!mongoose.isValidObjectId(userId)) return { error: 'Invalid user' }
  const user = await User.findById(userId).select('_id')
  return user ? { userId: user._id } : { error: 'User not found' }
}

// All keys with sales and today's / total call counts: active keys first, switched-off keys at the
// bottom, newest first within each
exports.getApiKeys = async (req, res) => {
  try {
    const today = todayIST()
    const [keys, sales, calls] = await Promise.all([
      // API console sandbox keys are only on the Console Users page
      ApiKey.find({ sandbox: { $ne: true } }).populate('userId', 'name mobile1').populate('consoleUserId', 'name email').sort({ active: -1, createdAt: -1 }).lean(),
      ApiKeySale.aggregate([
        { $group: { _id: '$apiKeyId', quantity: { $sum: '$quantity' }, amount: { $sum: '$amount' }, paid: { $sum: PAID_EXPR } } }
      ]),
      ApiKeyCall.aggregate([
        {
          $group: {
            _id: '$apiKeyId',
            total: { $sum: 1 },
            today: { $sum: { $cond: [{ $eq: ['$date', today] }, 1, 0] } },
            todaySuccess: { $sum: { $cond: [{ $and: [{ $eq: ['$date', today] }, '$success'] }, 1, 0] } }
          }
        }
      ])
    ])

    const salesByKey = new Map(sales.map((s) => [String(s._id), s]))
    const callsByKey = new Map(calls.map((c) => [String(c._id), c]))

    // A key saved before `active` existed has none: it is on (the model's default)
    const isOn = (key) => key.active !== false
    const ordered = [...keys].sort((a, b) => Number(isOn(b)) - Number(isOn(a)) || new Date(b.createdAt) - new Date(a.createdAt))
    const data = ordered.map((key) => {
      const sale = salesByKey.get(String(key._id))
      const call = callsByKey.get(String(key._id))
      return {
        ...withRemaining(key),
        active: isOn(key),
        soldQty: sale?.quantity || 0,
        soldAmount: roundMoney(sale?.amount || 0),
        paidAmount: roundMoney(sale?.paid || 0),
        pendingAmount: roundMoney((sale?.amount || 0) - (sale?.paid || 0)),
        callsTotal: call?.total || 0,
        callsToday: call?.today || 0,
        callsTodaySuccess: call?.todaySuccess || 0
      }
    })

    // The data source counts are for Vehicle RC keys (Chassis keys all use the Chassis to RC API)
    const totals = data.reduce(
      (t, k) => ({
        keys: t.keys + 1,
        chassisKeys: t.chassisKeys + (isChassisKey(k) ? 1 : 0),
        active: t.active + (k.active ? 1 : 0),
        soldQty: t.soldQty + k.soldQty,
        soldAmount: roundMoney(t.soldAmount + k.soldAmount),
        pendingAmount: roundMoney(t.pendingAmount + k.pendingAmount),
        used: t.used + (k.callCount || 0),
        callsToday: t.callsToday + k.callsToday,
        api3: t.api3 + (!isChassisKey(k) && k.provider === 'api3' ? 1 : 0),
        api4: t.api4 + (!isChassisKey(k) && k.provider === 'api4' ? 1 : 0),
        api7: t.api7 + (!isChassisKey(k) && (k.provider === 'api7' || !k.provider) ? 1 : 0),
        api47: t.api47 + (!isChassisKey(k) && k.provider === 'api47' ? 1 : 0),
        api8: t.api8 + (!isChassisKey(k) && k.provider === 'api8' ? 1 : 0),
        api9: t.api9 + (!isChassisKey(k) && k.provider === 'api9' ? 1 : 0),
        api1: t.api1 + (!isChassisKey(k) && k.provider === 'api1' ? 1 : 0),
        api10: t.api10 + (!isChassisKey(k) && k.provider === 'api10' ? 1 : 0),
        api107: t.api107 + (!isChassisKey(k) && k.provider === 'api107' ? 1 : 0),
        api81: t.api81 + (!isChassisKey(k) && k.provider === 'api81' ? 1 : 0)
      }),
      { keys: 0, chassisKeys: 0, active: 0, soldQty: 0, soldAmount: 0, pendingAmount: 0, used: 0, callsToday: 0, api1: 0, api3: 0, api4: 0, api7: 0, api47: 0, api8: 0, api9: 0, api10: 0, api107: 0, api81: 0 }
    )

    // chassisDefault: the Chassis to RC API used by chassis keys with none of their own (CHASSIS_PROVIDER)
    res.json({ success: true, data, totals, chassisDefault: chassisProviderOf() })
  } catch (error) {
    sendError(res, req, error)
  }
}

exports.createApiKey = async (req, res) => {
  try {
    const { name, userId, note, provider, website, contactMobile, contactEmail, product, chassisProvider } = req.body || {}
    if (!name || !String(name).trim()) return badRequest(res, 'Please enter a name for this API key')
    if (product !== undefined && !KEY_PRODUCTS[product]) return badRequest(res, 'Please choose Vehicle RC or Chassis to RC')
    const mobile = readMobile(contactMobile)
    if (mobile.error) return badRequest(res, mobile.error)
    const email = readEmail(contactEmail)
    if (email.error) return badRequest(res, email.error)
    if (provider !== undefined && !PROVIDERS[provider]) return badRequest(res, 'Please choose one of the vehicle info APIs')
    // '' or not sent: the server's default Chassis to RC API
    if (chassisProvider && !CHASSIS_PROVIDERS[chassisProvider]) return badRequest(res, 'Please choose one of the Chassis to RC APIs')

    const link = await readUserId(userId)
    if (link.error) return badRequest(res, link.error)

    const apiKey = await ApiKey.create({
      name: String(name).trim(),
      key: ApiKey.generateKey(),
      product: product || 'rc',
      userId: link.userId || undefined,
      provider: provider || DEFAULT_PROVIDER,
      chassisProvider: product === 'chassis' && chassisProvider ? chassisProvider : undefined,
      contactMobile: mobile.value,
      contactEmail: email.value || undefined,
      website: website && String(website).trim() ? String(website).trim() : undefined,
      note: note && String(note).trim() ? String(note).trim() : undefined
    })

    recordActivity(req, {
      action: 'create',
      entity: 'api_key',
      entityId: apiKey._id,
      userId: apiKey.userId,
      entityName: apiKey.name,
      summary: `Created ${KEY_PRODUCTS[apiKey.product] || 'Vehicle RC'} API key "${apiKey.name}"`
    })

    res.status(201).json({ success: true, message: `API key "${apiKey.name}" created`, data: apiKey })
  } catch (error) {
    sendError(res, req, error, error.name === 'ValidationError' ? 400 : 500)
  }
}

// Point every Vehicle RC API key at one vehicle info source, e.g. all to API 3 while API 7 is down
// (Chassis to RC keys are left alone: they use the Chassis to RC API)
exports.setAllProvider = async (req, res) => {
  try {
    const { provider } = req.body || {}
    if (!PROVIDERS[provider]) return badRequest(res, 'Please choose one of the vehicle info APIs')

    // Keys saved before the provider field existed use API 7 (moved there at startup)
    const filter = provider === DEFAULT_PROVIDER ? { provider: { $exists: true, $ne: DEFAULT_PROVIDER } } : { provider: { $ne: provider } }
    filter.product = { $ne: 'chassis' }
    const result = await ApiKey.updateMany(filter, { $set: { provider } })
    const changed = result.modifiedCount || 0

    if (changed) {
      recordActivity(req, {
        action: 'update',
        entity: 'api_key',
        entityName: 'All API keys',
        summary: `Switched ${changed} vehicle API key${changed === 1 ? '' : 's'} to ${PROVIDERS[provider]}`,
        changes: [{ field: 'Vehicle data source', from: null, to: PROVIDERS[provider] }]
      })
    }

    res.json({
      success: true,
      message: changed
        ? `${changed} API key${changed === 1 ? '' : 's'} switched to ${PROVIDERS[provider]}`
        : `All API keys already use ${PROVIDERS[provider]}`,
      changed
    })
  } catch (error) {
    sendError(res, req, error)
  }
}

// Change name / linked user / vehicle info source / contact / website / note / on-off
exports.updateApiKey = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return badRequest(res, 'Invalid API key')
    const apiKey = await ApiKey.findById(req.params.id)
    if (!apiKey) return notFound(res)

    const { name, userId, note, active, provider, website, contactMobile, contactEmail, chassisProvider } = req.body || {}
    const changes = []

    if (name !== undefined) {
      if (!String(name).trim()) return badRequest(res, 'Name cannot be empty')
      if (apiKey.name !== String(name).trim()) changes.push({ field: 'Name', from: apiKey.name, to: String(name).trim() })
      apiKey.name = String(name).trim()
    }
    if (userId !== undefined) {
      const link = await readUserId(userId)
      if (link.error) return badRequest(res, link.error)
      if (String(apiKey.userId || '') !== String(link.userId || '')) {
        changes.push({ field: 'User', from: apiKey.userId ? String(apiKey.userId) : null, to: link.userId ? String(link.userId) : null })
      }
      apiKey.userId = link.userId || undefined
    }
    if (provider !== undefined) {
      if (!PROVIDERS[provider]) return badRequest(res, 'Please choose one of the vehicle info APIs')
      const current = PROVIDERS[apiKey.provider] ? apiKey.provider : DEFAULT_PROVIDER
      if (current !== provider) changes.push({ field: 'Vehicle data source', from: PROVIDERS[current], to: PROVIDERS[provider] })
      apiKey.provider = provider
    }
    // Chassis keys: '' goes back to the server's default Chassis to RC API
    if (chassisProvider !== undefined && apiKey.product === 'chassis') {
      if (chassisProvider && !CHASSIS_PROVIDERS[chassisProvider]) return badRequest(res, 'Please choose one of the Chassis to RC APIs')
      const label = (value) => (value ? CHASSIS_PROVIDERS[value] : `Default (${CHASSIS_PROVIDERS[chassisProviderOf()]})`)
      if ((apiKey.chassisProvider || '') !== (chassisProvider || '')) {
        changes.push({ field: 'Chassis data source', from: label(apiKey.chassisProvider), to: label(chassisProvider) })
      }
      apiKey.chassisProvider = chassisProvider || undefined
    }
    if (contactMobile !== undefined) {
      const mobile = readMobile(contactMobile)
      if (mobile.error) return badRequest(res, mobile.error)
      if ((apiKey.contactMobile || '') !== mobile.value) changes.push({ field: 'Mobile', from: apiKey.contactMobile || null, to: mobile.value })
      apiKey.contactMobile = mobile.value
    }
    if (contactEmail !== undefined) {
      const email = readEmail(contactEmail)
      if (email.error) return badRequest(res, email.error)
      if ((apiKey.contactEmail || '') !== email.value) changes.push({ field: 'Email', from: apiKey.contactEmail || null, to: email.value || null })
      apiKey.contactEmail = email.value || undefined
    }
    if (website !== undefined) {
      const value = String(website).trim()
      if ((apiKey.website || '') !== value) changes.push({ field: 'Website', from: apiKey.website || null, to: value || null })
      apiKey.website = value || undefined
    }
    if (note !== undefined) {
      apiKey.note = String(note).trim() || undefined
    }
    if (active !== undefined) {
      if (apiKey.active !== !!active) changes.push({ field: 'Active', from: apiKey.active, to: !!active })
      apiKey.active = !!active
    }

    await apiKey.save()

    if (changes.length) {
      recordActivity(req, {
        action: 'update',
        entity: 'api_key',
        entityId: apiKey._id,
        userId: apiKey.userId,
        entityName: apiKey.name,
        summary: `Updated vehicle API key "${apiKey.name}"`,
        changes
      })
    }

    res.json({ success: true, message: 'API key updated', data: apiKey })
  } catch (error) {
    sendError(res, req, error, error.name === 'ValidationError' ? 400 : 500)
  }
}

// New secret; the old one stops working at once
exports.regenerateApiKey = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return badRequest(res, 'Invalid API key')
    const apiKey = await ApiKey.findByIdAndUpdate(req.params.id, { $set: { key: ApiKey.generateKey() } }, { new: true })
    if (!apiKey) return notFound(res)

    recordActivity(req, {
      action: 'update',
      entity: 'api_key',
      entityId: apiKey._id,
      userId: apiKey.userId,
      entityName: apiKey.name,
      summary: `Regenerated secret of vehicle API key "${apiKey.name}"`
    })

    res.json({ success: true, message: 'New key generated. The old key no longer works.', data: apiKey })
  } catch (error) {
    sendError(res, req, error)
  }
}

// Delete a key for good: it stops working at once and its call log goes with it.
// Its sales stay on the books, so money totals in Vehicle API Sales do not change, unless
// deleteSales is true (e.g. the customer was refunded).
exports.deleteApiKey = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return badRequest(res, 'Invalid API key')
    if (req.body?.confirm !== 'delete') return badRequest(res, 'Type delete to confirm')

    const apiKey = await ApiKey.findById(req.params.id)
    if (!apiKey) return notFound(res)

    // Sales go before the key: if this fails the key is still there and the admin can try again
    const deleteSales = req.body.deleteSales === true
    const sales = deleteSales ? await ApiKeySale.find({ apiKeyId: apiKey._id }).lean() : []
    const salesQty = sales.reduce((s, x) => s + x.quantity, 0)
    const salesAmount = roundMoney(sales.reduce((s, x) => s + x.amount, 0))
    const salesPaid = roundMoney(sales.reduce((s, x) => s + salePaid(x), 0))
    if (sales.length) await ApiKeySale.deleteMany({ _id: { $in: sales.map((s) => s._id) } })

    await ApiKey.deleteOne({ _id: apiKey._id })
    const { deletedCount: callsDeleted } = await ApiKeyCall.deleteMany({ apiKeyId: apiKey._id })

    recordActivity(req, {
      action: 'delete',
      entity: 'api_key',
      entityId: apiKey._id,
      userId: apiKey.userId,
      entityName: apiKey.name,
      summary: `Deleted vehicle API key "${apiKey.name}" (${callsDeleted} call logs removed${sales.length ? `, ${sales.length} sale(s) of ${salesQty} API calls worth ₹${salesAmount} deleted` : ''})`,
      changes: [
        { field: 'Name', from: apiKey.name, to: null },
        { field: 'Limit', from: apiKey.callLimit || 0, to: null },
        { field: 'Used', from: apiKey.callCount || 0, to: null },
        ...(sales.length
          ? [
              { field: 'Sold API calls', from: salesQty, to: null },
              { field: 'Sales amount', from: salesAmount, to: null },
              { field: 'Sales paid', from: salesPaid, to: null }
            ]
          : [])
      ]
    })

    res.json({ success: true, message: `API key "${apiKey.name}"${sales.length ? ` and its sales (₹${salesAmount})` : ''} deleted`, data: { callsDeleted, salesDeleted: sales.length } })
  } catch (error) {
    sendError(res, req, error)
  }
}

/**
 * One key with its sales and day-wise call counts.
 * Query: from / to ('YYYY-MM-DD', India dates) for the day-wise table, default the last 30 days.
 */
exports.getApiKey = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return badRequest(res, 'Invalid API key')
    const apiKey = await ApiKey.findById(req.params.id).populate('userId', 'name mobile1').lean()
    if (!apiKey) return notFound(res)
    // Chassis keys: the Chassis to RC API their calls actually go to (their own, or the server's default)
    if (apiKey.product === 'chassis') apiKey.chassisSource = chassisProviderOf(apiKey.chassisProvider)

    const today = todayIST()
    const to = isDateKey(req.query.to) ? req.query.to : today
    let from = isDateKey(req.query.from) ? req.query.from : shiftDate(to, -29)
    if (from > to) from = to
    // Keep the day list a sensible size
    if ((Date.parse(to) - Date.parse(from)) / 86400000 > 366) from = shiftDate(to, -366)

    const keyId = apiKey._id
    const [sales, byDay, overall, firstCall] = await Promise.all([
      ApiKeySale.find({ apiKeyId: keyId }).sort({ date: -1, createdAt: -1 }).lean(),
      ApiKeyCall.aggregate([
        { $match: { apiKeyId: keyId, date: { $gte: from, $lte: to } } },
        {
          $group: {
            _id: '$date',
            total: { $sum: 1 },
            success: { $sum: { $cond: ['$success', 1, 0] } },
            vehicles: { $addToSet: '$vehicleNumber' }
          }
        }
      ]),
      ApiKeyCall.aggregate([
        { $match: { apiKeyId: keyId } },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            success: { $sum: { $cond: ['$success', 1, 0] } },
            today: { $sum: { $cond: [{ $eq: ['$date', today] }, 1, 0] } },
            last7: { $sum: { $cond: [{ $gte: ['$date', shiftDate(today, -6)] }, 1, 0] } },
            last30: { $sum: { $cond: [{ $gte: ['$date', shiftDate(today, -29)] }, 1, 0] } }
          }
        }
      ]),
      ApiKeyCall.findOne({ apiKeyId: keyId }).sort({ createdAt: 1 }).select('createdAt').lean()
    ])

    // Every day in the range, newest first, including days without calls
    const dayMap = new Map(byDay.map((d) => [d._id, d]))
    const days = []
    for (let date = to; date >= from; date = shiftDate(date, -1)) {
      const d = dayMap.get(date)
      days.push({
        date,
        total: d?.total || 0,
        success: d?.success || 0,
        failed: (d?.total || 0) - (d?.success || 0),
        vehicles: d ? d.vehicles.filter(Boolean).length : 0
      })
    }

    const stats = overall[0] || { total: 0, success: 0, today: 0, last7: 0, last30: 0 }
    const soldQty = sales.reduce((s, x) => s + x.quantity, 0)
    const soldAmount = roundMoney(sales.reduce((s, x) => s + x.amount, 0))
    const paidAmount = roundMoney(sales.reduce((s, x) => s + salePaid(x), 0))

    res.json({
      success: true,
      data: {
        // A key saved before `active` existed is on (the model's default)
        apiKey: { ...withRemaining(apiKey), active: apiKey.active !== false },
        stats: {
          total: stats.total,
          success: stats.success,
          failed: stats.total - stats.success,
          today: stats.today,
          last7: stats.last7,
          last30: stats.last30,
          firstCallAt: firstCall?.createdAt || null,
          soldQty,
          soldAmount,
          paidAmount,
          pendingAmount: roundMoney(soldAmount - paidAmount)
        },
        range: { from, to, today },
        days,
        sales
      }
    })
  } catch (error) {
    sendError(res, req, error)
  }
}

/**
 * The key's call log, newest first.
 * Query: page, limit, from / to (India dates), vehicle (part of the number), status (success | failed)
 */
exports.getApiKeyCalls = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return badRequest(res, 'Invalid API key')

    const { from, to, vehicle, status } = req.query
    const query = { apiKeyId: req.params.id }
    if (isDateKey(from) || isDateKey(to)) {
      query.date = {}
      if (isDateKey(from)) query.date.$gte = from
      if (isDateKey(to)) query.date.$lte = to
    }
    if (vehicle && String(vehicle).trim()) {
      const clean = String(vehicle).replace(/[\s-]/g, '').toUpperCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      // Chassis to RC calls: the chassis number asked for, or the vehicle number found
      query.$or = [{ vehicleNumber: new RegExp(clean) }, { chassisNumber: new RegExp(clean) }]
    }
    if (status === 'success') query.success = true
    if (status === 'failed') query.success = false

    const pageNum = Math.max(1, parseInt(req.query.page, 10) || 1)
    const limitNum = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50))

    const [totalRecords, calls] = await Promise.all([
      ApiKeyCall.countDocuments(query),
      ApiKeyCall.find(query)
        .select('-response -replyBody')
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean()
    ])

    res.json({
      success: true,
      data: calls,
      pagination: {
        currentPage: pageNum,
        totalPages: Math.ceil(totalRecords / limitNum) || 1,
        totalRecords,
        limit: limitNum
      }
    })
  } catch (error) {
    sendError(res, req, error)
  }
}

// One logged call with the full response that was sent back
exports.getApiKeyCall = async (req, res) => {
  try {
    const { id, callId } = req.params
    if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(callId)) return badRequest(res, 'Invalid call')
    const call = await ApiKeyCall.findOne({ _id: callId, apiKeyId: id }).lean()
    if (!call) return notFound(res, 'Call not found')
    res.json({ success: true, data: call })
  } catch (error) {
    sendError(res, req, error)
  }
}

// Sell API calls on a key: records the money and raises the key's limit
exports.createSale = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return badRequest(res, 'Invalid API key')
    const { quantity, rate, date, note, paidAmount } = req.body || {}

    const qty = Number(quantity)
    if (!Number.isInteger(qty) || qty < 1) return badRequest(res, 'Quantity must be a whole number of at least 1')

    const price = Number(rate)
    if (rate === '' || rate === null || rate === undefined || Number.isNaN(price) || price < 0) {
      return badRequest(res, 'Rate per API call is required')
    }

    const saleDate = date ? new Date(date) : new Date()
    if (Number.isNaN(saleDate.getTime())) return badRequest(res, 'Please enter a valid date')

    const amount = roundMoney(qty * price)
    const paid = parsePaid(paidAmount, amount)
    if (paid.error) return badRequest(res, paid.error)

    const apiKey = await ApiKey.findById(req.params.id).select('name callLimit userId')
    if (!apiKey) return notFound(res)

    const sale = await ApiKeySale.create({
      apiKeyId: apiKey._id,
      quantity: qty,
      rate: price,
      amount,
      paidAmount: paid.value,
      date: saleDate,
      note: note && String(note).trim() ? String(note).trim() : undefined
    })

    let updated
    try {
      updated = await ApiKey.findByIdAndUpdate(apiKey._id, { $inc: { callLimit: qty } }, { new: true })
      if (!updated) throw new Error('API key not found')
    } catch (err) {
      // Don't leave a sale on the books that never reached the key's limit
      await ApiKeySale.deleteOne({ _id: sale._id }).catch(() => {})
      throw err
    }

    recordActivity(req, {
      action: 'create',
      entity: 'api_key',
      entityId: sale._id,
      userId: apiKey?.userId,
      entityName: apiKey.name,
      summary: `Sold ${qty} API calls on key "${apiKey.name}" @ ₹${price} (₹${sale.amount}). Limit +${qty}`,
      changes: [
        { field: 'Quantity', from: null, to: qty },
        { field: 'Rate', from: null, to: price },
        { field: 'Amount', from: null, to: sale.amount },
        { field: 'Paid', from: null, to: sale.paidAmount },
        { field: 'API Key Limit', from: updated.callLimit - qty, to: updated.callLimit }
      ]
    })

    res.status(201).json({
      success: true,
      message: `Sold ${qty} API calls. Limit increased by ${qty}.`,
      data: { sale, apiKey: updated }
    })
  } catch (error) {
    sendError(res, req, error, error.name === 'ValidationError' ? 400 : 500)
  }
}

// Record how much of a sale's amount has been received
exports.updateSalePaid = async (req, res) => {
  try {
    const { id, saleId } = req.params
    if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(saleId)) return badRequest(res, 'Invalid sale')

    const { paidAmount } = req.body || {}
    if (paidAmount === undefined || paidAmount === null || paidAmount === '') return badRequest(res, 'Please enter the amount paid')

    const sale = await ApiKeySale.findOne({ _id: saleId, apiKeyId: id })
    if (!sale) return notFound(res, 'Sale not found')

    const paid = parsePaid(paidAmount, sale.amount)
    if (paid.error) return badRequest(res, paid.error)

    const oldPaid = salePaid(sale)
    sale.paidAmount = paid.value
    await sale.save()

    if (oldPaid !== sale.paidAmount) {
      const apiKey = await ApiKey.findById(id).select('name userId').lean()
      recordActivity(req, {
        action: 'update',
        entity: 'api_key',
        entityId: sale._id,
        userId: apiKey?.userId,
        entityName: apiKey?.name || 'Deleted API key',
        summary: `Payment on sale of ${sale.quantity} API calls on key "${apiKey?.name || 'deleted'}": paid ₹${oldPaid} → ₹${sale.paidAmount} of ₹${sale.amount}`,
        changes: [{ field: 'Paid', from: oldPaid, to: sale.paidAmount }]
      })
    }

    res.json({
      success: true,
      message: `Saved. Paid ₹${sale.paidAmount} of ₹${sale.amount}, pending ₹${roundMoney(sale.amount - sale.paidAmount)}.`,
      data: sale
    })
  } catch (error) {
    sendError(res, req, error, error.name === 'ValidationError' ? 400 : 500)
  }
}

// Delete a sale and take its calls back off the key's limit
exports.deleteSale = async (req, res) => {
  try {
    const { id, saleId } = req.params
    if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(saleId)) return badRequest(res, 'Invalid sale')

    const sale = await ApiKeySale.findOneAndDelete({ _id: saleId, apiKeyId: id })
    if (!sale) return notFound(res, 'Sale not found')

    let limitReducedBy = 0
    const apiKey = await ApiKey.findById(id)
    if (apiKey) {
      // Never push the limit below zero
      limitReducedBy = Math.min(apiKey.callLimit || 0, sale.quantity)
      apiKey.callLimit = (apiKey.callLimit || 0) - limitReducedBy
      await apiKey.save()
    }

    recordActivity(req, {
      action: 'delete',
      entity: 'api_key',
      entityId: sale._id,
      userId: apiKey?.userId,
      entityName: apiKey?.name || 'Deleted API key',
      summary: `Deleted sale of ${sale.quantity} API calls on key "${apiKey?.name || 'deleted'}" (₹${sale.amount}). Limit -${limitReducedBy}`,
      changes: [
        { field: 'Quantity', from: sale.quantity, to: null },
        { field: 'Rate', from: sale.rate, to: null },
        { field: 'Amount', from: sale.amount, to: null }
      ]
    })

    res.json({ success: true, message: `Sale deleted. Limit reduced by ${limitReducedBy}.`, data: { limitReducedBy } })
  } catch (error) {
    sendError(res, req, error)
  }
}
