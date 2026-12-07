const mongoose = require('mongoose')
const ActivityLog = require('../models/ActivityLog')
const User = require('../models/User')
const ApiKey = require('../models/ApiKey')
const ApiKeySale = require('../models/ApiKeySale')
const ApiCreditTransaction = require('../models/ApiCreditTransaction')
const FitnessWork = require('../models/FitnessWork')
const { logError } = require('../utils/errorLogger')

const MAX_ITEMS = 2000

// 'YYYY-MM-DD' in India time -> Date
const istDate = (iso, endOfDay) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return null
  const date = new Date(`${iso}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}+05:30`)
  return Number.isNaN(date.getTime()) ? null : date
}

// GET /api/admin/audit/activity?from=YYYY-MM-DD&to=YYYY-MM-DD
exports.getActivity = async (req, res) => {
  try {
    const from = istDate(req.query.from, false)
    const to = istDate(req.query.to, true)
    if (!from || !to || from > to) {
      return res.status(400).json({ success: false, message: 'Please choose a valid date range' })
    }

    const match = { createdAt: { $gte: from, $lte: to } }

    const [items, byAction, total] = await Promise.all([
      ActivityLog.find(match).sort({ createdAt: -1 }).limit(MAX_ITEMS).lean(),
      ActivityLog.aggregate([{ $match: match }, { $group: { _id: '$action', count: { $sum: 1 } } }]),
      ActivityLog.countDocuments(match)
    ])

    const totals = { total }
    for (const row of byAction) totals[row._id] = row.count

    res.json({
      success: true,
      data: {
        items,
        totals,
        truncated: total > items.length
      }
    })
  } catch (error) {
    logError(error, req)
    res.status(500).json({ success: false, message: 'Failed to load activity' })
  }
}

// GET /api/admin/audit/users - every user (name, mobile, when created), newest first, for the user picker
exports.listUsers = async (req, res) => {
  try {
    const users = await User.find().select('name mobile1 createdAt isActive').sort({ createdAt: -1 }).lean()
    res.json({ success: true, data: users })
  } catch (error) {
    logError(error, req)
    res.status(500).json({ success: false, message: 'Failed to load users' })
  }
}

const PRODUCT_LABEL = { rc: 'RC details', hsrp: 'HSRP', chassis: 'Chassis to RC' }
const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`
// A sale saved before paidAmount existed counts as fully paid
const paidOf = (row) => (row.paidAmount === undefined || row.paidAmount === null ? row.amount : row.paidAmount)

// What a log row is, for the user-wise list: something the user bought, or a create / edit / delete ...
const categoryOf = (item) => {
  if (item.action === 'create' && item.entity === 'api_credit') return 'purchase'
  if (item.action === 'create' && item.entity === 'api_key' && /^Sold /.test(item.summary || '')) return 'purchase'
  if (item.action === 'update' && /^(Payment on sale|Edited sale)/.test(item.summary || '')) return 'payment'
  return { create: 'created', update: 'edited', delete: 'deleted', activate: 'status', deactivate: 'status', access: 'access' }[item.action] || 'other'
}

/**
 * GET /api/admin/audit/users/:id - everything about one user, newest first: the admin panel's log rows for
 * them (account created / edited / activated, API sales and rate changes, API keys, fitness work, opened as
 * the user), plus their sales, API keys and account from the records themselves, so things done before the
 * activity log existed show too (marked `fromRecord`). Also what they bought in total.
 */
exports.getUserActivity = async (req, res) => {
  try {
    const { id } = req.params
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ success: false, message: 'Invalid user' })
    const user = await User.findById(id)
      .select('name mobile1 email isActive createdAt updatedAt lastLogin lastActivity planType subscriptionExpiresAt lifetimeFee yearlyPrice monthlyPrice paidAmount rcSearchLimit rcSearchCount hsrpSearchLimit hsrpSearchCount chassisSearchLimit chassisSearchCount rcProvider')
      .lean()

    const [credits, keys, works] = await Promise.all([
      ApiCreditTransaction.find({ userId: id, type: { $in: ['sale', 'adjustment'] } }).sort({ date: -1 }).lean(),
      ApiKey.find({ userId: id }).select('name product createdAt').lean(),
      FitnessWork.find({ userId: id }).select('_id').lean()
    ])
    const keySales = keys.length ? await ApiKeySale.find({ apiKeyId: { $in: keys.map((k) => k._id) } }).sort({ date: -1 }).lean() : []
    const ids = (rows) => rows.map((r) => String(r._id))

    // Log rows tagged with the user, plus older rows found through the records they are about
    const logs = await ActivityLog.find({
      $or: [
        { userId: id },
        { entity: 'user', entityId: id },
        { entity: 'api_credit', entityId: { $in: ids(credits) } },
        { entity: 'api_key', entityId: { $in: [...ids(keys), ...ids(keySales)] } },
        { entity: 'fitness_work', entityId: { $in: ids(works) } }
      ]
    }).sort({ createdAt: -1 }).limit(2000).lean()

    if (!user && !logs.length) return res.status(404).json({ success: false, message: 'User not found' })

    const items = logs.map((item) => ({ ...item, category: categoryOf(item) }))
    // A record with a "created" log row is already in the list
    const logged = new Set(logs.filter((l) => l.action === 'create').map((l) => String(l.entityId)))
    const fromRecord = (row) => ({ ...row, fromRecord: true })
    if (user && !logged.has(id)) {
      items.push(fromRecord({ _id: `user-${id}`, action: 'create', category: 'created', entity: 'user', summary: `Account created: ${user.name} (${user.mobile1})`, createdAt: user.createdAt }))
    }
    for (const c of credits) {
      if (logged.has(String(c._id))) continue
      const label = PRODUCT_LABEL[c.product] || PRODUCT_LABEL.rc
      items.push(fromRecord({
        _id: `credit-${c._id}`,
        action: 'create',
        category: c.type === 'sale' ? 'purchase' : 'edited',
        entity: 'api_credit',
        summary: c.type === 'sale'
          ? `Bought ${c.quantity} ${label} API calls @ ₹${c.rate} (${money(c.amount)}, paid ${money(paidOf(c))})`
          : `${label} rate adjustment: ${c.callsBefore ?? '-'} calls @ ₹${c.oldRate ?? '-'} -> ${c.quantity} @ ₹${c.rate}`,
        createdAt: c.date || c.createdAt
      }))
    }
    const keyName = new Map(keys.map((k) => [String(k._id), k.name]))
    for (const k of keys) {
      if (logged.has(String(k._id))) continue
      items.push(fromRecord({ _id: `key-${k._id}`, action: 'create', category: 'created', entity: 'api_key', summary: `API key "${k.name}" created`, createdAt: k.createdAt }))
    }
    for (const s of keySales) {
      if (logged.has(String(s._id))) continue
      items.push(fromRecord({
        _id: `keysale-${s._id}`,
        action: 'create',
        category: 'purchase',
        entity: 'api_key',
        summary: `Bought ${s.quantity} API calls on key "${keyName.get(String(s.apiKeyId)) || '-'}" @ ₹${s.rate} (${money(s.amount)}, paid ${money(paidOf(s))})`,
        createdAt: s.date || s.createdAt
      }))
    }
    items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))

    // What the user bought, by product
    const bought = {}
    const add = (product, row) => {
      const b = bought[product] || (bought[product] = { label: product === 'key' ? 'API key calls' : `${PRODUCT_LABEL[product] || PRODUCT_LABEL.rc} API calls`, sales: 0, calls: 0, amount: 0, paid: 0 })
      b.sales += 1
      b.calls += row.quantity
      b.amount += row.amount
      b.paid += paidOf(row)
    }
    for (const c of credits) if (c.type === 'sale') add(c.product || 'rc', c)
    for (const s of keySales) add('key', s)

    const counts = {}
    for (const item of items) counts[item.category] = (counts[item.category] || 0) + 1

    res.json({
      success: true,
      data: {
        // null when the user was deleted (their log rows are still shown)
        user,
        deletedName: user ? null : logs.find((l) => l.entityName)?.entityName || null,
        apiKeys: keys.map((k) => ({ _id: k._id, name: k.name, product: k.product, createdAt: k.createdAt })),
        bought: Object.values(bought),
        counts,
        items,
        truncated: logs.length >= 2000
      }
    })
  } catch (error) {
    logError(error, req)
    res.status(500).json({ success: false, message: 'Failed to load the user activity' })
  }
}
