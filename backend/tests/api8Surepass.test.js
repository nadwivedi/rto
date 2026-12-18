// API 8 (Surepass RC Full). No database, no network: axios, ApiUsage and the admin alerts are stubbed.
process.env.SUREPASS_TOKEN = 'test-token'
process.env.API8_RETRY_DELAY_MS = '0'
const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')

const alerts = []
const stubModule = (rel, exports) => {
  const file = path.join(__dirname, '..', rel)
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}
stubModule('models/ApiUsage.js', { findOneAndUpdate: async () => {} })
// Each lookup's stats (models/Api8Lookup), saved only when the database is connected
const saved = []
stubModule('models/Api8Lookup.js', { create: async (doc) => { saved.push(doc) } })
Object.defineProperty(require('mongoose').connection, 'readyState', { get: () => 1, configurable: true })
stubModule('utils/adminAlerts.js', { raiseAlert: async (a) => { alerts.push(a) }, autoResolveAlerts: async () => {} })

const axios = require('axios')
let reply
let requests = []
axios.post = async (url, body, config) => {
  requests.push({ url, body, config })
  // An array is one reply per call, in order
  const next = Array.isArray(reply) ? reply.shift() : reply
  if (next instanceof Error) throw next
  return next
}
const httpError = (status) => Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data: { success: false, status_code: status, message: 'Internal Server Error' } } })

const { fetchVehicleInfo, KEY_PROVIDERS } = require('../utils/vehicleInfoProvider')
const lookup = (vno) => fetchVehicleInfo(vno, { provider: 'api8' })

const RECORD = {
  client_id: 'rc_x', rc_number: 'RJ12XJ1234', registration_date: '2017-09-05', owner_name: 'RAM KUMAR', father_name: 'SHYAM',
  present_address: 'JAIPUR', mobile_number: '9999999999', vehicle_chasi_number: 'CH123', vehicle_engine_number: 'EN123',
  maker_description: 'TATA MOTORS', maker_model: 'NEXON', fuel_type: 'PETROL', color: 'WHITE', insurance_company: 'ICICI',
  insurance_upto: '2027-01-10', fit_up_to: '2032-09-04', manufacturing_date: '8/2017', financed: false, permit_number: 'P/1',
  owner_entity_type: 'INDIVIDUAL', rto_code: 'RJ12', response_metadata: { masked_chassis: false, masked_engine: false, masked_owner_name: false }
}

beforeEach(() => { alerts.length = 0; requests = []; saved.length = 0 })

test('API 8 can be chosen for API keys', () => {
  assert.equal(KEY_PROVIDERS.api8, 'API 8 – Surepass API')
})

test('API 8: Surepass record in the usual fields, token and id_number sent', async () => {
  reply = { status: 200, data: { success: true, status_code: 200, message_code: 'success', data: RECORD } }
  const r = await lookup('RJ12XJ1234')
  assert.equal(r.found, true)
  assert.deepEqual(r.servedBy, ['api8'])
  assert.equal(r.data.OWNER_NAME, 'RAM KUMAR')
  assert.equal(r.data.CHASI_NO, 'CH123')
  assert.equal(r.data.ENG_NO, 'EN123')
  assert.equal(r.data.MAKER_DESC, 'TATA MOTORS')
  assert.equal(r.data.INSURANCE_UPTO, '10-Jan-2027')
  assert.equal(r.data.STATE_CD, 'RJ')
  assert.equal(r.data.RTO_CD, '12')
  // Surepass's masking flags are bookkeeping; owner_entity_type is kept as an other detail
  assert.deepEqual(r.data.EXTRA_DETAILS, { 'Owner Entity Type': 'INDIVIDUAL' })
  assert.equal(requests[0].url, 'https://kyc-api.surepass.app/api/v1/rc/rc-full')
  assert.deepEqual(requests[0].body, { id_number: 'RJ12XJ1234' })
  assert.equal(requests[0].config.headers.Authorization, 'Bearer test-token')
})

test('API 8: 422 no record is a plain not found, no alert', async () => {
  reply = { status: 422, data: { success: false, status_code: 422, message: 'Verification Failed.', data: {} } }
  const r = await lookup('RJ12XJ0000')
  assert.equal(r.found, false)
  assert.equal(alerts.length, 0)
})

test('API 8: bad token (401) is unavailable with a critical alert', async () => {
  reply = { status: 401, data: { success: false, status_code: 401, message: 'Unauthorized', data: null } }
  await assert.rejects(lookup('RJ12XJ1234'), (e) => e.providerUnavailable)
  assert.equal(alerts[0].source, 'api8')
  assert.equal(alerts[0].severity, 'critical')
})

test('API 8: no credits is an INSUFFICIENT_BALANCE alert', async () => {
  reply = { status: 403, data: { success: false, status_code: 403, message: 'Insufficient credits', data: null } }
  await assert.rejects(lookup('RJ12XJ1234'), (e) => e.providerUnavailable)
  assert.equal(alerts[0].code, 'INSUFFICIENT_BALANCE')
})

test('API 8: a record for another vehicle is never shown', async () => {
  reply = { status: 200, data: { success: true, status_code: 200, data: { ...RECORD, rc_number: 'MH01AA0001' } } }
  await assert.rejects(lookup('RJ12XJ1234'), (e) => e.providerUnavailable)
  assert.equal(alerts[0].code, 'WRONG_VEHICLE')
})

test('API 8: not set up without SUREPASS_TOKEN', async () => {
  delete process.env.SUREPASS_TOKEN
  try {
    await assert.rejects(lookup('RJ12XJ1234'), (e) => e.providerUnavailable)
    assert.equal(alerts[0].code, 'NOT_SET_UP')
  } finally {
    process.env.SUREPASS_TOKEN = 'test-token'
  }
})

const FOUND = () => ({ status: 200, data: { success: true, status_code: 200, message_code: 'success', data: RECORD } })

test('API 8: HTTP 500, 502 and 503 are asked again; the record that comes next is sent, with the retries', async () => {
  reply = [httpError(500), httpError(502), httpError(503), FOUND()]
  const r = await lookup('RJ12XJ1234')
  assert.equal(r.found, true)
  assert.equal(r.data.OWNER_NAME, 'RAM KUMAR')
  assert.equal(r.retries, 3)
  assert.equal(requests.length, 4)
  assert.equal(alerts.length, 0)
})

test('API 8: no retry when the first call works', async () => {
  reply = FOUND()
  const r = await lookup('RJ12XJ1234')
  assert.equal(r.retries, 0)
  assert.equal(requests.length, 1)
})

test('API 8: a 500 inside the reply body is asked again too', async () => {
  reply = [{ status: 200, data: { success: false, status_code: 500, message: 'Internal Server Error' } }, FOUND()]
  const r = await lookup('RJ12XJ1234')
  assert.equal(r.found, true)
  assert.equal(r.retries, 1)
})

test('API 8: 500 on all 9 calls is unavailable, with 8 retries on the error', async () => {
  reply = Array.from({ length: 12 }, () => httpError(500))
  await assert.rejects(lookup('RJ12XJ1234'), (e) => e.providerUnavailable && e.retries === 8)
  assert.equal(requests.length, 9)
  assert.equal(alerts.length, 1)
})

test('API 8: other errors (504, timeout, not found) are not asked again', async () => {
  reply = [httpError(504), FOUND()]
  await assert.rejects(lookup('RJ12XJ1234'), (e) => e.providerUnavailable && !e.retries)
  assert.equal(requests.length, 1)

  requests = []
  reply = [Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' }), FOUND()]
  await assert.rejects(lookup('RJ12XJ1234'), (e) => e.providerUnavailable)
  assert.equal(requests.length, 1)

  requests = []
  reply = [{ status: 422, data: { success: false, status_code: 422, message: 'Verification Failed.', data: {} } }, FOUND()]
  const r = await lookup('RJ12XJ0000')
  assert.equal(r.found, false)
  assert.equal(requests.length, 1)
})

test('API 8: retries stop when the 22 second budget is used up', async () => {
  const realNow = Date.now
  const realPost = axios.post
  let now = 1_000_000
  Date.now = () => now
  // Each failed call takes 8 seconds: calls at 0s, 8s and 16s; at 24s nothing is left of the 22s
  axios.post = async (url, body, config) => {
    requests.push({ url, body, config })
    now += 8000
    throw httpError(502)
  }
  try {
    await assert.rejects(lookup('RJ12XJ1234'), (e) => e.providerUnavailable && e.retries === 2)
    assert.equal(requests.length, 3)
    // A retry's timeout is only the time left (22s - 16s = 6s)
    assert.equal(requests[2].config.timeout, 6000)
  } finally {
    Date.now = realNow
    axios.post = realPost
  }
})

test('API 8: every lookup is saved for the admin stats (first call vs after retries)', async () => {
  reply = [httpError(500), httpError(502), FOUND()]
  await lookup('RJ12XJ1234')
  assert.equal(saved.length, 1)
  assert.equal(saved[0].outcome, 'found')
  assert.equal(saved[0].firstOutcome, 'failed')
  assert.equal(saved[0].attempts, 3)
  assert.equal(saved[0].retries, 2)
  assert.deepEqual(saved[0].statuses, [500, 502, 200])

  saved.length = 0
  reply = { status: 422, data: { success: false, status_code: 422, message: 'Verification Failed.', data: {} } }
  await lookup('RJ12XJ0000')
  assert.equal(saved[0].outcome, 'not_found')
  assert.equal(saved[0].firstOutcome, 'not_found')
  assert.deepEqual(saved[0].statuses, [422])

  saved.length = 0
  reply = Array.from({ length: 12 }, () => httpError(500))
  await assert.rejects(lookup('RJ12XJ1234'))
  assert.equal(saved[0].outcome, 'failed')
  assert.equal(saved[0].attempts, 9)
  assert.equal(saved[0].retries, 8)
})
