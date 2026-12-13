const crypto = require('crypto')
const mongoose = require('mongoose')

// A key the admin shares with a customer so their own software can call the vehicle
// info API (/api/v1/vehicle-info) or, for a Chassis to RC key, the chassis API
// (/api/v1/chassis-info). Each key has its own call limit, raised by recording
// sales (ApiKeySale); it never touches the linked user's search limits.
const apiKeySchema = new mongoose.Schema(
  {
    // Label shown in the admin panel, e.g. the customer's business name
    name: {
      type: String,
      required: true,
      trim: true
    },
    // Secret sent by the customer with every call
    key: {
      type: String,
      required: true,
      unique: true
    },
    // Optional: the RTO Sarthi user this key belongs to
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true
    },
    // Calls bought so far (sum of the sales)
    callLimit: {
      type: Number,
      default: 0,
      min: 0
    },
    // Calls that returned vehicle details and so used up the limit
    callCount: {
      type: Number,
      default: 0,
      min: 0
    },
    // Which API the key opens: 'rc' vehicle number -> details (/api/v1/vehicle-info) or 'chassis'
    // chassis (+ engine) number -> vehicle details (/api/v1/chassis-info). Set when the key is made.
    product: {
      type: String,
      enum: ['rc', 'chassis'],
      default: 'rc'
    },
    // Which vehicle info source this key's calls go to (see utils/vehicleInfoProvider PROVIDERS).
    // RC keys only: Chassis keys use the Chassis to RC API (CHASSIS_PROVIDER)
    provider: {
      type: String,
      enum: ['api1', 'api3', 'api4', 'api7', 'api47', 'api8', 'api9', 'api10', 'api107', 'api81'],
      default: 'api7'
    },
    // Chassis keys only: which Chassis to RC API this key's calls go to (utils/vehicleInfoProvider
    // CHASSIS_PROVIDERS): 'api1' Nikhil, 'api3' ParzivalHub (chassis number only) or 'api4' PeriOne (chassis +
    // engine). Not set: the server's CHASSIS_PROVIDER
    chassisProvider: {
      type: String,
      enum: ['api1', 'api3', 'api4']
    },
    // API console (apiconsole.rtosarthi.com): the console user who owns this key. Their live keys are
    // paid from the user's balance at their rate (ConsoleUser.rates), not from callLimit.
    consoleUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ConsoleUser',
      index: true
    },
    // Console sandbox key: answers with sample data (no real lookup), using the user's sandbox credits
    sandbox: {
      type: Boolean,
      default: false
    },
    // Switched off keys are refused without calling the provider
    active: {
      type: Boolean,
      default: true
    },
    // The customer's contact: mobile is asked for every new key, email is optional
    contactMobile: {
      type: String,
      trim: true
    },
    contactEmail: {
      type: String,
      trim: true,
      lowercase: true
    },
    // Optional: the customer's website
    website: {
      type: String,
      trim: true
    },
    note: {
      type: String,
      trim: true
    },
    lastUsedAt: {
      type: Date
    }
  },
  {
    timestamps: true
  }
)

apiKeySchema.statics.generateKey = () => `rts_${crypto.randomBytes(24).toString('hex')}`

apiKeySchema.virtual('remaining').get(function () {
  return Math.max(0, (this.callLimit || 0) - (this.callCount || 0))
})

module.exports = mongoose.model('ApiKey', apiKeySchema)
