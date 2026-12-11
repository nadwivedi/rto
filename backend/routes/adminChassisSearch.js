const express = require('express')
const router = express.Router()
const adminAuthMiddleware = require('../middleware/adminAuth')
const controller = require('../controllers/adminChassisSearchController')

router.use(adminAuthMiddleware)

// A search (body: { chassis, force, provider: 'api1' Nikhil (default) | 'api3' ParzivalHub }); a chassis
// already found is answered from the saved search
// unless force is true
router.post('/', controller.search)
// The last limits each chassis API reported, earlier searches, and one with its exact reply (no API call)
router.get('/usage', controller.usage)
router.get('/', controller.list)
router.get('/:id', controller.getOne)

module.exports = router
