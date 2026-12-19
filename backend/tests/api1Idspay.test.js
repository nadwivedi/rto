// API 1 (IDSPay RC to Mobile): only the mobile number, asked inside API 8 + API 1 (mobile).
// No database, no network: axios, ApiUsage and the admin alerts are stubbed.
process.env.SUREPASS_TOKEN = 'test-token'
process.env.IDSPAY_API_ID = 'APITEST'
process.env.IDSPAY_API_KEY = 'test-key'
process.env.IDSPAY_TOKEN_ID = 'test-token-id'
process.env.API1_RETRY_DELAY_MS = '0'
const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')

const alerts = []
const stubModule = (rel, exports) => {
  const file = path.join(__dirname, '..', rel)
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}
stubModule('models/ApiUsage.js', { findOneAndUpdate: async () => {} })
stubModule('utils/adminAlerts.js', { raiseAlert: async (a) => { alerts.push(a) }, autoResolveAlerts: async () => {} })
// Each lookup's stats (models/Api8Lookup, api: 'api1'), saved only when the database is connected
const saved = []
stubModule('models/Api8Lookup.js', { create: async (doc) => { saved.push(doc) } })
Object.defineProperty(require('mongoose').connection, 'readyState', { get: () => 1, configurable: true })

const API8_HIT = {
  status: 200,
  data: { success: true, status_code: 200, data: { rc_number: 'HR26AB1209', owner_name: 'RAM KUMAR', mobile_number: '', maker_description: 'TATA', vehicle_chasi_number: 'CH1' } }
}
const idspay = (mobile, vehicleNumber = 'XXXXXX09') => ({
  status: 200,
  data: { status: { code: 200, type: 'success', message: 'Registered mobile number fetched successfully.' }, data: { vehicleNumber, mobile } }
})

const axios = require('axios')
let reply
let requests
axios.post = async (url, body, config) => {
  if (!url.includes('idspay')) return API8_HIT
  requests.push({ url, body, config })
  if (reply instanceof Error) throw reply
  return reply
}

const { fetchVehicleInfo, PROVIDERS, KEY_PROVIDERS, USER_ONLY_PROVIDERS } = require('../utils/vehicleInfoProvider')
const lookup = () => fetchVehicleInfo('HR26AB1209', { provider: 'api81' })

beforeEach(() => {
  requests = []
  alerts.length = 0
  reply = idspay('9876543210')
})

test('API 1 can be given to API keys and app users', () => {
  assert.equal(PROVIDERS.api1, 'API 1 – IDSPay RC to Mobile')
  assert.equal(KEY_PROVIDERS.api1, 'API 1 – IDSPay RC to Mobile')
  assert.ok(!USER_ONLY_PROVIDERS.includes('api1'))
})

test('a user on API 1 alone: the mobile in our usual record, nothing else asked', async () => {
  const r = await fetchVehicleInfo('HR26AB1209', { provider: 'api1' })
  assert.equal(r.found, true)
  assert.equal(r.data.REGN_NO, 'HR26AB1209')
  assert.equal(r.data.MOBILE_NO, '9876543210')
  assert.equal(r.data.OWNER_NAME, 'NA')
  assert.deepEqual(r.servedBy, ['api1'])
  assert.equal(requests.length, 1)
})

test('a user on API 1 alone, no mobile: not found', async () => {
  reply = { status: 500, data: { status: { code: 500, type: 'error' }, error: { code: 404, message: 'No mobile number found for this vehicle number' } } }
  const r = await fetchVehicleInfo('HR26AB1209', { provider: 'api1' })
  assert.equal(r.found, false)
})

test('POSTs api_id, api_key, token_id and the vehicle number to Srv2/rc-to-mobile', async () => {
  await lookup()
  await lookup()
  assert.equal(requests.length, 2)
  const [{ url, body, config }] = requests
  assert.equal(url, 'https://javabackend.idspay.in/api/v1/prod/Srv2/rc-to-mobile')
  assert.equal(body.api_id, 'APITEST')
  assert.equal(body.api_key, 'test-key')
  assert.equal(body.vehicle_number, 'HR26AB1209')
  assert.equal(body.token_id, 'test-token-id')
  assert.equal(config.headers['Content-Type'], 'application/json')
})

test('found: the mobile goes into the API 8 record', async () => {
  const r = await lookup()
  assert.equal(r.data.MOBILE_NO, '9876543210')
  assert.equal(r.data.OWNER_NAME, 'RAM KUMAR')
  assert.deepEqual(r.servedBy, ['api8', 'api1'])
})

test('"no mobile number found" (HTTP 500, error.code 404) is a miss, not an alert', async () => {
  reply = { status: 500, data: { status: { code: 500, type: 'error', message: 'RC to Mobile lookup failed.' }, error: { code: 404, message: 'No mobile number found for this vehicle number', data: null } } }
  const r = await lookup()
  assert.equal(r.found, true)
  assert.deepEqual(r.servedBy, ['api8'])
  assert.equal(alerts.length, 0)
})

test('a refusal (bad key ...) raises an admin alert; the API 8 record still goes out', async () => {
  reply = { status: 401, data: { status: { code: 401, type: 'error', message: 'Invalid API key' }, message: 'Invalid API key' } }
  const r = await lookup()
  assert.equal(r.found, true)
  assert.deepEqual(r.servedBy, ['api8'])
  assert.equal(alerts.length, 1)
  assert.equal(alerts[0].source, 'api1')
  assert.match(alerts[0].title, /IDSPay/)
})

test('another vehicle\'s mobile is never used', async () => {
  reply = idspay('9876543210', 'XXXXXX77')
  const r = await lookup()
  assert.deepEqual(r.servedBy, ['api8'])
  assert.notEqual(r.data.MOBILE_NO, '9876543210')
})

test('not set up (no IDSPAY_API_ID / IDSPAY_API_KEY / IDSPAY_TOKEN_ID): no call, API 8 record as it is', async () => {
  const id = process.env.IDSPAY_API_ID
  delete process.env.IDSPAY_API_ID
  try {
    const r = await lookup()
    assert.equal(requests.length, 0)
    assert.deepEqual(r.servedBy, ['api8'])
  } finally {
    process.env.IDSPAY_API_ID = id
  }
})

// Retries (like API 8): a moment's failure at IDSPay is asked again, up to API1_MAX_RETRIES (default 7)
const IDSPAY_502 = { status: 502, data: '<html>Bad Gateway</html>' }
const IDSPAY_500 = { status: 500, data: { status: { code: 500, type: 'error', message: 'Internal error' } } }
const setReplies = (list) => {
  let n = 0
  axios.post = async (url, body, config) => {
    if (!url.includes('idspay')) return API8_HIT
    requests.push({ url, body, config })
    const r = list[Math.min(n++, list.length - 1)]
    if (r instanceof Error) throw r
    return r
  }
}
const restore = () => {
  axios.post = async (url, body, config) => {
    if (!url.includes('idspay')) return API8_HIT
    requests.push({ url, body, config })
    if (reply instanceof Error) throw reply
    return reply
  }
}

test('HTTP 500 / 502 then the mobile: asked again until it answers', async () => {
  setReplies([IDSPAY_500, IDSPAY_502, idspay('9876543210')])
  try {
    const r = await fetchVehicleInfo('HR26AB1209', { provider: 'api1' })
    assert.equal(r.found, true)
    assert.equal(r.data.MOBILE_NO, '9876543210')
    assert.equal(requests.length, 3)
    assert.equal(alerts.length, 0)
  } finally { restore() }
})

test('a dropped connection and a timeout are both asked again', async () => {
  setReplies([Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }), idspay('9876543210')])
  try {
    const r = await fetchVehicleInfo('HR26AB1209', { provider: 'api1' })
    assert.equal(r.found, true)
    assert.equal(requests.length, 2)
  } finally { restore() }
  requests = []
  setReplies([Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' }), idspay('9876543210')])
  try {
    const r = await fetchVehicleInfo('HR26AB1209', { provider: 'api1' })
    assert.equal(r.found, true)
    assert.equal(requests.length, 2)
    // A retry never waits longer than the first call (15s)
    assert.ok(requests[1].config.timeout <= 15000)
  } finally { restore() }
})

test('always failing: 1 call + 7 retries, then unavailable (the API 8 record still goes out with api81)', async () => {
  setReplies([IDSPAY_500])
  try {
    await assert.rejects(fetchVehicleInfo('HR26AB1209', { provider: 'api1' }), (err) => err.providerUnavailable && err.retries === 7)
    assert.equal(requests.length, 8)
    requests = []
    const r = await lookup()
    assert.deepEqual(r.servedBy, ['api8'])
    assert.equal(requests.length, 8)
  } finally { restore() }
})

test('a refusal or another vehicle\'s mobile is never asked again', async () => {
  for (const r of [
    { status: 401, data: { status: { code: 401, type: 'error', message: 'Invalid API key' } } },
    idspay('9876543210', 'XXXXXX77')
  ]) {
    requests = []
    reply = r
    await fetchVehicleInfo('HR26AB1209', { provider: 'api1' }).catch(() => {})
    assert.equal(requests.length, 1)
  }
})

test('"no mobile found" (error 404 in an HTTP 500, or HTTP 404) is asked again: the mobile often comes on a later call', async () => {
  const NO_MOBILE = { status: 500, data: { status: { code: 500 }, error: { code: 404, message: 'No mobile number found for this vehicle number' } } }
  const HTTP_404 = { status: 404, data: { status: { code: 404, type: 'error', message: 'Not Found' } } }
  setReplies([NO_MOBILE, HTTP_404, NO_MOBILE, NO_MOBILE, idspay('9876543210')])
  try {
    const r = await fetchVehicleInfo('HR26AB1209', { provider: 'api1' })
    assert.equal(r.found, true)
    assert.equal(r.data.MOBILE_NO, '9876543210')
    assert.equal(requests.length, 5)
    assert.equal(alerts.length, 0)
  } finally { restore() }
  // Still no mobile after 1 call + 7 retries: a plain miss, no alert
  requests = []
  reply = NO_MOBILE
  const r = await fetchVehicleInfo('HR26AB1209', { provider: 'api1' })
  assert.equal(r.found, false)
  assert.equal(requests.length, 8)
  assert.equal(alerts.length, 0)
})

test('every API 1 lookup is saved for the admin Retry Stats page, as api1', async () => {
  saved.length = 0
  setReplies([IDSPAY_500, IDSPAY_502, idspay('9876543210')])
  try {
    await fetchVehicleInfo('HR26AB1209', { provider: 'api1' })
  } finally { restore() }
  await new Promise((r) => setImmediate(r))
  assert.equal(saved.length, 1)
  assert.equal(saved[0].api, 'api1')
  assert.equal(saved[0].outcome, 'found')
  assert.equal(saved[0].firstOutcome, 'failed')
  assert.equal(saved[0].retries, 2)
  assert.deepEqual(saved[0].statuses, [500, 502, 200])

  saved.length = 0
  reply = { status: 500, data: { status: { code: 500 }, error: { code: 404, message: 'No mobile number found for this vehicle number' } } }
  await fetchVehicleInfo('HR26AB1209', { provider: 'api1' })
  assert.equal(saved[0].outcome, 'not_found')
  assert.equal(saved[0].firstOutcome, 'not_found')
  assert.deepEqual(saved[0].statuses, [404, 404, 404, 404, 404, 404, 404, 404])

  saved.length = 0
  setReplies([IDSPAY_500])
  try {
    await fetchVehicleInfo('HR26AB1209', { provider: 'api1' }).catch(() => {})
  } finally { restore() }
  assert.equal(saved[0].outcome, 'failed')
  assert.equal(saved[0].attempts, 8)
})

test('API 8 + API 1: the API 1 retries come back as mobileRetries, for the admin search log', async () => {
  setReplies([IDSPAY_500, idspay('9876543210')])
  try {
    const r = await lookup()
    assert.equal(r.data.MOBILE_NO, '9876543210')
    assert.equal(r.mobileRetries, 1)
  } finally { restore() }
  setReplies([IDSPAY_500])
  try {
    const r = await lookup()
    assert.deepEqual(r.servedBy, ['api8'])
    assert.equal(r.mobileRetries, 7)
  } finally { restore() }
})
