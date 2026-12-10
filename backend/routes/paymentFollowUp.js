const express = require('express')
const router = express.Router()
const {
  getPaymentFollowUps,
  getPaymentFollowUp,
  createPaymentFollowUp,
  updatePaymentFollowUp,
  addCall,
  updateStatus,
  deletePaymentFollowUp
} = require('../controllers/paymentFollowUpController')

// All routes are protected by userAuth middleware applied in index.js

router.get('/', getPaymentFollowUps)
router.get('/:id', getPaymentFollowUp)
router.post('/', createPaymentFollowUp)
router.put('/:id', updatePaymentFollowUp)
router.post('/:id/calls', addCall)
router.patch('/:id/status', updateStatus)
router.delete('/:id', deletePaymentFollowUp)

module.exports = router
