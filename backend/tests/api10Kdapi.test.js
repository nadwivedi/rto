// API 10 (KDAPI). No database, no network: axios, ApiUsage and the admin alerts are stubbed.
process.env.KDAPI_API_KEY = 'ak_test'
process.env.KDAPI_API_SECRET = 'as_test'
delete process.env.KDAPI_RC_METHOD
delete process.env.KDAPI_RC_FIELD
delete process.env.KDAPI_BASE_URL
const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')

const alerts = []
const stubModule = (rel, exports) => {
  const file = path.join(__dirname, '..', rel)
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}
stubModule('models/ApiUsage.js', { findOneAndUpdate: async () => {} })
stubModule('utils/adminAlerts.js', { raiseAlert: async (a) => { alerts.push(a) }, autoResolveAlerts: async () => {} })

const axios = require('axios')
let reply
let requests = []
axios.post = async (url, body, config) => {
  requests.push({ url, body, config })
  if (reply instanceof Error) throw reply
  return reply
}

const { fetchVehicleInfo, KEY_PROVIDERS } = require('../utils/vehicleInfoProvider')
const lookup = (vno) => fetchVehicleInfo(vno, { provider: 'api10' })

const RECORD = {
  rc_number: 'HR55AS6832', registration_date: '2019-03-12', owner_name: 'RAM KUMAR', father_name: 'SHYAM',
  present_address: 'GURUGRAM', chassis_number: 'CH123', engine_number: 'EN123',
  maker_description: 'MARUTI SUZUKI', maker_model: 'SWIFT', fuel_type: 'PETROL', insurance_upto: '2027-01-10', rto_code: 'HR55'
}

beforeEach(() => { alerts.length = 0; requests = [] })

test('API 10 can be chosen for API keys', () => {
  assert.equal(KEY_PROVIDERS.api10, 'API 10 – KDAPI')
})

test('API 10: snake_case record, key / secret and regNumber sent to rc-v1', async () => {
  reply = { status: 200, data: { success: true, request_id: 'r1', data: { detail: RECORD }, charged: 1 } }
  const r = await lookup('HR55AS6832')
  assert.equal(r.found, true)
  assert.equal(r.charged, true)
  assert.deepEqual(r.servedBy, ['api10'])
  assert.equal(r.data.OWNER_NAME, 'RAM KUMAR')
  assert.equal(r.data.CHASI_NO, 'CH123')
  assert.equal(r.data.MAKER_DESC, 'MARUTI SUZUKI')
  assert.equal(requests[0].url, 'https://kdapi.in/api/v1/rc-v1')
  assert.deepEqual(requests[0].body, { regNumber: 'HR55AS6832' })
  assert.equal(requests[0].config.headers['X-API-Key'], 'ak_test')
  assert.equal(requests[0].config.headers['X-API-Secret'], 'as_test')
})

// KDAPI rc-v1's real reply for HR55AS6832 (9 Dec 2026)
const RC_V1_REPLY = { success: true, request_id: 'b1', charged: 0.5, data: { name: 'Vehicle Number Details', type: 'Success', message: 'Vehicle Details fetched successfully', status: '200', success: true, detail: {
  registeredPlace: 'RTA, GURGAON, Haryana', pucUpTo: '2027-07-01', rcStatus: 'ACTIVE', unladenWt: null, vehicleMmv: null, hypothecation: true,
  financier: 'AU SMALL FINANCE BANK LIMITED', vehicleCategory: 'LPV', fuelType: null, rawFuelType: 'PETROL/CNG', registeredAt: '2024-03-14',
  color: 'PEARL ARCTIC WHITE', rcNormsDesc: 'BHARAT STAGE VI', engineNo: null, chassisNo: null, chassisNoFull: null,
  insuranceCompany: 'TATA AIG GENERAL INSURANCE CO. LTD.', insuranceUpTo: '2027-03-05', rtoNocIssued: 'false', manufacturingMonthYr: '02/2024',
  fitnessUpTo: '2028-03-13', taxUpTo: '2027-03-31', vehicleClassDesc: 'Motor Cab(LPV)', registrationNumber: 'HR55AS6832', modelImageUrl: null,
  seatCap: '7', insurancePolicyNo: '', isCommercial: true, isCommercialFrachiseRegion: true, updatedAt: '2026-12-09 21:48:36', brand: null,
  model: null, year: null, regn_year: '2024', states: { state_id: 2, state_code: 'HR', state_name: 'Haryana' },
  RTO: { rto_detail_id: 474, rto_code: 'HR-55', city_id: 5 }, rc_model: 'ERTIGA VXI (O) CNG', full_details: null,
  rc_owner_name: 'GIRIRAJ TOURS & TRAVELS PVT LTD', rc_owner_name_masked: 'G*R*R*J*T*U*S*&*T*A*E*S*P*T*L*D', rc_vh_class_desc: 'Motor Cab(LPV)',
  rc_owner_sr: '1', ds_details: null
} } }

test('API 10: KDAPI rc-v1 reply (record in data.detail) in the usual fields', async () => {
  reply = { status: 200, data: RC_V1_REPLY }
  const r = await lookup('HR55AS6832')
  assert.equal(r.found, true)
  assert.equal(r.charged, true)
  const d = r.data
  assert.equal(d.REGN_NO, 'HR55AS6832')
  assert.equal(d.REGN_DT, '14-Mar-2024')
  assert.equal(d.OWNER_NAME, 'GIRIRAJ TOURS & TRAVELS PVT LTD')
  assert.equal(d.STATE_CD, 'HR')
  assert.equal(d.RTO_CD, '55')
  assert.equal(d.MAKER_MODEL, 'ERTIGA VXI (O) CNG')
  assert.equal(d.FUEL_DESC, 'PETROL/CNG')
  assert.equal(d.INSURANCE_COMP, 'TATA AIG GENERAL INSURANCE CO. LTD.')
  assert.equal(d.INSURANCE_UPTO, '05-Mar-2027')
  assert.equal(d.FIT_UPTO, '13-Mar-2028')
  assert.equal(d.TAX_UPTO, '31-Mar-2027')
  assert.equal(d.PUCC_UPTO, '01-Jul-2027')
  assert.equal(d.FINANCER_DETAILS, 'AU SMALL FINANCE BANK LIMITED')
  assert.equal(d.REGISTERED_AT, 'RTA, GURGAON, Haryana')
  assert.equal(d.VEHICLE_CLASS, 'Motor Cab(LPV)')
  assert.equal(d.SEATING_CAPACITY, '7')
  assert.equal(d.IS_COMMERCIAL, 'TRUE')
  assert.equal(d.CHASI_NO, 'NA')
  assert.deepEqual(d.EXTRA_DETAILS, { 'Rto Noc Issued': 'No' })
})

test('API 10: success with no detail is not found, no alert', async () => {
  reply = { status: 200, data: { success: true, charged: 0, data: { type: 'Failure', message: 'No record found', detail: null } } }
  const r = await lookup('HR55AS6832')
  assert.equal(r.found, false)
  assert.equal(alerts.length, 0)
})

test('API 10: record inside data.result is read too', async () => {
  reply = { status: 200, data: { success: true, data: { result: RECORD } } }
  const r = await lookup('HR55AS6832')
  assert.equal(r.found, true)
  assert.equal(r.data.ENG_NO, 'EN123')
})

test('API 10: "not permitted" is our account problem: unavailable and an alert', async () => {
  reply = { status: 200, data: { success: false, error: 'Access to this API method is not permitted for your account. Please contact support to request access.', charged: 0 } }
  await assert.rejects(lookup('HR55AS6832'), (e) => e.providerUnavailable)
  assert.equal(alerts[0].source, 'api10')
})

test('API 10: 404 no record is a plain not found, no alert', async () => {
  reply = { status: 404, data: { success: false, error: 'Vehicle not found', charged: 0 } }
  const r = await lookup('HR55AS6832')
  assert.equal(r.found, false)
  assert.equal(r.charged, false)
  assert.equal(alerts.length, 0)
})

test('API 10: another vehicle\'s record is never shown', async () => {
  reply = { status: 200, data: { success: true, data: { detail: { ...RECORD, rc_number: 'DL01AB1234' } } } }
  await assert.rejects(lookup('HR55AS6832'), (e) => e.providerUnavailable)
})

test('API 10: not set up without key / secret', async () => {
  const saved = process.env.KDAPI_API_SECRET
  delete process.env.KDAPI_API_SECRET
  try {
    await assert.rejects(lookup('HR55AS6832'), (e) => e.providerUnavailable)
    assert.equal(alerts[0].code, 'NOT_SET_UP')
  } finally {
    process.env.KDAPI_API_SECRET = saved
  }
})

test('API 10: HTTP 500 with a JSON error keeps KDAPI\'s reason for the alert', async () => {
  reply = { status: 500, data: { success: false, error: 'Access to this API method is not permitted for your account.', charged: 0 } }
  await assert.rejects(lookup('HR55AS6832'), (e) => e.providerUnavailable && /not permitted/.test(e.detail))
  assert.match(alerts[0].message, /not permitted/)
})

test('API 10: a 422 validation error is our request\'s problem, not "not found"', async () => {
  reply = { status: 422, data: { success: false, error: 'Request validation failed.', errors: ["The 'regNumber' field is required."], charged: 0 } }
  await assert.rejects(lookup('HR55AS6832'), (e) => e.providerUnavailable)
})
