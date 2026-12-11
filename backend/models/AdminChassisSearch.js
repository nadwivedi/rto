const mongoose = require('mongoose')

// Chassis -> RC searches the admin makes in the admin panel (Nikhil API or ParzivalHub), with the exact
// reply, so a search can be opened again without paying for it (or using a call) twice
const adminChassisSearchSchema = new mongoose.Schema(
  {
    chassisNumber: { type: String, required: true, trim: true, uppercase: true },
    // Which API answered: 'api1' Nikhil API, 'api3' ParzivalHub (searches saved before this field: ParzivalHub)
    provider: { type: String, enum: ['api1', 'api3'], default: 'api3' },
    // Nikhil API only: its call limit after this search, as the reply's _usage said
    usage: {
      totalLimit: { type: Number },
      used: { type: Number },
      remaining: { type: Number }
    },
    // 'found', 'not_found' (the reply has no record) or 'failed' (refused, or no answer)
    result: { type: String, enum: ['found', 'not_found', 'failed'], required: true },
    message: { type: String, trim: true },
    registrationNumber: { type: String, trim: true },
    ownerName: { type: String, trim: true },
    // Taken from the ParzivalHub wallet for this search (₹); not set when the reply did not say
    charged: { type: Number },
    statusCode: { type: Number },
    // The reply exactly as ParzivalHub sent it (text, so no field is renamed or dropped)
    replyText: { type: String },
    durationMs: { type: Number },
    adminEmail: { type: String, trim: true }
  },
  { timestamps: true }
)

adminChassisSearchSchema.index({ createdAt: -1 })
adminChassisSearchSchema.index({ chassisNumber: 1, createdAt: -1 })

module.exports = mongoose.model('AdminChassisSearch', adminChassisSearchSchema)
