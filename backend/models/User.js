const mongoose = require('mongoose')
const bcrypt = require('bcryptjs')

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  mobile1: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    validate: {
      validator: function(v) {
        return /^[0-9]{10}$/.test(v)
      },
      message: 'Mobile 1 must be 10 digits'
    }
  },
  mobile2: {
    type: String,
    trim: true,
    validate: {
      validator: function(v) {
        if (!v) return true
        return /^[0-9]{10}$/.test(v)
      },
      message: 'Mobile 2 must be 10 digits'
    }
  },
  email: {
    type: String,
    trim: true,
    lowercase: true,
    sparse: true,
    validate: {
      validator: function(v) {
        if (!v) return true
        return /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/.test(v)
      },
      message: 'Please enter a valid email'
    }
  },
  address: {
    type: String,
    trim: true
  },
  state: {
    type: String,
    required: true,
    trim: true,
    uppercase: true
  },
  rto: {
    type: String,
    required: true,
    trim: true,
    uppercase: true
  },
  billName: {
    type: String,
    trim: true
  },
  billDescription: {
    type: String,
    trim: true
  },
  // Bank account and UPI, printed at the bottom of quotations (UPI also as a QR code)
  paymentDetails: {
    accountHolderName: { type: String, trim: true, default: '' },
    bankName: { type: String, trim: true, default: '' },
    accountNumber: { type: String, trim: true, default: '' },
    ifsc: { type: String, trim: true, uppercase: true, default: '' },
    branch: { type: String, trim: true, default: '' },
    upiId: { type: String, trim: true, default: '' },
    showOnQuotation: { type: Boolean, default: true }
  },
  password: {
    type: String,
    required: true
  },
  profileImage: {
    type: String,
    default: null
  },
  isActive: {
    type: Boolean,
    default: true
  },
  lastLogin: {
    type: Date
  },
  lastActivity: {
    type: Date
  },
  planType: {
    type: String,
    enum: ['yearly', 'lifetime'],
    default: 'yearly'
  },
  subscriptionExpiresAt: {
    type: Date
  },
  // Recurring plans use monthlyPrice/yearlyPrice; lifetime plans use lifetimeFee.
  // Only the pair matching planType is stored - the other is cleared on save.
  monthlyPrice: {
    type: Number,
    min: 0
  },
  lifetimeFee: {
    type: Number,
    min: 0
  },
  yearlyPrice: {
    type: Number,
    min: 0
  },
  // Money received so far against the plan fee (lifetimeFee or yearlyPrice).
  // Not set means the full fee was paid. Pending = plan fee - paidAmount
  paidAmount: {
    type: Number,
    min: 0
  },
  // Referral: the existing user who brought this user in, and the commission we pay them for it
  referredBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  referralCommission: {
    type: Number,
    min: 0
  },
  // Proof of the fee payment (UPI / bank screenshots), as /uploads/payment-screenshots/... paths
  paymentScreenshots: {
    type: [String],
    default: undefined
  },
  features: {
    greenTax: { type: Boolean, default: false },
    professionalTax: { type: Boolean, default: false },
    autoCreateRC: { type: Boolean, default: false },
    expandAdditionalDetails: { type: Boolean, default: false },
    moneyReceived: { type: Boolean, default: false },
    rcDetails: { type: Boolean, default: false },
    forms: { type: Boolean, default: false },
    form23: { type: Boolean, default: false },
    tempRc: { type: Boolean, default: false },
    nlParticular: { type: Boolean, default: false },
    saveVehicleRecords: { type: Boolean, default: false },
    // HSRP (number plate) details search; switched on when HSRP calls are sold to the user
    hsrp: { type: Boolean, default: false },
    // Chassis number -> vehicle (RC) search; switched on when Chassis calls are sold to the user
    chassisToRc: { type: Boolean, default: false }
  },
  rcSearchLimit: {
    type: Number,
    default: 0,
    min: 0
  },
  rcSearchCount: {
    type: Number,
    default: 0,
    min: 0
  },
  // HSRP searches: bought through API Sales (product HSRP), counted separately from RC searches
  hsrpSearchLimit: {
    type: Number,
    default: 0,
    min: 0
  },
  hsrpSearchCount: {
    type: Number,
    default: 0,
    min: 0
  },
  // Chassis -> RC searches: bought through API Sales (product Chassis), counted on their own
  chassisSearchLimit: {
    type: Number,
    default: 0,
    min: 0
  },
  chassisSearchCount: {
    type: Number,
    default: 0,
    min: 0
  },
  // Which vehicle info source this user's RC searches go to (see utils/vehicleInfoProvider PROVIDERS).
  // API 7 for everyone unless the admin gives a user another API
  rcProvider: {
    type: String,
    enum: ['api1', 'api3', 'api4', 'api7', 'api47', 'api8', 'api9', 'api10', 'api107', 'api81', 'api73', 'api83', 'api831'],
    default: 'api7'
  }
}, {
  timestamps: true
})

// Method to compare password
userSchema.methods.comparePassword = async function(candidatePassword) {
  try {
    return await bcrypt.compare(candidatePassword, this.password)
  } catch (error) {
    throw error
  }
}

module.exports = mongoose.model('User', userSchema)
