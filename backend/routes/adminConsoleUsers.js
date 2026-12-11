const express = require('express')
const router = express.Router()
const adminAuthMiddleware = require('../middleware/adminAuth')
const controller = require('../controllers/adminConsoleUserController')

// API console users (apiconsole.rtosarthi.com): balance, sandbox credits, rates and live keys
router.use(adminAuthMiddleware)
router.get('/', controller.list)
router.get('/:id', controller.getOne)
router.patch('/:id', controller.update)
router.post('/:id/balance', controller.addBalance)
router.post('/:id/sandbox', controller.addSandbox)
router.post('/:id/keys', controller.createKey)
router.patch('/:id/keys/:keyId', controller.setKeyActive)

module.exports = router
