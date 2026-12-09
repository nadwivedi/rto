const mongoose = require('mongoose')

// Running order number per account (ORD-0001, ORD-0002 ...)
const orderCounterSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  seq: { type: Number, default: 0 }
})

module.exports = mongoose.model('OrderCounter', orderCounterSchema)
