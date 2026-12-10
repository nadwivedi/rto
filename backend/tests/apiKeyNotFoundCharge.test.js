// API key calls (/api/v1/vehicle-info): a "not found" answered by API 8 (Surepass) is a valid call and
// uses one call of the key's limit; a "not found" from any other API gives the call back.
// No database needed: ApiKey, ApiKeyCall and the vehicle info lookup are stubbed.
const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')

const stubModule = (rel, exports) => {
  const file = path.join(__dirname, '..', rel)
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}

let key, logged, lookupResult
const ApiKey = {
  findOne: async () => key,
  findById: async () => key,
  findOneAndUpdate: async (_q, update) => {
    if (key.callCount >= key.callLimit) return null
    key = { ...key, callCount: key.callCount + update.$inc.callCount }
    return key
  },
  findByIdAndUpdate: async (_id, update) => {
    key = { ...key, callCount: key.callCount + update.$inc.callCount }
    return key
  }
}
stubModule('models/ApiKey.js', ApiKey)
stubModule('models/ApiKeyCall.js', { create: async (entry) => logged.push(entry) })
stubModule('utils/vehicleInfoProvider.js', {
  fetchVehicleInfo: async () => lookupResult,
  cleanVehicleNumber: (v) => String(v).replace(/[\s-]/g, '').toUpperCase(),
  PROVIDERS: { api7: 'API 7', api8: 'API 8', api107: 'API 10 + API 7' },
  DEFAULT_PROVIDER: 'api7'
})

const { lookupVehicle } = require('../controllers/publicVehicleApiController')

const call = async () => {
  const res = { statusCode: 0, body: null, status(c) { this.statusCode = c; return this }, json(b) { this.body = b; return this } }
  await lookupVehicle({ headers: { 'x-api-key': 'rk_test' }, query: { vno: 'CG04AB1234' }, body: {} }, res)
  return res
}

beforeEach(() => {
  logged = []
  key = { _id: 'k1', key: 'rk_test', name: 'Test', active: true, product: 'rc', provider: 'api8', callLimit: 10, callCount: 0 }
})

test('API 8 not found -> 404, one call used and logged as charged', async () => {
  lookupResult = { found: false, message: 'Vehicle details not found.', servedBy: ['api8'] }
  const res = await call()
  assert.equal(res.statusCode, 404)
  assert.equal(key.callCount, 1)
  assert.equal(res.body.usage.used, 1)
  assert.equal(logged[0].charged, true)
})

test('API 7 not found -> 404, call given back', async () => {
  key.provider = 'api7'
  lookupResult = { found: false, message: 'Vehicle details not found.', servedBy: ['api7'] }
  const res = await call()
  assert.equal(res.statusCode, 404)
  assert.equal(key.callCount, 0)
  assert.equal(logged[0].charged, false)
})

test('API 10 + API 7 not found -> call given back', async () => {
  key.provider = 'api107'
  lookupResult = { found: false, message: 'Vehicle details not found.', servedBy: ['api10', 'api7'] }
  await call()
  assert.equal(key.callCount, 0)
})

test('API 8 key with no calls left -> refused before asking API 8', async () => {
  key.callCount = 10
  lookupResult = { found: false, message: 'x', servedBy: ['api8'] }
  const res = await call()
  assert.equal(res.statusCode, 403)
  assert.equal(key.callCount, 10)
})
