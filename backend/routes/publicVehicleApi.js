const express = require('express')
const router = express.Router()
const publicVehicleApiController = require('../controllers/publicVehicleApiController')

// Vehicle details for customers with an API key (x-api-key header). No login.
router.get('/vehicle-info', publicVehicleApiController.lookupVehicle)
router.post('/vehicle-info', publicVehicleApiController.lookupVehicle)

// Chassis number (+ engine number on PeriOne keys) -> vehicle details, for Chassis to RC API keys.
// /chassis-to-vehicle is the documented path; /chassis-info is kept for customers already using it.
router.get('/chassis-to-vehicle', publicVehicleApiController.lookupChassis)
router.post('/chassis-to-vehicle', publicVehicleApiController.lookupChassis)
router.get('/chassis-info', publicVehicleApiController.lookupChassis)
router.post('/chassis-info', publicVehicleApiController.lookupChassis)

module.exports = router
