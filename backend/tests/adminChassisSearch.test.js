// Admin "Search RC by Chassis" (ParzivalHub). axios and the models are stubbed: no paid call, no database.
process.env.PARZIVAL_API_KEY = 'pzk_test_x'
const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')
const axios = require('axios')

const stubModule = (rel, exports) => {
  const file = path.join(__dirname, '..', rel)
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}
let rows = []
let posts = []
let answer
stubModule('models/ApiUsage.js', { findOneAndUpdate: async () => {} })
stubModule('utils/adminAlerts.js', { raiseAlert: async () => {}, autoResolveAlerts: async () => {} })
stubModule('utils/activityLog.js', { recordActivity: () => {} })
stubModule('models/AdminChassisSearch.js', {
  findOne: (q) => ({ sort: () => ({ lean: async () => rows.find((r) => r.chassisNumber === q.chassisNumber && r.result === q.result) || null }) }),
  create: async (row) => { rows.push(row); return { toObject: () => row } }
})
axios.post = async (url, body, opts) => { posts.push({ url, body, opts }); return answer() }

const { search } = require('../controllers/adminChassisSearchController')
const run = async (body) => {
  const out = { status: 200 }
  const res = { status: (s) => { out.status = s; return res }, json: (b) => { out.body = b } }
  // These tests are about ParzivalHub; the Nikhil API (the default) is tested in chassisNikhil.test.js
  await search({ body: { provider: 'api3', ...body }, admin: {} }, res)
  return out
}
test('without a provider the search goes to the Nikhil API, not ParzivalHub', async () => {
  let got = null
  const get = axios.get
  axios.get = async (url, config) => { got = { url, config }; return { status: 200, data: '{"REGN_NO":"Vehicle Details not Found","_usage":{"total_limit":4,"used":2,"remaining":2}}' } }
  try {
    const out = { status: 200 }
    const res = { status: (s) => { out.status = s; return res }, json: (b) => { out.body = b } }
    await search({ body: { chassis: 'MA3EWDE1S00999999' }, admin: {} }, res)
    assert.equal(got.url, 'https://openxx.online/rtosathi1/api.php')
    assert.equal(out.body.data.provider, 'api1')
    assert.equal(out.body.data.result, 'not_found')
    assert.deepEqual(out.body.data.usage, { totalLimit: 4, used: 2, remaining: 2 })
  } finally {
    axios.get = get
  }
})

const FOUND = '{"success":true,"status":"found","data":{"registration_number":"CG04AB1234","owner_name":"RAM","new.field":1},"meta":{"charged":25}}'

beforeEach(() => {
  rows = []
  posts = []
  answer = () => ({ status: 200, data: FOUND })
})

test('sends the cleaned chassis number once and keeps the exact reply', async () => {
  const { body } = await run({ chassis: 'ma3 ewde1-s00123456' })
  assert.equal(posts.length, 1)
  assert.equal(posts[0].url, 'https://api.parzivalhub.com/v1/chassis-to-rc')
  assert.deepEqual(posts[0].body, { chassis_number: 'MA3EWDE1S00123456' })
  assert.equal(body.data.replyText, FOUND)
  assert.equal(body.data.result, 'found')
  assert.equal(body.data.charged, 25)
  assert.equal(body.data.registrationNumber, 'CG04AB1234')
})

test('a chassis already found is not paid for again unless forced', async () => {
  await run({ chassis: 'MA3EWDE1S00123456' })
  const again = await run({ chassis: 'MA3EWDE1S00123456' })
  assert.equal(again.body.saved, true)
  assert.equal(posts.length, 1)
  await run({ chassis: 'MA3EWDE1S00123456', force: true })
  assert.equal(posts.length, 2)
})

test('a double click pays once', async () => {
  const [a, b] = await Promise.all([run({ chassis: 'MA3EWDE1S00123456' }), run({ chassis: 'MA3EWDE1S00123456' })])
  assert.deepEqual([a.status, b.status].sort(), [200, 409])
  assert.equal(posts.length, 1)
})

test('not found, refused, 502 and timeout: shown as sent, never retried', async () => {
  const err = (code) => JSON.stringify({ success: false, error: { code, message: 'why' } })
  for (const [status, code, result] of [[404, 'RECORD_NOT_FOUND', 'not_found'], [404, 'API_NOT_FOUND', 'failed'], [402, 'INSUFFICIENT_BALANCE', 'failed'], [502, 'UPSTREAM_ERROR', 'failed']]) {
    posts = []
    answer = () => ({ status, data: err(code) })
    const { body } = await run({ chassis: 'MA3EWDE1S00123456' })
    assert.equal(body.data.result, result)
    assert.equal(body.data.replyText, err(code))
    assert.equal(posts.length, 1)
  }
  posts = []
  answer = () => { throw Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }) }
  const { body } = await run({ chassis: 'MA3EWDE1S00123456' })
  assert.equal(body.data.result, 'failed')
  assert.equal(posts.length, 1)
})

test('a bad chassis number makes no call', async () => {
  assert.equal((await run({ chassis: 'A1' })).status, 400)
  assert.equal(posts.length, 0)
})
