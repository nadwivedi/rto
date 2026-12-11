// API 1 (Nikhil API, openxx.online). No database, no network: axios, ApiUsage and the admin alerts are stubbed.
const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')

const alerts = []
const usage = []
const stubModule = (rel, exports) => {
  const file = path.join(__dirname, '..', rel)
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}
stubModule('models/ApiUsage.js', { findOneAndUpdate: async (q, u) => { usage.push(u.$set) } })
stubModule('utils/adminAlerts.js', { raiseAlert: async (a) => { alerts.push(a) }, autoResolveAlerts: async () => {} })

const axios = require('axios')
let reply
let requests = []
axios.get = async (url, config) => {
  requests.push({ url, config })
  if (reply instanceof Error) throw reply
  return reply
}

const { fetchVehicleInfo, KEY_PROVIDERS, PROVIDERS } = require('../utils/vehicleInfoProvider')
const lookup = (vno) => fetchVehicleInfo(vno, { provider: 'api1' })

// The real reply of the demo call (owner / mobile changed)
const FOUND = {
  REGN_NO: 'CG12BU5574', REGN_DT: '28-11-2025', REGN_UPTO: 'NA', OWNER_NAME: 'TEST OWNER', F_NAME: 'TEST FATHER',
  STATE_CD: 'Chhattisgarh', RTO_CD: 'Korba DTO', PRESENT_ADDRESS: 'NA', MOBILE_NO: '9999999999',
  CHASI_NO: 'ME3J3B5FMS2004994', ENG_NO: 'J3A5FMS2014671', MAKER_DESC: 'ROYAL-ENFIELD (UNIT OF EICHER LTD)',
  MAKER_MODEL: 'BULLET 350', BODY_TYPE_DESC: 'SOLO WITH PILLION (MOTORCYCLE)', FUEL_DESC: 'PETROL(E20)',
  COLOR: 'BATTALION BLACK', FIT_UPTO: '27-11-2040', INSURANCE_UPTO: 'NA', REGISTERED_AT: 'NA', STATUS: 'ACTIVE',
  VEHICLE_CLASS: 'M-Cycle/Scooter', VEHICLE_CATEGORY: '2WN', SEATING_CAPACITY: 2, SLEEPER_CAPACITY: 0,
  OWNER_SERIAL_NO: 1, LADEN_WEIGHT: '375', CUBIC_CAPACITY: 349.34, FUEL_NORMS: 'BHARAT STAGE VI', IS_COMMERCIAL: false,
  _usage: { total_limit: 20, used: 2, remaining: 18 }
}

beforeEach(() => { alerts.length = 0; usage.length = 0; requests = [] })

test('API 1 can be chosen for API keys and users', () => {
  assert.equal(KEY_PROVIDERS.api1, 'API 1 – Nikhil API')
  assert.equal(PROVIDERS.api1, 'API 1 – Nikhil API')
})

test('calls the fixed URL with key and vno', async () => {
  reply = { status: 200, data: FOUND }
  await lookup('CG12BU5574')
  assert.equal(requests[0].url, 'https://openxx.online/rtosathi/api.php')
  assert.deepEqual(requests[0].config.params, { key: 'xxnxxxxx8000', vno: 'CG12BU5574' })
})

test('found: our reply format, dates / state / RTO like the other APIs', async () => {
  reply = { status: 200, data: FOUND }
  const r = await lookup('CG12BU5574')
  assert.equal(r.found, true)
  assert.deepEqual(r.servedBy, ['api1'])
  assert.equal(r.data.REGN_NO, 'CG12BU5574')
  assert.equal(r.data.OWNER_NAME, 'TEST OWNER')
  assert.equal(r.data.MOBILE_NO, '9999999999')
  assert.equal(r.data.REGN_DT, '28-Nov-2025')
  assert.equal(r.data.FIT_UPTO, '27-Nov-2040')
  assert.equal(r.data.STATE_CD, 'CG')
  assert.equal(r.data.RTO_CD, '12')
  assert.equal(r.data.REGISTERED_AT, 'Korba DTO')
  assert.equal(r.data.CURRENTADD_STATENAME, 'Chhattisgarh')
  assert.equal(r.data.IS_COMMERCIAL, 'FALSE')
  assert.equal(r.data.SEATING_CAPACITY, '2')
  assert.equal(r.data.INSURANCE_UPTO, 'NA')
  assert.equal(r.data._usage, undefined)
  assert.equal(usage[0].remaining, 18)
  assert.equal(usage[0].totalLimit, 20)
  assert.equal(alerts.length, 0)
})

test('not found reply is "not found", no alert', async () => {
  reply = { status: 200, data: { REGN_NO: 'Vehicle Details not Found', _usage: { total_limit: 20, used: 2, remaining: 18 } } }
  const r = await lookup('CG04AB1234')
  assert.equal(r.found, false)
  assert.match(r.message, /not found/)
  assert.equal(alerts.length, 0)
})

test('calls running low raise an alert', async () => {
  reply = { status: 200, data: { ...FOUND, _usage: { total_limit: 20, used: 17, remaining: 3 } } }
  const r = await lookup('CG12BU5574')
  assert.equal(r.found, true)
  assert.equal(alerts[0].key, 'api1:low-balance')
})

test('a refusal (no REGN_NO) is "unavailable" with an admin alert', async () => {
  reply = { status: 200, data: { error: 'Limit exceeded', _usage: { total_limit: 20, used: 20, remaining: 0 } } }
  await assert.rejects(lookup('CG12BU5574'), (err) => err.providerUnavailable === true)
  assert.ok(alerts.some((a) => a.key === 'api1:error:DAILY_LIMIT_REACHED'))
})

test('another vehicle\'s details are never sent', async () => {
  reply = { status: 200, data: { ...FOUND, REGN_NO: 'CG12BU0000' } }
  await assert.rejects(lookup('CG12BU5574'), (err) => err.providerUnavailable === true)
})

test('network failure is "unavailable"', async () => {
  reply = Object.assign(new Error('timeout'), { code: 'ECONNABORTED' })
  await assert.rejects(lookup('CG12BU5574'), (err) => err.providerUnavailable === true)
})
