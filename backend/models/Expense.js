const mongoose = require('mongoose')

// Money the business spent: what for, how much, and whether it went out as cash, UPI or from the bank
const expenseSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  date: { type: String, required: true }, // YYYY-MM-DD, so date ranges compare as text
  typeId: { type: mongoose.Schema.Types.ObjectId, ref: 'ExpenseType', required: true },
  typeName: { type: String, required: true, trim: true }, // kept in step when the type is renamed
  amount: { type: Number, required: true, min: 0 },
  paymentMode: { type: String, enum: ['Cash', 'UPI', 'Bank'], required: true },
  note: { type: String, trim: true, default: '' }
}, { timestamps: true })

expenseSchema.index({ userId: 1, date: -1, createdAt: -1 })
expenseSchema.index({ userId: 1, typeId: 1 })

module.exports = mongoose.model('Expense', expenseSchema)
