// API 8 + API 1 (mobile) (api81): every detail comes from API 8 (Surepass); API 1 (IDSPay RC to Mobile) is
// asked only when API 8 found the vehicle, for the mobile number. No database, no network: axios, ApiUsage and
// the admin alerts are stubbed. Both are POSTs, told apart by URL.
process.env.SUREPASS_TOKEN = 'test-token'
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
let api8Reply, api1Reply, api8Calls, api1Calls
axios.post = async (url) => {
  if (url.includes('idspay')) {
    api1Calls++
    if (api1Reply instanceof Error) throw api1Reply
    return api1Reply
  }
  api8Calls++
  if (api8Reply instanceof Error) throw api8Reply
  return api8Reply
}

const { fetchVehicleInfo, KEY_PROVIDERS, PROVIDERS, USER_ONLY_PROVIDERS } = require('../utils/vehicleInfoProvider')
const lookup = () => fetchVehicleInfo('RJ12XJ1234', { provider: 'api81' })

const API8_RECORD = {
  client_id: 'rc_x', rc_number: 'RJ12XJ1234', registration_date: '2017-09-05', owner_name: 'RAM KUMAR', father_name: 'SHYAM',
  present_address: 'JAIPUR', mobile_number: '', vehicle_chasi_number: 'CH123', vehicle_engine_number: 'EN123',
  maker_description: 'TATA MOTORS', maker_model: 'NEXON', fuel_type: 'PETROL', color: 'WHITE', insurance_company: 'ICICI',
  insurance_upto: '2027-01-10', fit_up_to: '2032-09-04', manufacturing_date: '8/2017', financed: false,
  owner_entity_type: 'INDIVIDUAL', rto_code: 'RJ12', response_metadata: { masked_chassis: false, masked_engine: false, masked_owner_name: false }
}
const API8_HIT = { status: 200, data: { success: true, status_code: 200, message_code: 'success', data: API8_RECORD } }
const API8_MISS = { status: 200, data: { success: false, status_code: 422, message_code: 'invalid_rc', message: 'Invalid RC number', data: {} } }
const API1_HIT = { status: 200, data: { status: { code: 200, type: 'success', message: 'Registered mobile number fetched successfully.' }, data: { vehicleNumber: 'XXXXXX1234', mobile: '9876543210' } } }
const API1_MISS = { status: 500, data: { status: { code: 500, type: 'error', message: 'RC to Mobile lookup failed.' }, error: { code: 404, message: 'No mobile number found for this vehicle number', data: null } } }

beforeEach(() => {
  api8Calls = 0
  api1Calls = 0
  api8Reply = API8_HIT
  api1Reply = API1_HIT
})

test('API 8 + API 1 (mobile) can be chosen for API keys and app users', () => {
  assert.equal(PROVIDERS.api81, 'API 8 + API 1 (mobile)')
  assert.equal(KEY_PROVIDERS.api81, 'API 8 + API 1 (mobile)')
  assert.ok(!USER_ONLY_PROVIDERS.includes('api81'))
})

test('both find the vehicle -> API 8 record with API 1 mobile only', async () => {
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'RAM KUMAR')
  assert.equal(r.data.CHASI_NO, 'CH123')
  assert.equal(r.data.MAKER_DESC, 'TATA MOTORS')
  assert.equal(r.data.MOBILE_NO, '9876543210')
  assert.deepEqual(r.servedBy, ['api8', 'api1'])
  assert.equal(api8Calls, 1)
  assert.equal(api1Calls, 1)
})

test('API 1 mobile replaces the one API 8 sent', async () => {
  api8Reply = { status: 200, data: { ...API8_HIT.data, data: { ...API8_RECORD, mobile_number: '1111111111' } } }
  const r = await lookup()
  assert.equal(r.data.MOBILE_NO, '9876543210')
})

test('API 8 does not find the vehicle -> not found, API 1 never called', async () => {
  api8Reply = API8_MISS
  const r = await lookup()
  assert.equal(r.found, false)
  assert.deepEqual(r.servedBy, ['api8'])
  assert.equal(api1Calls, 0)
})

test('API 8 fails -> unavailable, API 1 never called', async () => {
  api8Reply = Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' })
  await assert.rejects(lookup(), (e) => e.providerUnavailable)
  assert.equal(api1Calls, 0)
})

test('API 1 fails -> API 8 record as it is', async () => {
  api8Reply = { status: 200, data: { ...API8_HIT.data, data: { ...API8_RECORD, mobile_number: '1111111111' } } }
  api1Reply = Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' })
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'RAM KUMAR')
  assert.equal(r.data.MOBILE_NO, '1111111111')
  assert.deepEqual(r.servedBy, ['api8'])
})

test('API 1 has no mobile -> API 8 record as it is', async () => {
  api1Reply = API1_MISS
  const r = await lookup()
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'RAM KUMAR')
  assert.deepEqual(r.servedBy, ['api8'])
})
