const mongoose = require('mongoose')

// A renewal the customer did not give us. Everything else on the Renewals page is worked out from
// the records themselves; only "lost" has to be remembered. `key` names one document of one vehicle
// at one expiry date (see utils/renewals.js), so next year's renewal of the same vehicle starts fresh.
const renewalLostSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  key: { type: String, required: true },
  reason: { type: String, trim: true, default: '' },
  lostOn: { type: String, required: true } // 'YYYY-MM-DD'
}, { timestamps: true })

renewalLostSchema.index({ userId: 1, key: 1 }, { unique: true })

module.exports = mongoose.model('RenewalLost', renewalLostSchema)
