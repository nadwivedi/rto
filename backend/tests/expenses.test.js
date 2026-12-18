// Needs a local MongoDB (uses a throwaway database). Run: node --test tests/
const { test, before, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const mongoose = require('mongoose')
const Expense = require('../models/Expense')
const ExpenseType = require('../models/ExpenseType')
const ctrl = require('../controllers/expenseController')

const DB = 'mongodb://127.0.0.1:27017/rto_expenses_test'
const uid = new mongoose.Types.ObjectId()
const other = new mongoose.Types.ObjectId()

const call = async (handler, { body = {}, query = {}, params = {}, id = uid } = {}) => {
  const out = {}
  const res = { status(code) { out.code = code; return this }, json(data) { Object.assign(out, data); return this } }
  await handler({ user: { id: String(id) }, body, query, params }, res)
  return out
}
const addType = (name, id) => call(ctrl.createType, { body: { name }, id })
const addExpense = (body, id) => call(ctrl.createExpense, { body: { date: '2026-12-10', amount: 500, paymentMode: 'Cash', ...body }, id })

before(async () => {
  await mongoose.connect(DB, { serverSelectionTimeoutMS: 3000 })
  await mongoose.connection.dropDatabase()
  await Promise.all([Expense.init(), ExpenseType.init()])
})
after(async () => {
  await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})
beforeEach(() => Promise.all([Expense.deleteMany({}), ExpenseType.deleteMany({})]))

test('types: added once per name, any letter case; blank refused', async () => {
  const rent = await addType('  Office   Rent ')
  assert.equal(rent.code, 201)
  assert.equal(rent.data.name, 'Office Rent')
  assert.equal((await addType('office rent')).code, 409)
  assert.equal((await addType('   ')).code, 400)
  // another account can use the same name
  assert.equal((await addType('Office Rent', other)).code, 201)
  const list = await call(ctrl.listTypes)
  assert.deepEqual(list.data.map((t) => t.name), ['Office Rent'])
})

test('expense: checks date, amount, mode and type; saves the type name', async () => {
  const rent = (await addType('Rent')).data
  assert.match((await addExpense({ typeId: rent._id, date: '10-12-2026' })).message, /date/)
  assert.match((await addExpense({ typeId: rent._id, amount: 0 })).message, /amount/)
  assert.match((await addExpense({ typeId: rent._id, paymentMode: 'Cheque' })).message, /Cash, UPI or Bank/)
  assert.match((await addExpense({})).message, /expense type/)
  const otherType = (await addType('Rent', other)).data
  assert.equal((await addExpense({ typeId: otherType._id })).message, 'Expense type not found')

  const ok = await addExpense({ typeId: rent._id, amount: '1250.555', paymentMode: 'UPI', note: ' Dec rent ' })
  assert.equal(ok.code, 201)
  assert.equal(ok.data.typeName, 'Rent')
  assert.equal(ok.data.amount, 1250.56)
  assert.equal(ok.data.note, 'Dec rent')
})

test('list: newest first, filters, and totals by mode and type for all matches', async () => {
  const rent = (await addType('Rent')).data
  const tea = (await addType('Tea')).data
  await addExpense({ typeId: rent._id, amount: 8000, paymentMode: 'Bank', date: '2026-12-01' })
  await addExpense({ typeId: tea._id, amount: 50, paymentMode: 'Cash', date: '2026-12-15', note: 'guests' })
  await addExpense({ typeId: tea._id, amount: 70, paymentMode: 'UPI', date: '2026-11-20' })
  await addExpense({ typeId: rent._id, amount: 999, date: '2026-12-02' }, other)

  const all = await call(ctrl.listExpenses)
  assert.deepEqual(all.data.map((e) => e.date), ['2026-12-15', '2026-12-01', '2026-11-20'])
  assert.equal(all.summary.total, 8120)
  assert.deepEqual(all.summary.byMode, { Cash: 50, UPI: 70, Bank: 8000 })
  assert.deepEqual(all.summary.byType.map((t) => [t.name, t.total]), [['Rent', 8000], ['Tea', 120]])

  const dec = await call(ctrl.listExpenses, { query: { from: '2026-12-01', to: '2026-12-31' } })
  assert.equal(dec.summary.total, 8050)
  assert.equal((await call(ctrl.listExpenses, { query: { typeId: String(tea._id) } })).summary.total, 120)
  assert.equal((await call(ctrl.listExpenses, { query: { mode: 'Bank' } })).summary.count, 1)
  assert.equal((await call(ctrl.listExpenses, { query: { search: 'GUEST' } })).data.length, 1)

  // one page at a time, totals still for everything
  const page2 = await call(ctrl.listExpenses, { query: { limit: 2, page: 2 } })
  assert.equal(page2.data.length, 1)
  assert.equal(page2.summary.total, 8120)
  assert.equal(page2.pagination.pages, 2)
})

test('rename carries to old expenses; a type in use cannot be deleted', async () => {
  const rent = (await addType('Rent')).data
  const fuel = (await addType('Fuel')).data
  const e = (await addExpense({ typeId: rent._id })).data
  assert.equal((await call(ctrl.renameType, { params: { id: rent._id }, body: { name: 'fuel' } })).code, 409)
  assert.equal((await call(ctrl.renameType, { params: { id: rent._id }, body: { name: 'Office Rent' } })).success, true)
  assert.equal((await Expense.findById(e._id).lean()).typeName, 'Office Rent')
  // the same name in another letter case is fine for the type itself
  assert.equal((await call(ctrl.renameType, { params: { id: rent._id }, body: { name: 'OFFICE RENT' } })).success, true)

  const blocked = await call(ctrl.deleteType, { params: { id: rent._id } })
  assert.equal(blocked.code, 400)
  assert.match(blocked.message, /used by 1 expense/)
  assert.equal((await call(ctrl.deleteType, { params: { id: fuel._id } })).success, true)
  assert.equal((await call(ctrl.listTypes)).data.length, 1)
})

test('update and delete only touch your own expenses', async () => {
  const rent = (await addType('Rent')).data
  const tea = (await addType('Tea')).data
  const e = (await addExpense({ typeId: rent._id })).data
  const changed = await call(ctrl.updateExpense, { params: { id: e._id }, body: { date: '2026-12-11', typeId: tea._id, amount: 60, paymentMode: 'UPI', note: '' } })
  assert.equal(changed.data.typeName, 'Tea')
  assert.equal(changed.data.amount, 60)
  assert.equal((await call(ctrl.updateExpense, { id: other, params: { id: e._id }, body: { date: '2026-12-11', typeId: tea._id, amount: 1, paymentMode: 'UPI' } })).code, 400)
  assert.equal((await call(ctrl.deleteExpense, { id: other, params: { id: e._id } })).code, 404)
  assert.equal((await call(ctrl.deleteExpense, { params: { id: e._id } })).success, true)
  assert.equal(await Expense.countDocuments(), 0)
})
