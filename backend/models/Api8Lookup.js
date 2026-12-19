const mongoose = require('mongoose')

// One row per API 8 (Surepass RC Full) lookup, with every call made to Surepass for it, so the admin
// can compare Surepass on its own (the first call: what one call gave before retries were added) with
// what users get after our retries on HTTP 500 / 502 / 503. Shown in the admin's Retry Stats page.
// API 1 (IDSPay RC to Mobile) lookups are saved here too, with api: 'api1'.
const api8LookupSchema = new mongoose.Schema(
  {
    // Which API: 'api8' (Surepass; rows saved before this field existed have none) or 'api1' (IDSPay)
    api: {
      type: String,
      enum: ['api8', 'api1'],
      default: 'api8'
    },
    vehicleNumber: {
      type: String,
      trim: true,
      uppercase: true
    },
    // What the user got in the end: 'found', 'not_found' (Surepass answered: no such vehicle) or
    // 'failed' (500 / 502 / 503 on every try, a timeout, a refused key ...)
    outcome: {
      type: String,
      enum: ['found', 'not_found', 'failed'],
      required: true
    },
    // What the first call alone gave: the same as outcome, or 'failed' when it was retried
    firstOutcome: {
      type: String,
      enum: ['found', 'not_found', 'failed'],
      required: true
    },
    // Calls made to Surepass (1 + retries)
    attempts: {
      type: Number,
      required: true
    },
    retries: {
      type: Number,
      default: 0
    },
    // HTTP status of each call, in order (0: no reply, e.g. a timeout)
    statuses: {
      type: [Number],
      default: undefined
    },
    durationMs: {
      type: Number
    },
    userId: {
      type: String
    },
    // Where the search came from ('User search', 'API key: ...')
    via: {
      type: String,
      trim: true
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
)

api8LookupSchema.index({ createdAt: -1 })
api8LookupSchema.index({ api: 1, createdAt: -1 })

module.exports = mongoose.model('Api8Lookup', api8LookupSchema)
