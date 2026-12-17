// Needs a local MongoDB (uses a throwaway database). Run: node --test tests/
const { test, before, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const mongoose = require('mongoose')
const Fitness = require('../models/Fitness')
const NationalPermit = require('../models/NationalPermit')
const Lead = require('../models/Lead')
const RenewalLost = require('../models/RenewalLost')
const VehicleSearchHistory = require('../models/VehicleSearchHistory')
const { getRenewals, markLost, reopen } = require('../controllers/renewalController')

const DB = 'mongodb://127.0.0.1:27017/rto_renewals_test'
const uid = new mongoose.Types.ObjectId()
const TODAY = '2026-12-17'

const call = async (handler, { query = {}, body = {}, id = uid } = {}) => {
  const out = {}
  const res = { status(code) { out.code = code; return this }, json(data) { Object.assign(out, data); return this } }
  await handler({ user: { id: String(id) }, query: { today: TODAY, ...query }, body: { today: TODAY, ...body } }, res)
  return out
}
const list = (status, query = {}) => call(getRenewals, { query: { status, ...query } })
const fitness = (vehicleNumber, validTo, extra = {}) => Fitness.collection.insertOne({
  userId: uid, vehicleNumber, validTo, ownerName: 'Ravi Kumar', mobileNumber: '9876543210', isRenewed: false, createdAt: new Date('2026-12-10'), ...extra
})

before(async () => {
  await mongoose.connect(DB, { serverSelectionTimeoutMS: 3000 })
  await mongoose.connection.dropDatabase()
})
after(async () => {
  await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})
beforeEach(() => Promise.all([Fitness, NationalPermit, Lead, RenewalLost, VehicleSearchHistory].map((m) => m.deleteMany({}))))

test('splits into soon and overdue, nearest first; expiring today is soon', async () => {
  await fitness('CG01AA0001', '10-01-2027')
  await fitness('CG01AA0002', '17-12-2026')
  await fitness('CG01AA0003', '16-12-2026')
  await fitness('CG01AA0004', '01-06-2027') // outside 30 days
  const soon = await list('soon')
  assert.deepEqual(soon.data.map((r) => r.vehicleNumber), ['CG01AA0002', 'CG01AA0001'])
  assert.deepEqual(soon.counts, { soon: 2, overdue: 1, renewed: 0, lost: 0, opportunity: 0 })
  assert.equal((await list('soon', { days: 'any' })).counts.soon, 3)
})

test('a later record makes the old one renewed, whatever the number spacing', async () => {
  await fitness('CG01AA0001', '10-12-2026')
  await fitness('CG 01 AA 0001', '10-12-2027', { createdAt: new Date('2026-12-12') })
  const { data, counts } = await list('renewed')
  assert.equal(counts.overdue, 0)
  assert.equal(data.length, 1)
  assert.equal(data[0].renewedTo, '2027-12-10')
  assert.equal(data[0].renewedOn, '2026-12-12')
})

test('National Permit parts are tracked separately', async () => {
  const base = { userId: uid, vehicleNumber: 'CG01AA0001', permitHolder: 'A', partAValidTo: '01-01-2030' }
  await NationalPermit.collection.insertMany([
    { ...base, partBValidTo: '01-12-2026', isRenewed: true, createdAt: new Date('2025-12-01') },
    { ...base, partBValidTo: '01-12-2027', isRenewed: false, createdAt: new Date('2026-12-01') }
  ])
  const renewed = await list('renewed', { days: 'any' })
  assert.deepEqual(renewed.data.map((r) => r.type), ['nationalPermitB'])
  assert.deepEqual((await list('soon', { days: 'any' })).data.map((r) => r.type).sort(), ['nationalPermitA', 'nationalPermitB'])
})

test('mark lost, reopen, and renewed beats lost', async () => {
  await fitness('CG01AA0001', '10-12-2026')
  const { key } = (await list('overdue')).data[0]
  assert.equal((await call(markLost, { body: { key }, id: new mongoose.Types.ObjectId() })).code, 404)
  assert.equal((await call(markLost, { body: { key, reason: 'Done elsewhere' } })).code, 200)
  const lost = await list('lost')
  assert.equal(lost.data[0].lostReason, 'Done elsewhere')
  assert.equal(lost.counts.overdue, 0)
  assert.equal((await call(reopen, { body: { key } })).code, 200)
  assert.equal((await list('overdue')).data.length, 1)
  await call(markLost, { body: { key } })
  await fitness('CG01AA0001', '10-12-2027')
  const after = (await list('lost')).counts
  assert.equal(after.lost, 0)
  assert.equal(after.renewed, 1)
})

test('opportunities: RC searches and leads for documents we never did', async () => {
  await fitness('CG01AA0001', '10-12-2027')
  await VehicleSearchHistory.create([
    { userId: uid, vehicleNumber: 'CG01AA0001', fitnessUpto: '20-Dec-2026', insuranceUpto: '25-Dec-2026' },
    { userId: uid, vehicleNumber: 'CG01AA0002', pucUpto: '20-Dec-2026', taxUpto: 'LTT', insuranceUpto: '21-Dec-2026' }
  ])
  await Lead.create([
    { userId: uid, name: 'L1', vehicleNumber: 'CG01AA0002', leadType: 'PUC', expiryDate: '2026-12-20' },
    { userId: uid, name: 'L2', vehicleNumber: 'CG01AA0002', leadType: 'Insurance', status: 'lost', lostReason: 'Price too high', statusChangedAt: new Date('2026-12-15') }
  ])
  const { data, counts } = await list('opportunity')
  assert.deepEqual(data.map((r) => `${r.source}:${r.type}:${r.vehicleNumber}`), ['lead:puc:CG01AA0002', 'search:insurance:CG01AA0001'])
  assert.equal(counts.lost, 1)
})

test('filters by type and search, and pages', async () => {
  for (let i = 1; i <= 12; i++) await fitness(`CG01AA${String(i).padStart(4, '0')}`, '20-12-2026')
  const second = await list('soon', { page: '2' })
  assert.equal(second.data.length, 2)
  assert.deepEqual(second.pagination, { page: 2, pages: 2, total: 12, limit: 10 })
  assert.equal((await list('soon', { types: 'puc,gps' })).counts.soon, 0)
  assert.equal((await list('soon', { search: 'cg 01 aa 0003' })).counts.soon, 1)
})
