// Order Book: an order holds work (PUC, fitness, tax ...) for one vehicle.
// Work goes pending -> dispatched -> done; done work is added to its own section with the order number.
// Orders are real mongoose documents kept in memory; sections are stubbed.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')
const mongoose = require('mongoose')

const stubModule = (rel, exports) => {
  const file = path.join(__dirname, '..', rel)
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}

const RealOrder = require('../models/Order')
const orders = []
const keep = (doc) => {
  doc.save = async () => { await doc.validate(); return doc }
  orders.push(doc)
  return doc
}
stubModule('models/Order.js', {
  create: async (data) => { const doc = new RealOrder(data); await doc.validate(); return keep(doc) },
  findOne: async (q) => orders.find((o) => String(o._id) === String(q._id) && String(o.userId) === String(q.userId)) || null
})

let seq = 0
stubModule('models/OrderCounter.js', { findOneAndUpdate: async () => ({ seq: ++seq }) })

const userId = new mongoose.Types.ObjectId()
const party = { _id: new mongoose.Types.ObjectId(), userId, partyName: 'Sharma Roadlines' }
stubModule('models/Party.js', {
  findOne: (q) => {
    const found = String(q._id) === String(party._id) && String(q.userId) === String(userId) ? party : null
    const chain = { select: () => chain, lean: async () => found }
    return chain
  }
})

const sectionUpdates = []
const sectionModel = (name) => ({ updateOne: async (q, u) => { sectionUpdates.push({ name, q, u }) } })
for (const m of ['Puc', 'Fitness', 'Tax', 'Insurance', 'Gps']) stubModule(`models/${m}.js`, sectionModel(m))

const created = []
const sectionCreate = (name, reply) => async (req, res) => {
  created.push({ name, body: req.body, user: req.user })
  if (reply) return res.status(reply.status).json(reply.body)
  res.status(201).json({ success: true, data: { _id: new mongoose.Types.ObjectId(), ...req.body } })
}
stubModule('controllers/pucController.js', { createPuc: sectionCreate('puc') })
stubModule('controllers/fitnessController.js', { createFitness: sectionCreate('fitness') })
stubModule('controllers/taxController.js', { createTax: sectionCreate('tax') })
stubModule('controllers/insuranceController.js', {
  createInsurance: sectionCreate('insurance', { status: 400, body: { success: false, message: 'Vehicle CG04AB1234 already has an active insurance policy' } })
})
stubModule('controllers/gpsController.js', { createGps: sectionCreate('gps') })

const ctrl = require('../controllers/orderController')

const call = async (fn, { body = {}, params = {}, query = {} } = {}) => {
  let out
  const res = { status (s) { this.code = s; return this }, json (b) { out = { code: this.code || 200, ...b } } }
  await fn({ user: { id: String(userId) }, body, params, query }, res)
  return out
}

const newOrder = () => call(ctrl.createOrder, {
  body: {
    partyId: String(party._id),
    vehicleNumber: 'cg04 ab-1234',
    ownerName: 'Ramesh Sharma',
    mobileNumber: '9000000001',
    orderDate: '01-12-2026',
    received: 2500,
    items: [
      { type: 'puc', amount: 1000 },
      { type: 'fitness', amount: 2000 },
      { type: 'tax', amount: 1000 },
      { type: 'other', label: 'NOC', amount: 1000 }
    ]
  }
})

test('create: running order number, party name, totals, all work pending', async () => {
  const r = await newOrder()
  assert.equal(r.code, 201)
  assert.equal(r.data.orderNumber, 'ORD-0001')
  assert.equal(r.data.vehicleNumber, 'CG04AB1234')
  assert.equal(r.data.partyName, 'Sharma Roadlines')
  assert.equal(r.data.totalAmount, 5000)
  assert.equal(r.data.due, 2500)
  assert.equal(r.data.status, 'pending')
  assert.deepEqual(r.data.itemCounts, { pending: 4, dispatched: 0, done: 0 })

  const second = await newOrder()
  assert.equal(second.data.orderNumber, 'ORD-0002')
})

test('create: checks items, other-work name and received amount', async () => {
  const noItems = await call(ctrl.createOrder, { body: { vehicleNumber: 'CG04AB1234', items: [] } })
  assert.equal(noItems.code, 400)
  const otherNoName = await call(ctrl.createOrder, { body: { vehicleNumber: 'CG04AB1234', items: [{ type: 'other', amount: 100 }] } })
  assert.match(otherNoName.message, /name of the work/)
  const tooMuch = await call(ctrl.createOrder, { body: { vehicleNumber: 'CG04AB1234', received: 600, items: [{ type: 'puc', amount: 500 }] } })
  assert.equal(tooMuch.code, 400)
  const noVehicle = await call(ctrl.createOrder, { body: { items: [{ type: 'puc', amount: 500 }] } })
  assert.equal(noVehicle.code, 400)
})

test('dispatch, then back to pending', async () => {
  const { data: order } = await newOrder()
  const puc = order.items[0]
  const sent = await call(ctrl.setDispatch, { params: { id: String(order._id), itemId: String(puc._id) }, body: { dispatchDate: '02-12-2026', note: 'Sent with Raju' } })
  assert.equal(sent.code, 200)
  assert.equal(sent.data.items[0].status, 'dispatched')
  assert.equal(sent.data.items[0].dispatchDate, '02-12-2026')
  assert.equal(sent.data.status, 'in_progress')

  const back = await call(ctrl.setDispatch, { params: { id: String(order._id), itemId: String(puc._id) }, body: { dispatched: false } })
  assert.equal(back.data.items[0].status, 'pending')
  assert.equal(back.data.status, 'pending')
})

test('done: adds the PUC record with the order number and uses received money as paid', async () => {
  const { data: order } = await newOrder()
  const [puc, fitness, tax, other] = order.items
  const params = (item) => ({ id: String(order._id), itemId: String(item._id) })

  const missing = await call(ctrl.markDone, { params: params(puc), body: { validFrom: '05-12-2026' } })
  assert.equal(missing.code, 400)

  created.length = 0
  sectionUpdates.length = 0
  const r = await call(ctrl.markDone, { params: params(puc), body: { validFrom: '05-12-2026', validTo: '04-06-2027' } })
  assert.equal(r.code, 200)
  assert.equal(created[0].name, 'puc')
  assert.equal(created[0].body.vehicleNumber, 'CG04AB1234')
  assert.equal(created[0].body.ownerName, 'Ramesh Sharma')
  assert.equal(created[0].body.partyId, String(party._id))
  assert.equal(created[0].body.validTo, '04-06-2027')
  assert.deepEqual([created[0].body.totalFee, created[0].body.paid, created[0].body.balance], [1000, 1000, 0])
  assert.equal(sectionUpdates[0].name, 'Puc')
  assert.deepEqual(sectionUpdates[0].u.$set.orderNumber, order.orderNumber)
  assert.equal(r.data.items[0].status, 'done')
  assert.equal(r.data.items[0].recordModel, 'Puc')
  assert.equal(r.data.receivedLeft, 1500)

  // Fitness gets the remaining ₹1500 of the ₹2500 received; ₹500 stays as its balance
  await call(ctrl.markDone, { params: params(fitness), body: { validFrom: '05-12-2026', validTo: '04-12-2027' } })
  assert.deepEqual([created[1].body.totalFee, created[1].body.paid, created[1].body.balance], [2000, 1500, 500])

  // Road tax uses the tax field names
  await call(ctrl.markDone, { params: params(tax), body: { validFrom: '05-12-2026', validTo: '04-12-2027', receiptNo: 'R-77' } })
  assert.equal(created[2].name, 'tax')
  assert.deepEqual([created[2].body.totalAmount, created[2].body.paidAmount, created[2].body.balanceAmount], [1000, 0, 1000])
  assert.equal(created[2].body.taxTo, '04-12-2027')
  assert.equal(created[2].body.receiptNo, 'R-77')

  // Other work needs no dates and makes no section record
  const last = await call(ctrl.markDone, { params: params(other), body: {} })
  assert.equal(created.length, 3)
  assert.equal(last.data.status, 'completed')

  const again = await call(ctrl.markDone, { params: params(puc), body: { validFrom: '05-12-2026', validTo: '04-06-2027' } })
  assert.equal(again.code, 400)
})

test('done: a section that refuses (active insurance) leaves the work not done', async () => {
  const r0 = await call(ctrl.createOrder, { body: { vehicleNumber: 'CG04AB1234', items: [{ type: 'insurance', amount: 8000 }] } })
  const item = r0.data.items[0]
  const r = await call(ctrl.markDone, { params: { id: String(r0.data._id), itemId: String(item._id) }, body: { validFrom: '05-12-2026', validTo: '04-12-2027', policyNumber: 'P1' } })
  assert.equal(r.code, 400)
  assert.match(r.message, /active insurance/)
  const order = orders.find((o) => String(o._id) === String(r0.data._id))
  assert.equal(order.items[0].status, 'pending')
})

test('done: rejects a document that is not PDF or image', async () => {
  const r0 = await call(ctrl.createOrder, { body: { vehicleNumber: 'CG04AB1234', items: [{ type: 'other', label: 'Transfer', amount: 500 }] } })
  const r = await call(ctrl.markDone, {
    params: { id: String(r0.data._id), itemId: String(r0.data.items[0]._id) },
    body: { documentBase64: 'data:text/html;base64,PGgxPg==' }
  })
  assert.equal(r.code, 400)
})

test('edit: finished work cannot be removed or re-priced; received not below money already used', async () => {
  const { data: order } = await newOrder()
  const [puc] = order.items
  await call(ctrl.markDone, { params: { id: String(order._id), itemId: String(puc._id) }, body: { validFrom: '05-12-2026', validTo: '04-06-2027' } })
  const items = order.items.map((i) => ({ _id: String(i._id), type: i.type, label: i.label, amount: i.amount }))

  const removed = await call(ctrl.updateOrder, { params: { id: String(order._id) }, body: { items: items.slice(1) } })
  assert.equal(removed.code, 400)

  const repriced = await call(ctrl.updateOrder, { params: { id: String(order._id) }, body: { items: [{ ...items[0], amount: 1200 }, ...items.slice(1)] } })
  assert.equal(repriced.code, 400)

  const lowReceived = await call(ctrl.updateOrder, { params: { id: String(order._id) }, body: { received: 500 } })
  assert.equal(lowReceived.code, 400)

  const ok = await call(ctrl.updateOrder, {
    params: { id: String(order._id) },
    body: { received: 3000, items: [...items.slice(0, 3), { type: 'gps', amount: 1500 }] }
  })
  assert.equal(ok.code, 200)
  assert.equal(ok.data.totalAmount, 5500)
  assert.equal(ok.data.items[3].type, 'gps')
  assert.equal(ok.data.items[0].status, 'done')
})

test('another account cannot open the order', async () => {
  const { data: order } = await newOrder()
  let out
  const res = { status (s) { this.code = s; return this }, json (b) { out = { code: this.code, ...b } } }
  await ctrl.getOrder({ user: { id: String(new mongoose.Types.ObjectId()) }, params: { id: String(order._id) } }, res)
  assert.equal(out.code, 404)
})
