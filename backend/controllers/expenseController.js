const mongoose = require('mongoose')
const Expense = require('../models/Expense')
const ExpenseType = require('../models/ExpenseType')

const PAYMENT_MODES = ['Cash', 'UPI', 'Bank']
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const isValidId = (id) => mongoose.Types.ObjectId.isValid(String(id || ''))
const cleanName = (name) => String(name || '').replace(/\s+/g, ' ').trim()
const fail = (res, code, message) => res.status(code).json({ success: false, message })

// ---------- Expense types ----------

// GET /api/expenses/types  - every type, A to Z, with how many expenses use it
exports.listTypes = async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id)
    const [types, used] = await Promise.all([
      ExpenseType.find({ userId }).sort({ nameKey: 1 }).lean(),
      Expense.aggregate([{ $match: { userId } }, { $group: { _id: '$typeId', count: { $sum: 1 } } }])
    ])
    const counts = new Map(used.map((u) => [String(u._id), u.count]))
    res.json({ success: true, data: types.map((t) => ({ _id: t._id, name: t.name, count: counts.get(String(t._id)) || 0 })) })
  } catch (error) {
    console.error('Error listing expense types:', error)
    fail(res, 500, 'Could not load expense types')
  }
}

// POST /api/expenses/types  { name }
exports.createType = async (req, res) => {
  try {
    const name = cleanName(req.body?.name)
    if (!name) return fail(res, 400, 'Write the name of the expense type')
    if (name.length > 60) return fail(res, 400, 'Keep the name under 60 letters')
    const nameKey = name.toLowerCase()
    if (await ExpenseType.exists({ userId: req.user.id, nameKey })) return fail(res, 409, `"${name}" is already an expense type`)
    const type = await ExpenseType.create({ userId: req.user.id, name, nameKey })
    res.status(201).json({ success: true, message: `Expense type "${name}" added`, data: { _id: type._id, name: type.name, count: 0 } })
  } catch (error) {
    if (error.code === 11000) return fail(res, 409, 'That expense type already exists')
    console.error('Error creating expense type:', error)
    fail(res, 500, 'Could not add the expense type')
  }
}

// PUT /api/expenses/types/:id  { name }  - the new name also shows on its old expenses
exports.renameType = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return fail(res, 404, 'Expense type not found')
    const name = cleanName(req.body?.name)
    if (!name) return fail(res, 400, 'Write the name of the expense type')
    if (name.length > 60) return fail(res, 400, 'Keep the name under 60 letters')
    const type = await ExpenseType.findOne({ _id: req.params.id, userId: req.user.id })
    if (!type) return fail(res, 404, 'Expense type not found')
    const nameKey = name.toLowerCase()
    if (nameKey !== type.nameKey && await ExpenseType.exists({ userId: req.user.id, nameKey })) {
      return fail(res, 409, `"${name}" is already an expense type`)
    }
    type.name = name
    type.nameKey = nameKey
    await type.save()
    await Expense.updateMany({ userId: req.user.id, typeId: type._id }, { typeName: name })
    res.json({ success: true, message: 'Expense type renamed', data: { _id: type._id, name } })
  } catch (error) {
    if (error.code === 11000) return fail(res, 409, 'That expense type already exists')
    console.error('Error renaming expense type:', error)
    fail(res, 500, 'Could not rename the expense type')
  }
}

// DELETE /api/expenses/types/:id  - only when no expense uses it, so no expense loses its type
exports.deleteType = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return fail(res, 404, 'Expense type not found')
    const type = await ExpenseType.findOne({ _id: req.params.id, userId: req.user.id })
    if (!type) return fail(res, 404, 'Expense type not found')
    const used = await Expense.countDocuments({ userId: req.user.id, typeId: type._id })
    if (used > 0) return fail(res, 400, `"${type.name}" is used by ${used} expense${used === 1 ? '' : 's'}. Change or delete them first.`)
    await type.deleteOne()
    res.json({ success: true, message: `Expense type "${type.name}" deleted` })
  } catch (error) {
    console.error('Error deleting expense type:', error)
    fail(res, 500, 'Could not delete the expense type')
  }
}

// ---------- Expenses ----------

// Checks a sent expense; returns the fields to save, or { error }
const readExpense = async (userId, body = {}) => {
  const date = String(body.date || '')
  if (!DATE_RE.test(date) || Number.isNaN(Date.parse(date))) return { error: 'Pick the date of the expense' }
  const amount = Number(body.amount)
  if (!Number.isFinite(amount) || amount <= 0) return { error: 'Enter an amount more than 0' }
  if (!PAYMENT_MODES.includes(body.paymentMode)) return { error: 'Payment mode must be Cash, UPI or Bank' }
  if (!isValidId(body.typeId)) return { error: 'Choose the expense type' }
  const type = await ExpenseType.findOne({ _id: body.typeId, userId }).lean()
  if (!type) return { error: 'Expense type not found' }
  return {
    fields: {
      date,
      amount: Math.round(amount * 100) / 100,
      paymentMode: body.paymentMode,
      typeId: type._id,
      typeName: type.name,
      note: String(body.note || '').trim().slice(0, 300)
    }
  }
}

// GET /api/expenses?from=&to=&typeId=&mode=&search=&page=&limit=
// One page of expenses, newest first, with totals for everything the filters match
exports.listExpenses = async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id)
    const page = Math.max(1, parseInt(req.query.page, 10) || 1)
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50))
    const filter = { userId }
    const { from, to } = req.query
    if (DATE_RE.test(from || '') || DATE_RE.test(to || '')) {
      filter.date = {}
      if (DATE_RE.test(from || '')) filter.date.$gte = from
      if (DATE_RE.test(to || '')) filter.date.$lte = to
    }
    if (isValidId(req.query.typeId)) filter.typeId = new mongoose.Types.ObjectId(req.query.typeId)
    if (PAYMENT_MODES.includes(req.query.mode)) filter.paymentMode = req.query.mode
    const search = String(req.query.search || '').trim()
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
      filter.$or = [{ typeName: rx }, { note: rx }]
    }

    const [rows, byMode, byType] = await Promise.all([
      Expense.find(filter).sort({ date: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Expense.aggregate([{ $match: filter }, { $group: { _id: '$paymentMode', total: { $sum: '$amount' }, count: { $sum: 1 } } }]),
      Expense.aggregate([
        { $match: filter },
        { $group: { _id: '$typeId', name: { $last: '$typeName' }, total: { $sum: '$amount' }, count: { $sum: 1 } } },
        { $sort: { total: -1 } }
      ])
    ])

    const modes = Object.fromEntries(PAYMENT_MODES.map((m) => [m, 0]))
    let total = 0
    let count = 0
    byMode.forEach((m) => { modes[m._id] = m.total; total += m.total; count += m.count })

    res.json({
      success: true,
      data: rows,
      summary: { total, count, byMode: modes, byType: byType.map((t) => ({ typeId: t._id, name: t.name, total: t.total, count: t.count })) },
      pagination: { page, limit, total: count, pages: Math.max(1, Math.ceil(count / limit)) }
    })
  } catch (error) {
    console.error('Error listing expenses:', error)
    fail(res, 500, 'Could not load expenses')
  }
}

// POST /api/expenses  { date, typeId, amount, paymentMode, note }
exports.createExpense = async (req, res) => {
  try {
    const read = await readExpense(req.user.id, req.body)
    if (read.error) return fail(res, 400, read.error)
    const expense = await Expense.create({ userId: req.user.id, ...read.fields })
    res.status(201).json({ success: true, message: 'Expense added', data: expense })
  } catch (error) {
    console.error('Error creating expense:', error)
    fail(res, 500, 'Could not add the expense')
  }
}

// PUT /api/expenses/:id  - same fields as add
exports.updateExpense = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return fail(res, 404, 'Expense not found')
    const read = await readExpense(req.user.id, req.body)
    if (read.error) return fail(res, 400, read.error)
    const expense = await Expense.findOneAndUpdate({ _id: req.params.id, userId: req.user.id }, read.fields, { new: true })
    if (!expense) return fail(res, 404, 'Expense not found')
    res.json({ success: true, message: 'Expense updated', data: expense })
  } catch (error) {
    console.error('Error updating expense:', error)
    fail(res, 500, 'Could not update the expense')
  }
}

// DELETE /api/expenses/:id
exports.deleteExpense = async (req, res) => {
  try {
    if (!isValidId(req.params.id)) return fail(res, 404, 'Expense not found')
    const result = await Expense.deleteOne({ _id: req.params.id, userId: req.user.id })
    if (!result.deletedCount) return fail(res, 404, 'Expense not found')
    res.json({ success: true, message: 'Expense deleted' })
  } catch (error) {
    console.error('Error deleting expense:', error)
    fail(res, 500, 'Could not delete the expense')
  }
}
