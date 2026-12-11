// Chassis to RC on the Nikhil API (API 1, openxx.online/rtosathi1). No database, no network: axios,
// ApiUsage and the admin alerts are stubbed.
const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')

const alerts = []
const usage = []
const stubModule = (rel, exports) => {
  const file = path.join(__dirname, '..', rel)
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}
stubModule('models/ApiUsage.js', { findOneAndUpdate: async (q, u) => { usage.push({ provider: q.provider, ...u.$set }) } })
stubModule('utils/adminAlerts.js', { raiseAlert: async (a) => { alerts.push(a) }, autoResolveAlerts: async () => {} })

const axios = require('axios')
let reply
let requests = []
// The chassis calls ask for the reply as text
axios.get = async (url, config) => {
  requests.push({ url, config })
  if (reply instanceof Error) throw reply
  return { status: reply.status, data: typeof reply.data === 'string' ? reply.data : JSON.stringify(reply.data) }
}

const { fetchChassisInfo, searchChassisRaw, chassisProvider, chassisNeedsEngine } = require('../utils/vehicleInfoProvider')

// The real reply of the demo call (owner / mobile changed)
const FOUND = {
  REGN_NO: 'CG12BU5574', REGN_DT: '28-11-2025', REGN_UPTO: 'NA', OWNER_NAME: 'TEST OWNER', F_NAME: 'TEST FATHER',
  STATE_CD: 'Chhattisgarh', RTO_CD: 'Korba DTO', MOBILE_NO: '9999999999',
  CHASI_NO: 'ME3J3B5FMS2004994', ENG_NO: 'J3A5FMS2014671', MAKER_DESC: 'ROYAL-ENFIELD (UNIT OF EICHER LTD)',
  MAKER_MODEL: 'BULLET 350', FUEL_DESC: 'PETROL(E20)', FIT_UPTO: '27-11-2040', STATUS: 'ACTIVE',
  VEHICLE_CLASS: 'M-Cycle/Scooter', SEATING_CAPACITY: 2, CUBIC_CAPACITY: 349.34, IS_COMMERCIAL: false,
  _usage: { total_limit: 4, used: 2, remaining: 2 }
}
const CHASSIS = 'ME3J3B5FMS2004994'

beforeEach(() => { alerts.length = 0; usage.length = 0; requests = [] })

test('a key can choose the Nikhil API; it needs no engine number', () => {
  assert.equal(chassisProvider('api1'), 'api1')
  assert.equal(chassisNeedsEngine('api1'), false)
  assert.equal(chassisProvider('nonsense'), chassisProvider())
})

test('found: calls rtosathi1 with key and chassis, our reply format, own usage row', async () => {
  reply = { status: 200, data: FOUND }
  const r = await fetchChassisInfo(CHASSIS, { provider: 'api1' })
  assert.equal(requests[0].url, 'https://openxx.online/rtosathi1/api.php')
  assert.deepEqual(requests[0].config.params, { key: 'xxnxxxxx80000', chassis: CHASSIS })
  assert.equal(r.found, true)
  assert.equal(r.provider, 'api1')
  const v = r.data.matches[0]
  assert.equal(v.REGN_NO, 'CG12BU5574')
  assert.equal(v.REGN_DT, '28-Nov-2025')
  assert.equal(v.STATE_CD, 'CG')
  assert.equal(v.RTO_CD, '12')
  assert.equal(v.REGISTERED_AT, 'Korba DTO')
  assert.equal(v.IS_COMMERCIAL, 'FALSE')
  assert.equal(v.REGN_UPTO, 'NA')
  assert.equal(v._usage, undefined)
  assert.deepEqual(usage.map((u) => [u.provider, u.totalLimit, u.used, u.remaining]), [['nikhilapi1chassis', 4, 2, 2]])
  assert.equal(alerts.length, 1, 'only 2 calls left: low-calls alert')
  assert.match(alerts[0].title, /Chassis to RC \(Nikhil API\)/)
})

test('not found reply is not found, not an error', async () => {
  reply = { status: 200, data: { REGN_NO: 'Vehicle Details not Found', _usage: { total_limit: 40, used: 3, remaining: 37 } } }
  const r = await fetchChassisInfo(CHASSIS, { provider: 'api1' })
  assert.equal(r.found, false)
  assert.match(r.message, /No vehicle found/)
})

test('a refusal without REGN_NO raises an alert and is unavailable', async () => {
  reply = { status: 200, data: { error: 'Limit exhausted', _usage: { total_limit: 4, used: 4, remaining: 0 } } }
  await assert.rejects(fetchChassisInfo(CHASSIS, { provider: 'api1' }), (e) => e.providerUnavailable === true)
  assert.ok(alerts.some((a) => a.code === 'DAILY_LIMIT_REACHED'))
})

test('admin raw search keeps the exact reply and the limits', async () => {
  reply = { status: 200, data: FOUND }
  const r = await searchChassisRaw(CHASSIS)
  assert.equal(r.provider, 'api1')
  assert.equal(r.result, 'found')
  assert.equal(r.registrationNumber, 'CG12BU5574')
  assert.equal(r.ownerName, 'TEST OWNER')
  assert.deepEqual(r.usage, { totalLimit: 4, used: 2, remaining: 2 })
  assert.deepEqual(JSON.parse(r.replyText), FOUND)
})

test('admin raw search: no answer is failed, not thrown', async () => {
  reply = Object.assign(new Error('timeout'), { code: 'ECONNABORTED' })
  const r = await searchChassisRaw(CHASSIS)
  assert.equal(r.result, 'failed')
  assert.match(r.message, /Nikhil API/)
})
