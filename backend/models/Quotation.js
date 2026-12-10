const mongoose = require('mongoose')

const STATUSES = ['pending', 'accepted', 'rejected']

const itemSchema = new mongoose.Schema({
  description: { type: String, trim: true, required: true },
  vehicleNumber: { type: String, trim: true, uppercase: true, default: '' },
  qty: { type: Number, default: 1, min: 0 },
  rate: { type: Number, default: 0, min: 0 },
  amount: { type: Number, default: 0, min: 0 }
}, { _id: false })

const quotationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  // e.g. Qt-2026-27-0001: numbering restarts from 0001 every financial year (April to March)
  quotationNumber: { type: String, required: true },
  financialYear: { type: String, required: true },
  seq: { type: Number, required: true },
  partyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Party', default: null, index: true },
  // Copied from the party so an old quotation still prints the same after the party changes
  partyName: { type: String, trim: true, required: true },
  mobile: { type: String, trim: true, default: '' },
  address: { type: String, trim: true, default: '' },
  // A quotation is usually for one vehicle
  vehicleNumber: { type: String, trim: true, uppercase: true, default: '' },
  quotationDate: { type: String, required: true }, // YYYY-MM-DD
  validUntil: { type: String, default: '' },
  subject: { type: String, trim: true, default: '' },
  items: { type: [itemSchema], default: [] },
  subTotal: { type: Number, default: 0 },
  discount: { type: Number, default: 0, min: 0 },
  totalAmount: { type: Number, default: 0 },
  notes: { type: String, trim: true, default: '' },
  terms: { type: String, trim: true, default: '' },
  status: { type: String, enum: STATUSES, default: 'pending' }
}, { timestamps: true })

quotationSchema.index({ userId: 1, quotationNumber: 1 }, { unique: true })
quotationSchema.index({ userId: 1, createdAt: -1 })

module.exports = mongoose.model('Quotation', quotationSchema)
module.exports.STATUSES = STATUSES
