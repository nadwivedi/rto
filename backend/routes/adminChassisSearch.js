const express = require('express')
const router = express.Router()
const adminAuthMiddleware = require('../middleware/adminAuth')
const controller = require('../controllers/adminChassisSearchController')

router.use(adminAuthMiddleware)

// A paid search (body: { chassis, force }); a chassis already found is answered from the saved search
// unless force is true
router.post('/', controller.search)
// Earlier searches, and one with its exact reply (no API call)
router.get('/', controller.list)
router.get('/:id', controller.getOne)

module.exports = router
