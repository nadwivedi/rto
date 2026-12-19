const ApiKey = require('../models/ApiKey')
const ApiKeyCall = require('../models/ApiKeyCall')
const ConsoleUser = require('../models/ConsoleUser')
const { newTransactionId } = require('../utils/transactionId')
const { SANDBOX_NOT_FOUND, sandboxVehicle, sandboxChassis } = require('../utils/sandboxData')
const {
  fetchVehicleInfo,
  fetchChassisInfo,
  cleanVehicleNumber,
  cleanChassisNumber,
  cleanEngineNumber,
  chassisNeedsEngine,
  chassisProvider,
  PROVIDERS,
  DEFAULT_PROVIDER
} = require('../utils/vehicleInfoProvider')
const { isValidVehicleNumber, INVALID_VEHICLE_MESSAGE } = require('../utils/vehicleNumber')

const todayIST = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

const usageOf = (apiKey) => ({
  limit: apiKey.callLimit || 0,
  used: apiKey.callCount || 0,
  remaining: Math.max(0, (apiKey.callLimit || 0) - (apiKey.callCount || 0))
})

// What each kind of key opens, so a key used on the other endpoint is told where to go
const ENDPOINTS = {
  rc: { path: '/api/v1/vehicle-info', name: 'Vehicle RC' },
  chassis: { path: '/api/v1/chassis-to-vehicle', name: 'Chassis to RC' }
}
const productOf = (apiKey) => (apiKey.product === 'chassis' ? 'chassis' : 'rc')
const money = (n) => Math.round((Number(n) || 0) * 100) / 100

// Save one call in the key's log. Never throws: a failure here must not break the reply.
const logCall = async (apiKey, req, startedAt, entry) => {
  const usage = usageOf(apiKey)
  try {
    await ApiKeyCall.create({
      apiKeyId: apiKey._id,
      date: todayIST(),
      callLimit: usage.limit,
      remaining: usage.remaining,
      durationMs: Date.now() - startedAt,
      ip: String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim(),
      userAgent: String(req.headers['user-agent'] || '').slice(0, 300),
      ...entry
    })
  } catch (err) {
    console.error('Failed to log API key call:', err.message)
  }
}

/**
 * The shared part of every API key call: reads the key (x-api-key header, or `key` in the query / body),
 * checks it is on and made for this endpoint's product, then hands `run` a context with:
 *   reply(status, payload, logEntry)  sends the reply (with transactionId, source and usage) and logs the call
 *   reserve()                         takes one call up front, false when none are left
 *   refund()                          gives the reserved call back (no details sent / not charged)
 *   limitReply(logEntry)              the "nothing left" reply for this kind of key
 *   sandbox                           true for an API console sandbox key (sample data only)
 * Three kinds of key are paid differently:
 *   - a sold key: one call of its callLimit
 *   - an API console live key (consoleUserId): the user's rate for this API (₹) from their balance
 *   - an API console sandbox key: one of the user's sandbox credits
 */
const withApiKey = (product, run) => async (req, res) => {
  const startedAt = Date.now()
  const body = req.body || {}
  const key = String(req.headers['x-api-key'] || req.query.key || body.key || '').trim()

  if (!key) {
    return res.status(401).json({ success: false, message: 'API key is required. Send it in the x-api-key header.' })
  }

  let apiKey = await ApiKey.findOne({ key }).catch(() => null)
  if (!apiKey) {
    return res.status(401).json({ success: false, message: 'Invalid API key' })
  }

  // Every call gets its own id, sent back and shown in the API console
  const transactionId = newTransactionId()
  const sandbox = apiKey.sandbox === true
  // API console keys: their owner (balance, sandbox credits, rates)
  let owner = apiKey.consoleUserId ? await ConsoleUser.findById(apiKey.consoleUserId).lean().catch(() => null) : null
  const wallet = Boolean(apiKey.consoleUserId) && !sandbox
  const rate = wallet ? money(owner?.rates?.[product]) : 0
  // ₹ taken from the balance for this call (live console keys)
  let charge = 0

  // Which of our APIs served the call, sent back on every reply and saved in the log
  // (Chassis keys: the key's Chassis to RC API, 'rtosarthi_api1' Nikhil, 'rtosarthi_api3' ParzivalHub or
  // 'rtosarthi_api4' PeriOne; sandbox keys: 'rtosarthi_sandbox')
  const source = sandbox
    ? 'rtosarthi_sandbox'
    : product === 'chassis' ? `rtosarthi_${chassisProvider(apiKey.chassisProvider)}` : `rtosarthi_${PROVIDERS[apiKey.provider] ? apiKey.provider : DEFAULT_PROVIDER}`

  const usage = () => {
    if (sandbox) return { sandboxCredits: owner?.sandboxCredits || 0 }
    if (wallet) return { rate, charge, balance: money(owner?.balance) }
    return usageOf(apiKey)
  }

  const reply = async (statusCode, payload, entry = {}) => {
    const replyBody = { ...payload, transactionId, ...(sandbox ? { sandbox: true } : {}), source, usage: usage() }
    const consoleEntry = apiKey.consoleUserId
      ? { consoleUserId: apiKey.consoleUserId, sandbox, charge: money(charge), balanceAfter: sandbox ? owner?.sandboxCredits : money(owner?.balance) }
      : {}
    await logCall(apiKey, req, startedAt, { transactionId, statusCode, success: statusCode === 200, message: payload.message, source, replyBody, ...consoleEntry, ...entry })
    return res.status(statusCode).json(replyBody)
  }

  if (!apiKey.active) {
    return reply(403, { success: false, message: 'This API key is disabled. Please contact RTO Sarthi.' })
  }
  if (apiKey.consoleUserId && owner?.status !== 'active') {
    return reply(403, { success: false, message: 'This API console account is blocked. Please contact RTO Sarthi.' })
  }

  if (productOf(apiKey) !== product) {
    const own = ENDPOINTS[productOf(apiKey)]
    return reply(403, {
      success: false,
      message: `This API key is for the ${own.name} API (${own.path}). Please contact RTO Sarthi for ${ENDPOINTS[product].name} access.`
    })
  }

  // Take the call up front, so two calls at the same moment can't both use the last one
  const reserve = async () => {
    if (sandbox || wallet) {
      if (wallet && rate <= 0) return false
      const updated = await ConsoleUser.findOneAndUpdate(
        sandbox
          ? { _id: apiKey.consoleUserId, status: 'active', sandboxCredits: { $gt: 0 } }
          : { _id: apiKey.consoleUserId, status: 'active', balance: { $gte: rate } },
        { $inc: sandbox ? { sandboxCredits: -1 } : { balance: -rate } },
        { new: true }
      ).lean()
      ApiKey.updateOne({ _id: apiKey._id }, { $set: { lastUsedAt: new Date() } }).catch(() => {})
      if (!updated) {
        owner = (await ConsoleUser.findById(apiKey.consoleUserId).lean().catch(() => null)) || owner
        return false
      }
      owner = updated
      if (wallet) charge = rate
      return true
    }
    const reserved = await ApiKey.findOneAndUpdate(
      { _id: apiKey._id, active: true, $expr: { $lt: ['$callCount', '$callLimit'] } },
      { $inc: { callCount: 1 }, $set: { lastUsedAt: new Date() } },
      { new: true }
    )
    apiKey = reserved || (await ApiKey.findById(apiKey._id)) || apiKey
    return Boolean(reserved)
  }

  const refund = async () => {
    if (sandbox || wallet) {
      if (wallet && !charge) return
      const back = sandbox ? { sandboxCredits: 1 } : { balance: charge }
      owner = (await ConsoleUser.findByIdAndUpdate(apiKey.consoleUserId, { $inc: back }, { new: true }).lean().catch(() => null)) || owner
      charge = 0
      return
    }
    apiKey = (await ApiKey.findByIdAndUpdate(apiKey._id, { $inc: { callCount: -1 } }, { new: true }).catch(() => null)) || apiKey
  }

  // Nothing left to pay this call with
  const limitReply = (entry) => {
    if (sandbox) {
      return reply(403, { success: false, limitExhausted: true, message: 'Sandbox credits used up. Please ask RTO Sarthi for more sandbox credits.' }, entry)
    }
    if (wallet && rate <= 0) {
      return reply(403, { success: false, message: `Live calls on the ${ENDPOINTS[product].name} API are not enabled for your account yet. Please contact RTO Sarthi.` }, entry)
    }
    if (wallet) {
      return reply(402, {
        success: false,
        insufficientBalance: true,
        message: `Insufficient balance: this API costs ₹${rate} per call and your balance is ₹${money(owner?.balance)}. Please add balance to continue.`
      }, entry)
    }
    return reply(403, LIMIT_EXHAUSTED, entry)
  }

  const ctx = {
    req,
    body,
    reply,
    reserve,
    refund,
    limitReply,
    sandbox,
    get apiKey() {
      return apiKey
    }
  }
  return run(ctx)
}

const LIMIT_EXHAUSTED = { success: false, limitExhausted: true, message: 'API call limit exhausted. Please recharge to continue.' }

/**
 * GET/POST /api/v1/vehicle-info?vno=CG04AB1234
 * Key in the `x-api-key` header (or `key` in the query / body).
 * Only calls that return vehicle details use up the key's limit, plus a "not found" answered by API 8.
 */
exports.lookupVehicle = withApiKey('rc', async ({ req, body, reply, reserve, refund, limitReply, sandbox, apiKey: keyAtStart }) => {
  const rawVno = req.query.vno || body.vno
  const vehicleNumber = typeof rawVno === 'string' ? cleanVehicleNumber(rawVno) : ''
  if (vehicleNumber.length < 4) {
    return reply(400, { success: false, message: 'A valid vehicle registration number is required (vno=CG04AB1234).' }, { vehicleNumber })
  }
  // A wrong number (MH14FT1191\, WB7T6123, a mobile number...) is answered here: no provider call, nothing charged
  if (!isValidVehicleNumber(vehicleNumber)) {
    return reply(404, { success: false, message: INVALID_VEHICLE_MESSAGE }, { vehicleNumber, charged: false })
  }

  if (!(await reserve())) return limitReply({ vehicleNumber })

  // Sandbox: sample data, never a real lookup
  if (sandbox) {
    if (vehicleNumber === SANDBOX_NOT_FOUND.rc) {
      await refund()
      return reply(404, { success: false, message: 'Vehicle details not found. Please check registration number.' }, { vehicleNumber, charged: false })
    }
    const data = sandboxVehicle(vehicleNumber)
    return reply(200, { success: true, message: 'Vehicle details fetched successfully', vehicleNumber, data }, {
      vehicleNumber, charged: true, response: data, ownerName: data.OWNER_NAME, makerModel: `${data.MAKER_DESC} ${data.MAKER_MODEL}`
    })
  }

  try {
    const result = await fetchVehicleInfo(vehicleNumber, { userId: keyAtStart.userId, provider: keyAtStart.provider, via: `API key: ${keyAtStart.name || keyAtStart._id}` })
    if (!result.found) {
      // A "not found" answered by API 8 (Surepass) is a valid call: it uses one call of the key's limit.
      // A "not found" from every other API gives the call back.
      const servedBy = result.servedBy || []
      const chargedMiss = servedBy[servedBy.length - 1] === 'api8'
      if (!chargedMiss) await refund()
      return reply(404, { success: false, message: result.message }, { vehicleNumber, charged: chargedMiss, servedBy: result.servedBy, retries: result.retries || undefined })
    }

    // The provider's own account quota is ours, not the customer's
    const { _usage, ...data } = result.data
    // Only count the call when it used one of our provider credits
    const charged = result.charged !== false
    if (!charged) await refund()
    return reply(
      200,
      { success: true, message: 'Vehicle details fetched successfully', vehicleNumber, data },
      {
        vehicleNumber,
        charged,
        servedBy: result.servedBy,
        retries: result.retries || undefined,
        mobileRetries: result.mobileRetries || undefined,
        providerUsed: Number(_usage?.used) || undefined,
        providerRemaining: Number(_usage?.remaining) || undefined,
        response: data,
        ownerName: data.OWNER_NAME || '',
        makerModel: `${data.MAKER_DESC || ''} ${data.MAKER_MODEL || ''}`.trim()
      }
    )
  } catch (error) {
    console.error('API key vehicle lookup failed:', error.detail || error.message)
    await refund()
    return reply(502, { success: false, message: 'Vehicle information service is not responding. Please try again.' }, {
      vehicleNumber,
      retries: error.retries || undefined,
      message: `Provider error: ${error.detail || error.message}`.slice(0, 300)
    })
  }
})

/**
 * GET/POST /api/v1/chassis-to-vehicle?chassis=ME3J3B5FMS2004994 (also /api/v1/chassis-info, the older path)
 * For Chassis to RC keys. The engine number (&engine=...) is required only when the key's chassis API is
 * PeriOne (API 4); API 1 (Nikhil) and API 3 (ParzivalHub) need the chassis number alone.
 * Replies with the vehicle in the same format as /vehicle-info (`data`), plus every match (`matches`).
 * Only calls that return vehicle details use up the key's limit.
 */
exports.lookupChassis = withApiKey('chassis', async ({ req, body, reply, reserve, refund, limitReply, sandbox, apiKey: keyAtStart }) => {
  const chassisNumber = cleanChassisNumber(req.query.chassis || body.chassis)
  const engineNumber = cleanEngineNumber(req.query.engine || body.engine)
  const logged = { chassisNumber, engineNumber: engineNumber || undefined }
  const needsEngine = !sandbox && chassisNeedsEngine(keyAtStart.chassisProvider)

  if (chassisNumber.length < 5 || chassisNumber.length > 25) {
    return reply(400, { success: false, message: 'A valid chassis number is required (chassis=MA3EWB22S00123456).' }, logged)
  }
  if (needsEngine && (engineNumber.length < 4 || engineNumber.length > 25)) {
    return reply(400, { success: false, message: 'The engine number is required too (engine=...).' }, logged)
  }

  if (!(await reserve())) return limitReply(logged)

  // Sandbox: sample data, never a real lookup
  if (sandbox) {
    if (chassisNumber === SANDBOX_NOT_FOUND.chassis) {
      await refund()
      return reply(404, { success: false, message: 'No vehicle found for this chassis number. Please check the chassis number.', chassisNumber }, { ...logged, charged: false })
    }
    const data = sandboxChassis(chassisNumber, engineNumber)
    return reply(200, { success: true, message: 'Vehicle details fetched successfully', chassisNumber, vehicleNumber: data.REGN_NO, data, matches: [data] }, {
      ...logged, vehicleNumber: data.REGN_NO, charged: true, response: { data, matches: [data] }, ownerName: data.OWNER_NAME, makerModel: `${data.MAKER_DESC} ${data.MAKER_MODEL}`
    })
  }

  try {
    const result = await fetchChassisInfo(chassisNumber, {
      userId: keyAtStart.userId,
      engineNumber,
      provider: keyAtStart.chassisProvider,
      via: `API key: ${keyAtStart.name || keyAtStart._id}`
    })
    if (!result.found) {
      await refund()
      return reply(404, { success: false, message: result.message, chassisNumber }, { ...logged, charged: false })
    }

    const matches = result.data.matches.map(({ _usage, ...m }) => m)
    const data = matches[0]
    const charged = result.charged !== false
    if (!charged) await refund()
    return reply(
      200,
      {
        success: true,
        message: 'Vehicle details fetched successfully',
        chassisNumber,
        vehicleNumber: data.REGN_NO || null,
        data,
        matches
      },
      {
        ...logged,
        vehicleNumber: data.REGN_NO && data.REGN_NO !== 'NA' ? data.REGN_NO : undefined,
        charged,
        response: { data, matches },
        ownerName: data.OWNER_NAME || '',
        makerModel: `${data.MAKER_DESC || ''} ${data.MAKER_MODEL || ''}`.trim()
      }
    )
  } catch (error) {
    console.error('API key chassis lookup failed:', error.detail || error.message)
    await refund()
    return reply(502, { success: false, message: 'Chassis to RC service is not responding. Please try again.', chassisNumber }, {
      ...logged,
      message: `Provider error: ${error.detail || error.message}`.slice(0, 300)
    })
  }
})
