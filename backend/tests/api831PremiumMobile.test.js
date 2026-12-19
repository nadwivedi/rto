// API 8 + Parzival + API 1 (api831): API 8 (Surepass) first, at most 6 calls (1 + 5 retries on HTTP 500 / 502 / 503);
// only when API 8 fails or does not find the vehicle, API 3 (Parzival) at most 2 calls. Whichever found the
// vehicle, API 1 (IDSPay RC to Mobile) is then asked for the mobile number. App users only.
// No database, no network: axios, ApiUsage and the admin alerts are stubbed. All are POSTs, told apart by URL.
process.env.SUREPASS_TOKEN = 'test-token'
process.env.PARZIVAL_API_KEY = 'pz_test'
process.env.API3_RETRY_DELAYS_MS = ''
process.env.API8_RETRY_DELAY_MS = '0'
process.env.IDSPAY_API_ID = 'APITEST'
process.env.IDSPAY_API_KEY = 'test-key'
process.env.IDSPAY_TOKEN_ID = 'test-token-id'
process.env.API1_RETRY_DELAY_MS = '0'
const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')

const stubModule = (rel, exports) => {
  const file = path.join(__dirname, '..', rel)
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}
stubModule('models/ApiUsage.js', { findOneAndUpdate: async () => {} })
stubModule('utils/adminAlerts.js', { raiseAlert: async () => {}, autoResolveAlerts: async () => {} })

const axios = require('axios')
// Answers come from a queue per API, one per call (the last one repeats)
let api8Replies, api3Replies, api1Reply, calls
const order = []
const next = (queue, n) => queue[Math.min(n, queue.length - 1)]
const answer = (r) => { if (r instanceof Error) throw r; return r }
axios.post = async (url) => {
  if (url.includes('idspay')) { calls.api1++; order.push('api1'); return answer(api1Reply) }
  if (url.includes('parzivalhub')) { order.push('api3'); return answer(next(api3Replies, calls.api3++)) }
  order.push('api8')
  return answer(next(api8Replies, calls.api8++))
}

const { fetchVehicleInfo, PROVIDERS, KEY_PROVIDERS, USER_ONLY_PROVIDERS } = require('../utils/vehicleInfoProvider')
const lookup = () => fetchVehicleInfo('RJ12XJ1234', { provider: 'api831' })

const API8_HIT = {
  status: 200,
  data: {
    success: true, status_code: 200, message_code: 'success',
    data: { rc_number: 'RJ12XJ1234', owner_name: 'SUREPASS OWNER', mobile_number: '1111111111', maker_description: 'TATA MOTORS', vehicle_chasi_number: 'CH123', insurance_upto: '2027-01-10' }
  }
}
const API8_MISS = { status: 200, data: { success: false, status_code: 422, message_code: 'invalid_rc', message: 'Invalid RC number', data: {} } }
const API8_500 = () => Object.assign(new Error('Request failed with status code 500'), { response: { status: 500, data: { message: 'Internal Server Error' } } })
const API3_HIT = { status: 200, data: { success: true, data: { registration_number: 'RJ12XJ1234', owner_name: 'PARZIVAL OWNER', maker: 'TATA', chassis_number: 'PZCH1' }, meta: { charged: 4 } } }
const API3_MISS = { status: 200, data: { success: false, error: { code: 'NOT_FOUND', message: 'Vehicle not found' }, meta: { charged: 0 } } }
const API1_HIT = { status: 200, data: { status: { code: 200, type: 'success' }, data: { vehicleNumber: 'XXXXXX1234', mobile: '9876543210' } } }
const API1_MISS = { status: 500, data: { status: { code: 500, type: 'error' }, error: { code: 404, message: 'No mobile number found for this vehicle number' } } }

beforeEach(() => {
  calls = { api8: 0, api3: 0, api1: 0 }
  order.length = 0
  api8Replies = [API8_HIT]
  api3Replies = [API3_HIT]
  api1Reply = API1_HIT
})

test('API 8 + Parzival + API 1 is given to app users only, not API keys', () => {
  assert.equal(PROVIDERS.api831, 'API 8 + Parzival + API 1 (mobile)')
  assert.ok(USER_ONLY_PROVIDERS.includes('api831'))
  assert.equal(KEY_PROVIDERS.api831, undefined)
})

test('API 8 finds it -> full API 8 record with the IDSPay mobile, Parzival never called', async () => {
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'SUREPASS OWNER')
  assert.equal(r.data.CHASI_NO, 'CH123')
  assert.equal(r.data.MOBILE_NO, '9876543210')
  assert.deepEqual(r.servedBy, ['api8', 'api1'])
  assert.deepEqual(order, ['api8', 'api1'])
})

test('API 8 answers 500 five times then finds it on the 6th call -> no Parzival', async () => {
  api8Replies = [API8_500(), API8_500(), API8_500(), API8_500(), API8_500(), API8_HIT]
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(calls.api8, 6)
  assert.equal(calls.api3, 0)
  assert.deepEqual(r.servedBy, ['api8', 'api1'])
})

test('API 8 fails all 6 calls -> stops at 6, Parzival record with the IDSPay mobile', async () => {
  api8Replies = [API8_500()]
  const r = await lookup()
  assert.equal(calls.api8, 6)
  assert.equal(calls.api3, 1)
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'PARZIVAL OWNER')
  assert.equal(r.data.MOBILE_NO, '9876543210')
  assert.deepEqual(r.servedBy, ['api8', 'api3', 'api1'])
  assert.deepEqual(order.slice(-2), ['api3', 'api1'])
})

test('API 8 not found -> no API 8 retry, Parzival asked', async () => {
  api8Replies = [API8_MISS]
  const r = await lookup()
  assert.equal(calls.api8, 1)
  assert.equal(r.data.OWNER_NAME, 'PARZIVAL OWNER')
})

test('Parzival finds nothing the first time -> asked a 2nd time, then the mobile', async () => {
  api8Replies = [API8_MISS]
  api3Replies = [API3_MISS, API3_HIT]
  const r = await lookup()
  assert.equal(calls.api3, 2)
  assert.equal(r.found, true)
  assert.deepEqual(r.servedBy, ['api8', 'api3', 'api1'])
})

test('nobody finds it -> not found after at most 2 Parzival calls, IDSPay never called', async () => {
  api8Replies = [API8_MISS]
  api3Replies = [API3_MISS]
  const r = await lookup()
  assert.equal(r.found, false)
  assert.equal(calls.api3, 2)
  assert.equal(calls.api1, 0)
})

test('IDSPay has no mobile -> the record as it is (API 8\'s own mobile kept)', async () => {
  api1Reply = API1_MISS
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.MOBILE_NO, '1111111111')
  assert.deepEqual(r.servedBy, ['api8'])
})

test('the other API 8 sources keep their own retry limit (API8_MAX_RETRIES)', async () => {
  api8Replies = [API8_500()]
  await assert.rejects(fetchVehicleInfo('RJ12XJ1234', { provider: 'api8' }), (e) => e.providerUnavailable)
  assert.equal(calls.api8, 9)
})
