const express = require('express')
const router = express.Router()
const { requireAgent, poll, result } = require('../utils/localAgent')

// The owner's PC (Localhost API): take searches, send their results
router.post('/poll', requireAgent, poll)
router.post('/result', requireAgent, result)

module.exports = router
