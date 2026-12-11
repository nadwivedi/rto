const mongoose = require('mongoose')
const ConsoleUser = require('../models/ConsoleUser')
const ConsoleTransaction = require('../models/ConsoleTransaction')
const ApiKey = require('../models/ApiKey')
const ApiKeyCall = require('../models/ApiKeyCall')
const { recordActivity } = require('../utils/activityLog')
const { newTransactionId } = require('../utils/transactionId')
const { KEY_PROVIDERS, DEFAULT_PROVIDER, CHASSIS_PROVIDERS } = require('../utils/vehicleInfoProvider')
const { ensureSandboxKeys, PRODUCTS } = require('./consoleController')

// Admin side of the API console: the users who signed up, their balance (₹), sandbox credits, rates
// per API, and their live API keys.

const fail = (res, status, message) => res.status(status).json({ success: false, message })
const money = (n) => Math.round((Number(n) || 0) * 100) / 100
const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

const statsByUser = async (match = {}) => {
  const today = todayIST()
  const rows = await ApiKeyCall.aggregate([
    { $match: { consoleUserId: { $exists: true, $ne: null }, ...match } },
    {
      $group: {
        _id: '$consoleUserId',
        liveCalls: { $sum: { $cond: ['$sandbox', 0, 1] } },
        sandboxCalls: { $sum: { $cond: ['$sandbox', 1, 0] } },
        spent: { $sum: { $cond: ['$sandbox', 0, { $ifNull: ['$charge', 0] }] } },
        liveToday: { $sum: { $cond: [{ $and: [{ $not: ['$sandbox'] }, { $eq: ['$date', today] }] }, 1, 0] } },
        lastCallAt: { $max: '$createdAt' }
      }
    }
  ])
  return new Map(rows.map((r) => [String(r._id), { ...r, spent: money(r.spent) }]))
}

const findUser = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    fail(res, 400, 'Invalid console user')
    return null
  }
  const user = await ConsoleUser.findById(req.params.id)
  if (!user) fail(res, 404, 'Console user not found')
  return user
}

// GET /api/admin/console-users
exports.list = async (req, res) => {
  try {
    const [users, stats, keys] = await Promise.all([
      ConsoleUser.find({}).sort({ createdAt: -1 }).lean(),
      statsByUser(),
      ApiKey.aggregate([
        { $match: { consoleUserId: { $exists: true }, sandbox: { $ne: true } } },
        { $group: { _id: '$consoleUserId', live: { $push: { product: '$product', active: '$active' } } } }
      ])
    ])
    const keysByUser = new Map(keys.map((k) => [String(k._id), k.live]))
    const data = users.map((u) => ({
      ...u,
      balance: money(u.balance),
      liveKeys: (keysByUser.get(String(u._id)) || []).map((k) => ({ product: k.product || 'rc', active: k.active !== false })),
      stats: stats.get(String(u._id)) || { liveCalls: 0, sandboxCalls: 0, spent: 0, liveToday: 0 }
    }))
    const totals = data.reduce(
      (t, u) => ({ users: t.users + 1, balance: money(t.balance + u.balance), spent: money(t.spent + u.stats.spent), liveToday: t.liveToday + u.stats.liveToday }),
      { users: 0, balance: 0, spent: 0, liveToday: 0 }
    )
    res.json({ success: true, data, totals })
  } catch (error) {
    console.error('Admin console users failed:', error.message)
    fail(res, 500, 'Failed to load console users')
  }
}

// GET /api/admin/console-users/:id - the user, all their keys, balance entries and latest calls
exports.getOne = async (req, res) => {
  try {
    const user = await findUser(req, res)
    if (!user) return
    const [keys, transactions, calls, stats] = await Promise.all([
      ApiKey.find({ consoleUserId: user._id }).sort({ sandbox: 1, createdAt: 1 }).lean(),
      ConsoleTransaction.find({ consoleUserId: user._id }).sort({ createdAt: -1 }).limit(200).lean(),
      ApiKeyCall.find({ consoleUserId: user._id })
        .select('transactionId apiKeyId vehicleNumber chassisNumber success statusCode message charge balanceAfter sandbox source createdAt')
        .populate('apiKeyId', 'product')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
      statsByUser({ consoleUserId: user._id })
    ])
    res.json({
      success: true,
      data: {
        user: { ...user.toObject(), balance: money(user.balance) },
        keys,
        transactions,
        calls: calls.map(({ apiKeyId, ...c }) => ({ ...c, apiKeyId: apiKeyId?._id, product: apiKeyId?.product === 'chassis' ? 'chassis' : 'rc' })),
        stats: stats.get(String(user._id)) || { liveCalls: 0, sandboxCalls: 0, spent: 0, liveToday: 0 }
      }
    })
  } catch (error) {
    console.error('Admin console user failed:', error.message)
    fail(res, 500, 'Failed to load the console user')
  }
}

// PATCH /api/admin/console-users/:id { status, rates: { rc, chassis }, note, name, company, mobile }
exports.update = async (req, res) => {
  try {
    const user = await findUser(req, res)
    if (!user) return
    const b = req.body || {}
    const changes = []
    if (b.status !== undefined) {
      if (!['active', 'blocked'].includes(b.status)) return fail(res, 400, 'Status must be active or blocked')
      if (user.status !== b.status) changes.push({ field: 'Status', from: user.status, to: b.status })
      user.status = b.status
    }
    if (b.rates && typeof b.rates === 'object') {
      for (const product of ['rc', 'chassis']) {
        if (b.rates[product] === undefined) continue
        const rate = Number(b.rates[product])
        if (!Number.isFinite(rate) || rate < 0 || rate > 100000) return fail(res, 400, `Please enter a valid ${PRODUCTS[product].name} rate`)
        const value = money(rate)
        if (money(user.rates?.[product]) !== value) changes.push({ field: `${PRODUCTS[product].name} rate`, from: `₹${money(user.rates?.[product])}`, to: `₹${value}` })
        user.set(`rates.${product}`, value)
      }
    }
    for (const field of ['name', 'company', 'note']) {
      if (b[field] === undefined) continue
      const value = String(b[field]).trim()
      if (field === 'name' && !value) return fail(res, 400, 'Name cannot be empty')
      user[field] = value || undefined
    }
    if (b.mobile !== undefined) {
      const mobile = String(b.mobile).replace(/\D/g, '')
      if (!/^[6-9]\d{9}$/.test(mobile)) return fail(res, 400, 'Please enter a valid 10-digit mobile number')
      user.mobile = mobile
    }
    await user.save()
    recordActivity(req, {
      action: 'update',
      entity: 'console_user',
      entityId: user._id,
      entityName: user.email,
      summary: `Updated API console user ${user.email}`,
      changes
    })
    res.json({ success: true, message: 'Saved', data: user })
  } catch (error) {
    console.error('Admin console user update failed:', error.message)
    fail(res, 500, 'Failed to save')
  }
}

// POST /api/admin/console-users/:id/balance { amount, note } - add (+) or take back (-) ₹
// POST /api/admin/console-users/:id/sandbox { credits, note } - add (+) or remove (-) sandbox credits
const adjust = (kind) => async (req, res) => {
  try {
    const user = await findUser(req, res)
    if (!user) return
    const raw = Number(kind === 'balance' ? req.body?.amount : req.body?.credits)
    const amount = kind === 'balance' ? money(raw) : Math.trunc(raw)
    if (!Number.isFinite(raw) || !amount) return fail(res, 400, kind === 'balance' ? 'Please enter the amount (₹)' : 'Please enter the number of sandbox credits')
    if (Math.abs(amount) > 10000000) return fail(res, 400, 'That amount is too large')
    const field = kind === 'balance' ? 'balance' : 'sandboxCredits'
    // Never below zero
    const updated = await ConsoleUser.findOneAndUpdate(
      { _id: user._id, ...(amount < 0 ? { [field]: { $gte: -amount } } : {}) },
      { $inc: { [field]: amount } },
      { new: true }
    ).lean()
    if (!updated) return fail(res, 400, kind === 'balance' ? `Balance is only ₹${money(user.balance)}: can not take back more than that` : `Only ${user.sandboxCredits} sandbox credits left`)
    const after = kind === 'balance' ? money(updated.balance) : updated.sandboxCredits
    const entry = await ConsoleTransaction.create({
      consoleUserId: user._id,
      transactionId: newTransactionId(kind === 'balance' ? 'TOP' : 'SBX'),
      kind,
      amount,
      after,
      note: String(req.body?.note || '').trim().slice(0, 300) || undefined,
      adminEmail: req.admin?.email
    })
    recordActivity(req, {
      action: 'update',
      entity: 'console_user',
      entityId: user._id,
      entityName: user.email,
      summary: kind === 'balance'
        ? `${amount > 0 ? 'Added' : 'Took back'} ₹${Math.abs(amount)} ${amount > 0 ? 'to' : 'from'} API console user ${user.email} (balance ₹${after})`
        : `${amount > 0 ? 'Added' : 'Removed'} ${Math.abs(amount)} sandbox credits ${amount > 0 ? 'to' : 'from'} API console user ${user.email} (now ${after})`
    })
    res.json({ success: true, message: kind === 'balance' ? `Balance is now ₹${after}` : `Sandbox credits are now ${after}`, data: entry })
  } catch (error) {
    console.error('Admin console adjust failed:', error.message)
    fail(res, 500, 'Failed to save')
  }
}
exports.addBalance = adjust('balance')
exports.addSandbox = adjust('sandbox')

// POST /api/admin/console-users/:id/keys { product, provider, chassisProvider } - give a live API key.
// Its data source can be changed later on the Vehicle API Keys page.
exports.createKey = async (req, res) => {
  try {
    const user = await findUser(req, res)
    if (!user) return
    const product = req.body?.product === 'chassis' ? 'chassis' : 'rc'
    const provider = req.body?.provider
    const chassisProvider = req.body?.chassisProvider
    if (provider && !KEY_PROVIDERS[provider]) return fail(res, 400, 'Please choose one of the vehicle info APIs')
    if (chassisProvider && !CHASSIS_PROVIDERS[chassisProvider]) return fail(res, 400, 'Please choose one of the Chassis to RC APIs')
    if (await ApiKey.exists({ consoleUserId: user._id, sandbox: { $ne: true }, product })) {
      return fail(res, 409, `${user.email} already has a live ${PRODUCTS[product].name} key`)
    }
    const apiKey = await ApiKey.create({
      name: `${user.company || user.name} · Console ${PRODUCTS[product].name}`,
      key: ApiKey.generateKey(),
      product,
      consoleUserId: user._id,
      provider: product === 'rc' ? provider || DEFAULT_PROVIDER : DEFAULT_PROVIDER,
      chassisProvider: product === 'chassis' ? chassisProvider || 'api1' : undefined,
      contactMobile: user.mobile,
      contactEmail: user.email,
      website: user.website || undefined,
      note: 'API console key: paid from the console balance'
    })
    await ensureSandboxKeys(user)
    recordActivity(req, {
      action: 'create',
      entity: 'api_key',
      entityId: apiKey._id,
      entityName: apiKey.name,
      summary: `Gave API console user ${user.email} a live ${PRODUCTS[product].name} key`
    })
    res.status(201).json({ success: true, message: `Live ${PRODUCTS[product].name} key created`, data: apiKey })
  } catch (error) {
    console.error('Admin console key failed:', error.message)
    fail(res, 500, 'Failed to create the key')
  }
}

// PATCH /api/admin/console-users/:id/keys/:keyId { active } - switch a console key on / off
exports.setKeyActive = async (req, res) => {
  try {
    const user = await findUser(req, res)
    if (!user) return
    if (!mongoose.isValidObjectId(req.params.keyId)) return fail(res, 400, 'Invalid key')
    const apiKey = await ApiKey.findOneAndUpdate({ _id: req.params.keyId, consoleUserId: user._id }, { $set: { active: req.body?.active === true } }, { new: true })
    if (!apiKey) return fail(res, 404, 'Key not found')
    recordActivity(req, {
      action: 'update',
      entity: 'api_key',
      entityId: apiKey._id,
      entityName: apiKey.name,
      summary: `${apiKey.active ? 'Switched on' : 'Switched off'} API console key "${apiKey.name}"`
    })
    res.json({ success: true, data: apiKey })
  } catch (error) {
    console.error('Admin console key switch failed:', error.message)
    fail(res, 500, 'Failed to save')
  }
}
