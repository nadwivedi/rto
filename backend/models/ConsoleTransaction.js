const mongoose = require('mongoose')

// Money and sandbox credits the admin added to (or took from) a console user. Each live API call's own
// charge is on its ApiKeyCall row (transactionId, charge), not here.
const consoleTransactionSchema = new mongoose.Schema(
  {
    consoleUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'ConsoleUser', required: true, index: true },
    transactionId: { type: String, required: true, unique: true },
    // 'balance': ₹ added (+) or taken back (-); 'sandbox': sandbox credits added (+) or removed (-)
    kind: { type: String, enum: ['balance', 'sandbox'], required: true },
    amount: { type: Number, required: true },
    // The balance / sandbox credits right after this entry
    after: { type: Number },
    note: { type: String, trim: true },
    adminEmail: { type: String, trim: true }
  },
  { timestamps: true }
)

consoleTransactionSchema.index({ consoleUserId: 1, createdAt: -1 })

module.exports = mongoose.model('ConsoleTransaction', consoleTransactionSchema)
