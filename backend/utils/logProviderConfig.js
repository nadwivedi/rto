// Prints at startup which vehicle API keys the backend has, with keys hidden, so a stale or
// missing value in .env shows up in the pm2 logs (pm2 logs rto).
const keyState = (value) => (value ? `set (...${String(value).slice(-4)})` : 'MISSING')

module.exports = () => {
  console.log(`[Vehicle APIs] API 3 key (PARZIVAL_API_KEY): ${keyState(process.env.PARZIVAL_API_KEY)}`)
  console.log(`[Vehicle APIs] API 5 HSRP key (PARZIVAL5_API_KEY): ${keyState(process.env.PARZIVAL5_API_KEY)}`)
}
