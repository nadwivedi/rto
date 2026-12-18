// API 8 + API 3 (api83, premium): API 8 (Surepass, with its own retries on HTTP 500 / 502 / 503) is asked first
// and its record is sent when it has the vehicle. Only when API 8 fails or does not find it is API 3 (Parzival,
// costly) asked, and asked a second time when the first try finds nothing or fails. App users only.
// No database, no network: axios, ApiUsage and the admin alerts are stubbed. Both are POSTs, told apart by URL.
process.env.SUREPASS_TOKEN = 'test-token'
process.env.PARZIVAL_API_KEY = 'pz_test'
process.env.API3_RETRY_DELAYS_MS = ''
process.env.API8_MAX_RETRIES = '0'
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
// API 3 answers come from a queue, one per call (the last one repeats)
let api8Reply, api3Replies, api8Calls, api3Calls
const reply = (r) => { if (r instanceof Error) throw r; return r }
axios.post = async (url) => {
  if (url.includes('parzivalhub')) {
    const r = api3Replies[Math.min(api3Calls, api3Replies.length - 1)]
    api3Calls++
    return reply(r)
  }
  api8Calls++
  return reply(api8Reply)
}

const { fetchVehicleInfo, PROVIDERS, KEY_PROVIDERS, USER_ONLY_PROVIDERS } = require('../utils/vehicleInfoProvider')
const lookup = () => fetchVehicleInfo('RJ12XJ1234', { provider: 'api83' })

const API8_HIT = {
  status: 200,
  data: {
    success: true, status_code: 200, message_code: 'success',
    data: { rc_number: 'RJ12XJ1234', owner_name: 'SUREPASS OWNER', maker_description: 'TATA MOTORS', maker_model: 'NEXON', vehicle_chasi_number: 'CH123', registration_date: '2017-09-05' }
  }
}
const API8_MISS = { status: 200, data: { success: false, status_code: 422, message_code: 'invalid_rc', message: 'Invalid RC number', data: {} } }
const API3_HIT = { status: 200, data: { success: true, data: { registration_number: 'RJ12XJ1234', owner_name: 'PARZIVAL OWNER', maker: 'TATA' }, meta: { charged: 4 } } }
const API3_MISS = { status: 200, data: { success: false, error: { code: 'NOT_FOUND', message: 'Vehicle not found' }, meta: { charged: 0 } } }
const DOWN = () => Object.assign(new Error('down'), { code: 'ECONNREFUSED' })

beforeEach(() => {
  api8Calls = 0
  api3Calls = 0
  api8Reply = API8_HIT
  api3Replies = [API3_HIT]
})

test('API 8 + API 3 is given to app users only, not API keys', () => {
  assert.ok(PROVIDERS.api83)
  assert.ok(USER_ONLY_PROVIDERS.includes('api83'))
  assert.equal(KEY_PROVIDERS.api83, undefined)
})

test('API 8 finds the vehicle -> its record, Parzival never called', async () => {
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'SUREPASS OWNER')
  assert.deepEqual(r.servedBy, ['api8'])
  assert.equal(api3Calls, 0)
})

test('API 8 not found -> Parzival record on the first try', async () => {
  api8Reply = API8_MISS
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'PARZIVAL OWNER')
  assert.deepEqual(r.servedBy, ['api8', 'api3'])
  assert.equal(api3Calls, 1)
})

test('API 8 down -> Parzival record', async () => {
  api8Reply = DOWN()
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'PARZIVAL OWNER')
})

test('Parzival misses once -> asked again, second try finds it', async () => {
  api8Reply = API8_MISS
  api3Replies = [API3_MISS, API3_HIT]
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'PARZIVAL OWNER')
  assert.equal(api3Calls, 2)
})

test('Parzival fails once -> asked again, second try finds it', async () => {
  api8Reply = API8_MISS
  api3Replies = [DOWN(), API3_HIT]
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(api3Calls, 2)
})

test('everything misses -> not found after exactly 2 Parzival calls', async () => {
  api8Reply = API8_MISS
  api3Replies = [API3_MISS]
  const r = await lookup()
  assert.equal(r.found, false)
  assert.deepEqual(r.servedBy, ['api8', 'api3'])
  assert.equal(api3Calls, 2)
})

test('API 8 misses, Parzival down twice -> unavailable', async () => {
  api8Reply = API8_MISS
  api3Replies = [DOWN()]
  await assert.rejects(lookup(), (e) => e.providerUnavailable)
  assert.equal(api3Calls, 2)
})
