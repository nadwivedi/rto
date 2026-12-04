// API 7 or API 3 (api73, fallback): API 7 is asked first and its record is sent when it has the vehicle;
// API 3 is asked only when API 7 fails or does not find it. No database needed: axios, ApiUsage and the
// admin alerts are stubbed. Run: node --test tests/
process.env.VEHICLE_INFO_API7_KEY = 'vi_test'
process.env.PARZIVAL_API_KEY = 'pz_test'
process.env.API3_RETRY_DELAYS_MS = ''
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

const { fetchVehicleInfo, KEY_PROVIDERS, PROVIDERS } = require('../utils/vehicleInfoProvider')

const API7_HIT = {
  status: 'SUCCESS',
  data: {
    vehicle_number: 'CG12BU5574',
    vehicle_info: { registrationNo: 'CG12BU5574', owner: 'API SEVEN OWNER', chassisNo: 'CH7', make: 'Royal Enfield', model: 'Bullet' },
    api_usage: { credits_deducted: 1, credits_remaining: 100 }
  }
}
const API7_MISS = { status: 'VEHICLE_NOT_FOUND', data: [] }
const API3_HIT = { success: true, data: { registration_number: 'CG12BU5574', owner_name: 'API THREE OWNER', maker: 'ROYAL ENFIELD' }, meta: { charged: 4 } }
const API3_MISS = { success: false, error: { code: 'NOT_FOUND', message: 'Vehicle not found' }, meta: { charged: 0 } }

let api7Reply, api3Reply, api7Calls, api3Calls
beforeEach(() => {
  api7Calls = 0
  api3Calls = 0
  api7Reply = { status: 200, data: API7_HIT }
  api3Reply = { status: 200, data: API3_HIT }
})
axios.get = async () => {
  api7Calls++
  if (api7Reply instanceof Error) throw api7Reply
  return api7Reply
}
axios.post = async () => {
  api3Calls++
  if (api3Reply instanceof Error) throw api3Reply
  return api3Reply
}
const lookup = () => fetchVehicleInfo('CG12BU5574', { provider: 'api73' })

test('API 7 finds the vehicle -> its record, API 3 never called', async () => {
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'API SEVEN OWNER')
  assert.deepEqual(r.servedBy, ['api7'])
  assert.equal(api7Calls, 1)
  assert.equal(api3Calls, 0)
})

test('API 7 not found -> API 3 record', async () => {
  api7Reply = { status: 404, data: API7_MISS }
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'API THREE OWNER')
  assert.deepEqual(r.servedBy, ['api7', 'api3'])
  assert.equal(api3Calls, 1)
})

test('API 7 down -> API 3 record', async () => {
  api7Reply = Object.assign(new Error('timeout'), { code: 'ECONNABORTED' })
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'API THREE OWNER')
  assert.equal(api3Calls, 1)
})

test('both miss -> not found', async () => {
  api7Reply = { status: 404, data: API7_MISS }
  api3Reply = { status: 404, data: API3_MISS }
  const r = await lookup()
  assert.equal(r.found, false)
  assert.deepEqual(r.servedBy, ['api7', 'api3'])
})

test('API 7 misses, API 3 down -> unavailable', async () => {
  api7Reply = { status: 404, data: API7_MISS }
  api3Reply = Object.assign(new Error('down'), { code: 'ECONNREFUSED' })
  await assert.rejects(lookup(), (e) => e.providerUnavailable)
})

test('app users only, not API keys', () => {
  assert.ok(PROVIDERS.api73)
  assert.equal(KEY_PROVIDERS.api73, undefined)
})
