const mongoose = require('mongoose')
const ApiKey = require('../models/ApiKey')
const User = require('../models/User')
const { DEFAULT_PROVIDER } = require('./vehicleInfoProvider')

// Vehicle info sources that were removed: API 2, API 5, the Localhost API and the combined
// API 2 + 4 / API 3 + 2. Keys and users still on one of them, or saved before the provider field
// existed, are moved to the default (API 7) once at startup.
// updateMany skips validation, so these no longer being in the enums does not get in the way.
const REMOVED = ['api2', 'api5', 'api24', 'api32', 'localapi']
// API 1 was the Nikhil RC API (removed); API 1 is now IDSPay RC to Mobile, for chosen app users only.
// API keys can never be on API 1, so keys on it always move. Users on the old Nikhil API 1 are moved once
// (marked in the migrations collection), so users the admin later puts on IDSPay API 1 stay there.
const NIKHIL_API1_MOVED = 'nikhil-api1-users-moved'

const migrateRemovedProviders = async () => {
  try {
    const migrations = mongoose.connection.db.collection('migrations')
    const nikhilDone = await migrations.findOne({ _id: NIKHIL_API1_MOVED })
    const userRemoved = nikhilDone ? REMOVED : [...REMOVED, 'api1']
    const [keys, users] = await Promise.all([
      ApiKey.updateMany({ $or: [{ provider: { $in: [...REMOVED, 'api1'] } }, { provider: { $exists: false } }] }, { $set: { provider: DEFAULT_PROVIDER } }),
      User.updateMany({ $or: [{ rcProvider: { $in: userRemoved } }, { rcProvider: { $exists: false } }] }, { $set: { rcProvider: DEFAULT_PROVIDER } })
    ])
    if (!nikhilDone) await migrations.updateOne({ _id: NIKHIL_API1_MOVED }, { $set: { at: new Date(), users: users.modifiedCount } }, { upsert: true })
    if (keys.modifiedCount || users.modifiedCount) {
      console.log(`[Vehicle APIs] Moved ${keys.modifiedCount} API key(s) and ${users.modifiedCount} user(s) from removed APIs to ${DEFAULT_PROVIDER}`)
    }
  } catch (err) {
    console.error('[Vehicle APIs] Moving keys / users off removed APIs failed:', err.message)
  }
}

module.exports = migrateRemovedProviders
