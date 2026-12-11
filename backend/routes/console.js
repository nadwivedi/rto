const express = require('express')
const router = express.Router()
const consoleAuth = require('../middleware/consoleAuth')
const controller = require('../controllers/consoleController')

// API console (apiconsole.rtosarthi.com)
router.post('/auth/signup', controller.signup)
router.post('/auth/login', controller.login)
router.post('/auth/logout', controller.logout)

router.use(consoleAuth)
router.get('/me', controller.me)
router.post('/password', controller.changePassword)
router.get('/calls', controller.calls)
router.get('/calls/:id', controller.call)
router.get('/transactions', controller.transactions)

module.exports = router
