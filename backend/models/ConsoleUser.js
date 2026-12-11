const mongoose = require('mongoose')

// A developer account on the API console (apiconsole.rtosarthi.com). They sign up themselves and can use
// the sandbox at once; live API keys are given by the admin, and every live call that returns vehicle
// details takes the admin's rate for that API from their prepaid balance (₹).
const consoleUserSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    mobile: { type: String, required: true, trim: true },
    company: { type: String, trim: true },
    website: { type: String, trim: true },
    passwordHash: { type: String, required: true, select: false },
    // 'active' can log in and use their keys; 'blocked' can not log in and every key of theirs is refused
    status: { type: String, enum: ['active', 'blocked'], default: 'active' },
    // Prepaid balance in ₹: added by the admin, taken by each charged live call
    balance: { type: Number, default: 0 },
    // Free test calls on the sandbox keys (sample data, no real lookup)
    sandboxCredits: { type: Number, default: 0, min: 0 },
    // ₹ per live call that returns vehicle details, set by the admin per API ('rc' vehicle number,
    // 'chassis' chassis number). 0 / unset: no live calls on that API until a rate is set.
    rates: {
      rc: { type: Number, default: 0, min: 0 },
      chassis: { type: Number, default: 0, min: 0 }
    },
    // Admin's own note (not shown to the user)
    note: { type: String, trim: true },
    lastLoginAt: { type: Date }
  },
  { timestamps: true }
)

module.exports = mongoose.model('ConsoleUser', consoleUserSchema)
