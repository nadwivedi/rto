const mongoose = require('mongoose')

// Last quotation number used per account per financial year ('2026-27')
const quotationCounterSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  financialYear: { type: String, required: true },
  seq: { type: Number, default: 0 }
})

quotationCounterSchema.index({ userId: 1, financialYear: 1 }, { unique: true })

module.exports = mongoose.model('QuotationCounter', quotationCounterSchema)
