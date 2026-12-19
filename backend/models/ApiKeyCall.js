const mongoose = require('mongoose')

// One row per call made with an API key, successful or not, with what was sent back.
const apiKeyCallSchema = new mongoose.Schema(
  {
    apiKeyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ApiKey',
      required: true
    },
    vehicleNumber: {
      type: String,
      trim: true,
      uppercase: true
    },
    // Chassis to RC keys: the chassis / engine number asked for (vehicleNumber is then the one found)
    chassisNumber: {
      type: String,
      trim: true,
      uppercase: true
    },
    engineNumber: {
      type: String,
      trim: true,
      uppercase: true
    },
    // Which of our APIs served the call: 'rtosarthi_api1' (API 1, Nikhil API), 'rtosarthi_api3', 'rtosarthi_api4', 'rtosarthi_api7' (API 7 basic) or 'rtosarthi_api47' (PeriOne + API 7) or 'rtosarthi_api8' (API 8, Surepass) or 'rtosarthi_api9' (API 9, RechargeKit) or 'rtosarthi_api10' (API 10, KDAPI) or 'rtosarthi_api107' (API 10, API 7 when it fails). Old calls can have the removed 'rtosarthi_api2', 'rtosarthi_api5', 'rtosarthi_api24' or 'rtosarthi_api32'
    source: {
      type: String,
      trim: true
    },
    // The provider(s) the reply actually came from, e.g. ['api4', 'api7'] (Vehicle RC keys)
    servedBy: {
      type: [String],
      default: undefined
    },
    // How many times API 8 (Surepass), or API 1 when it is the only source, was asked again (admin only, never sent to the user)
    retries: {
      type: Number
    },
    // How many times API 1 (IDSPay) was asked again for the mobile number, in API 8 + API 1 sources
    // (API 1 alone keeps its retries in `retries`). Admin only.
    mobileRetries: {
      type: Number
    },
    // Vehicle details were returned
    success: {
      type: Boolean,
      default: false
    },
    // One call was used from the key's limit (only when the provider used one of our credits)
    charged: {
      type: Boolean,
      default: false
    },
    // The provider's own counter after this call, to check `charged` against
    providerUsed: {
      type: Number
    },
    providerRemaining: {
      type: Number
    },
    // Every call's own id, sent back in the reply (transactionId) and shown in the API console
    transactionId: {
      type: String,
      trim: true
    },
    // Console keys: the user who owns the key, ₹ taken from their balance for this call (0 when not
    // charged), and their balance (or sandbox credits, on a sandbox key) right after it
    consoleUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ConsoleUser'
    },
    charge: {
      type: Number
    },
    balanceAfter: {
      type: Number
    },
    sandbox: {
      type: Boolean
    },
    // HTTP status sent to the caller
    statusCode: {
      type: Number
    },
    // Short result for the log: 'Vehicle details fetched', 'Limit exhausted', the provider's error...
    message: {
      type: String,
      trim: true
    },
    // Quick-view fields from the vehicle details
    ownerName: {
      type: String,
      trim: true
    },
    makerModel: {
      type: String,
      trim: true
    },
    // Full vehicle details sent back to the caller (only on success)
    response: {
      type: mongoose.Schema.Types.Mixed
    },
    // The exact JSON body sent to the caller, every call (with source and usage). Calls logged before
    // this was added have none.
    replyBody: {
      type: mongoose.Schema.Types.Mixed
    },
    // The key's limit after this call
    callLimit: {
      type: Number
    },
    remaining: {
      type: Number
    },
    // India date 'YYYY-MM-DD', for day-wise counts
    date: {
      type: String,
      required: true
    },
    durationMs: {
      type: Number
    },
    ip: {
      type: String,
      trim: true
    },
    userAgent: {
      type: String,
      trim: true
    }
  },
  {
    timestamps: true
  }
)

apiKeyCallSchema.index({ apiKeyId: 1, createdAt: -1 })
apiKeyCallSchema.index({ apiKeyId: 1, date: 1 })
apiKeyCallSchema.index({ apiKeyId: 1, vehicleNumber: 1 })
apiKeyCallSchema.index({ apiKeyId: 1, chassisNumber: 1 })
apiKeyCallSchema.index({ consoleUserId: 1, createdAt: -1 })
apiKeyCallSchema.index({ transactionId: 1 }, { sparse: true })
// Day-wise usage across all keys (admin API Usage)
apiKeyCallSchema.index({ date: 1 })

module.exports = mongoose.model('ApiKeyCall', apiKeyCallSchema)
