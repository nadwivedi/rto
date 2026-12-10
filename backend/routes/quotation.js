const express = require('express')
const router = express.Router()
const {
  getQuotations,
  getNextNumber,
  getQuotation,
  createQuotation,
  updateQuotation,
  updateStatus,
  deleteQuotation
} = require('../controllers/quotationController')

// All routes are protected by userAuth middleware applied in index.js

router.get('/', getQuotations)
router.get('/next-number', getNextNumber)
router.get('/:id', getQuotation)
router.post('/', createQuotation)
router.put('/:id', updateQuotation)
router.patch('/:id/status', updateStatus)
router.delete('/:id', deleteQuotation)

module.exports = router
