const mongoose = require('mongoose')

// One piece of work inside an order: PUC, fitness, road tax ... for one vehicle.
// pending -> dispatched (papers sent to RTO) -> done (document back, expiry known)
const orderItemSchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ['puc', 'fitness', 'tax', 'insurance', 'gps', 'other'],
    required: true
  },
  // Name of the work for 'other' (Transfer, NOC, Permit ...); optional note for the rest
  label: { type: String, trim: true, default: '' },
  // One order can hold work for several vehicles of the same party; older items have none and use the order's vehicle
  vehicleNumber: { type: String, uppercase: true, trim: true },
  amount: { type: Number, required: true, min: 0 },
  status: {
    type: String,
    enum: ['pending', 'dispatched', 'done'],
    default: 'pending'
  },
  dispatchedAt: { type: Date },
  dispatchDate: { type: String, trim: true }, // DD-MM-YYYY as entered
  dispatchNote: { type: String, trim: true, default: '' },
  doneAt: { type: Date },
  doneNote: { type: String, trim: true, default: '' }, // written when the document comes back
  // Details entered on "work done", kept on the order too (they also go to the section record)
  policyNumber: { type: String, trim: true },
  insuranceCompany: { type: String, trim: true },
  receiptNo: { type: String, trim: true },
  validFrom: { type: String, trim: true },
  validTo: { type: String, trim: true },
  document: { type: String, trim: true },
  documentName: { type: String, trim: true },
  documentType: { type: String, trim: true },
  // The record made in the document's own section (Puc, Fitness, Tax, Insurance, Gps)
  recordId: { type: mongoose.Schema.Types.ObjectId },
  recordModel: { type: String, trim: true },
  // Part of the order's received money put into that record's "paid"
  paidApplied: { type: Number, default: 0 }
}, { _id: true })

const orderSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  orderNumber: { type: String, required: true, trim: true },
  orderDate: { type: String, trim: true }, // DD-MM-YYYY
  partyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Party', index: true },
  partyName: { type: String, trim: true, default: '' },
  // Main vehicle: owner and mobile below are for this one; each work can name its own vehicle
  vehicleNumber: { type: String, required: true, uppercase: true, trim: true },
  ownerName: { type: String, trim: true, default: '' },
  mobileNumber: { type: String, trim: true, default: '' },
  items: { type: [orderItemSchema], default: [] },
  totalAmount: { type: Number, default: 0 },
  received: { type: Number, default: 0 },
  // How the received money came in; orders saved before this was added have none
  paymentMode: { type: String, enum: ['Cash', 'UPI', 'Bank'] },
  remarks: { type: String, trim: true, default: '' },
  status: {
    type: String,
    enum: ['pending', 'in_progress', 'completed'],
    default: 'pending'
  }
}, { timestamps: true })

orderSchema.index({ userId: 1, orderNumber: 1 }, { unique: true })
orderSchema.index({ userId: 1, createdAt: -1 })
orderSchema.index({ userId: 1, vehicleNumber: 1 })
orderSchema.index({ userId: 1, 'items.vehicleNumber': 1 })

// Totals and overall status always follow the items
orderSchema.pre('validate', function syncTotals(next) {
  this.totalAmount = this.items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0)
  if (this.items.length > 0 && this.items.every((item) => item.status === 'done')) this.status = 'completed'
  else if (this.items.some((item) => item.status !== 'pending')) this.status = 'in_progress'
  else this.status = 'pending'
  next()
})

module.exports = mongoose.model('Order', orderSchema)
