const express = require('express')
const router = express.Router()
const adminAuthMiddleware = require('../middleware/adminAuth')
const adminAuditController = require('../controllers/adminAuditController')

router.use(adminAuthMiddleware)

// Everything an admin created, edited or deleted
router.get('/activity', adminAuditController.getActivity)
// User-wise: pick a user, then everything about them (created, edited, bought ...)
router.get('/users', adminAuditController.listUsers)
router.get('/users/:id', adminAuditController.getUserActivity)

module.exports = router
