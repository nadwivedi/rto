// API 4 (PeriOne): rcPermitDetails -> the state (regular) permit in PERMIT_* and the National Permit in
// RC_NP_NO / RC_NP_UPTO / RC_NP_ISSUED_BY. No database, no network: axios and the alerts are stubbed.
process.env.PERIONE_CLIENT_ID = 'cid'
process.env.PERIONE_CLIENT_SECRET = 'secret'
process.env.PERIONE_EMAIL = 'ops@example.com'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')
const axios = require('axios')

const stubModule = (rel, exports) => {
  const file = path.join(__dirname, '..', rel)
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}
stubModule('models/ApiUsage.js', { findOneAndUpdate: async () => {} })
stubModule('utils/adminAlerts.js', { raiseAlert: async () => {}, autoResolveAlerts: async () => {} })

const { fetchVehicleInfo } = require('../utils/vehicleInfoProvider')

// PeriOne's reply for NL01AJ4343 (Dec 2026), with both permits
const RECORD = {
  rcInsurancePolicyNo: 'OG-27-2043-1803-00000262', rcFinancer: 'SUNDARAM FINANCE LTD',
  rcPermitType: 'National Permit [MULTI AXLE GOODS VCH(<=50tons)]', rcStatus: 'ACTIVE', rcUnldWt: '9900',
  rcManuMonthYr: '10/2024', rcSeatCap: '3', rcInsuranceUpto: '17-Oct-2027', rcInsuranceComp: 'Bajaj General Insurance Co. Ltd.',
  rcSaleAmt: '2780510.0', rcBodyTypeDesc: 'CONTAINER BODY', rcPermitValidUpto: '24-Nov-2029', rcTaxUpto: '31-Dec-2026',
  rcPermitNo: 'NL2024-NP-5350B', rcPurchaseDt: '18-Oct-2024', rcFuelDesc: 'DIESEL', rcRegisteredAt: 'KOHIMA RTO, Nagaland',
  rcPuccUpto: '18-Dec-2028', rcMakerDesc: 'TATA MOTORS LTD', rcRegnDt: '25-Nov-2024', rcColor: 'TITANIUM_WHITE',
  rcMakerModel: 'TATA LPT 2823 BSVI', rcVhClassDesc: 'Goods Carrier', rcVhType: 'T', rcFitUpto: '20-Nov-2028', rcNoCyl: '6',
  rcRegnNo: 'NL01AJ4343', rcWheelbase: '6730', rcVchCatg: 'HGV', rcPermitIssuingAuthority: 'TRANSPORT COMMISSIONERATE',
  rcRegnUpto: '24-Nov-2039',
  rcPermitDetails: [
    { rcPermitValidUpto: '24-Nov-2029', rcPermitNo: 'NL2024-NP-5350B', rcPermitIssuingAuthority: 'TRANSPORT COMMISSIONERATE', permitKind: 'REGULAR_PERMIT', rcPermitType: 'National Permit [MULTI AXLE GOODS VCH(<=50tons)]' },
    { rcPermitValidUpto: '24-Nov-2027', rcPermitNo: 'NP/NL/99/102026/116568', rcPermitIssuingAuthority: 'STA', permitKind: 'NATIONAL_PERMIT', rcPermitType: null }
  ]
}
const reply = (record) => ({ status: 200, data: { response: [{ response: record, responseStatus: 'SUCCESS', message: null }], code: '200', message: 'Success' } })

test('PeriOne: state permit in PERMIT_*, National Permit in RC_NP_*', async () => {
  axios.post = async () => reply(RECORD)
  const r = await fetchVehicleInfo('NL01AJ4343', { provider: 'api4' })
  assert.equal(r.found, true)
  assert.equal(r.data.PERMIT_NO, 'NL2024-NP-5350B')
  assert.equal(r.data.PERMIT_TYPE, 'National Permit [MULTI AXLE GOODS VCH(<=50tons)]')
  assert.equal(r.data.PERMIT_VALID_UPTO, '24-Nov-2029')
  assert.equal(r.data.PERMIT_ISSUING_AUTHORITY, 'TRANSPORT COMMISSIONERATE')
  assert.equal(r.data.RC_NP_NO, 'NP/NL/99/102026/116568')
  assert.equal(r.data.RC_NP_UPTO, '24-Nov-2027')
  assert.equal(r.data.RC_NP_ISSUED_BY, 'STA')
})

test('PeriOne without rcPermitDetails: the top-level permit as before, National Permit NA', async () => {
  const { rcPermitDetails, ...old } = RECORD
  axios.post = async () => reply(old)
  const r = await fetchVehicleInfo('NL01AJ4343', { provider: 'api4' })
  assert.equal(r.data.PERMIT_NO, 'NL2024-NP-5350B')
  assert.equal(r.data.PERMIT_VALID_UPTO, '24-Nov-2029')
  assert.equal(r.data.RC_NP_NO, 'NA')
  assert.equal(r.data.RC_NP_UPTO, 'NA')
})

test('PeriOne with only a National Permit entry: the state permit stays from the top level', async () => {
  axios.post = async () => reply({ ...RECORD, rcPermitDetails: [RECORD.rcPermitDetails[1]] })
  const r = await fetchVehicleInfo('NL01AJ4343', { provider: 'api4' })
  assert.equal(r.data.PERMIT_NO, 'NL2024-NP-5350B')
  assert.equal(r.data.RC_NP_NO, 'NP/NL/99/102026/116568')
})
