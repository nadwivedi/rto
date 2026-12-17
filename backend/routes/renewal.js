const express = require('express')
const router = express.Router()
const { getRenewals, markLost, reopen } = require('../controllers/renewalController')

// All routes are protected by userAuth middleware applied in index.js

router.get('/', getRenewals)
router.post('/lost', markLost)
router.post('/reopen', reopen)

module.exports = router
