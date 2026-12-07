// Activity Center, user-wise: GET /api/admin/audit/users/:id. Models are stubbed in memory.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')
const mongoose = require('mongoose')

const stubModule = (rel, exports) => {
  const file = path.join(__dirname, '..', rel)
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}
const id = () => new mongoose.Types.ObjectId()
const matches = (doc, q) =>
  Object.entries(q).every(([k, cond]) => {
    if (k === '$or') return cond.some((c) => matches(doc, c))
    const v = doc[k]
    if (cond && typeof cond === 'object' && cond.$in) return cond.$in.map(String).includes(String(v))
    return String(v) === String(cond)
  })
const model = (docs) => ({
  find (q = {}) {
    const out = docs.filter((d) => matches(d, q))
    const chain = { select: () => chain, sort: () => chain, limit: () => chain, lean: async () => out }
    return chain
  },
  findById (docId) {
    const doc = docs.find((d) => String(d._id) === String(docId)) || null
    const chain = { select: () => chain, lean: async () => doc }
    return chain
  }
})
const at = (day) => new Date(`2026-11-${day}T10:00:00+05:30`)

const user = { _id: id(), name: 'Ravi Transport', mobile1: '9000000001', createdAt: at('01') }
const loggedSale = { _id: id(), type: 'sale', product: 'rc', userId: user._id, quantity: 100, rate: 2, amount: 200, paidAmount: 150, date: at('05') }
const oldSale = { _id: id(), type: 'sale', product: 'hsrp', userId: user._id, quantity: 50, rate: 1, amount: 50, date: at('03') }
const key = { _id: id(), name: 'Fleet App', product: 'rc', userId: user._id, createdAt: at('06') }
const keySale = { _id: id(), apiKeyId: key._id, quantity: 1000, rate: 0.5, amount: 500, paidAmount: 500, date: at('07') }
const logs = [
  { _id: id(), action: 'update', entity: 'user', entityId: String(user._id), summary: 'Updated user Ravi Transport', createdAt: at('08') },
  { _id: id(), action: 'create', entity: 'api_credit', entityId: String(loggedSale._id), summary: 'Sold 100 RC API calls to Ravi Transport', createdAt: at('05') },
  // Another user's row: not shown
  { _id: id(), action: 'update', entity: 'user', entityId: String(id()), summary: 'Someone else', createdAt: at('08') }
]

stubModule('models/User.js', model([user]))
stubModule('models/ActivityLog.js', model(logs))
stubModule('models/ApiCreditTransaction.js', model([loggedSale, oldSale]))
stubModule('models/ApiKey.js', model([key]))
stubModule('models/ApiKeySale.js', model([keySale]))
stubModule('models/FitnessWork.js', model([]))
stubModule('utils/errorLogger.js', { logError: (e) => { throw e } })

const { getUserActivity } = require('../controllers/adminAuditController')
const call = async (params) => {
  let out
  const res = { status (s) { this.code = s; return this }, json (b) { out = { code: this.code || 200, ...b } } }
  await getUserActivity({ params, query: {} }, res)
  return out
}

test('one user: log rows and records (created, bought, API keys), newest first, without others', async () => {
  const r = await call({ id: String(user._id) })
  assert.equal(r.success, true)
  const summaries = r.data.items.map((i) => i.summary)
  assert.deepEqual(summaries, [
    'Updated user Ravi Transport',
    'Bought 1000 API calls on key "Fleet App" @ ₹0.5 (₹500, paid ₹500)',
    'API key "Fleet App" created',
    'Sold 100 RC API calls to Ravi Transport',
    'Bought 50 HSRP API calls @ ₹1 (₹50, paid ₹50)',
    'Account created: Ravi Transport (9000000001)'
  ])
  // The logged sale is not listed twice
  assert.equal(r.data.items.filter((i) => i.entity === 'api_credit').length, 2)
  assert.deepEqual(r.data.items.map((i) => i.category), ['edited', 'purchase', 'created', 'purchase', 'purchase', 'created'])
  assert.equal(r.data.counts.purchase, 3)
})

test('what the user bought, by product, with paid and pending', async () => {
  const r = await call({ id: String(user._id) })
  const rc = r.data.bought.find((b) => b.label === 'RC details API calls')
  assert.deepEqual({ calls: rc.calls, amount: rc.amount, paid: rc.paid }, { calls: 100, amount: 200, paid: 150 })
  assert.equal(r.data.bought.find((b) => b.label === 'API key calls').amount, 500)
})

test('bad or unknown user', async () => {
  assert.equal((await call({ id: 'x' })).code, 400)
  assert.equal((await call({ id: String(id()) })).code, 404)
})
