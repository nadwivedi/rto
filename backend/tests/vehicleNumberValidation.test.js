const test = require('node:test')
const assert = require('node:assert')
const { cleanVehicleNumber } = require('../utils/vehicleInfoProvider')
const { isValidVehicleNumber } = require('../utils/vehicleNumber')

test('real registration numbers pass', () => {
  for (const vno of ['CG04AB1234', 'cg 04-ab 1234', 'MH02DV5932', 'WB07T6123', 'MH12A1234', 'MH121234', 'MP20MZ0636', 'DL1CAB1234', 'DL4SCB2791', 'DL10CA1234', '22BH1234AB', 'CG00NF0000']) {
    assert.ok(isValidVehicleNumber(cleanVehicleNumber(vno)), vno)
  }
})

test('wrong numbers are rejected before any API call', () => {
  for (const vno of ['MH\\02DV5932', 'WB7T6123', 'MH14FT1191\\', 'MP09', '8260259258', 'YOUR_VEHICLE_NUMBER', 'XX01AB1234', 'MH12ABCD1234', 'MH12AB12345', 'MP20MZ636', 'MH32AR879', 'CG04123', 'MH12A12', 'G08P5259', 'DL04SCB2791', 'DL10CAB1234','UPDB9028', '6955', '']) {
    assert.ok(!isValidVehicleNumber(cleanVehicleNumber(vno)), vno)
  }
})
