const crypto = require('crypto')

// 'TXN' + India date/time + 6 random hex: TXN20261211143005A1B2C3 (sorts by time, never repeats in practice)
const newTransactionId = (prefix = 'TXN') => {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().replace(/\D/g, '').slice(0, 14)
  return `${prefix}${ist}${crypto.randomBytes(3).toString('hex').toUpperCase()}`
}

module.exports = { newTransactionId }
