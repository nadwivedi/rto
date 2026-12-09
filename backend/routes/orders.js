const express = require('express')
const router = express.Router()
const orderController = require('../controllers/orderController')

router.get('/', orderController.listOrders)
router.post('/', orderController.createOrder)
router.get('/:id', orderController.getOrder)
router.put('/:id', orderController.updateOrder)
router.delete('/:id', orderController.deleteOrder)

// Work inside an order: sent to RTO, then done with the document and expiry
router.patch('/:id/items/:itemId/dispatch', orderController.setDispatch)
router.patch('/:id/items/:itemId/done', orderController.markDone)

module.exports = router
