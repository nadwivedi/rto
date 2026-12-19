const mongoose = require('mongoose')
const RcSearchLog = require('../models/RcSearchLog')
const ApiKeyCall = require('../models/ApiKeyCall')
const Api8Lookup = require('../models/Api8Lookup')
const ApiKey = require('../models/ApiKey')
const User = require('../models/User')
const Employee = require('../models/Employee')
const { logError, getUserFriendlyError, getSimplifiedTimestamp } = require('../utils/errorLogger')

const sendError = (res, req, error) => {
  logError(error, req)
  const userError = getUserFriendlyError(error)
  res.status(500).json({ success: false, message: userError.message, timestamp: getSimplifiedTimestamp() })
}
const badRequest = (res, message) => res.status(400).json({ success: false, message })

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// API key calls that reached a provider: details sent (200), not found (404) or the provider failed (502).
// Refused calls (bad number, limit used up, key off) never searched anything.
const KEY_SEARCH_CODES = [200, 404, 502]
const keyResult = (call) => (call.statusCode === 200 ? 'found' : call.statusCode === 404 ? 'not_found' : 'unavailable')
// 'rtosarthi_api47' -> 'api47'
const keyProvider = (source) => String(source || '').replace(/^rtosarthi_/, '') || undefined

// 'failed' = not found or the API failed
const APP_RESULT_FILTER = { found: 'found', not_found: 'not_found', unavailable: 'unavailable', failed: { $in: ['not_found', 'unavailable'] } }
const KEY_RESULT_FILTER = { found: 200, not_found: 404, unavailable: 502, failed: { $in: [404, 502] } }

// 'YYYY-MM-DD' (India date) -> the first moment of that day; null when not a date
const DAY = /^\d{4}-\d{2}-\d{2}$/
const istDayStart = (day) => {
  if (!DAY.test(String(day || ''))) return null
  const d = new Date(`${day}T00:00:00+05:30`)
  return Number.isNaN(d.getTime()) ? null : d
}
const istToday = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

// The rows of a given API: the API answered (it is in servedBy), or the user / key was set to it. A combined
// or fallback source (API 10 + API 7, PeriOne + API 7, API 7 or API 3) never answers by its own name
// (servedBy lists the single APIs that did), so its searches are found by the source they were set to.
const apiFilter = (api, sourceField, sourceValue) => ({
  $or: [{ servedBy: api }, { [sourceField]: sourceValue }]
})

/**
 * GET /api/admin/searches?type=all|app|key&q=&result=all|found|not_found|unavailable&apiKeyId=&before=<ISO>&limit=50
 * Every RC (vehicle details) search, newest first: app users' searches (RcSearchLog) and Vehicle RC API key
 * calls (ApiKeyCall), without the vehicle details (see getSearch). `q` matches the vehicle number, the
 * user's name / mobile, the API key's name or the key itself. `apiKeyId` shows only that key's calls. Paged with `before` = the `nextBefore` of the previous page.
 */
exports.listSearches = async (req, res) => {
  try {
    // One API key's calls only
    const apiKeyId = req.query.apiKeyId ? String(req.query.apiKeyId) : null
    if (apiKeyId && !mongoose.isValidObjectId(apiKeyId)) return badRequest(res, 'Invalid API key')
    const type = apiKeyId ? 'key' : ['app', 'key'].includes(req.query.type) ? req.query.type : 'all'
    const result = APP_RESULT_FILTER[req.query.result] ? req.query.result : 'all'
    const api = /^[a-z0-9]{2,20}$/.test(String(req.query.api || '')) ? req.query.api : null
    const from = req.query.from ? istDayStart(req.query.from) : null
    const to = req.query.to ? istDayStart(req.query.to) : null
    if ((req.query.from && !from) || (req.query.to && !to)) return badRequest(res, 'Invalid date')
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50))
    const before = req.query.before ? new Date(req.query.before) : null
    if (before && Number.isNaN(before.getTime())) return badRequest(res, 'Invalid date')
    const q = String(req.query.q || '').trim()

    // Chassis to RC keys are not vehicle number searches; only Vehicle RC keys here
    const chassisKeyIds = await ApiKey.find({ product: 'chassis' }).distinct('_id')
    const appQuery = {}
    const keyQuery = { apiKeyId: { $nin: chassisKeyIds }, statusCode: { $in: KEY_SEARCH_CODES } }
    const createdAt = {}
    if (from) createdAt.$gte = from
    // `to` is a whole day: up to the start of the next one
    const end = to ? new Date(to.getTime() + 86400000) : null
    if (end || before) createdAt.$lt = end && before ? new Date(Math.min(end, before)) : end || before
    if (Object.keys(createdAt).length) {
      appQuery.createdAt = createdAt
      keyQuery.createdAt = createdAt
    }
    if (result !== 'all') {
      appQuery.result = APP_RESULT_FILTER[result]
      keyQuery.statusCode = KEY_RESULT_FILTER[result]
    }
    const appAnd = []
    const keyAnd = []
    if (apiKeyId) keyAnd.push({ apiKeyId: new mongoose.Types.ObjectId(apiKeyId) })
    if (api) {
      appAnd.push(apiFilter(api, 'provider', api))
      keyAnd.push(apiFilter(api, 'source', `rtosarthi_${api}`))
    }
    if (q) {
      const vehicle = new RegExp(escapeRegex(q.replace(/[\s-]/g, '').toUpperCase()))
      const text = new RegExp(escapeRegex(q), 'i')
      const [userIds, keyIds] = await Promise.all([
        User.find({ $or: [{ name: text }, { mobile1: text }] }).distinct('_id'),
        // The key's name, or the key itself (full or part of it)
        ApiKey.find({ $or: [{ name: text }, { key: text }] }).distinct('_id')
      ])
      const keysOfUsers = userIds.length ? await ApiKey.find({ userId: { $in: userIds } }).distinct('_id') : []
      appAnd.push({ $or: [{ vehicleNumber: vehicle }, { userId: { $in: userIds } }] })
      keyAnd.push({ $or: [{ vehicleNumber: vehicle }, { apiKeyId: { $in: [...keyIds, ...keysOfUsers] } }] })
    }
    if (appAnd.length) appQuery.$and = appAnd
    if (keyAnd.length) keyQuery.$and = keyAnd

    const [appRows, keyRows] = await Promise.all([
      type === 'key' ? [] : RcSearchLog.find(appQuery).select('-response -replyBody').sort({ createdAt: -1 }).limit(limit + 1).lean(),
      type === 'app'
        ? []
        : ApiKeyCall.find(keyQuery)
          .select('apiKeyId vehicleNumber source servedBy retries mobileRetries statusCode charged message ownerName makerModel durationMs createdAt')
          .sort({ createdAt: -1 })
          .limit(limit + 1)
          .lean()
    ])

    const merged = [
      ...appRows.map((r) => ({ ...r, kind: 'app' })),
      ...keyRows.map((r) => ({ ...r, kind: 'key' }))
    ].sort((a, b) => b.createdAt - a.createdAt)
    const page = merged.slice(0, limit)

    // Names of the users, staff and API keys on this page
    const ids = (kind, field) => [...new Set(page.filter((r) => r.kind === kind && r[field]).map((r) => String(r[field])))]
    const [keys, staff] = await Promise.all([
      ApiKey.find({ _id: { $in: ids('key', 'apiKeyId') } }).select('name userId').lean(),
      Employee.find({ _id: { $in: ids('app', 'staffId') } }).select('name').lean()
    ])
    const keyById = new Map(keys.map((k) => [String(k._id), k]))
    const userIds = [...new Set([...ids('app', 'userId'), ...keys.filter((k) => k.userId).map((k) => String(k.userId))])]
    const users = await User.find({ _id: { $in: userIds } }).select('name mobile1').lean()
    const userById = new Map(users.map((u) => [String(u._id), u]))
    const staffById = new Map(staff.map((s) => [String(s._id), s]))

    const data = page.map((r) => {
      const common = {
        kind: r.kind,
        _id: r._id,
        createdAt: r.createdAt,
        vehicleNumber: r.vehicleNumber,
        servedBy: r.servedBy || [],
        charged: r.charged,
        message: r.message,
        ownerName: r.ownerName,
        makerModel: r.makerModel,
        durationMs: r.durationMs,
        retries: r.retries || 0,
        mobileRetries: r.mobileRetries || 0
      }
      if (r.kind === 'app') {
        const user = userById.get(String(r.userId))
        return {
          ...common,
          userId: r.userId,
          userName: user?.name || '(deleted user)',
          userMobile: user?.mobile1 || '',
          staffName: r.staffId ? staffById.get(String(r.staffId))?.name || 'Staff' : '',
          provider: r.provider,
          result: r.result
        }
      }
      const key = keyById.get(String(r.apiKeyId))
      const user = key?.userId ? userById.get(String(key.userId)) : null
      return {
        ...common,
        apiKeyId: r.apiKeyId,
        keyName: key?.name || '(deleted key)',
        userId: key?.userId,
        userName: user?.name || '',
        userMobile: user?.mobile1 || '',
        provider: keyProvider(r.source),
        result: keyResult(r)
      }
    })

    res.json({
      success: true,
      data,
      nextBefore: merged.length > limit && page.length ? page[page.length - 1].createdAt : null
    })
  } catch (error) {
    sendError(res, req, error)
  }
}

/**
 * GET /api/admin/searches/report?from=YYYY-MM-DD&to=YYYY-MM-DD (India dates, both included; default: the
 * last 7 days). How many RC searches each API answered, by app users and by Vehicle RC API keys, found /
 * not found / failed: in total and day by day. A search answered by two APIs (PeriOne + API 7, or API 7
 * then API 3) counts once for each. A failed search with no answering API saved counts for the source the
 * user / key was set to.
 */
exports.getReport = async (req, res) => {
  try {
    const today = istToday()
    const toDay = req.query.to || today
    const fromDay = req.query.from || addDays(toDay, -6)
    const from = istDayStart(fromDay)
    const to = istDayStart(toDay)
    if (!from || !to) return badRequest(res, 'Invalid date')
    if (from > to) return badRequest(res, 'The start date is after the end date')
    if (to - from > 366 * 86400000) return badRequest(res, 'Choose at most one year')
    const createdAt = { $gte: from, $lt: new Date(to.getTime() + 86400000) }

    const chassisKeyIds = await ApiKey.find({ product: 'chassis' }).distinct('_id')
    const day = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } }
    const apisOf = (source) => ({
      $cond: [{ $gt: [{ $size: { $ifNull: ['$servedBy', []] } }, 0] }, '$servedBy', [{ $ifNull: [source, 'unknown'] }]]
    })
    const group = [
      { $unwind: '$apis' },
      { $group: { _id: { day: '$day', api: '$apis', result: '$result' }, count: { $sum: 1 } } }
    ]
    const [appRows, keyRows] = await Promise.all([
      RcSearchLog.aggregate([
        { $match: { createdAt } },
        { $project: { day, result: 1, apis: apisOf('$provider') } },
        ...group
      ]),
      ApiKeyCall.aggregate([
        { $match: { createdAt, apiKeyId: { $nin: chassisKeyIds }, statusCode: { $in: KEY_SEARCH_CODES } } },
        {
          $project: {
            day,
            result: { $switch: { branches: [{ case: { $eq: ['$statusCode', 200] }, then: 'found' }, { case: { $eq: ['$statusCode', 404] }, then: 'not_found' }], default: 'unavailable' } },
            apis: apisOf({ $substrCP: [{ $ifNull: ['$source', ''] }, 10, 40] })
          }
        },
        ...group
      ])
    ])
    // ('rtosarthi_' is 10 characters: 'rtosarthi_api8' -> 'api8')

    const blank = () => ({ total: 0, found: 0, not_found: 0, unavailable: 0, app: 0, key: 0 })
    const totals = {}
    const days = new Map()
    for (let d = fromDay; d <= toDay; d = addDays(d, 1)) days.set(d, { date: d, total: 0, apis: {} })
    const add = (rows, kind) => {
      for (const { _id, count } of rows) {
        const api = _id.api || 'unknown'
        const dayRow = days.get(_id.day)
        if (!totals[api]) totals[api] = blank()
        const buckets = [totals[api]]
        if (dayRow) {
          if (!dayRow.apis[api]) dayRow.apis[api] = blank()
          buckets.push(dayRow.apis[api])
          dayRow.total += count
        }
        for (const bucket of buckets) {
          bucket.total += count
          bucket[_id.result] += count
          bucket[kind] += count
        }
      }
    }
    add(appRows, 'app')
    add(keyRows, 'key')

    res.json({
      success: true,
      data: {
        from: fromDay,
        to: toDay,
        today,
        totals,
        // Newest day first
        days: [...days.values()].reverse()
      }
    })
  } catch (error) {
    sendError(res, req, error)
  }
}

// GET /api/admin/searches/:kind/:id - one search: the vehicle details (`response`) and the exact JSON
// body the user / API key caller was sent (`replyBody`, with its HTTP `statusCode`; null for searches
// logged before it was saved)
exports.getSearch = async (req, res) => {
  try {
    const { kind, id } = req.params
    if (!['app', 'key'].includes(kind) || !mongoose.isValidObjectId(id)) return badRequest(res, 'Invalid search')
    const Model = kind === 'app' ? RcSearchLog : ApiKeyCall
    const row = await Model.findById(id).select('response replyBody statusCode').lean()
    if (!row) return res.status(404).json({ success: false, message: 'Search not found' })
    res.json({
      success: true,
      data: { response: row.response || null, replyBody: row.replyBody || null, statusCode: row.statusCode || null }
    })
  } catch (error) {
    sendError(res, req, error)
  }
}

/**
 * GET /api/admin/searches/api8-stats?from=YYYY-MM-DD&to=YYYY-MM-DD&api=api8|api1 (India dates, default the last 7 days)
 * `api`: 'api8' (Surepass, the default) or 'api1' (IDSPay RC to Mobile, retried the same way).
 * API 8 (Surepass) with and without our retries on HTTP 500 / 502 / 503. `first` is what the first call alone
 * gave: what a search got before retries were added (one call). `final` is what users get now.
 * `hits` is every call made to Surepass. Success = Surepass answered (found or a plain not found).
 */
exports.getApi8Stats = async (req, res) => {
  try {
    const today = istToday()
    const toDay = req.query.to || today
    const fromDay = req.query.from || addDays(toDay, -6)
    const from = istDayStart(fromDay)
    const to = istDayStart(toDay)
    if (!from || !to) return badRequest(res, 'Invalid date')
    if (from > to) return badRequest(res, 'The start date is after the end date')
    if (to - from > 366 * 86400000) return badRequest(res, 'Choose at most one year')
    const api = req.query.api === 'api1' ? 'api1' : 'api8'
    const match = {
      createdAt: { $gte: from, $lt: new Date(to.getTime() + 86400000) },
      // API 8 rows saved before the `api` field was added have none
      api: api === 'api1' ? 'api1' : { $ne: 'api1' }
    }

    const is = (field, value) => ({ $cond: [{ $eq: [field, value] }, 1, 0] })
    const counts = {
      lookups: { $sum: 1 },
      hits: { $sum: '$attempts' },
      retries: { $sum: '$retries' },
      retried: { $sum: { $cond: [{ $gt: ['$retries', 0] }, 1, 0] } },
      firstFound: { $sum: is('$firstOutcome', 'found') },
      firstNotFound: { $sum: is('$firstOutcome', 'not_found') },
      firstFailed: { $sum: is('$firstOutcome', 'failed') },
      found: { $sum: is('$outcome', 'found') },
      notFound: { $sum: is('$outcome', 'not_found') },
      failed: { $sum: is('$outcome', 'failed') },
      durationMs: { $sum: { $ifNull: ['$durationMs', 0] } },
      retriedDurationMs: { $sum: { $cond: [{ $gt: ['$retries', 0] }, { $ifNull: ['$durationMs', 0] }, 0] } }
    }
    const day = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } }

    const [totals, days, byRetries, statuses] = await Promise.all([
      Api8Lookup.aggregate([{ $match: match }, { $group: { _id: null, ...counts } }]),
      Api8Lookup.aggregate([{ $match: match }, { $group: { _id: day, ...counts } }, { $sort: { _id: -1 } }]),
      Api8Lookup.aggregate([
        { $match: match },
        { $group: { _id: '$retries', lookups: { $sum: 1 }, failed: { $sum: is('$outcome', 'failed') } } },
        { $sort: { _id: 1 } }
      ]),
      Api8Lookup.aggregate([
        { $match: match },
        { $unwind: '$statuses' },
        { $group: { _id: '$statuses', calls: { $sum: 1 } } },
        { $sort: { calls: -1 } }
      ])
    ])
    const clean = ({ _id, ...rest }) => rest
    res.json({
      success: true,
      data: {
        api,
        from: fromDay,
        to: toDay,
        totals: totals[0] ? clean(totals[0]) : null,
        days: days.map((d) => ({ day: d._id, ...clean(d) })),
        byRetries: byRetries.map((r) => ({ retries: r._id, lookups: r.lookups, failed: r.failed })),
        statuses: statuses.map((s) => ({ status: s._id, calls: s.calls }))
      }
    })
  } catch (error) {
    sendError(res, req, error)
  }
}
