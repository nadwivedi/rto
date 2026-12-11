const jwt = require('jsonwebtoken')
const ConsoleUser = require('../models/ConsoleUser')

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-this-in-production'

// API console (apiconsole.rtosarthi.com) login: the consoleToken cookie, made at console login. A blocked
// account is logged out.
const consoleAuth = async (req, res, next) => {
  const token = req.cookies?.consoleToken
  if (!token) return res.status(401).json({ success: false, message: 'Please log in' })
  try {
    const decoded = jwt.verify(token, JWT_SECRET)
    if (decoded.type !== 'console') return res.status(401).json({ success: false, message: 'Please log in' })
    const user = await ConsoleUser.findById(decoded.id).lean()
    if (!user) return res.status(401).json({ success: false, message: 'Please log in' })
    if (user.status !== 'active') return res.status(403).json({ success: false, blocked: true, message: 'Your account is blocked. Please contact RTO Sarthi.' })
    req.consoleUser = user
    next()
  } catch {
    res.status(401).json({ success: false, message: 'Your login has expired. Please log in again.' })
  }
}

module.exports = consoleAuth
