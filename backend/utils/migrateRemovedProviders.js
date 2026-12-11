const ApiKey = require('../models/ApiKey')
const User = require('../models/User')
const { DEFAULT_PROVIDER } = require('./vehicleInfoProvider')

// Vehicle info sources that were removed: API 2, API 5, the Localhost API and the combined
// API 2 + 4 / API 3 + 2. Keys and users still on one of them, or saved before the provider field
// existed, are moved to the default (API 7) once at startup.
// updateMany skips validation, so these no longer being in the enums does not get in the way.
// (API 1, the Nikhil API, was removed too but is back, so it is not moved any more)
const REMOVED = ['api2', 'api5', 'api24', 'api32', 'localapi']

const migrateRemovedProviders = async () => {
  try {
    const [keys, users] = await Promise.all([
      ApiKey.updateMany({ $or: [{ provider: { $in: REMOVED } }, { provider: { $exists: false } }] }, { $set: { provider: DEFAULT_PROVIDER } }),
      User.updateMany({ $or: [{ rcProvider: { $in: REMOVED } }, { rcProvider: { $exists: false } }] }, { $set: { rcProvider: DEFAULT_PROVIDER } })
    ])
    if (keys.modifiedCount || users.modifiedCount) {
      console.log(`[Vehicle APIs] Moved ${keys.modifiedCount} API key(s) and ${users.modifiedCount} user(s) from removed APIs to ${DEFAULT_PROVIDER}`)
    }
  } catch (err) {
    console.error('[Vehicle APIs] Moving keys / users off removed APIs failed:', err.message)
  }
}

module.exports = migrateRemovedProviders
