const mongoose = require('mongoose')

// Payment follow-up: money a party owes, the date they promised to pay, and every call made to collect it.
const OPEN_STATUSES = ['pending', 'promised', 'partially_paid', 'not_reachable', 'disputed']
const CLOSED_STATUSES = ['paid', 'cancelled']

// Dates are 'YYYY-MM-DD' strings so "today / overdue / upcoming" compare as plain strings
// against the user's local date, with no timezone drift (same as Lead).
const callSchema = new mongoose.Schema({
  date: { type: String, required: true },
  note: { type: String, trim: true, default: '' },
  outcome: { type: String, trim: true, default: '' },
  amountReceived: { type: Number, default: 0 },
  promiseDate: { type: String, default: '' },
  nextFollowUpDate: { type: String, default: '' },
  nextFollowUpTime: { type: String, default: '' }
}, { timestamps: true })

const paymentFollowUpSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  partyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Party', default: null, index: true },
  // Copied from the party so the list still reads well if the party is renamed or deleted
  partyName: { type: String, trim: true, required: true },
  mobile: { type: String, trim: true, default: '' },
  vehicleNumber: { type: String, trim: true, uppercase: true, default: '' },
  // What the money is for, e.g. "Fitness + Tax for CG04AB1234"
  purpose: { type: String, trim: true, default: '' },
  amount: { type: Number, required: true, min: 0 },
  receivedAmount: { type: Number, default: 0, min: 0 },
  // Date the party promised to pay
  promiseDate: { type: String, default: '', index: true },
  notes: { type: String, trim: true, default: '' },
  status: { type: String, enum: [...OPEN_STATUSES, ...CLOSED_STATUSES], default: 'pending', index: true },
  nextFollowUpDate: { type: String, default: '', index: true },
  nextFollowUpTime: { type: String, default: '' },
  statusChangedAt: { type: Date, default: null },
  calls: { type: [callSchema], default: [] }
}, { timestamps: true })

paymentFollowUpSchema.index({ userId: 1, status: 1, nextFollowUpDate: 1 })

module.exports = mongoose.model('PaymentFollowUp', paymentFollowUpSchema)
module.exports.OPEN_STATUSES = OPEN_STATUSES
module.exports.CLOSED_STATUSES = CLOSED_STATUSES
