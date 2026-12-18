// API 1 (IDSPay RC to Mobile): only the mobile number, asked inside API 8 + API 1 (mobile).
// No database, no network: axios, ApiUsage and the admin alerts are stubbed.
process.env.SUREPASS_TOKEN = 'test-token'
process.env.IDSPAY_API_ID = 'APITEST'
process.env.IDSPAY_API_KEY = 'test-key'
process.env.IDSPAY_TOKEN_ID = 'test-token-id'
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
