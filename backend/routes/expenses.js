const express = require('express')
const router = express.Router()
const expenseController = require('../controllers/expenseController')

// Types first, so "/types" is not read as an expense id
router.get('/types', expenseController.listTypes)
router.post('/types', expenseController.createType)
router.put('/types/:id', expenseController.renameType)
router.delete('/types/:id', expenseController.deleteType)

router.get('/', expenseController.listExpenses)
router.post('/', expenseController.createExpense)
router.put('/:id', expenseController.updateExpense)
router.delete('/:id', expenseController.deleteExpense)

module.exports = router
