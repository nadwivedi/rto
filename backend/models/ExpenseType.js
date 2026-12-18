const mongoose = require('mongoose')

// A kind of expense the user keeps track of: Office Rent, Salary, Petrol ...
const expenseTypeSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name: { type: String, required: true, trim: true },
  // Lower-case name, so "Rent" and "rent" count as the same type
  nameKey: { type: String, required: true }
}, { timestamps: true })

expenseTypeSchema.index({ userId: 1, nameKey: 1 }, { unique: true })

module.exports = mongoose.model('ExpenseType', expenseTypeSchema)
