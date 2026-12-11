// API console keys on /api/v1: live keys paid from the console user's balance at their rate, sandbox keys
// paid with sandbox credits and answered with sample data. Models and the vehicle lookup are stubbed.
const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')

const stubModule = (rel, exports) => {
  const file = path.join(__dirname, '..', rel)
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}
// A query result that works with .lean() / .catch() / await
const q = (value) => {
  const p = Promise.resolve(value)
  return { lean: () => q(value), catch: (f) => p.catch(f), then: (a, b) => p.then(a, b) }
}

let keyDoc
let owner
let lookups
let lookupResult
const calls = []

stubModule('models/ApiKey.js', {
  findOne: async ({ key }) => (keyDoc && keyDoc.key === key ? keyDoc : null),
  findById: async () => keyDoc,
  updateOne: () => q({}),
  findOneAndUpdate: async () => null,
  findByIdAndUpdate: async () => keyDoc
})
stubModule('models/ApiKeyCall.js', { create: async (row) => { calls.push(row) } })
// Applies the filters the controller uses: status, sandboxCredits $gt, balance $gte
const matches = (filter) =>
  owner &&
  (!filter.status || owner.status === filter.status) &&
  (!filter.sandboxCredits || owner.sandboxCredits > filter.sandboxCredits.$gt) &&
  (!filter.balance || owner.balance >= filter.balance.$gte)
const inc = (update) => {
  for (const [k, v] of Object.entries(update.$inc)) owner[k] = Math.round((owner[k] + v) * 100) / 100
  return { ...owner }
}
stubModule('models/ConsoleUser.js', {
  findById: () => q(owner ? { ...owner } : null),
  findOneAndUpdate: (filter, update) => q(matches(filter) ? inc(update) : null),
  findByIdAndUpdate: (id, update) => q(inc(update))
})
stubModule('utils/vehicleInfoProvider.js', {
  fetchVehicleInfo: async (vno) => { lookups.push(vno); return lookupResult },
  fetchChassisInfo: async () => { throw new Error('not used') },
  cleanVehicleNumber: (v) => String(v || '').replace(/[\s-]/g, '').toUpperCase(),
  cleanChassisNumber: (v) => String(v || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase(),
  cleanEngineNumber: (v) => String(v || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase(),
  chassisNeedsEngine: () => true,
  chassisProvider: () => 'api4',
  PROVIDERS: { api7: 'API 7' },
  DEFAULT_PROVIDER: 'api7'
})

const { lookupVehicle, lookupChassis } = require('../controllers/publicVehicleApiController')

const call = (handler, query) =>
  new Promise((resolve) => {
    const res = { statusCode: 200, status (c) { this.statusCode = c; return this }, json (body) { resolve({ statusCode: this.statusCode, body }) } }
    handler({ headers: { 'x-api-key': keyDoc.key }, query, body: {} }, res)
  })

const FOUND = { found: true, data: { REGN_NO: 'CG04AB1234', OWNER_NAME: 'X', MAKER_DESC: 'M', MAKER_MODEL: 'Y' }, charged: true, servedBy: ['api7'] }

beforeEach(() => {
  calls.length = 0
  lookups = []
  lookupResult = FOUND
  owner = { _id: 'u1', status: 'active', balance: 10, sandboxCredits: 2, rates: { rc: 2.5, chassis: 4 } }
  keyDoc = { _id: 'k1', key: 'rts_live', product: 'rc', active: true, consoleUserId: 'u1', callLimit: 0, callCount: 0 }
})

test('live console key: a found vehicle takes the rate from the balance, with a transaction id', async () => {
  const res = await call(lookupVehicle, { vno: 'CG04AB1234' })
  assert.equal(res.statusCode, 200)
  assert.equal(owner.balance, 7.5)
  assert.match(res.body.transactionId, /^TXN\d{14}[0-9A-F]{6}$/)
  assert.deepEqual(res.body.usage, { rate: 2.5, charge: 2.5, balance: 7.5 })
  assert.equal(calls[0].transactionId, res.body.transactionId)
  assert.equal(calls[0].charge, 2.5)
  assert.equal(calls[0].balanceAfter, 7.5)
  assert.equal(calls[0].consoleUserId, 'u1')
  assert.equal(calls[0].sandbox, false)
})

test('live console key: not found is free', async () => {
  lookupResult = { found: false, message: 'Vehicle details not found.', servedBy: ['api7'] }
  const res = await call(lookupVehicle, { vno: 'CG04AB1234' })
  assert.equal(res.statusCode, 404)
  assert.equal(owner.balance, 10)
  assert.equal(res.body.usage.charge, 0)
  assert.equal(calls[0].charge, 0)
})

test('live console key: low balance is a 402 and no lookup', async () => {
  owner.balance = 2
  const res = await call(lookupVehicle, { vno: 'CG04AB1234' })
  assert.equal(res.statusCode, 402)
  assert.equal(res.body.insufficientBalance, true)
  assert.equal(lookups.length, 0)
  assert.equal(owner.balance, 2)
})

test('live console key: rate 0 means live calls are not enabled', async () => {
  owner.rates.rc = 0
  const res = await call(lookupVehicle, { vno: 'CG04AB1234' })
  assert.equal(res.statusCode, 403)
  assert.match(res.body.message, /not enabled/)
  assert.equal(lookups.length, 0)
})

test('a blocked console user is refused', async () => {
  owner.status = 'blocked'
  const res = await call(lookupVehicle, { vno: 'CG04AB1234' })
  assert.equal(res.statusCode, 403)
  assert.equal(lookups.length, 0)
})

test('sandbox key: sample data, one credit, never a real lookup', async () => {
  keyDoc = { ...keyDoc, key: 'rts_test_x', sandbox: true }
  const res = await call(lookupVehicle, { vno: 'mh12-ab-9999' })
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.sandbox, true)
  assert.equal(res.body.source, 'rtosarthi_sandbox')
  assert.equal(res.body.data.REGN_NO, 'MH12AB9999')
  assert.equal(res.body.data.STATE_CD, 'MH')
  assert.deepEqual(res.body.usage, { sandboxCredits: 1 })
  assert.equal(owner.balance, 10)
  assert.equal(lookups.length, 0)
})

test('sandbox key: the not-found test number gives the credit back; no credits left is a 403', async () => {
  keyDoc = { ...keyDoc, key: 'rts_test_x', sandbox: true }
  let res = await call(lookupVehicle, { vno: 'CG00NF0000' })
  assert.equal(res.statusCode, 404)
  assert.equal(owner.sandboxCredits, 2)
  owner.sandboxCredits = 0
  res = await call(lookupVehicle, { vno: 'CG04AB1234' })
  assert.equal(res.statusCode, 403)
  assert.equal(res.body.limitExhausted, true)
})

test('sandbox chassis key needs no engine number', async () => {
  keyDoc = { ...keyDoc, key: 'rts_test_c', sandbox: true, product: 'chassis' }
  const res = await call(lookupChassis, { chassis: 'MA3EWDE1S00999999' })
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.data.CHASI_NO, 'MA3EWDE1S00999999')
  assert.equal(res.body.matches.length, 1)
})

test('sold keys (no console user) still use their call limit and get a transaction id', async () => {
  keyDoc = { _id: 'k2', key: 'rts_sold', product: 'rc', active: true, callLimit: 0, callCount: 0 }
  const res = await call(lookupVehicle, { vno: 'CG04AB1234' })
  assert.equal(res.statusCode, 403)
  assert.equal(res.body.limitExhausted, true)
  assert.ok(res.body.transactionId)
  assert.deepEqual(res.body.usage, { limit: 0, used: 0, remaining: 0 })
})
