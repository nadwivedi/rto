// API 10 + API 7 (api107, fallback): API 10 (KDAPI) is asked first and its record is sent when it has the
// vehicle; API 7 is asked only when API 10 fails (HTTP 500 / 502, timeout, no access) or does not find it.
// No database needed: axios, ApiUsage and the admin alerts are stubbed.
process.env.VEHICLE_INFO_API7_KEY = 'vi_test'
process.env.KDAPI_API_KEY = 'ak_test'
process.env.KDAPI_API_SECRET = 'as_test'
const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')
const axios = require('axios')

const stubModule = (rel, exports) => {
  const file = path.join(__dirname, '..', rel)
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}
stubModule('models/ApiUsage.js', { findOneAndUpdate: async () => {} })
stubModule('utils/adminAlerts.js', { raiseAlert: async () => {}, autoResolveAlerts: async () => {} })

const { fetchVehicleInfo, KEY_PROVIDERS } = require('../utils/vehicleInfoProvider')

const API10_HIT = { success: true, charged: 0.5, data: { type: 'Success', detail: { registrationNumber: 'HR55AS6832', rc_owner_name: 'KDAPI OWNER', rc_model: 'ERTIGA', registeredAt: '2024-03-14' } } }
const API10_MISS = { success: false, error: 'Vehicle not found', charged: 0 }
const API7_HIT = {
  status: 'SUCCESS',
  data: {
    vehicle_number: 'HR55AS6832',
    vehicle_info: { registrationNo: 'HR55AS6832', owner: 'API SEVEN OWNER', chassisNo: 'CH7', make: 'Maruti', model: 'Ertiga' },
    api_usage: { credits_deducted: 1, credits_remaining: 100 }
  }
}
const API7_MISS = { status: 'VEHICLE_NOT_FOUND', data: [] }

let api10Reply, api7Reply, api10Calls, api7Calls
beforeEach(() => {
  api10Calls = 0
  api7Calls = 0
  api10Reply = { status: 200, data: API10_HIT }
  api7Reply = { status: 200, data: API7_HIT }
})
// API 10 is a POST, API 7 a GET
axios.post = async () => {
  api10Calls++
  if (api10Reply instanceof Error) throw api10Reply
  return api10Reply
}
axios.get = async () => {
  api7Calls++
  if (api7Reply instanceof Error) throw api7Reply
  return api7Reply
}
const lookup = () => fetchVehicleInfo('HR55AS6832', { provider: 'api107' })

test('API 10 finds the vehicle -> its record, API 7 never called', async () => {
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'KDAPI OWNER')
  assert.deepEqual(r.servedBy, ['api10'])
  assert.equal(api7Calls, 0)
})

test('API 10 not found -> API 7 record', async () => {
  api10Reply = { status: 404, data: API10_MISS }
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'API SEVEN OWNER')
  assert.deepEqual(r.servedBy, ['api10', 'api7'])
  assert.equal(api7Calls, 1)
})

test('API 10 HTTP 500 (e.g. not permitted) -> API 7 record', async () => {
  api10Reply = { status: 500, data: { success: false, error: 'Access to this API method is not permitted for your account.', charged: 0 } }
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'API SEVEN OWNER')
})

test('API 10 HTTP 502 page -> API 7 record', async () => {
  api10Reply = { status: 502, data: '<html>Bad Gateway</html>' }
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'API SEVEN OWNER')
})

test('API 10 timeout -> API 7 record', async () => {
  api10Reply = Object.assign(new Error('timeout'), { code: 'ECONNABORTED' })
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(api7Calls, 1)
})

test('both miss -> not found', async () => {
  api10Reply = { status: 404, data: API10_MISS }
  api7Reply = { status: 404, data: API7_MISS }
  const r = await lookup()
  assert.equal(r.found, false)
  assert.deepEqual(r.servedBy, ['api10', 'api7'])
})

test('API 10 misses, API 7 down -> unavailable', async () => {
  api10Reply = { status: 404, data: API10_MISS }
  api7Reply = Object.assign(new Error('down'), { code: 'ECONNREFUSED' })
  await assert.rejects(lookup(), (e) => e.providerUnavailable)
})

test('API keys can use it too', () => {
  assert.equal(KEY_PROVIDERS.api107, 'API 10 + API 7 (fallback)')
})
