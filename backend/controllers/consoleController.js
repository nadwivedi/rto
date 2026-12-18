const mongoose = require('mongoose')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const ConsoleUser = require('../models/ConsoleUser')
const ConsoleTransaction = require('../models/ConsoleTransaction')
const ApiKey = require('../models/ApiKey')
const ApiKeyCall = require('../models/ApiKeyCall')
const { chassisNeedsEngine } = require('../utils/vehicleInfoProvider')

// The API console (apiconsole.rtosarthi.com): developers sign up, test on the sandbox, see their keys,
// every call with its transaction id / charge / response, and the balance the admin added.

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-this-in-production'
// Free sandbox calls every new account starts with
const SIGNUP_SANDBOX_CREDITS = Number(process.env.CONSOLE_SIGNUP_SANDBOX_CREDITS) || 50
const COOKIE = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
  maxAge: 30 * 24 * 60 * 60 * 1000
}
const PRODUCTS = {
  rc: { name: 'Vehicle RC', path: '/api/v1/vehicle-info' },
  chassis: { name: 'Chassis to Vehicle', path: '/api/v1/chassis-to-vehicle' }
}

const fail = (res, status, message) => res.status(status).json({ success: false, message })
const money = (n) => Math.round((Number(n) || 0) * 100) / 100
const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

// Wrong passwords: 10 tries per email + IP every 15 minutes
const attempts = new Map()
const tooManyTries = (key) => {
  const now = Date.now()
  const row = attempts.get(key)
  if (!row || now - row.at > 15 * 60 * 1000) return false
  return row.count >= 10
}
const noteFailure = (key) => {
  const now = Date.now()
  const row = attempts.get(key)
  attempts.set(key, !row || now - row.at > 15 * 60 * 1000 ? { at: now, count: 1 } : { at: row.at, count: row.count + 1 })
  if (attempts.size > 5000) attempts.clear()
}

const login = (res, user) => {
  const token = jwt.sign({ id: user._id, email: user.email, type: 'console' }, JWT_SECRET, { expiresIn: '30d' })
  res.cookie('consoleToken', token, COOKIE)
}

// What the console shows of the user (never the password)
const publicUser = (u) => ({
  _id: u._id,
  name: u.name,
  email: u.email,
  mobile: u.mobile,
  company: u.company || '',
  website: u.website || '',
  balance: money(u.balance),
  sandboxCredits: u.sandboxCredits || 0,
  rates: { rc: money(u.rates?.rc), chassis: money(u.rates?.chassis) },
  createdAt: u.createdAt
})

const publicKey = (k) => {
  const product = k.product === 'chassis' ? 'chassis' : 'rc'
  return {
    _id: k._id,
    name: k.name,
    key: k.key,
    product,
    productName: PRODUCTS[product].name,
    path: PRODUCTS[product].path,
    sandbox: Boolean(k.sandbox),
    active: k.active !== false,
    // Only live chassis keys on PeriOne need the engine number
    needsEngine: product === 'chassis' && !k.sandbox && chassisNeedsEngine(k.chassisProvider),
    createdAt: k.createdAt,
    lastUsedAt: k.lastUsedAt
  }
}

// The two sandbox keys (Vehicle RC, Chassis) every console user has
const ensureSandboxKeys = async (user) => {
  const have = await ApiKey.find({ consoleUserId: user._id, sandbox: true }).select('product').lean()
  for (const product of ['rc', 'chassis']) {
    if (have.some((k) => (k.product || 'rc') === product)) continue
    await ApiKey.create({
      name: `${user.company || user.name} · Sandbox ${PRODUCTS[product].name}`,
      key: `rts_test_${ApiKey.generateKey().slice(4, 44)}`,
      product,
      sandbox: true,
      consoleUserId: user._id,
      contactMobile: user.mobile,
      contactEmail: user.email
    })
  }
}

const readText = (v, max = 120) => String(v ?? '').trim().slice(0, max)

// POST /api/console/auth/signup { name, email, mobile, company, website, password }
exports.signup = async (req, res) => {
  try {
    const name = readText(req.body?.name)
    const email = readText(req.body?.email, 200).toLowerCase()
    let mobile = String(req.body?.mobile || '').replace(/\D/g, '')
    if (mobile.length === 12 && mobile.startsWith('91')) mobile = mobile.slice(2)
    const password = String(req.body?.password || '')
    if (!name) return fail(res, 400, 'Please enter your name')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, 'Please enter a valid email address')
    if (!/^[6-9]\d{9}$/.test(mobile)) return fail(res, 400, 'Please enter a valid 10-digit mobile number')
    if (password.length < 8) return fail(res, 400, 'Password must be at least 8 characters')
    if (await ConsoleUser.exists({ email })) return fail(res, 409, 'An account with this email already exists. Please log in.')

    const user = await ConsoleUser.create({
      name,
      email,
      mobile,
      company: readText(req.body?.company) || undefined,
      website: readText(req.body?.website, 200) || undefined,
      passwordHash: await bcrypt.hash(password, 10),
      sandboxCredits: SIGNUP_SANDBOX_CREDITS,
      lastLoginAt: new Date()
    })
    if (SIGNUP_SANDBOX_CREDITS > 0) {
      await ConsoleTransaction.create({
        consoleUserId: user._id,
        transactionId: `SBX${Date.now()}${String(user._id).slice(-4).toUpperCase()}`,
        kind: 'sandbox',
        amount: SIGNUP_SANDBOX_CREDITS,
        after: SIGNUP_SANDBOX_CREDITS,
        note: 'Welcome sandbox credits'
      }).catch((err) => console.error('Console signup credit entry failed:', err.message))
    }
    await ensureSandboxKeys(user)
    login(res, user)
    res.status(201).json({ success: true, data: publicUser(user.toObject()) })
  } catch (error) {
    if (error.code === 11000) return fail(res, 409, 'An account with this email already exists. Please log in.')
    console.error('Console signup failed:', error.message)
    fail(res, 500, 'Sign up failed. Please try again.')
  }
}

// POST /api/console/auth/login { email, password }
exports.login = async (req, res) => {
  try {
    const email = readText(req.body?.email, 200).toLowerCase()
    const password = String(req.body?.password || '')
    const tryKey = `${email}|${req.ip}`
    if (tooManyTries(tryKey)) return fail(res, 429, 'Too many wrong tries. Please wait 15 minutes.')
    const user = email ? await ConsoleUser.findOne({ email }).select('+passwordHash') : null
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      noteFailure(tryKey)
      return fail(res, 401, 'Wrong email or password')
    }
    if (user.status !== 'active') return fail(res, 403, 'Your account is blocked. Please contact RTO Sarthi.')
    attempts.delete(tryKey)
    await ConsoleUser.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } })
    await ensureSandboxKeys(user)
    login(res, user)
    res.json({ success: true, data: publicUser(user.toObject()) })
  } catch (error) {
    console.error('Console login failed:', error.message)
    fail(res, 500, 'Login failed. Please try again.')
  }
}

// POST /api/console/auth/logout
exports.logout = (req, res) => {
  res.clearCookie('consoleToken', { ...COOKIE, maxAge: undefined })
  res.json({ success: true })
}

// POST /api/console/password { current, password }
exports.changePassword = async (req, res) => {
  try {
    const password = String(req.body?.password || '')
    if (password.length < 8) return fail(res, 400, 'New password must be at least 8 characters')
    const user = await ConsoleUser.findById(req.consoleUser._id).select('+passwordHash')
    if (!(await bcrypt.compare(String(req.body?.current || ''), user.passwordHash))) return fail(res, 400, 'Current password is wrong')
    user.passwordHash = await bcrypt.hash(password, 10)
    await user.save()
    res.json({ success: true, message: 'Password changed' })
  } catch (error) {
    console.error('Console password change failed:', error.message)
    fail(res, 500, 'Failed to change the password')
  }
}

// GET /api/console/me - the account, its keys and call totals
exports.me = async (req, res) => {
  try {
    const user = req.consoleUser
    const today = todayIST()
    const [keys, totals] = await Promise.all([
      ApiKey.find({ consoleUserId: user._id }).sort({ sandbox: 1, product: -1, createdAt: 1 }).lean(),
      ApiKeyCall.aggregate([
        { $match: { consoleUserId: user._id } },
        {
          $group: {
            _id: null,
            liveCalls: { $sum: { $cond: ['$sandbox', 0, 1] } },
            sandboxCalls: { $sum: { $cond: ['$sandbox', 1, 0] } },
            spent: { $sum: { $cond: ['$sandbox', 0, { $ifNull: ['$charge', 0] }] } },
            liveToday: { $sum: { $cond: [{ $and: [{ $not: ['$sandbox'] }, { $eq: ['$date', today] }] }, 1, 0] } },
            spentToday: { $sum: { $cond: [{ $and: [{ $not: ['$sandbox'] }, { $eq: ['$date', today] }] }, { $ifNull: ['$charge', 0] }, 0] } }
          }
        }
      ])
    ])
    const t = totals[0] || {}
    res.json({
      success: true,
      data: {
        user: publicUser(user),
        keys: keys.map(publicKey),
        stats: {
          liveCalls: t.liveCalls || 0,
          sandboxCalls: t.sandboxCalls || 0,
          spent: money(t.spent),
          liveToday: t.liveToday || 0,
          spentToday: money(t.spentToday)
        }
      }
    })
  } catch (error) {
    console.error('Console me failed:', error.message)
    fail(res, 500, 'Failed to load your account')
  }
}

// GET /api/console/calls?page=&mode=live|sandbox&q= - the user's calls, newest first (without the replies)
exports.calls = async (req, res) => {
  try {
    const limit = 25
    const page = Math.max(1, parseInt(req.query.page, 10) || 1)
    const query = { consoleUserId: req.consoleUser._id }
    if (req.query.mode === 'live') query.sandbox = { $ne: true }
    if (req.query.mode === 'sandbox') query.sandbox = true
    const q = String(req.query.q || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 40)
    if (q) query.$or = [{ transactionId: q }, { vehicleNumber: new RegExp(q) }, { chassisNumber: new RegExp(q) }]
    const [total, rows] = await Promise.all([
      ApiKeyCall.countDocuments(query),
      ApiKeyCall.find(query)
        .select('transactionId apiKeyId vehicleNumber chassisNumber engineNumber success statusCode message charge balanceAfter sandbox durationMs ip createdAt')
        .populate('apiKeyId', 'product name')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
    ])
    res.json({
      success: true,
      data: rows.map(({ apiKeyId, ...r }) => ({ ...r, product: apiKeyId?.product === 'chassis' ? 'chassis' : 'rc', charge: money(r.charge) })),
      pagination: { currentPage: page, totalPages: Math.ceil(total / limit) || 1, totalRecords: total }
    })
  } catch (error) {
    console.error('Console calls failed:', error.message)
    fail(res, 500, 'Failed to load your API calls')
  }
}

// GET /api/console/calls/:id - one call with the exact reply that was sent
exports.call = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return fail(res, 400, 'Invalid call')
    const row = await ApiKeyCall.findOne({ _id: req.params.id, consoleUserId: req.consoleUser._id })
      .select('-response -userAgent -providerUsed -providerRemaining -servedBy -retries -callLimit -remaining')
      .populate('apiKeyId', 'product')
      .lean()
    if (!row) return fail(res, 404, 'Call not found')
    const { apiKeyId, ...rest } = row
    res.json({ success: true, data: { ...rest, product: apiKeyId?.product === 'chassis' ? 'chassis' : 'rc', charge: money(rest.charge) } })
  } catch (error) {
    console.error('Console call failed:', error.message)
    fail(res, 500, 'Failed to load the call')
  }
}

// GET /api/console/transactions - balance and sandbox credits added by RTO Sarthi, newest first
exports.transactions = async (req, res) => {
  try {
    const rows = await ConsoleTransaction.find({ consoleUserId: req.consoleUser._id }).select('-adminEmail').sort({ createdAt: -1 }).limit(200).lean()
    res.json({ success: true, data: rows })
  } catch (error) {
    console.error('Console transactions failed:', error.message)
    fail(res, 500, 'Failed to load your transactions')
  }
}

exports.ensureSandboxKeys = ensureSandboxKeys
exports.publicKey = publicKey
exports.publicUser = publicUser
exports.PRODUCTS = PRODUCTS
