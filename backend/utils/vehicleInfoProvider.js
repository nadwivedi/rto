const axios = require('axios')
const mongoose = require('mongoose')
const ApiUsage = require('../models/ApiUsage')
const Api8Lookup = require('../models/Api8Lookup')
const { raiseAlert, autoResolveAlerts } = require('./adminAlerts')
const { withLogContext, getLogContext } = require('./logContext')

const toNumber = (value) => {
  const n = Number(value)
  return value !== null && value !== '' && Number.isFinite(n) ? n : undefined
}

// A provider's "there is no vehicle" text in a detail field ('Vehicle Details not Found', 'Not Available',
// 'No Data Found', 'Record not exist' ...): such a reply is not found, and is not charged to the user
const NOT_FOUND_TEXT = /not\s*found|not\s*available|not\s*exist|\bno\s+(record|data|details?)\b|unavailable|invalid/i
const DETAIL_FIELDS = ['OWNER_NAME', 'MAKER_DESC', 'MAKER_MODEL', 'VEHICLE_CLASS', 'CHASI_NO', 'ENG_NO', 'REGN_DT']

/**
 * The provider answers an unknown number with a normal-looking reply such as
 * { REGN_NO: 'Vehicle Details not Found' } and no error flag. Treat a reply as a
 * real vehicle only when at least one detail field holds a real value.
 */
const hasVehicleDetails = (data) =>
  DETAIL_FIELDS.some((field) => {
    const value = String(data[field] ?? '').trim()
    return value !== '' && !NOT_FOUND_TEXT.test(value)
  })

// 'cg 04-ab 1234' -> 'CG04AB1234'
const cleanVehicleNumber = (raw) => String(raw || '').replace(/[\s-]/g, '').toUpperCase()

// The vehicle info sources an API key can be set to use (ApiKey.provider)
// (API 2, API 5, the old API 8 (Satmat) and the API 2 + 4 / API 3 + 2 combinations were removed; their keys and users
// were moved to API 7, see utils/migrateRemovedProviders. API 1 is now IDSPay RC to Mobile, used only inside API 8 + API 1)
// Used when a key or user has no (or a removed) provider saved
const DEFAULT_PROVIDER = 'api7'

const PROVIDERS = {
  // IDSPay RC to Mobile: only the registered mobile number (no owner, dates ...). For API keys and app users.
  // Also asked inside API 8 + API 1 (mobile) and API 8 + Parzival + API 1 for its mobile number.
  api1: 'API 1 – IDSPay RC to Mobile',
  api3: 'API 3 – Parzival API',
  api4: 'API 4 – PeriOne API',
  // Basic details (owner, address, chassis, mobile, PUC, policy no) from vehicleinfo.online
  api7: 'API 7 – Telegram basic details',
  // PeriOne first; only when it has the vehicle, API 7 fills in owner / mobile / chassis / address
  api47: 'PeriOne + API 7 (transport advanced)',
  // Full RC record from Surepass RC Full (kyc-api.surepass.app)
  api8: 'API 8 – Surepass API',
  // Advanced RC record from RechargeKit (rechargkit.biz) Advanced RC Verification
  api9: 'API 9 – RechargeKit API',
  // RC details from KDAPI (kdapi.in), method rc-v1
  api10: 'API 10 – KDAPI',
  // API 7 first; only when API 7 fails or does not find the vehicle, API 3 is asked (see FALLBACK).
  // Given to chosen app users only, not API keys
  api73: 'API 7 or API 3 (fallback)',
  // API 10 (KDAPI) first; only when API 10 fails (500 / 502, timeout, no access ...) or does not find the
  // vehicle, API 7 is asked (see FALLBACK). For API keys and app users
  api107: 'API 10 + API 7 (fallback)',
  // API 8 (Surepass) gives the whole record; only when it found the vehicle, API 1 (IDSPay RC to Mobile)
  // is asked for the registered mobile number (see WITH_MOBILE). For API keys and app users
  api81: 'API 8 + API 1 (mobile)',
  // Premium: API 8 (Surepass, with its own retries on HTTP 500 / 502 / 503) first; only when it fails or does
  // not find the vehicle, API 3 (Parzival, costly) is asked, and asked a second time when that finds nothing
  // (see FALLBACK). Given to chosen app users only, not API keys
  api83: 'API 8 + API 3 (Surepass, then Parzival)',
  // Premium with mobile: API 8 (Surepass, at most 6 calls: the first and up to 5 retries on HTTP 500 / 502 / 503)
  // first; only when it fails or does not find the vehicle, API 3 (Parzival, at most 2 calls). Whichever found
  // the vehicle, API 1 (IDSPay RC to Mobile) is then asked for the registered mobile number (see FALLBACK).
  // Given to chosen app users only, not API keys
  api831: 'API 8 + Parzival + API 1 (mobile)'
}
// The name of any source
const sourceName = (source) => PROVIDERS[source] || source
// Sources given to chosen app users only, never to API keys
const USER_ONLY_PROVIDERS = ['api73', 'api83', 'api831']
const KEY_PROVIDERS = Object.fromEntries(Object.entries(PROVIDERS).filter(([id]) => !USER_ONLY_PROVIDERS.includes(id)))

// The fields every reply has, in the order the old API 1 used. Every
// API's reply is turned into exactly these fields, so a customer gets the same JSON from all of them.
// The permit fields after PERMIT_ISSUE_DATE and PURCHASE_DT / SALE_AMT are filled where the API
// sends them (VEHICLE_AGE .. OWNERSHIP_CHANGE came from the removed API 2). IS_COMMERCIAL is 'TRUE' / 'FALSE'.
// PERMIT_* is the vehicle's own (state / regular) permit; RC_NP_NO / RC_NP_UPTO / RC_NP_ISSUED_BY its
// National Permit authorisation, a separate document with its own number and validity.
const API1_FIELDS = [
  'REGN_NO', 'REGN_DT', 'REGN_UPTO', 'OWNER_NAME', 'F_NAME', 'STATE_CD', 'RTO_CD', 'PRESENT_ADDRESS',
  'PERMANENT_ADDRESS', 'MOBILE_NO', 'CHASI_NO', 'ENG_NO', 'MAKER_DESC', 'MAKER_MODEL', 'BODY_TYPE_DESC',
  'FUEL_DESC', 'COLOR', 'FIT_UPTO', 'INSURANCE_COMP', 'INSURANCE_UPTO', 'MANU_MONTH_YR', 'POLICY_NO',
  'PUC_UPTO', 'INS_POLICY_NO', 'FINANCER_DETAILS', 'PERMIT_NO', 'PERMIT_ISSUE_DATE',
  'PERMIT_TYPE', 'PERMIT_CATEGORY', 'PERMIT_VALID_FROM', 'PERMIT_VALID_UPTO', 'PERMIT_ISSUING_AUTHORITY', 'RC_NP_NO',
  'RC_NP_UPTO', 'RC_NP_ISSUED_BY', 'REGISTERED_AT', 'STATUS_AS_ON', 'PUCC_UPTO', 'PUCC_NO', 'STATUS', 'VEHICLE_SURRENDERED_TO_DEALER',
  'CURRENTADD_STATENAME', 'CURRENTADD_DISTRICTCODE', 'CURRENTADD_PINCODE', 'VEHICLE_CLASS',
  'VEHICLE_CATEGORY', 'SEATING_CAPACITY', 'SLEEPER_CAPACITY', 'STANDING_CAPACITY', 'OWNER_SERIAL_NO',
  'UNLADEN_WEIGHT', 'LADEN_WEIGHT', 'WHEELBASE', 'NO_OF_CYLINDERS', 'CUBIC_CAPACITY', 'FUEL_NORMS',
  'TAX_UPTO', 'BLACKLIST_STATUS', 'NOC_DETAILS', 'IS_COMMERCIAL', 'PURCHASE_DT', 'SALE_AMT',
  'VEHICLE_AGE', 'CLAIM_MADE', 'PREV_NCB', 'RTO_ADDRESS', 'RTO_PHONE',
  'RTO_CITY', 'RTO_WEBSITE', 'INSURANCE_STATUS', 'OWNERSHIP_CHANGE'
]

const RC_DATE_FIELDS = [
  'REGN_DT', 'REGN_UPTO', 'FIT_UPTO', 'INSURANCE_UPTO', 'PUC_UPTO', 'PUCC_UPTO',
  'PERMIT_ISSUE_DATE', 'PERMIT_VALID_FROM', 'PERMIT_VALID_UPTO', 'RC_NP_UPTO', 'TAX_UPTO'
]

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// '2023-02-14' or '14/02/2023' -> '14-Feb-2023', the date format API 1 uses
const toApi1Date = (value) => {
  const s = String(value).trim()
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return MONTHS[Number(m[2]) - 1] ? `${m[3]}-${MONTHS[Number(m[2]) - 1]}-${m[1]}` : s
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (m) return MONTHS[Number(m[2]) - 1] ? `${m[1]}-${MONTHS[Number(m[2]) - 1]}-${m[3]}` : s
  return s
}

// A value worth sending: not empty, not the provider's 'NA' placeholder and not masked (N*****N)
const isReal = (v) => v !== undefined && v !== null && !/^(|na|n\/a|null|none|-)$/i.test(String(v).trim()) && !String(v).includes('*')

// The reply API 1 sends: its fields in its order, every value a string, 'NA' where there is none.
// Every provider's reply goes through this so a user or API key customer gets the same JSON from all of them.
const toApi1Reply = (data) => {
  const filled = {}
  for (const field of API1_FIELDS) {
    const value = data[field]
    filled[field] = value === undefined || value === null || value === '' ? 'NA' : String(value)
  }
  return filled
}

// API 3 (ParzivalHub): POST { vehicle_number } with the key as a Bearer token. It replies
// { success, status: 'found', data: {...}, meta: { charged } } or { success: false, error: { code, message } }.
const API3_URL = 'https://api.parzivalhub.com/v1/rc-details'

// API 1 field <- API 3 field. API 3 sends clean snake_case names, so one name per field.
const API3_FIELDS = {
  REGN_NO: 'registration_number',
  REGN_DT: 'registration_date',
  REGN_UPTO: 'registration_upto',
  OWNER_NAME: 'owner_name',
  F_NAME: 'father_name',
  STATE_CD: 'state_code',
  RTO_CD: 'rto_code',
  PRESENT_ADDRESS: 'present_address',
  PERMANENT_ADDRESS: 'permanent_address',
  MOBILE_NO: 'mobile_number',
  CHASI_NO: 'chassis_number',
  ENG_NO: 'engine_number',
  MAKER_DESC: 'maker',
  MAKER_MODEL: 'model',
  BODY_TYPE_DESC: 'body_type',
  FUEL_DESC: 'fuel_type',
  COLOR: 'color',
  FIT_UPTO: 'fitness_upto',
  INSURANCE_COMP: 'insurance_company',
  INSURANCE_UPTO: 'insurance_upto',
  MANU_MONTH_YR: 'manufacturing_date',
  POLICY_NO: 'insurance_policy_number',
  INS_POLICY_NO: 'insurance_policy_number',
  PUC_UPTO: 'puc_upto',
  PUCC_UPTO: 'puc_upto',
  PUCC_NO: 'puc_number',
  FINANCER_DETAILS: 'financier',
  PERMIT_NO: 'permit_number',
  PERMIT_ISSUE_DATE: 'permit_issue_date',
  PERMIT_TYPE: 'permit_type',
  PERMIT_CATEGORY: 'permit_category',
  PERMIT_VALID_FROM: 'permit_valid_from',
  PERMIT_VALID_UPTO: 'permit_valid_upto',
  PERMIT_ISSUING_AUTHORITY: 'permit_issuing_authority',
  REGISTERED_AT: 'rto',
  STATUS_AS_ON: 'status_as_on',
  STATUS: 'rc_status',
  CURRENTADD_STATENAME: 'state',
  CURRENTADD_DISTRICTCODE: 'district_code',
  CURRENTADD_PINCODE: 'present_address_pincode',
  VEHICLE_CLASS: 'vehicle_class',
  VEHICLE_CATEGORY: 'vehicle_category',
  SEATING_CAPACITY: 'seating_capacity',
  SLEEPER_CAPACITY: 'sleeper_capacity',
  STANDING_CAPACITY: 'standing_capacity',
  OWNER_SERIAL_NO: 'owner_serial',
  UNLADEN_WEIGHT: 'unladen_weight',
  LADEN_WEIGHT: 'gross_vehicle_weight',
  WHEELBASE: 'wheelbase',
  NO_OF_CYLINDERS: 'cylinders',
  CUBIC_CAPACITY: 'cubic_capacity',
  FUEL_NORMS: 'emission_norms',
  TAX_UPTO: 'tax_upto',
  BLACKLIST_STATUS: 'blacklist_status',
  NOC_DETAILS: 'noc_details',
  IS_COMMERCIAL: 'is_commercial'
}
const API3_DATE_FIELDS = [...RC_DATE_FIELDS, 'STATUS_AS_ON']

const mapApi3Fields = (raw) => {
  const data = {}
  for (const [field, name] of Object.entries(API3_FIELDS)) {
    const value = raw[name]
    // A live key gets full, unmasked values (only the pzk_test_ sandbox key masks them); they are
    // passed on exactly as sent, only blanks are dropped
    if (value === undefined || value === null || /^(|na|n\/a|null|none|-)$/i.test(String(value).trim())) continue
    data[field] = typeof value === 'string' ? value.trim().replace(/\s{2,}/g, ' ') : value
  }
  if (typeof data.IS_COMMERCIAL === 'boolean' || /^(true|false)$/i.test(String(data.IS_COMMERCIAL ?? ''))) {
    data.IS_COMMERCIAL = String(data.IS_COMMERCIAL).toUpperCase()
  }
  // API 3 sends permit_category -1 when there is no category
  if (String(data.PERMIT_CATEGORY) === '-1') delete data.PERMIT_CATEGORY
  if (data.CUBIC_CAPACITY !== undefined && Number.isFinite(Number(data.CUBIC_CAPACITY))) {
    data.CUBIC_CAPACITY = Number(data.CUBIC_CAPACITY).toFixed(2)
  }
  // '3/2024' -> '03/2024'
  const mfg = String(data.MANU_MONTH_YR || '').match(/^(\d{1,2})\/(\d{4})$/)
  if (mfg) data.MANU_MONTH_YR = `${mfg[1].padStart(2, '0')}/${mfg[2]}`
  for (const field of API3_DATE_FIELDS) if (data[field]) data[field] = toApi1Date(data[field])
  return data
}

const API3_USAGE_PROVIDER = 'parzivalhub'
// The same ParzivalHub account (one wallet) also serves Chassis -> RC: its own quota / charge are kept here
const API3_CHASSIS_USAGE_PROVIDER = 'parzivalhubchassis'
// Below this wallet balance (₹) the admin gets a "running low" alert, before lookups start failing
const API3_LOW_BALANCE = Number(process.env.PARZIVAL_LOW_BALANCE_ALERT) || 100

// A problem with our provider account (bad key, empty wallet, rate limit), not with the vehicle number
class ProviderError extends Error {
  constructor (message, code) {
    super(message)
    this.providerCode = code
  }
}

/**
 * Every API 3 reply ends with meta: { charged, wallet_balance, quota_remaining, access_expires_at }.
 * Keep the latest so the admin panel can show the wallet, quota and expiry. Never throws.
 * `api: 'chassis'` (Chassis -> RC): the quota, charge and expiry are that API's own and go to its own
 * row; the wallet is the account's, so it still goes to the API 3 row.
 */
const recordApi3Usage = async (meta, { vehicleNumber, userId, api = 'rc' } = {}) => {
  if (!meta || typeof meta !== 'object') return
  const snapshot = { checkedAt: new Date() }
  const wallet = toNumber(meta.wallet_balance)
  const quota = toNumber(meta.quota_remaining)
  const charge = toNumber(meta.charged)
  const expires = meta.access_expires_at ? new Date(meta.access_expires_at) : null
  if (wallet !== undefined) snapshot.walletBalance = wallet
  if (quota !== undefined) snapshot.remaining = quota
  if (charge !== undefined) snapshot.lastCharge = charge
  if (expires && !Number.isNaN(expires.getTime())) snapshot.accessExpiresAt = expires
  if (Object.keys(snapshot).length === 1) return
  if (vehicleNumber) snapshot.lastVehicleNumber = vehicleNumber
  if (userId) snapshot.lastUserId = userId

  const upsert = (provider, set) =>
    ApiUsage.findOneAndUpdate({ provider }, { $set: set }, { upsert: true, setDefaultsOnInsert: true })
  try {
    if (api === 'chassis') {
      await upsert(API3_CHASSIS_USAGE_PROVIDER, snapshot)
      if (wallet !== undefined) await upsert(API3_USAGE_PROVIDER, { checkedAt: snapshot.checkedAt, walletBalance: wallet })
    } else {
      await upsert(API3_USAGE_PROVIDER, snapshot)
    }
  } catch (err) {
    console.error('Failed to record API 3 usage:', err.message)
  }

  if (wallet !== undefined) {
    if (wallet < API3_LOW_BALANCE) {
      await raiseAlert({
        key: 'api3:low-balance',
        severity: 'warning',
        source: 'api3',
        code: 'LOW_BALANCE',
        title: 'Parzival API (API 3) wallet running low',
        message: `Wallet balance is ₹${wallet}${charge ? ` (₹${charge} per search)` : ''}. Add money from the ParzivalHub dashboard before searches start failing.`,
        vehicleNumber,
        userId
      })
    } else {
      await autoResolveAlerts('api3:low-balance')
    }
  }
}

// ParzivalHub's own data source sometimes fails for a moment and answers 502 UPSTREAM_ERROR
// ("You have not been charged — please retry shortly"), or 503 / 504. Those calls are free, so they
// are asked again a couple of times before the lookup counts as failed. A timeout is not retried
// (the user has already waited 30s).
const API3_RETRY_DELAYS_MS = (process.env.API3_RETRY_DELAYS_MS || '2000,4000')
  .split(',').map(Number).filter((n) => Number.isFinite(n) && n >= 0)
const isApi3Temporary = (err) => [502, 503, 504].includes(err?.response?.status)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const postToApi3 = async (url, body, apiKey) => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await axios.post(url, body, {
        timeout: 30000,
        validateStatus: (status) => status < 500,
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' }
      })
    } catch (err) {
      if (!isApi3Temporary(err) || attempt >= API3_RETRY_DELAYS_MS.length) throw err
      console.warn(`[API 3] ${url.split('/').pop()} HTTP ${err.response.status} ${err.response.data?.error?.code || ''} - retry ${attempt + 1}/${API3_RETRY_DELAYS_MS.length}`)
      await sleep(API3_RETRY_DELAYS_MS[attempt])
    }
  }
}

const fetchFromApi3 = async (vehicleNumber, { userId } = {}) => {
  const apiKey = process.env.PARZIVAL_API_KEY
  if (!apiKey) throw new Error('API 3 is not set up (PARZIVAL_API_KEY)')

  const response = await postToApi3(API3_URL, { vehicle_number: vehicleNumber }, apiKey)

  const raw = response.data
  // Recorded before the error checks so a "not found" reply still updates the wallet
  await recordApi3Usage(raw?.meta, { vehicleNumber, userId })
  // meta.charged is what the lookup cost from the ParzivalHub wallet (e.g. 4), 0 when it was free
  const charged = raw?.meta?.charged === undefined ? null : Boolean(Number(raw.meta.charged))

  if (!raw || typeof raw !== 'object' || !raw.success) {
    // A bad key, an empty wallet or a rate limit is our problem, not the vehicle number, so it is
    // thrown like a network error: the admin gets an alert and the user a plain "unavailable"
    if ([401, 402, 403, 429].includes(response.status)) {
      const code = raw?.error?.code || `HTTP_${response.status}`
      throw new ProviderError(`API 3 refused the request: ${code} ${raw?.error?.message || ''}`.trim(), code)
    }
    return { found: false, charged, message: raw?.error?.message || 'Vehicle details not found. Please check registration number.' }
  }

  const data = raw.data && typeof raw.data === 'object' ? mapApi3Fields(raw.data) : null
  if (!data || !hasVehicleDetails(data)) {
    return { found: false, charged, message: 'Vehicle details not found. Please check registration number.' }
  }
  if (!data.REGN_NO) data.REGN_NO = vehicleNumber
  return { found: true, data: toApi1Reply(data), charged }
}

// API 3 Chassis -> RC (ParzivalHub): POST /v1/chassis-to-rc { chassis_number } with the same key and the
// same reply envelope as rc-details ({ success, data, meta } / { success: false, error: { code, message } }).
// The data is read with the rc-details field names (registration_number, owner_name, maker, ...); a reply
// with several vehicles (an array, or data.matches / results / records / vehicles) gives each of them.
const API3_CHASSIS_URL = 'https://api.parzivalhub.com/v1/chassis-to-rc'
const CHASSIS_NOT_FOUND = 'No vehicle found for this chassis number. Please check the chassis number.'
const CHASSIS_ENGINE_NOT_FOUND = 'No vehicle found for this chassis and engine number. Please check both numbers.'
const ENGINE_REQUIRED = 'Please enter the engine number too.'

// 'MA3 EWB-22S00 123456' -> 'MA3EWB22S00123456'
const cleanChassisNumber = (raw) => String(raw || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()
// Engine numbers are cleaned the same way
const cleanEngineNumber = cleanChassisNumber

// The APIs that can serve Chassis to RC. Only PeriOne (API 4) needs the engine number too.
const CHASSIS_PROVIDERS = {
  api1: 'API 1 – Nikhil API (chassis only)',
  api3: 'API 3 – ParzivalHub (chassis only)',
  api4: 'API 4 – PeriOne (chassis + engine)'
}
// Which API serves Chassis to RC: `chosen` (an API key's own choice, ApiKey.chassisProvider) when it is one
// of CHASSIS_PROVIDERS, otherwise CHASSIS_PROVIDER from .env (api1 / api3), otherwise PeriOne (API 4)
const chassisProvider = (chosen) => {
  if (CHASSIS_PROVIDERS[chosen]) return chosen
  const env = String(process.env.CHASSIS_PROVIDER || '').trim().toLowerCase()
  return CHASSIS_PROVIDERS[env] ? env : 'api4'
}
const chassisNeedsEngine = (chosen) => chassisProvider(chosen) === 'api4'

// Other names the registration / chassis number may come under, if not the rc-details ones
const CHASSIS_REGN_ALIASES = ['vehicle_number', 'rc_number', 'registration_no', 'regn_no', 'reg_no', 'regno']
const CHASSIS_NO_ALIASES = ['chassis_no', 'chassis', 'chasi_no']

const chassisRecordsOf = (data) => {
  if (Array.isArray(data)) return data
  if (!data || typeof data !== 'object') return []
  for (const key of ['matches', 'results', 'records', 'vehicles', 'items']) if (Array.isArray(data[key])) return data[key]
  return [data]
}

const mapChassisRecord = (raw) => {
  const data = mapApi3Fields(raw)
  const pick = (names) => names.map((n) => raw[n]).find(isReal)
  if (!data.REGN_NO && pick(CHASSIS_REGN_ALIASES)) data.REGN_NO = cleanVehicleNumber(pick(CHASSIS_REGN_ALIASES))
  if (!data.CHASI_NO && pick(CHASSIS_NO_ALIASES)) data.CHASI_NO = String(pick(CHASSIS_NO_ALIASES)).trim()
  return data
}

const fetchChassisFromApi3 = async (chassisNumber, { userId } = {}) => {
  const apiKey = process.env.PARZIVAL_API_KEY
  if (!apiKey) throw new Error('API 3 is not set up (PARZIVAL_API_KEY)')

  // 502 / 503 / 504 (their source down or slow) are retried, then thrown like a network error
  const response = await postToApi3(API3_CHASSIS_URL, { chassis_number: chassisNumber }, apiKey)

  const raw = response.data
  await recordApi3Usage(raw?.meta, { vehicleNumber: chassisNumber, userId, api: 'chassis' })
  const charged = raw?.meta?.charged === undefined ? null : Boolean(Number(raw.meta.charged))

  if (!raw || typeof raw !== 'object' || !raw.success) {
    const code = raw?.error?.code || `HTTP_${response.status}`
    // Bad key, not subscribed to this API, empty wallet, quota or rate limit: our problem, not the number
    if ([401, 402, 403, 429].includes(response.status)) {
      throw new ProviderError(`Chassis to RC (API 3) refused the request: ${code} ${raw?.error?.message || ''}`.trim(), code)
    }
    if (response.status !== 404) console.warn(`[Chassis to RC] ${chassisNumber}: HTTP ${response.status} ${code} ${raw?.error?.message || ''}`)
    const message = response.status === 400 || response.status === 422
      ? 'Invalid chassis number. Please check the chassis number.'
      : CHASSIS_NOT_FOUND
    return { found: false, charged, message }
  }

  const matches = chassisRecordsOf(raw.data)
    .filter((r) => r && typeof r === 'object')
    .map(mapChassisRecord)
    .filter((d) => isReal(d.REGN_NO) || hasVehicleDetails(d))
  if (!matches.length) return { found: false, charged, message: CHASSIS_NOT_FOUND }
  return { found: true, data: { chassisNumber, matches: matches.map(toApi1Reply) }, charged }
}

/**
 * The admin panel's own chassis search: one call (never retried) to the Nikhil API (provider 'api1', uses
 * one call of its limit) or ParzivalHub ('api3', each vehicle found is paid) with the reply text exactly as
 * sent. Returns { provider, result: 'found' | 'not_found' | 'failed', message, registrationNumber, ownerName,
 * charged, usage, statusCode, replyText }; throws only when the ParzivalHub key is not set up.
 */
const searchChassisRaw = async (chassisNumber, { provider = 'api1' } = {}) => {
  if (provider === 'api1') return { provider, ...(await searchChassisRawApi1(chassisNumber)) }
  return { provider: 'api3', ...(await searchChassisRawApi3(chassisNumber)) }
}

const searchChassisRawApi1 = async (chassisNumber) => {
  let response
  try {
    response = await getApi1Chassis(chassisNumber)
  } catch (err) {
    console.error('Admin chassis search: no answer from the Nikhil API:', err.message)
    return { result: 'failed', message: `No answer from the Nikhil API (${err.code || err.message}). Please try again.` }
  }
  const replyText = String(response.data ?? '')
  const reply = readApi1ChassisReply(chassisNumber, response.status, replyText)
  await recordApi1Usage(reply.raw?._usage, { vehicleNumber: chassisNumber, api: 'chassis' })
  const base = { statusCode: response.status, replyText, usage: reply.usage || undefined }
  if (reply.result !== 'found') return { ...base, result: reply.result, message: reply.message }
  return { ...base, result: 'found', registrationNumber: reply.data.REGN_NO, ownerName: reply.data.OWNER_NAME }
}

const searchChassisRawApi3 = async (chassisNumber) => {
  const apiKey = process.env.PARZIVAL_API_KEY
  if (!apiKey) throw new Error('API 3 is not set up (PARZIVAL_API_KEY)')

  let response
  try {
    response = await axios.post(API3_CHASSIS_URL, { chassis_number: chassisNumber }, {
      timeout: 45000,
      validateStatus: () => true,
      responseType: 'text',
      transformResponse: [(text) => text],
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' }
    })
  } catch (err) {
    console.error('Admin chassis search: no answer from ParzivalHub:', err.message)
    return { result: 'failed', message: `No answer from ParzivalHub (${err.code || err.message}). Check your ParzivalHub wallet before trying again.` }
  }

  const replyText = String(response.data ?? '')
  let raw = null
  try {
    raw = JSON.parse(replyText)
  } catch { /* not JSON, e.g. a gateway's HTML page: shown as it came */ }
  await recordApi3Usage(raw?.meta, { vehicleNumber: chassisNumber, api: 'chassis' })

  const base = { statusCode: response.status, replyText, charged: toNumber(raw?.meta?.charged) }
  if (!raw?.success) {
    const code = raw?.error?.code
    return {
      ...base,
      result: code === 'RECORD_NOT_FOUND' ? 'not_found' : 'failed',
      message: raw?.error?.message || code || `ParzivalHub answered HTTP ${response.status}`
    }
  }
  const matches = chassisRecordsOf(raw.data).filter((r) => r && typeof r === 'object').map(mapChassisRecord).filter((d) => isReal(d.REGN_NO) || hasVehicleDetails(d))
  if (!matches.length) return { ...base, result: 'not_found', message: CHASSIS_NOT_FOUND }
  return { ...base, result: 'found', registrationNumber: matches[0].REGN_NO, ownerName: matches[0].OWNER_NAME }
}

// API 4 (PeriOne VAHAN): POST https://api.perione.in/vahan/vehicleno?email=<registered email> with
// client_id / client_secret headers and { vehiclenumber }. Transport (commercial) vehicles only.
// It replies { code: '200', message: 'Success', response: [{ response: { rcRegnNo, ... }, responseStatus: 'SUCCESS' }] }
// and sends no owner name, chassis, engine or mobile for transport vehicles, so those come back as NA.
const API4_URL = 'https://api.perione.in/vahan/vehicleno'
const API4_NOT_FOUND = 'Vehicle details not found. API 4 (PeriOne) only has transport vehicles; please check the registration number.'

// API 1 field <- PeriOne field (VAHAN's rc* names, any case). Everything down to PURCHASE_DT / SALE_AMT
// is in the replies seen so far (plus rcVhType, read below); the rest are the standard VAHAN names,
// picked up if PeriOne ever sends them, e.g. laden weight (rcGvw), which it has not sent yet.
const API4_FIELDS = {
  REGN_NO: 'rcRegnNo',
  REGN_DT: 'rcRegnDt',
  MAKER_DESC: 'rcMakerDesc',
  MAKER_MODEL: 'rcMakerModel',
  BODY_TYPE_DESC: 'rcBodyTypeDesc',
  FUEL_DESC: 'rcFuelDesc',
  COLOR: 'rcColor',
  FIT_UPTO: 'rcFitUpto',
  INSURANCE_COMP: 'rcInsuranceComp',
  INSURANCE_UPTO: 'rcInsuranceUpto',
  POLICY_NO: 'rcInsurancePolicyNo',
  INS_POLICY_NO: 'rcInsurancePolicyNo',
  MANU_MONTH_YR: 'rcManuMonthYr',
  FINANCER_DETAILS: 'rcFinancer',
  STATUS: 'rcStatus',
  UNLADEN_WEIGHT: 'rcUnldWt',
  SEATING_CAPACITY: 'rcSeatCap',
  PRESENT_ADDRESS: 'rcPresentAddress',
  PERMANENT_ADDRESS: 'rcPermanentAddress',
  TAX_UPTO: 'rcTaxUpto',
  PUC_UPTO: 'rcPuccUpto',
  PUCC_UPTO: 'rcPuccUpto',
  REGISTERED_AT: 'rcRegisteredAt',
  VEHICLE_CLASS: 'rcVhClassDesc',
  NO_OF_CYLINDERS: 'rcNoCyl',
  WHEELBASE: 'rcWheelbase',
  PURCHASE_DT: 'rcPurchaseDt',
  SALE_AMT: 'rcSaleAmt',
  REGN_UPTO: 'rcRegnUpto',
  OWNER_NAME: 'rcOwnerName',
  F_NAME: 'rcFName',
  MOBILE_NO: 'rcMobileNo',
  CHASI_NO: 'rcChasiNo',
  ENG_NO: 'rcEngNo',
  PUCC_NO: 'rcPuccNo',
  LADEN_WEIGHT: 'rcGvw',
  CUBIC_CAPACITY: 'rcCubicCap',
  FUEL_NORMS: 'rcNormsDesc',
  SLEEPER_CAPACITY: 'rcSleeperCap',
  STANDING_CAPACITY: 'rcStandCap',
  OWNER_SERIAL_NO: 'rcOwnerSr',
  STATUS_AS_ON: 'rcStatusAsOn',
  VEHICLE_CATEGORY: 'rcVchCatg',
  BLACKLIST_STATUS: 'rcBlacklistStatus',
  NOC_DETAILS: 'rcNocDetails',
  PERMIT_NO: 'rcPermitNo',
  PERMIT_ISSUE_DATE: 'rcPermitIssueDt',
  PERMIT_TYPE: 'rcPermitType',
  PERMIT_VALID_FROM: 'rcPermitValidFrom',
  PERMIT_VALID_UPTO: 'rcPermitValidUpto',
  PERMIT_ISSUING_AUTHORITY: 'rcPermitIssuingAuthority',
  RC_NP_NO: 'rcNpNo',
  RC_NP_UPTO: 'rcNpUpto',
  RC_NP_ISSUED_BY: 'rcNpIssuedBy'
}

// PeriOne's rcPermitDetails: one entry per permit, permitKind REGULAR_PERMIT (the vehicle's own / state
// permit) or NATIONAL_PERMIT (the National Permit authorisation), e.g.
// { permitKind: 'NATIONAL_PERMIT', rcPermitNo: 'NP/NL/99/102026/116568', rcPermitValidUpto: '24-Nov-2027',
//   rcPermitIssuingAuthority: 'STA', rcPermitType: null }
const API4_PERMIT_KINDS = {
  REGULAR_PERMIT: {
    PERMIT_NO: 'rcPermitNo',
    PERMIT_TYPE: 'rcPermitType',
    PERMIT_ISSUE_DATE: 'rcPermitIssueDt',
    PERMIT_VALID_FROM: 'rcPermitValidFrom',
    PERMIT_VALID_UPTO: 'rcPermitValidUpto',
    PERMIT_ISSUING_AUTHORITY: 'rcPermitIssuingAuthority'
  },
  NATIONAL_PERMIT: {
    RC_NP_NO: 'rcPermitNo',
    RC_NP_UPTO: 'rcPermitValidUpto',
    RC_NP_ISSUED_BY: 'rcPermitIssuingAuthority'
  }
}

const mapApi4Permits = (details, data) => {
  if (!Array.isArray(details)) return
  for (const entry of details) {
    if (!entry || typeof entry !== 'object') continue
    const fields = API4_PERMIT_KINDS[String(entry.permitKind || '').trim().toUpperCase()]
    if (!fields) continue
    const byName = new Map(Object.entries(entry).map(([k, v]) => [k.toLowerCase(), v]))
    // A permit entry replaces that kind's top-level fields whole, so one permit's number never sits next to another's date
    const values = {}
    for (const [field, name] of Object.entries(fields)) {
      const value = byName.get(name.toLowerCase())
      if (isReal(value)) values[field] = String(value).trim().replace(/\s{2,}/g, ' ')
    }
    if (!Object.keys(values).length) continue
    for (const field of Object.keys(fields)) delete data[field]
    Object.assign(data, values)
  }
}

const mapApi4Fields = (raw) => {
  const byName = new Map(Object.entries(raw).map(([k, v]) => [k.toLowerCase(), v]))
  const data = {}
  for (const [field, name] of Object.entries(API4_FIELDS)) {
    const value = byName.get(name.toLowerCase())
    if (!isReal(value)) continue
    data[field] = typeof value === 'string' ? value.trim().replace(/\s{2,}/g, ' ') : value
  }
  mapApi4Permits(byName.get('rcpermitdetails'), data)
  // rcVhType: T = transport, N = non-transport
  const type = String(byName.get('rcvhtype') || '').trim().toUpperCase()
  if (type === 'T' || type === 'N') data.IS_COMMERCIAL = type === 'T' ? 'TRUE' : 'FALSE'
  // 'BRICK_RED' -> 'BRICK RED', 'TILT_CAB_HSD' -> 'TILT CAB HSD'
  for (const field of ['COLOR', 'BODY_TYPE_DESC']) {
    if (typeof data[field] === 'string') data[field] = data[field].replace(/_+/g, ' ').trim()
  }
  // '2739846.0' -> '2739846'
  if (data.SALE_AMT !== undefined && Number.isFinite(Number(data.SALE_AMT))) data.SALE_AMT = String(Number(data.SALE_AMT))
  const state = String(data.REGN_NO || '').match(/^([A-Z]{2})\d/i)
  if (state) data.STATE_CD = state[1].toUpperCase()
  // '5/2016' -> '05/2016'
  const mfg = String(data.MANU_MONTH_YR || '').match(/^(\d{1,2})\/(\d{4})$/)
  if (mfg) data.MANU_MONTH_YR = `${mfg[1].padStart(2, '0')}/${mfg[2]}`
  if (data.CUBIC_CAPACITY !== undefined && Number.isFinite(Number(data.CUBIC_CAPACITY))) {
    data.CUBIC_CAPACITY = Number(data.CUBIC_CAPACITY).toFixed(2)
  }
  for (const field of [...API3_DATE_FIELDS, 'PURCHASE_DT']) if (data[field]) data[field] = toApi1Date(data[field])
  return data
}

// Words in a PeriOne error that mean our account or setup is the problem, not the vehicle number
const API4_ACCOUNT_ERROR = /client|secret|email|unauthori[sz]ed|forbidden|balance|wallet|credit|recharge|limit|plan|expired|inactive|blocked/i

// PeriOne's error text: a plain string, or { id, code, params, text } on a per-entry error, and
// { status: 200, data: { error: 'true', code: '400 BAD_REQUEST', message } } when a body field is missing
const api4Text = (m) => (m && typeof m === 'object' ? m.text || m.message || m.code || '' : m || '')
const api4Reason = (raw, entry) => String(api4Text(entry?.message) || api4Text(raw?.data?.message) || api4Text(raw?.message) || '').trim()

/**
 * POST one PeriOne VAHAN call and read its reply: resolves to { records: [rc, ...] } with the
 * successful entries, or { records: [], status, reason } when it found nothing / the input was refused.
 * Throws a ProviderError when our account is the problem (bad client id / secret / email, balance,
 * daily limit), so the admin gets an alert.
 */
const postApi4 = async (url, body) => {
  const { PERIONE_CLIENT_ID, PERIONE_CLIENT_SECRET, PERIONE_EMAIL } = process.env
  if (!PERIONE_CLIENT_ID || !PERIONE_CLIENT_SECRET || !PERIONE_EMAIL) {
    throw new Error('API 4 is not set up (PERIONE_CLIENT_ID, PERIONE_CLIENT_SECRET, PERIONE_EMAIL)')
  }

  const response = await axios.post(`${url}?email=${encodeURIComponent(PERIONE_EMAIL)}`, body, {
    timeout: 30000,
    validateStatus: (status) => status < 500,
    headers: {
      client_id: PERIONE_CLIENT_ID,
      client_secret: PERIONE_CLIENT_SECRET,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    }
  })

  const raw = response.data && typeof response.data === 'object' ? response.data : null
  const entries = Array.isArray(raw?.response) ? raw.response : []
  const records = entries
    .filter((e) => e?.response && typeof e.response === 'object' && /success/i.test(String(e.responseStatus || '')))
    .map((e) => e.response)
  if (response.status < 400 && records.length) return { records }

  // '400 BAD_REQUEST' -> 400; a reply with only an error entry says code '200' at the top
  const reason = api4Reason(raw, entries[0])
  const status = parseInt(raw?.data?.code, 10) || Number(raw?.status || raw?.code) || response.status
  const refused = [401, 402, 403, 429]
  if (refused.includes(response.status) || refused.includes(status) || API4_ACCOUNT_ERROR.test(reason)) {
    const code = /daily.*limit|limit.*exceed/i.test(reason) ? 'DAILY_LIMIT_REACHED' : `HTTP_${status === 200 ? response.status : status}`
    throw new ProviderError(`API 4 refused the request: ${status} ${reason}`.trim(), code)
  }
  return { records: [], status, reason }
}

const fetchFromApi4 = async (vehicleNumber) => {
  const { records } = await postApi4(API4_URL, { vehiclenumber: vehicleNumber })
  if (!records.length) return { found: false, charged: null, message: API4_NOT_FOUND }

  const data = mapApi4Fields(records[0])
  if (!hasVehicleDetails(data)) return { found: false, charged: null, message: API4_NOT_FOUND }
  if (!data.REGN_NO) data.REGN_NO = vehicleNumber
  return { found: true, data: toApi1Reply(data), charged: null }
}

// API 4 Chassis -> RC (PeriOne VAHAN): POST https://api.perione.in/vahan/chassisno?email=<registered email>
// with the same client_id / client_secret headers and { chasisnumber, enginenumber }. Both are required
// (without the engine number it replies 400 "enginenumber:is mandatory field."). The reply is the
// vehicleno one: { response: [{ response: { rcRegnNo, ... }, responseStatus: 'SUCCESS' | 'ERROR', message }] }
const API4_CHASSIS_URL = 'https://api.perione.in/vahan/chassisno'

const fetchChassisFromApi4 = async (chassisNumber, engineNumber) => {
  if (!engineNumber) return { found: false, charged: null, message: ENGINE_REQUIRED }

  const { records, status } = await postApi4(API4_CHASSIS_URL, { chasisnumber: chassisNumber, enginenumber: engineNumber })
  const matches = records.map(mapApi4Fields).filter((d) => isReal(d.REGN_NO) || hasVehicleDetails(d))
  if (!matches.length) {
    const message = status === 400 || status === 422 ? 'Invalid chassis or engine number. Please check both numbers.' : CHASSIS_ENGINE_NOT_FOUND
    return { found: false, charged: null, message }
  }
  for (const d of matches) if (!d.CHASI_NO) d.CHASI_NO = chassisNumber
  return { found: true, data: { chassisNumber, matches: matches.map(toApi1Reply) }, charged: null }
}

// API 5 (parzivalapi.online), now used for HSRP (number plate) details only: GET /v1/hsrp?number=<no>
// with the key in the X-API-Key header. It replies { success: true, api, charged, remaining,
// calls_left: { vehicle, hsrp }, data: {...} } or { success: false, error, calls_left? } with
// 400 bad number, 401 bad key, 402 no calls left, 404 no record, 429 over 60 a minute, 502 / 503 down.
const API5_HSRP_URL = 'https://api.parzivalapi.online/v1/hsrp'
// ApiUsage row: HSRP calls left
const API5_HSRP_USAGE_PROVIDER = 'parzivalapi5hsrp'
// At or below this many calls left the admin gets a "running low" alert, before lookups start failing
const API5_HSRP_LOW_CALLS = Number(process.env.PARZIVAL5_HSRP_LOW_CALLS_ALERT) || 10
const API5_APIS = {
  hsrp: { usage: API5_HSRP_USAGE_PROVIDER, low: API5_HSRP_LOW_CALLS, alertKey: 'api5:hsrp-low-balance', name: 'HSRP' }
}

/**
 * Every API 5 reply (success or 402) has calls_left; keep the latest HSRP count for the admin panel,
 * and alert when it runs low. Never throws.
 */
const recordApi5Usage = async (raw, { vehicleNumber, userId, api = 'hsrp' } = {}) => {
  if (!raw || typeof raw !== 'object') return
  const left = { ...(raw.calls_left && typeof raw.calls_left === 'object' ? raw.calls_left : {}) }
  // `remaining` is the API that was called
  if (raw.remaining !== undefined) left[raw.api || api] = raw.remaining

  for (const [name, cfg] of Object.entries(API5_APIS)) {
    const remaining = toNumber(left[name])
    if (remaining === undefined) continue
    const snapshot = { checkedAt: new Date(), remaining }
    if (name === api) {
      const charge = toNumber(raw.charged)
      if (charge !== undefined) snapshot.lastCharge = charge
      if (vehicleNumber) snapshot.lastVehicleNumber = vehicleNumber
      if (userId) snapshot.lastUserId = userId
    }
    try {
      await ApiUsage.findOneAndUpdate({ provider: cfg.usage }, { $set: snapshot }, { upsert: true, setDefaultsOnInsert: true })
    } catch (err) {
      console.error(`Failed to record API 5 ${cfg.name} usage:`, err.message)
    }

    if (name !== api) continue
    if (remaining <= cfg.low) {
      await raiseAlert({
        key: cfg.alertKey,
        severity: remaining <= 0 ? 'critical' : 'warning',
        source: 'api5',
        code: 'LOW_BALANCE',
        title: remaining <= 0 ? `API 5: no ${cfg.name} calls left` : `API 5: ${cfg.name} calls running low`,
        message: `${remaining} ${cfg.name} call${remaining === 1 ? '' : 's'} left on parzivalapi.online. Buy more calls before searches start failing.`,
        vehicleNumber,
        userId
      })
    } else {
      await autoResolveAlerts(cfg.alertKey)
    }
  }
}

// API 7 (Telegram basic details, clients.vehicleinfo.online): GET api.php?number=<no>&key=<key>.
// It replies { status: 'SUCCESS', data: { vehicle_info: { registrationNo, owner, address, chassisNo, ... },
// mobile_lookup: { mobile_number }, api_usage: { credits_deducted, credits_remaining } } }, or
// { status: 'VEHICLE_NOT_FOUND' (HTTP 404) | 'INVALID_API_KEY' | ..., data: [] }. Basic details only:
// no insurance / fitness / tax dates, and the engine number comes masked (so it is left out).
const API7_URL = 'https://clients.vehicleinfo.online/api.php'
const API7_USAGE_PROVIDER = 'vehicleinfoapi7'
const API7_LOW_CREDITS = Number(process.env.VEHICLE_INFO_API7_LOW_CREDITS_ALERT) || 50
// A status that means our key / account is the problem, not the vehicle number
const API7_ACCOUNT_ERROR = /key|credit|balance|limit|expired|block|suspend|unauthori[sz]ed|forbidden|plan|recharge/i

// API 1 field <- API 7 vehicle_info field
const API7_FIELDS = {
  REGN_NO: 'registrationNo',
  OWNER_NAME: 'owner',
  PRESENT_ADDRESS: 'address',
  CHASI_NO: 'chassisNo',
  ENG_NO: 'engineNo',
  REGN_DT: 'registrationDate',
  MAKER_DESC: 'make',
  MAKER_MODEL: 'model',
  FUEL_DESC: 'fuel',
  REGISTERED_AT: 'rto',
  BODY_TYPE_DESC: 'bodyType',
  CUBIC_CAPACITY: 'cubicCapacity',
  SEATING_CAPACITY: 'seatingCapacity',
  FINANCER_DETAILS: 'financier',
  POLICY_NO: 'policyNo',
  INS_POLICY_NO: 'policyNo',
  PUCC_NO: 'pucNo',
  PUCC_UPTO: 'pucValidTill',
  PUC_UPTO: 'pucValidTill'
}

const mapApi7Fields = (info, mobileLookup) => {
  const data = {}
  for (const [field, name] of Object.entries(API7_FIELDS)) {
    const value = info[name]
    // isReal drops blanks and masked values (engineNo 'J3A5FMS20*****')
    if (!isReal(value)) continue
    data[field] = typeof value === 'string' ? value.trim().replace(/\s{2,}/g, ' ') : value
  }
  const mobile = mobileLookup && typeof mobileLookup === 'object' ? mobileLookup.mobile_number : undefined
  if (isReal(mobile)) data.MOBILE_NO = String(mobile).trim()
  const variant = isReal(info.variant) ? String(info.variant).trim() : ''
  if (data.MAKER_MODEL && variant && !String(data.MAKER_MODEL).includes(variant)) data.MAKER_MODEL = `${data.MAKER_MODEL} ${variant}`
  // 'CG12' -> state CG, RTO 12
  const rto = String(info.rtoCode || data.REGN_NO || '').match(/^([A-Za-z]{2})-?(\d+)/)
  if (rto) {
    data.STATE_CD = rto[1].toUpperCase()
    data.RTO_CD = rto[2]
  }
  if (data.REGISTERED_AT && !/rto/i.test(data.REGISTERED_AT)) data.REGISTERED_AT = `${data.REGISTERED_AT} RTO`
  if (data.CUBIC_CAPACITY !== undefined && Number.isFinite(Number(data.CUBIC_CAPACITY))) {
    data.CUBIC_CAPACITY = Number(data.CUBIC_CAPACITY).toFixed(2)
  }
  for (const field of ['REGN_DT', 'PUCC_UPTO', 'PUC_UPTO']) if (data[field]) data[field] = toApi1Date(data[field])
  return data
}

// Every successful API 7 reply has api_usage.credits_remaining; keep it for the admin panel and alert
// when it runs low. Never throws.
const recordApi7Usage = async (usage, { vehicleNumber, userId } = {}) => {
  const remaining = toNumber(usage?.credits_remaining)
  if (remaining === undefined) return
  const snapshot = { checkedAt: new Date(), remaining }
  const charge = toNumber(usage.credits_deducted)
  if (charge !== undefined) snapshot.lastCharge = charge
  if (vehicleNumber) snapshot.lastVehicleNumber = vehicleNumber
  if (userId) snapshot.lastUserId = userId
  try {
    await ApiUsage.findOneAndUpdate({ provider: API7_USAGE_PROVIDER }, { $set: snapshot }, { upsert: true, setDefaultsOnInsert: true })
  } catch (err) {
    console.error('Failed to record API 7 usage:', err.message)
  }
  if (remaining <= API7_LOW_CREDITS) {
    await raiseAlert({
      key: 'api7:low-balance',
      severity: remaining <= 0 ? 'critical' : 'warning',
      source: 'api7',
      code: 'LOW_BALANCE',
      title: remaining <= 0 ? 'API 7: no credits left' : 'API 7: credits running low',
      message: `${remaining} credit${remaining === 1 ? '' : 's'} left on vehicleinfo.online (API 7). Recharge before searches start failing.`,
      vehicleNumber,
      userId
    })
  } else {
    await autoResolveAlerts('api7:low-balance')
  }
}

const fetchFromApi7 = async (vehicleNumber, { userId } = {}) => {
  const apiKey = process.env.VEHICLE_INFO_API7_KEY
  if (!apiKey) throw new Error('API 7 is not set up (VEHICLE_INFO_API7_KEY)')

  const response = await axios.get(process.env.VEHICLE_INFO_API7_URL || API7_URL, {
    params: { number: vehicleNumber, key: apiKey },
    timeout: Number(process.env.VEHICLE_INFO_API7_TIMEOUT_MS) || 30000,
    validateStatus: (status) => status < 500,
    headers: { Accept: 'application/json' }
  })

  let raw = response.data
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw)
    } catch (err) {
      raw = null
    }
  }
  const status = String(raw?.status || '').trim()
  const body = raw?.data && typeof raw.data === 'object' && !Array.isArray(raw.data) ? raw.data : null
  if (body) await recordApi7Usage(body.api_usage, { vehicleNumber, userId })

  if (!/^success$/i.test(status) || !body) {
    if ([401, 402, 403, 429].includes(response.status) || (!/not.?found/i.test(status) && API7_ACCOUNT_ERROR.test(status))) {
      throw new ProviderError(`API 7 refused the request: HTTP ${response.status} ${status}`.trim(), status || `HTTP_${response.status}`)
    }
    const message = /invalid.*(vehicle|number)/i.test(status)
      ? 'Invalid vehicle number. Please check registration number.'
      : 'Vehicle details not found. Please check registration number.'
    return { found: false, charged: null, message }
  }

  const info = body.vehicle_info && typeof body.vehicle_info === 'object' ? body.vehicle_info : null
  const data = info ? mapApi7Fields(info, body.mobile_lookup) : null
  if (!data || !hasVehicleDetails(data)) {
    return { found: false, charged: null, message: 'Vehicle details not found. Please check registration number.' }
  }
  if (!data.REGN_NO) data.REGN_NO = vehicleNumber
  return { found: true, data: toApi1Reply(data), charged: null }
}

// The flexible RC field matcher used by API 8 (Surepass) and API 9 (RechargeKit).
// API 1 field <- provider field (first one with a real value wins). Names are matched in lower case,
// and fields inside nested objects (e.g. permit_details: { permit_number }) count too, so a reply that
// uses other names still fills make, model, permit and the rest.
const RC_FIELDS = {
  REGN_NO: ['reg_no', 'regn_no', 'registration_number', 'rc_number', 'vehicle_number'],
  REGN_DT: ['reg_date', 'regn_dt', 'registration_date'],
  REGN_UPTO: ['rc_expiry_date', 'regn_upto', 'registration_upto', 'reg_upto', 'rc_valid_upto'],
  OWNER_NAME: ['owner_name', 'owner'],
  F_NAME: ['owner_father_name', 'father_name', 'f_name'],
  PRESENT_ADDRESS: ['present_address', 'current_address'],
  PERMANENT_ADDRESS: ['permanent_address'],
  MOBILE_NO: ['mobile_number', 'mobile_no', 'mobile'],
  CHASI_NO: ['chassis', 'chassis_number', 'chassis_no', 'chasi_no'],
  ENG_NO: ['engine', 'engine_number', 'engine_no', 'eng_no'],
  MAKER_DESC: ['vehicle_manufacturer_name', 'maker_description', 'maker_desc', 'manufacturer', 'manufacturer_name', 'vehicle_make', 'maker', 'make', 'brand_name'],
  MAKER_MODEL: ['model', 'maker_model', 'vehicle_model', 'vehicle_maker_model', 'model_name'],
  BODY_TYPE_DESC: ['body_type', 'body_type_desc', 'vehicle_body_type'],
  FUEL_DESC: ['type', 'fuel_type', 'fuel_desc', 'fuel', 'vehicle_fuel_type'],
  COLOR: ['vehicle_colour', 'vehicle_color', 'colour', 'color'],
  FIT_UPTO: ['fit_up_to', 'fitness_upto', 'fit_upto', 'rc_fit_upto', 'fitness_valid_upto'],
  INSURANCE_COMP: ['vehicle_insurance_company_name', 'insurance_company', 'insurance_company_name', 'insurance_comp', 'insurer_name'],
  INSURANCE_UPTO: ['vehicle_insurance_upto', 'insurance_upto', 'insurance_valid_upto', 'insurance_expiry_date'],
  MANU_MONTH_YR: ['vehicle_manufacturing_month_year', 'manufacturing_month_year', 'manu_month_yr', 'mfg_month_year'],
  POLICY_NO: ['vehicle_insurance_policy_number', 'insurance_policy_number', 'policy_number', 'policy_no'],
  INS_POLICY_NO: ['vehicle_insurance_policy_number', 'insurance_policy_number', 'policy_number', 'policy_no'],
  PUC_UPTO: ['pucc_upto', 'puc_upto', 'puc_valid_upto'],
  PUCC_UPTO: ['pucc_upto', 'puc_upto', 'puc_valid_upto'],
  PUCC_NO: ['pucc_number', 'pucc_no', 'puc_number', 'puc_no'],
  FINANCER_DETAILS: ['rc_financer', 'financer', 'financer_name', 'financer_details', 'hypothecation'],
  PERMIT_NO: ['permit_number', 'permit_no'],
  PERMIT_ISSUE_DATE: ['permit_issue_date', 'permit_issued_date'],
  PERMIT_TYPE: ['permit_type'],
  PERMIT_CATEGORY: ['permit_category'],
  PERMIT_VALID_FROM: ['permit_valid_from', 'permit_from'],
  PERMIT_VALID_UPTO: ['permit_valid_upto', 'permit_upto', 'permit_validity_upto', 'permit_valid_till', 'permit_expiry_date'],
  PERMIT_ISSUING_AUTHORITY: ['permit_issuing_authority', 'permit_issued_by', 'permit_authority'],
  RC_NP_NO: ['national_permit_number', 'national_permit_no', 'np_number', 'rc_np_no'],
  RC_NP_UPTO: ['national_permit_upto', 'national_permit_valid_upto', 'np_upto', 'np_valid_upto', 'rc_np_upto'],
  RC_NP_ISSUED_BY: ['national_permit_issued_by', 'np_issued_by', 'rc_np_issued_by'],
  REGISTERED_AT: ['reg_authority', 'registered_at', 'registration_authority', 'rto_name'],
  STATUS_AS_ON: ['status_as_on'],
  STATUS: ['status', 'rc_status'],
  VEHICLE_CLASS: ['class', 'vehicle_class', 'vehicle_class_desc'],
  VEHICLE_CATEGORY: ['vehicle_category', 'category'],
  SEATING_CAPACITY: ['vehicle_seat_capacity', 'seating_capacity', 'seat_capacity'],
  SLEEPER_CAPACITY: ['vehicle_sleeper_capacity', 'sleeper_capacity'],
  STANDING_CAPACITY: ['vehicle_standing_capacity', 'standing_capacity'],
  OWNER_SERIAL_NO: ['owner_count', 'owner_serial_no', 'owner_sr_no'],
  UNLADEN_WEIGHT: ['unladen_weight'],
  LADEN_WEIGHT: ['gross_vehicle_weight', 'laden_weight', 'gross_weight'],
  WHEELBASE: ['wheelbase', 'wheel_base'],
  NO_OF_CYLINDERS: ['vehicle_cylinders_no', 'no_of_cylinders', 'cylinders'],
  CUBIC_CAPACITY: ['vehicle_cubic_capacity', 'cubic_capacity', 'engine_capacity'],
  FUEL_NORMS: ['norms_type', 'fuel_norms', 'emission_norms', 'norms'],
  TAX_UPTO: ['vehicle_tax_upto', 'tax_upto', 'tax_paid_upto', 'tax_valid_upto'],
  BLACKLIST_STATUS: ['blacklist_status'],
  NOC_DETAILS: ['noc_details'],
  IS_COMMERCIAL: ['is_commercial'],
  VEHICLE_SURRENDERED_TO_DEALER: ['vehicle_surrendered_to_dealer']
}
const RC_ALL_DATE_FIELDS = [...RC_DATE_FIELDS, 'STATUS_AS_ON']
// A one-word field inside one of these groups is about that group, not the vehicle
const RC_OTHER_GROUP = /permit|insur|puc|tax|fitness|challan|noc|blacklist|financ/
// Request bookkeeping, not vehicle details (left out of EXTRA_DETAILS)
const RC_SKIP = new Set(['rto_code', 'financed', 'result_code', 'http_response_code', 'reference_number', 'request_id', 'message'])

// '14-02-2025' / '14/02/2025' / '2025-02-14' -> '14-Feb-2025'
const rcDate = (value) => {
  const s = String(value).trim()
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)
  return toApi1Date(dmy ? `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${dmy[3]}` : s)
}
// 'permit_valid_upto' -> 'Permit Valid Upto'
const rcLabel = (name) => name.replace(/_+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase())
// An array of records (challans, blacklist entries) -> one readable line per record
const rcList = (list) => list
  .map((item) => (item && typeof item === 'object'
    ? Object.entries(item).filter(([, v]) => isReal(v) && typeof v !== 'object').map(([k, v]) => `${rcLabel(k)}: ${String(v).trim()}`).join(', ')
    : isReal(item) ? String(item).trim() : ''))
  .filter(Boolean)

// Every field of the result by lower-case name, nested objects flattened: permit_details.permit_number is
// stored as 'permit_details_permit_number' and also as 'permit_number' (an outer field of that name wins)
const flattenRc = (value, prefix = '', out = new Map(), depth = 0) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 3) return out
  for (const [key, v] of Object.entries(value)) {
    const name = key.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      flattenRc(v, `${prefix}${name}_`, out, depth + 1)
      continue
    }
    if (!out.has(`${prefix}${name}`)) out.set(`${prefix}${name}`, { value: v })
    if (prefix && !out.has(name)) out.set(name, { value: v, nested: `${prefix}${name}` })
  }
  return out
}

// Everything the provider sent that no field above took (challans, extra permit / RTO fields, ...)
// as { 'Readable Label': 'value' }
const rcExtra = (flat, used) => {
  const extra = {}
  for (const [key, entry] of flat) {
    if (entry.nested || used.has(key)) continue
    if (Array.isArray(entry.value)) {
      const lines = rcList(entry.value)
      if (lines.length) extra[rcLabel(key)] = lines.join(' | ')
      continue
    }
    if (!isReal(entry.value)) continue
    let value = typeof entry.value === 'boolean' ? (entry.value ? 'Yes' : 'No') : String(entry.value).trim().replace(/\s{2,}/g, ' ')
    if (/(date|upto|from|till|expiry)$/.test(key)) value = rcDate(value)
    extra[rcLabel(key)] = value
  }
  return extra
}

// `fields` / `rtoKeys`: another API's names (API 9 RechargeKit sends ownername, chassisno, rtocode ...)
const mapRcFields = (result, { fields = RC_FIELDS, rtoKeys = ['rto_code'] } = {}) => {
  const flat = flattenRc(result)
  const used = new Set([...RC_SKIP, ...rtoKeys])
  const take = (key) => {
    used.add(key)
    if (flat.get(key)?.nested) used.add(flat.get(key).nested)
  }
  const data = {}
  for (const [field, names] of Object.entries(fields)) {
    const name = names.find((n) => {
      const entry = flat.get(n)
      if (!entry || !isReal(entry.value) || typeof entry.value === 'object') return false
      // A one-word name ('type', 'status', 'category') inside permit / insurance / ... is about that, not the vehicle
      return !(entry.nested && !n.includes('_') && RC_OTHER_GROUP.test(entry.nested))
    })
    if (name) {
      const value = flat.get(name).value
      data[field] = typeof value === 'string' ? value.trim().replace(/\s{2,}/g, ' ') : value
    }
    if (name) take(name)
    // An outer alias that is there but empty is still a known field, not an "other detail"
    for (const n of names) if (flat.has(n) && !flat.get(n).nested) used.add(n)
  }
  if (typeof data.IS_COMMERCIAL === 'boolean' || /^(true|false)$/i.test(String(data.IS_COMMERCIAL ?? ''))) {
    data.IS_COMMERCIAL = String(data.IS_COMMERCIAL).toUpperCase()
  }
  // 'MH03XU9999' / 'MH-03' / 'CG-12' -> state MH, RTO 03 (rto_code is often empty)
  const rtoCode = rtoKeys.map((k) => flat.get(k)?.value).find((v) => isReal(v) && typeof v !== 'object')
  const rto = String(rtoCode ?? data.REGN_NO ?? '').match(/^([A-Za-z]{2})-?(\d+)/)
  if (rto) {
    data.STATE_CD = rto[1].toUpperCase()
    data.RTO_CD = rto[2]
  }
  const split = (name) => {
    const v = flat.get(`split_present_address_${name}`)?.value
    return isReal(v) && typeof v !== 'object' ? String(v).trim() : undefined
  }
  if (split('pincode')) data.CURRENTADD_PINCODE = split('pincode')
  if (split('state')) data.CURRENTADD_STATENAME = split('state')
  for (const key of flat.keys()) if (key.startsWith('split_')) used.add(key)
  // Some replies have financed: true with no financer name
  if (!data.FINANCER_DETAILS && result.financed === true) data.FINANCER_DETAILS = 'Financed'
  // blacklist_details / noc lists -> BLACKLIST_STATUS / NOC_DETAILS when there is no plain field
  for (const [key, entry] of flat) {
    if (!Array.isArray(entry.value)) continue
    const lines = rcList(entry.value)
    if (/blacklist/.test(key)) {
      used.add(key)
      if (lines.length && !data.BLACKLIST_STATUS) data.BLACKLIST_STATUS = lines.join(' | ')
    } else if (/noc/.test(key)) {
      used.add(key)
      if (lines.length && !data.NOC_DETAILS) data.NOC_DETAILS = lines.join(' | ')
    }
  }
  if (data.CUBIC_CAPACITY !== undefined) {
    const cc = Number(String(data.CUBIC_CAPACITY).replace(/\s*cc$/i, ''))
    if (Number.isFinite(cc)) data.CUBIC_CAPACITY = cc.toFixed(2)
  }
  // '1/2025' -> '01/2025'
  const mfg = String(data.MANU_MONTH_YR || '').match(/^(\d{1,2})\/(\d{4})$/)
  if (mfg) data.MANU_MONTH_YR = `${mfg[1].padStart(2, '0')}/${mfg[2]}`
  for (const field of RC_ALL_DATE_FIELDS) if (data[field]) data[field] = rcDate(data[field])
  return { data, extra: rcExtra(flat, used) }
}

// A provider's reply as one line for the console (cut short so a huge HTML error page does not flood it)
const replyLog = (body) => {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  return String(text ?? '').slice(0, 2000)
}

// API 9 (RechargeKit API, Advanced RC Verification): POST <RECHARGEKIT_API9_URL> with JSON { rc_no,
// partner_request_id (unique per request, never reused) } and our partner token (RECHARGEKIT_TOKEN) as
// Authorization: Bearer. It replies { error: 0, status: 1, msg: 'RC Advance validation successfull',
// orderid, optransid, cardData: { ...RC fields }, partnerreqid }; status 2 (HTTP 202) is pending (retried),
// status 3 (HTTP 404) 'RC Advance validation failed' is no record; error 422 is a bad number. cardData field names are not fixed in the document, so they go through the same flexible
// RC field matcher (any common name, nested fields, every leftover detail in EXTRA_DETAILS).
const API9_URL = 'https://verify.rechargkit.biz/validation/rcAdvanceVerify'
// RechargeKit's cardData names: one word, no underscores (real reply, 27 Nov 2026: regno, ownername,
// fathername, regdate '11-Aug-2010', rtocode 'CG-12', state, vehiclecategory 'M-Cycle/Scooter',
// vehiclecolor, makermodal, fueltype, chassisno, engineno, fitnessupto, inscompany, insupto,
// financerdetails). The other names are the same style for fields that reply did not have. They are tried
// first, then the common names (RC_FIELDS); anything still not taken goes to EXTRA_DETAILS.
const API9_ALIASES = {
  REGN_NO: ['regno', 'rcno', 'registrationno', 'vehicleno'],
  REGN_DT: ['regdate', 'registrationdate', 'regndate'],
  REGN_UPTO: ['regupto', 'rcupto', 'regnupto', 'registrationupto', 'rcexpirydate'],
  OWNER_NAME: ['ownername'],
  F_NAME: ['fathername'],
  STATE_CD: ['state', 'statecode'],
  PRESENT_ADDRESS: ['presentaddress', 'currentaddress', 'address'],
  PERMANENT_ADDRESS: ['permanentaddress'],
  MOBILE_NO: ['mobileno', 'mobilenumber', 'mobile'],
  CHASI_NO: ['chassisno', 'chassisnumber'],
  ENG_NO: ['engineno', 'enginenumber'],
  MAKER_DESC: ['makerdesc', 'makername', 'manufacturer'],
  MAKER_MODEL: ['makermodal', 'makermodel', 'modelname'],
  BODY_TYPE_DESC: ['bodytype', 'bodytypedesc'],
  FUEL_DESC: ['fueltype'],
  COLOR: ['vehiclecolor', 'vehiclecolour'],
  FIT_UPTO: ['fitnessupto', 'fitupto'],
  INSURANCE_COMP: ['inscompany', 'insurancecompany'],
  INSURANCE_UPTO: ['insupto', 'insuranceupto'],
  POLICY_NO: ['inspolicyno', 'policyno', 'insurancepolicyno'],
  INS_POLICY_NO: ['inspolicyno', 'policyno', 'insurancepolicyno'],
  MANU_MONTH_YR: ['manufacturingmonthyear', 'mfgmonthyear', 'manumonthyr', 'manufacturingdate'],
  PUC_UPTO: ['pucupto', 'puccupto'],
  PUCC_UPTO: ['pucupto', 'puccupto'],
  PUCC_NO: ['pucno', 'puccno'],
  FINANCER_DETAILS: ['financerdetails', 'financer', 'financername'],
  PERMIT_NO: ['permitno', 'permitnumber'],
  PERMIT_TYPE: ['permittype'],
  PERMIT_VALID_UPTO: ['permitupto', 'permitvalidupto'],
  REGISTERED_AT: ['registeredat', 'rtoname', 'regauthority'],
  STATUS: ['rcstatus', 'vehiclestatus'],
  // 'M-Cycle/Scooter' is the vehicle class (VAHAN's class description)
  VEHICLE_CLASS: ['vehiclecategory', 'vehicleclass', 'vehicleclassdesc'],
  SEATING_CAPACITY: ['seatcapacity', 'seatingcapacity'],
  CUBIC_CAPACITY: ['cubiccapacity', 'enginecapacity', 'cc'],
  UNLADEN_WEIGHT: ['unladenweight'],
  LADEN_WEIGHT: ['ladenweight', 'grossweight', 'grossvehicleweight'],
  NO_OF_CYLINDERS: ['noofcylinders', 'cylinders'],
  WHEELBASE: ['wheelbase'],
  FUEL_NORMS: ['normsdesc', 'fuelnorms', 'norms', 'emissionnorms'],
  TAX_UPTO: ['taxupto', 'taxpaidupto'],
  OWNER_SERIAL_NO: ['ownerserialno', 'ownercount', 'ownersrno'],
  BLACKLIST_STATUS: ['blackliststatus'],
  NOC_DETAILS: ['nocdetails']
}
const API9_FIELDS = Object.fromEntries(
  [...new Set([...Object.keys(RC_FIELDS), ...Object.keys(API9_ALIASES)])]
    .map((field) => [field, [...(API9_ALIASES[field] || []), ...(RC_FIELDS[field] || [])]])
)
const API9_RTO_KEYS = ['rtocode', 'rto_code']
// A message that means our account / setup is the problem, not the vehicle number
const API9_ACCOUNT_ERROR = /token|unauthori[sz]ed|authenticat|ip address|whitelist|not allowed|not active|inactive|blocked|suspend|wallet|balance|insufficient|duplicate|partner|permission|service.*(not|disabled)|limit/i
const API9_INVALID = /invalid.*(reg|vehicle|number|rc)|(reg|vehicle).*invalid|incorrect|wrong format/i

// Our partner name + a unique number, e.g. 'softwarebytestechnologies1764061234567123456'. The number
// keeps it unique: RechargeKit says a partner_request_id must never be reused.
const API9_PARTNER_ID = 'softwarebytestechnologies'
const api9Reference = () => `${API9_PARTNER_ID}${Date.now()}${Math.floor(Math.random() * 1e6).toString().padStart(6, '0')}`

// RechargeKit answers status 2 (HTTP 202, 'validation pending please try after sometime') while its source
// is still working. A partner_request_id cannot be sent twice, so each retry is a new request.
const API9_PENDING_RETRY_MS = (process.env.RECHARGEKIT_PENDING_RETRY_MS || '3000,5000')
  .split(',').map(Number).filter((ms) => ms >= 0)

const api9Post = async (vehicleNumber, url, token) => {
  const referenceNumber = api9Reference()
  try {
    const response = await axios.post(url, {
      rc_no: vehicleNumber,
      partner_request_id: referenceNumber
    }, {
      timeout: Number(process.env.RECHARGEKIT_API9_TIMEOUT_MS) || 30000,
      validateStatus: (status) => status < 500,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${token}` }
    })
    return { response, referenceNumber }
  } catch (err) {
    // Network error, timeout or a 5xx from RechargeKit
    console.error(`[API 9] ${vehicleNumber} ref ${referenceNumber} -> ${url} FAILED:`, err.response
      ? `HTTP ${err.response.status} ${replyLog(err.response.data)}`
      : `${err.code || ''} ${err.message}`.trim())
    throw err
  }
}

const fetchFromApi9 = async (vehicleNumber) => {
  const token = process.env.RECHARGEKIT_TOKEN
  if (!token) throw new Error('API 9 is not set up (RECHARGEKIT_TOKEN)')
  const url = process.env.RECHARGEKIT_API9_URL || API9_URL

  let response, referenceNumber, raw
  for (let attempt = 0; ; attempt++) {
    ({ response, referenceNumber } = await api9Post(vehicleNumber, url, token))
    raw = response.data && typeof response.data === 'object' ? response.data : null
    // Only status 2 is pending; a status 1 reply is used whatever the HTTP code (RechargeKit sends 202 at times)
    const pending = Number(raw?.status) === 2
    if (!pending) break
    console.warn(`[API 9] ${vehicleNumber} ref ${referenceNumber} PENDING` +
      (attempt < API9_PENDING_RETRY_MS.length ? ` - retry ${attempt + 1}/${API9_PENDING_RETRY_MS.length}` : ' - giving up') +
      `: HTTP ${response.status} ${replyLog(response.data)}`)
    if (attempt >= API9_PENDING_RETRY_MS.length) {
      // RechargeKit's source is slow or stuck: the vehicle may well exist, so do not say "not found"
      throw new ProviderError(`API 9 is still processing (pending) after ${attempt + 1} tries: ${raw?.msg || 'pending'}`, 'PENDING')
    }
    await sleep(API9_PENDING_RETRY_MS[attempt])
  }

  const logError = (reason) => console.error(`[API 9] ${vehicleNumber} ref ${referenceNumber} -> ${url} ${reason}: HTTP ${response.status} ${replyLog(response.data)}`)

  const message = String(raw?.msg || raw?.message || '').trim()
  const ok = raw && Number(raw.error) === 0 && Number(raw.status) === 1
  // cardData is an object; accept it as a JSON string too (RechargeKit sends cardData: '' when pending)
  let cardData = raw?.cardData
  if (typeof cardData === 'string' && cardData.trim().startsWith('{')) {
    try { cardData = JSON.parse(cardData) } catch { cardData = null }
  }
  const card = cardData && typeof cardData === 'object' && !Array.isArray(cardData) ? cardData : null

  if ([401, 402, 403, 409, 429].includes(response.status) || (!ok && API9_ACCOUNT_ERROR.test(message))) {
    logError('REFUSED')
    const code = /wallet|balance|insufficient/i.test(message) ? 'INSUFFICIENT_BALANCE' : `HTTP_${response.status}`
    throw new ProviderError(`API 9 refused the request: HTTP ${response.status} ${message}`.trim(), code)
  }

  if (!ok || !card) {
    const invalid = [400, 422].includes(response.status) || API9_INVALID.test(message)
    // status 3 'RC Advance validation failed' (HTTP 404): RechargeKit's source found nothing
    logError(invalid ? 'INVALID VEHICLE NUMBER' : `NO RECORD (status ${raw?.status ?? '-'}, order ${raw?.orderid || '-'})`)
    return {
      found: false,
      charged: null,
      message: invalid ? 'Invalid vehicle number. Please check registration number.' : 'Vehicle details not found. Please check registration number.'
    }
  }

  const { data, extra } = mapRcFields(card, { fields: API9_FIELDS, rtoKeys: API9_RTO_KEYS })
  if (!hasVehicleDetails(data)) {
    logError('REPLY HAS NO VEHICLE DETAILS')
    return { found: false, charged: null, message: 'Vehicle details not found. Please check registration number.' }
  }
  if (!data.REGN_NO) data.REGN_NO = vehicleNumber
  const reply = toApi1Reply(data)
  // Every other detail RechargeKit sent, so nothing in its reply is lost
  if (Object.keys(extra).length) reply.EXTRA_DETAILS = extra
  return { found: true, data: reply, charged: null }
}

// Surepass RC Full (API 8) replies { success, status_code, message, message_code, data: { rc_number,
// owner_name, ... } }. Its own field names first, then the common ones (RC_FIELDS).
const SUREPASS_ALIASES = {
  CHASI_NO: ['vehicle_chasi_number'],
  ENG_NO: ['vehicle_engine_number'],
  MANU_MONTH_YR: ['manufacturing_date'],
  OWNER_SERIAL_NO: ['owner_number'],
  NO_OF_CYLINDERS: ['no_cylinders'],
  LADEN_WEIGHT: ['vehicle_gross_weight'],
  VEHICLE_CLASS: ['vehicle_category_description'],
  STATUS_AS_ON: ['latest_by']
}
const SUREPASS_FIELDS = Object.fromEntries(
  Object.entries(RC_FIELDS).map(([field, names]) => [field, [...(SUREPASS_ALIASES[field] || []), ...names]])
)
// Bookkeeping in Surepass's record, not vehicle details
const SUREPASS_SKIP = ['client_id', 'less_info', 'masked_name', 'manufacturing_date_formatted', 'response_metadata']
const SUREPASS_ACCOUNT_ERROR = /token|unauthori[sz]ed|permission|credit|balance|wallet|limit|not allowed|inactive|suspend/i

// A Surepass RC reply -> our reply
const readSurepassReply = (vehicleNumber, raw, status) => {
  const record = raw.data && typeof raw.data === 'object' && !Array.isArray(raw.data) ? raw.data : null
  const message = String(raw.message || raw.message_code || '').trim()

  if (raw.success !== true || !record) {
    const ok = raw.success === true && status < 400
    // Only a plain "no such record" is the vehicle's problem; anything else is ours
    if (!ok && (![400, 404, 422].includes(status) || SUREPASS_ACCOUNT_ERROR.test(message))) {
      const code = /credit|balance|wallet/i.test(message) ? 'INSUFFICIENT_BALANCE' : `HTTP_${status}`
      throw new ProviderError(`API 8: Surepass refused the request: HTTP ${status} ${message}`.trim(), code)
    }
    console.warn(`[API 8] ${vehicleNumber} no record: HTTP ${status} ${message}`)
    return { found: false, charged: null, message: 'Vehicle details not found. Please check registration number.' }
  }
  // Never show one vehicle's details as another's
  if (cleanVehicleNumber(record.rc_number) !== cleanVehicleNumber(vehicleNumber)) {
    throw new ProviderError(`API 8: Surepass sent details of ${record.rc_number || 'no vehicle'} for ${vehicleNumber}`, 'WRONG_VEHICLE')
  }

  const details = Object.fromEntries(Object.entries(record).filter(([key]) => !SUREPASS_SKIP.includes(key)))
  const { data, extra } = mapRcFields(details, { fields: SUREPASS_FIELDS })
  if (!hasVehicleDetails(data)) {
    return { found: false, charged: null, message: 'Vehicle details not found. Please check registration number.' }
  }
  const reply = toApi1Reply(data)
  if (Object.keys(extra).length) reply.EXTRA_DETAILS = extra
  return { found: true, data: reply, charged: null }
}

// API 8 (Surepass RC Full): POST <SUREPASS_API8_URL> with JSON { id_number } and our token
// (SUREPASS_TOKEN) as Authorization: Bearer. See readSurepassReply for the reply.
const API8_URL = 'https://kyc-api.surepass.app/api/v1/rc/rc-full'

// Surepass often answers HTTP 500 / 502 / 503 and the same number works a moment later, so those are
// asked again: up to API8_MAX_RETRIES retries, API8_RETRY_DELAY_MS apart, and only while the whole
// lookup stays within API8_RETRY_BUDGET_MS (a retry gets only the time that is left). Nothing else is
// retried (a timeout, a "not found", a refused key). How many retries a lookup took is returned as
// `retries` (also on the error when every try failed) and saved in the admin's search log only.
const API8_RETRY_STATUSES = [500, 502, 503]
const API8_MAX_RETRIES = Math.max(0, Number(process.env.API8_MAX_RETRIES ?? 8) || 0)
const API8_RETRY_BUDGET_MS = Math.max(0, Number(process.env.API8_RETRY_BUDGET_MS) || 22000)
// A retry is not started with less time than this left in the budget
const API8_MIN_RETRY_MS = 1500
const API8_RETRY_DELAY_MS = Math.max(0, Number(process.env.API8_RETRY_DELAY_MS ?? 1000) || 0)

// Each API 8 and API 1 lookup is saved (models/Api8Lookup, `api` says which) for the admin's Retry Stats page
// `firstOutcome`: what the first call alone gave, when the caller knows (otherwise 'failed' if it was retried)
const saveApi8Lookup = ({ api = 'api8', vehicleNumber, outcome, firstOutcome, retries, statuses, startedAt }) => {
  if (!statuses.length) return
  // Only with a database (never in tests); a failed save never fails the search
  if (mongoose.connection.readyState !== 1) return
  const context = getLogContext() || {}
  Api8Lookup.create({
    api,
    vehicleNumber,
    outcome,
    firstOutcome: firstOutcome || (retries > 0 ? 'failed' : outcome),
    attempts: statuses.length,
    retries,
    statuses,
    durationMs: Date.now() - startedAt,
    userId: context.userId,
    via: context.via
  }).catch((err) => console.error(`[${api === 'api1' ? 'API 1' : 'API 8'}] could not save the lookup stats:`, err.message))
}

// `maxRetries` (optional): fewer or more retries than API8_MAX_RETRIES for this lookup
const fetchFromApi8 = async (vehicleNumber, { maxRetries } = {}) => {
  const statuses = []
  const startedAt = Date.now()
  try {
    const result = await callApi8(vehicleNumber, statuses, { maxRetries })
    saveApi8Lookup({ vehicleNumber, outcome: result.found ? 'found' : 'not_found', retries: result.retries, statuses, startedAt })
    return result
  } catch (err) {
    saveApi8Lookup({ vehicleNumber, outcome: 'failed', retries: err.retries || 0, statuses, startedAt })
    throw err
  }
}

// `statuses` gets the HTTP status of every call made (0 when there was no reply)
const callApi8 = async (vehicleNumber, statuses, { maxRetries = API8_MAX_RETRIES } = {}) => {
  const token = process.env.SUREPASS_TOKEN
  if (!token) throw new Error('API 8 is not set up (SUREPASS_TOKEN)')
  const url = process.env.SUREPASS_API8_URL || API8_URL
  let response
  let retries = 0
  const timeoutMs = Number(process.env.SUREPASS_API8_TIMEOUT_MS) || 30000
  const startedAt = Date.now()
  const timeLeft = () => API8_RETRY_BUDGET_MS - (Date.now() - startedAt)
  const canRetry = () => retries < maxRetries && timeLeft() - API8_RETRY_DELAY_MS >= API8_MIN_RETRY_MS
  for (;;) {
    let failedStatus = 0
    try {
      response = await axios.post(url, { id_number: vehicleNumber }, {
        // The first call gets the usual timeout; a retry only what is left of the budget
        timeout: retries ? Math.min(timeoutMs, Math.max(API8_MIN_RETRY_MS, timeLeft())) : timeoutMs,
        validateStatus: (status) => status < 500,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${token}` }
      })
      // A 500 / 502 / 503 can also come inside a reply sent with a lower HTTP status
      const bodyStatus = Number(response.data?.status_code) || 0
      if (response.data?.success !== true && API8_RETRY_STATUSES.includes(bodyStatus)) failedStatus = bodyStatus
      statuses.push(failedStatus || response.status)
    } catch (err) {
      statuses.push(Number(err.response?.status) || 0)
      // Network error, timeout or a 5xx from Surepass
      console.error(`[API 8] ${vehicleNumber} -> ${url} FAILED:`, err.response
        ? `HTTP ${err.response.status} ${replyLog(err.response.data)}`
        : `${err.code || ''} ${err.message}`.trim())
      if (!API8_RETRY_STATUSES.includes(err.response?.status) || !canRetry()) {
        err.retries = retries
        throw err
      }
      failedStatus = err.response.status
    }
    if (!failedStatus || !canRetry()) break
    retries++
    console.warn(`[API 8] ${vehicleNumber} HTTP ${failedStatus} - retry ${retries}/${maxRetries}`)
    await sleep(API8_RETRY_DELAY_MS)
  }
  const raw = response.data && typeof response.data === 'object' ? response.data : {}
  if (raw.success !== true) console.error(`[API 8] ${vehicleNumber} -> ${url}: HTTP ${response.status} ${replyLog(response.data)}`)
  try {
    return { ...readSurepassReply(vehicleNumber, raw, Number(raw.status_code || response.status) || 0), retries }
  } catch (err) {
    err.retries = retries
    throw err
  }
}

// API 10 (KDAPI, kdapi.in): POST https://kdapi.in/api/v1/<method> (KDAPI_RC_METHOD, default rc-v1)
// with JSON { regNumber: <no> } (KDAPI_RC_FIELD to change the name) and our key / secret (KDAPI_API_KEY,
// KDAPI_API_SECRET) as the X-API-Key / X-API-Secret headers. KDAPI replies { success, request_id, data,
// charged } or { success: false, error, code, charged }. rc-v1 sends the record in data.detail with
// camelCase names (registrationNumber, rc_owner_name, insuranceUpTo, RTO: { rto_code } ...): see
// API10_ALIASES; any other name is matched like the other RC APIs (RC_FIELDS).
// charged is the amount in ₹ (0.5), 0 when not charged.
const API10_BASE_URL = 'https://kdapi.in/api/v1'
// Our account's problem (bad key, method not enabled, wallet empty ...), never the vehicle's
const API10_ACCOUNT_ERROR = /validation|required|api.?key|secret|unauthori[sz]ed|forbidden|not permitted|permission|access|method|wallet|balance|insufficient|credit|limit|suspend|inactive|blocked|ip/i
const API10_INVALID = /invalid.*(reg|vehicle|number|rc)|(reg|vehicle).*invalid|wrong format/i
const asRecord = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null)
// KDAPI's names, lower-cased with camelCase run together (registeredPlace -> registeredplace)
const API10_ALIASES = {
  REGN_NO: ['registrationnumber'],
  REGN_DT: ['registeredat'],
  OWNER_NAME: ['rc_owner_name'],
  REGISTERED_AT: ['registeredplace'],
  STATUS: ['rcstatus'],
  CHASI_NO: ['chassisnofull', 'chassisno'],
  ENG_NO: ['engineno'],
  MAKER_DESC: ['brand'],
  MAKER_MODEL: ['rc_model', 'vehiclemmv'],
  FUEL_DESC: ['rawfueltype', 'fueltype'],
  FUEL_NORMS: ['rcnormsdesc'],
  FIT_UPTO: ['fitnessupto'],
  TAX_UPTO: ['taxupto'],
  INSURANCE_COMP: ['insurancecompany'],
  INSURANCE_UPTO: ['insuranceupto'],
  POLICY_NO: ['insurancepolicyno'],
  INS_POLICY_NO: ['insurancepolicyno'],
  PUC_UPTO: ['pucupto'],
  PUCC_UPTO: ['pucupto'],
  FINANCER_DETAILS: ['financier'],
  MANU_MONTH_YR: ['manufacturingmonthyr'],
  VEHICLE_CLASS: ['vehicleclassdesc', 'rc_vh_class_desc'],
  VEHICLE_CATEGORY: ['vehiclecategory'],
  SEATING_CAPACITY: ['seatcap'],
  UNLADEN_WEIGHT: ['unladenwt'],
  OWNER_SERIAL_NO: ['rc_owner_sr'],
  IS_COMMERCIAL: ['iscommercial']
}
const API10_FIELDS = Object.fromEntries(
  Object.entries(RC_FIELDS).map(([field, names]) => [field, [...(API10_ALIASES[field] || []), ...names]])
)
// Bookkeeping and look-alikes in KDAPI's record, not vehicle details (RTO / states are read separately)
const API10_SKIP = ['rc_owner_name_masked', 'modelImageUrl', 'full_details', 'ds_details', 'updatedAt', 'isCommercialFrachiseRegion',
  'hypothecation', 'rtoNocIssued', 'RTO', 'states', 'year', 'regn_year', 'model', 'brand']

const readKdapiReply = (vehicleNumber, raw, status) => {
  // { error: 'Request validation failed.', errors: ["The 'regNumber' field is required."] }
  const message = [raw.error || raw.message, ...(Array.isArray(raw.errors) ? raw.errors : [])].filter(Boolean).join(' ').trim()
  const charged = raw.charged === undefined || raw.charged === null ? null : Boolean(Number(raw.charged))
  const data = asRecord(raw.data)
  const record = asRecord(data?.detail) || asRecord(data?.result) || asRecord(data?.data) || asRecord(raw.result)

  // KDAPI answered but sent no record: the vehicle is not there
  if (raw.success === true && !record) {
    console.warn(`[API 10] ${vehicleNumber} NO RECORD: ${replyLog(raw)}`)
    return { found: false, charged, message: 'Vehicle details not found. Please check registration number.' }
  }
  if (raw.success !== true) {
    const notFound = [400, 404, 422].includes(status) || /not.?found|no record|no data/i.test(message)
    if ([401, 402, 403, 429].includes(status) || API10_ACCOUNT_ERROR.test(`${message} ${raw.code || ''}`) || !notFound) {
      const code = /wallet|balance|insufficient|credit/i.test(message) ? 'INSUFFICIENT_BALANCE' : raw.code || `HTTP_${status}`
      throw new ProviderError(`API 10: KDAPI refused the request: HTTP ${status} ${message}`.trim(), code)
    }
    const invalid = API10_INVALID.test(message)
    console.warn(`[API 10] ${vehicleNumber} no record: HTTP ${status} ${message}`)
    return {
      found: false,
      charged,
      message: invalid ? 'Invalid vehicle number. Please check registration number.' : 'Vehicle details not found. Please check registration number.'
    }
  }
  // Never show one vehicle's details as another's
  const replyNumber = record.registrationNumber || record.rc_number || record.reg_no || record.registration_number || record.vehicle_number
  if (replyNumber && cleanVehicleNumber(replyNumber) !== cleanVehicleNumber(vehicleNumber)) {
    throw new ProviderError(`API 10: KDAPI sent details of ${replyNumber} for ${vehicleNumber}`, 'WRONG_VEHICLE')
  }

  const details = Object.fromEntries(Object.entries(record).filter(([key]) => !API10_SKIP.includes(key)))
  // brand / model / year are KDAPI's car-catalogue guess; used only when rc_model / maker are missing
  if (!isReal(record.rc_model) && isReal(record.model)) details.model = record.model
  if (isReal(record.brand)) details.brand = record.brand
  // 'HR-55' -> state HR, RTO 55 (mapRcFields reads rto_code)
  if (isReal(record.RTO?.rto_code)) details.rto_code = record.RTO.rto_code
  // rtoNocIssued: 'false' / 'true' -> 'RTO NOC Issued: No / Yes' in EXTRA_DETAILS
  if (/^(true|false)$/i.test(String(record.rtoNocIssued ?? ''))) details['RTO NOC Issued'] = /true/i.test(record.rtoNocIssued)
  const { data: mapped, extra } = mapRcFields(details, { fields: API10_FIELDS })
  if (!hasVehicleDetails(mapped)) {
    console.warn(`[API 10] ${vehicleNumber} REPLY HAS NO VEHICLE DETAILS: ${replyLog(raw)}`)
    return { found: false, charged, message: 'Vehicle details not found. Please check registration number.' }
  }
  if (!mapped.REGN_NO) mapped.REGN_NO = vehicleNumber
  const reply = toApi1Reply(mapped)
  if (Object.keys(extra).length) reply.EXTRA_DETAILS = extra
  return { found: true, data: reply, charged }
}

const fetchFromApi10 = async (vehicleNumber) => {
  const apiKey = process.env.KDAPI_API_KEY
  const apiSecret = process.env.KDAPI_API_SECRET
  if (!apiKey || !apiSecret) throw new Error('API 10 is not set up (KDAPI_API_KEY, KDAPI_API_SECRET)')
  const url = `${process.env.KDAPI_BASE_URL || API10_BASE_URL}/${process.env.KDAPI_RC_METHOD || 'rc-v1'}`
  const field = process.env.KDAPI_RC_FIELD || 'regNumber'
  let response
  try {
    response = await axios.post(url, { [field]: vehicleNumber }, {
      timeout: Number(process.env.KDAPI_TIMEOUT_MS) || 30000,
      // KDAPI sends its refusals ("not permitted" ...) as HTTP 500 with a JSON error: read them all
      validateStatus: () => true,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-API-Key': apiKey, 'X-API-Secret': apiSecret }
    })
  } catch (err) {
    // Network error or timeout
    console.error(`[API 10] ${vehicleNumber} -> ${url} FAILED:`, err.response
      ? `HTTP ${err.response.status} ${replyLog(err.response.data)}`
      : `${err.code || ''} ${err.message}`.trim())
    throw err
  }
  const raw = response.data && typeof response.data === 'object' ? response.data : {}
  if (raw.success !== true) console.error(`[API 10] ${vehicleNumber} -> ${url}: HTTP ${response.status} ${replyLog(response.data)}`)
  return readKdapiReply(vehicleNumber, raw, response.status)
}

// Nikhil API (openxx.online) reply format, used by the Chassis to RC search below (the Nikhil vehicle number
// API was removed). Our own reply fields already (REGN_NO, OWNER_NAME, ...) plus _usage: { total_limit, used,
// remaining }. Dates come as DD-MM-YYYY, STATE_CD / RTO_CD as names ('Chhattisgarh', 'Korba DTO'): turned
// into the format the other APIs send ('28-Nov-2025', 'CG', '12').
const API1_LOW_CALLS = 5
const API1_ACCOUNT_ERROR = /key|limit|quota|exhaust|expired|block|suspend|unauthori[sz]ed|forbidden|plan|recharge|balance|credit/i

// '28-11-2025' -> '28-Nov-2025'; anything else goes through toApi1Date
const api1Date = (value) => {
  const m = String(value).trim().match(/^(\d{2})-(\d{2})-(\d{4})$/)
  if (m && MONTHS[Number(m[2]) - 1]) return `${m[1]}-${MONTHS[Number(m[2]) - 1]}-${m[3]}`
  return toApi1Date(value)
}

const mapApi1Fields = (raw, vehicleNumber) => {
  const data = {}
  for (const field of API1_FIELDS) {
    const value = raw[field]
    if (!isReal(value)) continue
    data[field] = typeof value === 'string' ? value.trim().replace(/\s{2,}/g, ' ') : value
  }
  for (const field of [...RC_DATE_FIELDS, 'STATUS_AS_ON']) if (data[field]) data[field] = api1Date(data[field])
  // 'Chhattisgarh' / 'Korba DTO' -> STATE_CD 'CG', RTO_CD '12' from the number; the names are kept as
  // CURRENTADD_STATENAME / REGISTERED_AT when those are empty
  const rto = cleanVehicleNumber(data.REGN_NO || vehicleNumber).match(/^([A-Z]{2})(\d{1,2})/)
  if (rto) {
    if (data.STATE_CD && !/^[A-Z]{2}$/.test(data.STATE_CD) && !data.CURRENTADD_STATENAME) data.CURRENTADD_STATENAME = data.STATE_CD
    if (data.RTO_CD && !/^\d+$/.test(String(data.RTO_CD)) && !data.REGISTERED_AT) data.REGISTERED_AT = data.RTO_CD
    data.STATE_CD = rto[1]
    data.RTO_CD = rto[2]
  }
  // true / false -> 'TRUE' / 'FALSE', like the other APIs
  if (data.IS_COMMERCIAL !== undefined) data.IS_COMMERCIAL = /^(true|1|yes)$/i.test(String(data.IS_COMMERCIAL)) ? 'TRUE' : 'FALSE'
  return data
}

// The two Nikhil APIs (vehicle number, chassis number) each have their own limit, kept in their own row
const API1_USAGE = {
  rc: { provider: 'nikhilapi1', alertKey: 'api1:low-balance', name: 'API 1 (Nikhil API)' },
  chassis: { provider: 'nikhilapi1chassis', alertKey: 'api1chassis:low-balance', name: 'Chassis to RC (Nikhil API)' }
}
const API1_USAGE_PROVIDER = API1_USAGE.rc.provider
const API1_CHASSIS_USAGE_PROVIDER = API1_USAGE.chassis.provider

// Every reply has _usage.remaining; keep it for the admin panel and alert when it runs low. Never throws.
const recordApi1Usage = async (usage, { vehicleNumber, userId, api = 'rc' } = {}) => {
  const which = API1_USAGE[api] || API1_USAGE.rc
  const remaining = toNumber(usage?.remaining)
  if (remaining === undefined) return
  const snapshot = { checkedAt: new Date(), remaining }
  const limit = toNumber(usage.total_limit)
  if (limit !== undefined) snapshot.totalLimit = limit
  const used = toNumber(usage.used)
  if (used !== undefined) snapshot.used = used
  if (vehicleNumber) snapshot.lastVehicleNumber = vehicleNumber
  if (userId) snapshot.lastUserId = userId
  try {
    await ApiUsage.findOneAndUpdate({ provider: which.provider }, { $set: snapshot }, { upsert: true, setDefaultsOnInsert: true })
  } catch (err) {
    console.error('Failed to record API 1 usage:', err.message)
  }
  if (remaining <= API1_LOW_CALLS) {
    await raiseAlert({
      key: which.alertKey,
      severity: remaining <= 0 ? 'critical' : 'warning',
      source: 'api1',
      code: 'LOW_BALANCE',
      title: remaining <= 0 ? `${which.name}: no calls left` : `${which.name}: calls running low`,
      message: `${remaining} call${remaining === 1 ? '' : 's'} left${limit !== undefined ? ` of ${limit}` : ''} on the ${which.name}. Get the limit raised before searches start failing.`,
      vehicleNumber,
      userId
    })
  } else {
    await autoResolveAlerts(which.alertKey)
  }
}

// API 1 (IDSPay RC to Mobile): POST <base>/Srv2/rc-to-mobile
// { api_id, api_key, token_id, vehicle_number } -> the vehicle's registered mobile number only.
// IDSPAY_API_ID / IDSPAY_API_KEY / IDSPAY_TOKEN_ID in .env (the three values from the IDSPay panel).
// Found: HTTP 200 { status: { code: 200, type: 'success' }, data: { vehicleNumber: 'XXXXXX09' (masked), mobile } }
// No mobile: HTTP 500 { status: { code: 500 }, error: { code: 404, message: 'No mobile number found ...' } }
// The reply is our usual record with only REGN_NO and MOBILE_NO filled ('NA' for the rest).
const API1_BASE_URL = 'https://javabackend.idspay.in/api/v1/prod'
const API1_NOT_FOUND = /no mobile|not found|no record|no data/i

// 'XXXXXX09' (masked) against 'HR26AB1209': every character IDSPay did not mask must match, from the end
const sameMaskedNumber = (masked, vehicleNumber) => {
  const a = cleanVehicleNumber(masked)
  const b = cleanVehicleNumber(vehicleNumber)
  if (!a || a.length > b.length) return !a
  for (let i = 1; i <= a.length; i++) {
    const c = a[a.length - i]
    if (c !== 'X' && c !== '*' && c !== b[b.length - i]) return false
  }
  return true
}

// Like API 8: when IDSPay fails for a moment (HTTP 500 / 502 / 503 / 504 / 429 that is not their
// "no mobile found", a reply that is not JSON, or a dropped connection) it is asked again: up to
// API1_MAX_RETRIES retries, API1_RETRY_DELAY_MS apart, and only while the whole lookup stays within
// API1_RETRY_BUDGET_MS (a retry gets only the time that is left). "No mobile found" (their HTTP 500 with
// error.code 404, or HTTP 404) is asked again too, up to API1_NOT_FOUND_RETRIES of those retries (0: never),
// because IDSPay sometimes finds the mobile a moment later. A timeout, a refused key or another vehicle's
// mobile is never retried.
const API1_RETRY_STATUSES = [429, 500, 502, 503, 504]
const API1_MAX_RETRIES = Math.max(0, Number(process.env.API1_MAX_RETRIES ?? 7) || 0)
const API1_RETRY_BUDGET_MS = Math.max(0, Number(process.env.API1_RETRY_BUDGET_MS) || 20000)
const API1_MIN_RETRY_MS = 1500
const API1_RETRY_DELAY_MS = Math.max(0, Number(process.env.API1_RETRY_DELAY_MS ?? 1000) || 0)
const API1_TIMEOUT_CODES = ['ECONNABORTED', 'ETIMEDOUT']
const API1_NOT_FOUND_RETRIES = Math.max(0, Number(process.env.API1_NOT_FOUND_RETRIES ?? API1_MAX_RETRIES) || 0)

const fetchFromApi1 = async (vehicleNumber, { maxRetries = API1_MAX_RETRIES } = {}) => {
  const apiId = process.env.IDSPAY_API_ID
  const apiKey = process.env.IDSPAY_API_KEY
  const tokenId = process.env.IDSPAY_TOKEN_ID
  if (!apiId || !apiKey || !tokenId) throw new Error('API 1 is not set up (IDSPAY_API_ID, IDSPAY_API_KEY, IDSPAY_TOKEN_ID)')
  const url = `${process.env.IDSPAY_BASE_URL || API1_BASE_URL}/Srv2/rc-to-mobile`
  const timeoutMs = Number(process.env.IDSPAY_TIMEOUT_MS) || 30000
  const startedAt = Date.now()
  const timeLeft = () => API1_RETRY_BUDGET_MS - (Date.now() - startedAt)
  let retries = 0
  let notFoundRetries = 0
  const canRetry = () => retries < maxRetries && timeLeft() - API1_RETRY_DELAY_MS >= API1_MIN_RETRY_MS
  // The status of every call made, for the admin's Retry Stats page (like API 8)
  const statuses = []

  for (;;) {
    let failure
    try {
      const result = await callApi1Once(url, vehicleNumber, {
        body: { api_id: apiId, api_key: apiKey, token_id: tokenId, vehicle_number: vehicleNumber },
        // The first call gets the usual timeout; a retry only what is left of the budget
        timeout: retries ? Math.min(timeoutMs, Math.max(API1_MIN_RETRY_MS, timeLeft())) : timeoutMs,
        statuses
      })
      if (result.found || notFoundRetries >= API1_NOT_FOUND_RETRIES || !canRetry()) {
        saveApi8Lookup({ api: 'api1', vehicleNumber, outcome: result.found ? 'found' : 'not_found', firstOutcome: firstOutcomeOf(statuses), retries, statuses, startedAt })
        return { ...result, retries }
      }
      notFoundRetries++
      failure = { api1Retryable: 'no mobile found' }
    } catch (err) {
      failure = err
      if (!failure.api1Retryable || !canRetry()) {
        failure.retries = retries
        saveApi8Lookup({ api: 'api1', vehicleNumber, outcome: 'failed', firstOutcome: firstOutcomeOf(statuses), retries, statuses, startedAt })
        throw failure
      }
    }
    retries++
    console.warn(`[API 1] ${vehicleNumber} ${failure.api1Retryable} - retry ${retries}/${maxRetries}`)
    await sleep(API1_RETRY_DELAY_MS)
  }
}

// What the first IDSPay call alone gave, from its status (200 found, 404 no mobile, anything else failed)
const firstOutcomeOf = (statuses) => (statuses[0] === 200 ? 'found' : statuses[0] === 404 ? 'not_found' : 'failed')

// One call to IDSPay. A failure worth asking again carries `api1Retryable` (what went wrong, for the log).
// `statuses` gets each call's HTTP status (0: no reply; 404: their "no mobile found", sent as HTTP 500).
const callApi1Once = async (url, vehicleNumber, { body, timeout, statuses = [] }) => {
  let response
  try {
    response = await axios.post(url, body, {
      timeout,
      // Their "no mobile found" comes as HTTP 500, so every status is read here
      validateStatus: () => true,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' }
    })
  } catch (err) {
    statuses.push(0)
    console.error(`[API 1] ${vehicleNumber} FAILED: ${err.code || ''} ${err.message}`.trim())
    // A dropped connection is asked again; a timeout is not (it already took its full time)
    if (!API1_TIMEOUT_CODES.includes(err.code) && !/timeout/i.test(err.message || '')) err.api1Retryable = err.code || 'no reply'
    throw err
  }

  statuses.push(response.status)
  const temporary = API1_RETRY_STATUSES.includes(response.status) ? `HTTP ${response.status}` : null
  const raw = response.data && typeof response.data === 'object' ? response.data : null
  if (!raw) {
    const err = new ProviderError(`API 1: IDSPay sent a reply that is not JSON: HTTP ${response.status} ${replyLog(response.data)}`, `HTTP_${response.status}`)
    err.api1Retryable = temporary || 'not JSON'
    throw err
  }
  const ok = response.status === 200 && (raw.status?.type === 'success' || Number(raw.status?.code) === 200)
  const mobile = ok ? String(raw.data?.mobile ?? '').trim() : ''

  if (!ok || !filled(mobile)) {
    const message = String(raw.error?.message || raw.message || raw.status?.message || '').trim()
    if (response.status === 404 || Number(raw.error?.code) === 404 || API1_NOT_FOUND.test(message) || (ok && !filled(mobile))) {
      statuses[statuses.length - 1] = 404
      console.warn(`[API 1] ${vehicleNumber} no mobile: ${message || 'empty reply'}`)
      return { found: false, charged: null, message: 'Mobile number not found for this vehicle.' }
    }
    console.error(`[API 1] ${vehicleNumber}: HTTP ${response.status} ${replyLog(raw)}`)
    const err = new ProviderError(`API 1: IDSPay refused the request: HTTP ${response.status} ${message}`.trim(), `HTTP_${response.status}`)
    if (temporary) err.api1Retryable = temporary
    throw err
  }
  // Never give one vehicle's mobile as another's
  if (raw.data?.vehicleNumber && !sameMaskedNumber(raw.data.vehicleNumber, vehicleNumber)) {
    throw new ProviderError(`API 1: IDSPay sent the mobile of ${raw.data.vehicleNumber} for ${vehicleNumber}`, 'WRONG_VEHICLE')
  }
  return { found: true, data: toApi1Reply({ REGN_NO: vehicleNumber, MOBILE_NO: mobile }), charged: null }
}

// API 1 Chassis -> RC (Nikhil API, openxx.online/rtosathi1): GET api.php?key=<key>&chassis=<chassis no>.
// The URL and key are fixed here (not in .env). Same reply as the vehicle number API above: our own fields
// (REGN_NO, OWNER_NAME, CHASI_NO, ...) with dates as DD-MM-YYYY, plus _usage: { total_limit, used, remaining }
// (its own limit, separate from the vehicle number API's). No engine number is needed.
const API1_CHASSIS_URL = 'https://openxx.online/rtosathi1/api.php'
const API1_CHASSIS_KEY = 'xxnxxxxx80000'

// One call, the reply kept as text exactly as sent. Throws only when there is no answer at all.
const getApi1Chassis = (chassisNumber) =>
  axios.get(API1_CHASSIS_URL, {
    params: { key: API1_CHASSIS_KEY, chassis: chassisNumber },
    timeout: 45000,
    validateStatus: () => true,
    responseType: 'text',
    transformResponse: [(text) => text],
    headers: { Accept: 'application/json' }
  })

/**
 * Reads a Nikhil chassis reply: { result: 'found' | 'not_found' | 'failed', message, data (our reply
 * format, when found), raw (the parsed JSON or null), usage ({ totalLimit, used, remaining } or null) }
 */
const readApi1ChassisReply = (chassisNumber, status, text) => {
  let raw = null
  try {
    raw = JSON.parse(text)
  } catch { /* not JSON, e.g. a PHP error page */ }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { result: 'failed', raw: null, usage: null, message: `Nikhil API sent a reply that is not JSON (HTTP ${status})` }
  }
  const u = raw._usage && typeof raw._usage === 'object' ? raw._usage : null
  const usage = u ? { totalLimit: toNumber(u.total_limit), used: toNumber(u.used), remaining: toNumber(u.remaining) } : null

  // No REGN_NO at all: an error about our key / limit ({ error: '...' }), unless it says "not found"
  if (raw.REGN_NO === undefined) {
    const message = String(raw.error || raw.message || raw.status || '').trim()
    if (/not.?found|no record|no data/i.test(message) && !API1_ACCOUNT_ERROR.test(message)) {
      return { result: 'not_found', raw, usage, message: CHASSIS_NOT_FOUND }
    }
    return { result: 'failed', raw, usage, message: message || `Nikhil API answered HTTP ${status} without vehicle details` }
  }
  const data = mapApi1Fields(raw, '')
  if (!hasVehicleDetails(data)) {
    const invalid = /invalid/i.test(String(raw.REGN_NO))
    return { result: 'not_found', raw, usage, message: invalid ? 'Invalid chassis number. Please check the chassis number.' : CHASSIS_NOT_FOUND }
  }
  if (!isReal(data.CHASI_NO)) data.CHASI_NO = chassisNumber
  return { result: 'found', raw, usage, data: toApi1Reply(data) }
}

const fetchChassisFromApi1 = async (chassisNumber, { userId } = {}) => {
  let response
  try {
    response = await getApi1Chassis(chassisNumber)
  } catch (err) {
    console.error(`[Chassis to RC API 1] ${chassisNumber} FAILED: ${err.code || ''} ${err.message}`.trim())
    throw err
  }
  const reply = readApi1ChassisReply(chassisNumber, response.status, String(response.data ?? ''))
  await recordApi1Usage(reply.raw?._usage, { vehicleNumber: chassisNumber, userId, api: 'chassis' })

  if (reply.result === 'failed') {
    console.error(`[Chassis to RC API 1] ${chassisNumber}: HTTP ${response.status} ${replyLog(reply.raw || response.data)}`)
    const code = reply.usage?.remaining !== undefined && reply.usage.remaining <= 0 ? 'DAILY_LIMIT_REACHED' : `HTTP_${response.status}`
    throw new ProviderError(`Chassis to RC (API 1 Nikhil) refused the request: ${reply.message}`, code)
  }
  if (reply.result === 'not_found') return { found: false, charged: null, message: reply.message }
  return { found: true, data: { chassisNumber, matches: [reply.data] }, charged: null }
}

// API 5 HSRP: GET /v1/hsrp?number=<no> with the same key. data is
// { status, regno, chassis, engine, hsrp_response: { message, fuel, maker, vchType, norms, vchCatg, regnDate,
//   hsrpFrontLaserCode, hsrpRearLaserCode, stateCd, offCd, ... } }, sent on as it is.
const HSRP_NOT_FOUND = 'HSRP details not found for this vehicle number. Please check the number.'
// hsrp_response fields that only a real HSRP record has
const HSRP_DETAIL_FIELDS = ['hsrpFrontLaserCode', 'hsrpRearLaserCode', 'maker', 'regnDate', 'vchType', 'fuel', 'norms', 'vchCatg']

const fetchHsrpFromApi5 = async (vehicleNumber, { userId } = {}) => {
  const apiKey = process.env.PARZIVAL5_API_KEY
  if (!apiKey) throw new Error('API 5 is not set up (PARZIVAL5_API_KEY)')

  const response = await axios.get(API5_HSRP_URL, {
    params: { number: vehicleNumber },
    timeout: 30000,
    validateStatus: (status) => status < 500,
    headers: { 'X-API-Key': apiKey, Accept: 'application/json' }
  })

  const raw = response.data && typeof response.data === 'object' ? response.data : null
  await recordApi5Usage(raw, { vehicleNumber, userId, api: 'hsrp' })

  if (!raw || !raw.success) {
    if ([401, 402, 403, 429].includes(response.status)) {
      throw new ProviderError(`API 5 HSRP refused the request: HTTP ${response.status} ${raw?.error || ''}`.trim(), `HTTP_${response.status}`)
    }
    const message = response.status === 400 ? 'Invalid vehicle number. Please check the number.' : HSRP_NOT_FOUND
    return { found: false, charged: false, message }
  }

  const data = raw.data && typeof raw.data === 'object' ? raw.data : null
  const charged = raw.charged === undefined ? true : Boolean(Number(raw.charged))
  const hsrp = data?.hsrp_response && typeof data.hsrp_response === 'object' ? data.hsrp_response : null
  // Found only when API 5 sent real HSRP details. A reply with an empty hsrp_response (whatever its status
  // text says: 'No Record', 'Data not available', ...) is "not found" to the user, so it must not use
  // one of their searches either.
  const hasDetails = hsrp && HSRP_DETAIL_FIELDS.some((k) => isReal(hsrp[k]) && !NOT_FOUND_TEXT.test(String(hsrp[k])))
  if (!data || !hasDetails) {
    if (data) console.warn(`[API 5 HSRP] ${vehicleNumber} NO HSRP DETAILS (not charged to the user): ${replyLog(data)}`)
    return { found: false, charged, message: HSRP_NOT_FOUND }
  }
  return { found: true, data: { ...data, regno: data.regno || vehicleNumber }, charged }
}

/**
 * HSRP details for a vehicle from API 5, with admin alerts like fetchVehicleInfo:
 * { found: true, data, charged } or { found: false, message, charged }; when API 5 fails an error with
 * `providerUnavailable: true` and a message safe to show users is thrown.
 */
const fetchHsrpInfo = (vehicleNumber, { userId, staffId, via } = {}) =>
  withLogContext({ vehicleNumber, userId, staffId, via }, () => hsrpLookup(vehicleNumber, { userId, via }))

const hsrpLookup = async (vehicleNumber, { userId, via } = {}) => {
  try {
    const result = await fetchHsrpFromApi5(vehicleNumber, { userId })
    await autoResolveAlerts('api5hsrp:error:')
    return result
  } catch (err) {
    const code = alertCodeOf(err)
    console.error('API 5 HSRP lookup failed:', err?.response?.data || err.message)
    await raiseAlert({
      key: `api5hsrp:error:${code}`,
      severity: err.providerCode || code === 'NOT_SET_UP' ? 'critical' : 'warning',
      source: 'api5',
      code,
      title: (ALERT_TITLES[code] || ((n) => (err.providerCode ? `${n} refused the request (${code})` : `${n} is not responding`)))('API 5 HSRP'),
      message: String(err.message || '').slice(0, 500),
      vehicleNumber,
      userId,
      via
    })
    const unavailable = new Error('HSRP service is temporarily unavailable. Please try again after some time.')
    unavailable.providerUnavailable = true
    unavailable.detail = err.message
    throw unavailable
  }
}

/**
 * Vehicle(s) for a chassis number from PeriOne (API 4, chassis + engine number) or ParzivalHub
 * (API 3, CHASSIS_PROVIDER=api3), with admin alerts like fetchHsrpInfo:
 * { found: true, data: { chassisNumber, matches: [record, ...] }, charged } or { found: false, message, charged };
 * when the provider fails an error with `providerUnavailable: true` and a message safe to show users is thrown.
 */
const fetchChassisInfo = (chassisNumber, { userId, staffId, via, engineNumber, provider } = {}) =>
  withLogContext({ chassisNumber, userId, staffId, via }, () => chassisLookup(chassisNumber, { userId, via, engineNumber, provider }))

const chassisLookup = async (chassisNumber, { userId, via, engineNumber, provider: chosen } = {}) => {
  const provider = chassisProvider(chosen)
  try {
    const result = provider === 'api1'
      ? await fetchChassisFromApi1(chassisNumber, { userId })
      : provider === 'api3'
        ? await fetchChassisFromApi3(chassisNumber, { userId })
        : await fetchChassisFromApi4(chassisNumber, engineNumber)
    await autoResolveAlerts(`${provider}chassis:error:`)
    return { ...result, provider }
  } catch (err) {
    const code = alertCodeOf(err)
    console.error('Chassis to RC lookup failed:', err?.response?.data || err.message)
    await raiseAlert({
      key: `${provider}chassis:error:${code}`,
      severity: err.providerCode || code === 'NOT_SET_UP' ? 'critical' : 'warning',
      source: provider,
      code,
      title: (ALERT_TITLES[code] || ((n) => (err.providerCode ? `${n} refused the request (${code})` : `${n} is not responding`)))(
        provider === 'api1' ? 'Chassis to RC (API 1 Nikhil)' : provider === 'api3' ? 'Chassis to RC (API 3)' : 'Chassis to RC (API 4 PeriOne)'
      ),
      message: String(err.message || '').slice(0, 500),
      vehicleNumber: chassisNumber,
      userId,
      via
    })
    const unavailable = new Error('Chassis search is temporarily unavailable. Please try again after some time.')
    unavailable.providerUnavailable = true
    unavailable.detail = err.message
    throw unavailable
  }
}

// What a user or API key customer sees when a provider fails. The real reason goes to the admin alerts.
const UNAVAILABLE_MESSAGE = 'Vehicle information service is temporarily unavailable. Please try again after some time.'

const ALERT_TITLES = {
  INSUFFICIENT_BALANCE: (name) => `${name}: wallet balance too low`,
  DAILY_LIMIT_REACHED: (name) => `${name}: daily limit reached`,
  NOT_SET_UP: (name) => `${name} is not set up`
}

const alertCodeOf = (err) => {
  if (err.providerCode) return String(err.providerCode)
  if (/is not set up/.test(err.message)) return 'NOT_SET_UP'
  if (err.response?.status) return `HTTP_${err.response.status}`
  return err.code || 'NO_RESPONSE'
}

/**
 * One live lookup at a vehicle info provider: API 7 unless `provider` says 'api1', 'api3', 'api4', 'api8',
 * 'api9' or 'api10', a combined source (COMBINED: 'api47'), a fallback source (FALLBACK: 'api73', 'api107', 'api83')
 * or a record-plus-mobile source (WITH_MOBILE: 'api81').
 * Resolves to { found: true, data, charged } or { found: false, message, charged }, where
 * `charged` says whether the provider used one of our credits (null when it did not say).
 * When the provider fails (down, timeout, 5xx, bad key, empty wallet) an admin alert is raised
 * and an error with `providerUnavailable: true` and a message safe to show users is thrown;
 * the provider's own reason is in `error.detail`.
 */
// Every console line printed during the lookup is saved with the vehicle no and who searched (admin Logs)
const fetchVehicleInfo = (vehicleNumber, { userId, staffId, provider, via } = {}) =>
  withLogContext({ vehicleNumber, userId, staffId, via }, () => {
    if (COMBINED[provider]) return fetchSequential(vehicleNumber, COMBINED[provider], { userId, via })
    if (FALLBACK[provider]) return fetchWithFallback(vehicleNumber, FALLBACK[provider], { userId, via })
    if (WITH_MOBILE[provider]) return fetchWithMobile(vehicleNumber, WITH_MOBILE[provider], { userId, via })
    return lookupOne(PROVIDERS[provider] ? provider : DEFAULT_PROVIDER, vehicleNumber, { userId, via })
  })

// One provider, with its own admin alerts (see fetchVehicleInfo)
// `options`: settings for this one provider call (API 8: { maxRetries })
const lookupOne = async (source, vehicleNumber, { userId, via, options } = {}) => {
  try {
    const result = await fetchFromProvider(vehicleNumber, { userId, provider: source, options })
    // The provider answered, so any earlier "it failed" alert for it is over
    await autoResolveAlerts(`${source}:error:`)
    // Which provider(s) the reply came from, for the admin's search log (combined sources list both)
    return { ...result, servedBy: [source] }
  } catch (err) {
    const code = alertCodeOf(err)
    const name = sourceName(source)
    console.error(`${name} lookup failed:`, err?.response?.data || err.message)
    await raiseAlert({
      key: `${source}:error:${code}`,
      severity: err.providerCode || code === 'NOT_SET_UP' ? 'critical' : 'warning',
      source,
      code,
      title: (ALERT_TITLES[code] || ((n) => (err.providerCode ? `${n} refused the request (${code})` : `${n} is not responding`)))(name),
      message: String(err.message || '').slice(0, 500),
      vehicleNumber,
      userId,
      via
    })
    const unavailable = new Error(UNAVAILABLE_MESSAGE)
    unavailable.providerUnavailable = true
    unavailable.detail = err.message
    // API 8's retries on HTTP 500 / 502 / 503, for the admin's search log
    if (err.retries) unavailable.retries = err.retries
    throw unavailable
  }
}

// Combined sources: two providers, one reply (see fetchSequential)
const COMBINED = {
  // Transport advanced: PeriOne (API 4) has the latest insurance / fitness / tax / PUC for transport
  // vehicles but not the other details (owner, mobile, chassis, address ...); API 7 has those. PeriOne
  // is asked first and API 7 only when PeriOne found the vehicle (a private vehicle, a miss or a
  // PeriOne failure never spends an API 7 credit). The record is API 7's; each group below is taken
  // whole from PeriOne when PeriOne has its date (so an API 7 PUC number never sits next to a PeriOne
  // PUC date), and any field API 7 left empty (permit, colour, weights ...) is filled from PeriOne.
  api47: {
    first: 'api4',
    then: 'api7',
    groups: [
      ['INSURANCE_UPTO', 'INSURANCE_COMP', 'POLICY_NO', 'INS_POLICY_NO'],
      ['FIT_UPTO'],
      ['TAX_UPTO'],
      ['PUCC_UPTO', 'PUC_UPTO', 'PUCC_NO'],
      ['STATUS'],
      // PeriOne has the state permit and the National Permit separately (rcPermitDetails)
      ['PERMIT_VALID_UPTO', 'PERMIT_NO', 'PERMIT_TYPE', 'PERMIT_ISSUE_DATE', 'PERMIT_VALID_FROM', 'PERMIT_ISSUING_AUTHORITY'],
      ['RC_NP_UPTO', 'RC_NP_NO', 'RC_NP_ISSUED_BY']
    ]
  }
}
const filled = (value) => value !== undefined && value !== null && value !== '' && value !== 'NA'

const settle = (promise) => promise.then(
  (value) => ({ status: 'fulfilled', value }),
  (reason) => ({ status: 'rejected', reason })
)

// `first` is asked first and `then` only when `first` found the vehicle. `first` finding nothing or
// failing is the answer (its "not found", or "unavailable"); `then` finding nothing or failing sends
// `first`'s record alone. Otherwise the record is `then`'s, with `groups` and empty fields from `first`.
const fetchSequential = async (vehicleNumber, { first, then, groups }, { userId, via } = {}) => {
  const status = await lookupOne(first, vehicleNumber, { userId, via })
  if (!status.found) return status

  const second = await settle(lookupOne(then, vehicleNumber, { userId, via }))
  const record = second.status === 'fulfilled' && second.value.found ? second.value : null
  if (!record) return status

  const data = { ...record.data }
  for (const group of groups) {
    if (filled(status.data[group[0]])) for (const field of group) data[field] = status.data[field]
  }
  for (const field of API1_FIELDS) if (!filled(data[field]) && filled(status.data[field])) data[field] = status.data[field]
  return { found: true, data, charged: record.charged, servedBy: [first, then] }
}

// Fallback sources: `first` is asked first and its record is sent when it finds the vehicle (`then` is
// never called). When `first` fails (down, timeout, no credits ...) or does not find the vehicle, `then`
// is asked, up to `thenTries` times (default 1) while it fails or finds nothing, and its last answer
// (record, "not found" or "unavailable") is what the user gets. `firstOptions` go to `first`'s call
// (API 8: { maxRetries }). With `mobileFrom`, that source is asked for the mobile number once a record
// was found (by `first` or `then`), like WITH_MOBILE.
const FALLBACK = {
  api73: { first: 'api7', then: 'api3' },
  api107: { first: 'api10', then: 'api7' },
  api83: { first: 'api8', then: 'api3', thenTries: 2 },
  // API 8 at most 6 calls (1 + 5 retries), then Parzival at most 2 calls, then the IDSPay mobile
  api831: { first: 'api8', firstOptions: { maxRetries: 5 }, then: 'api3', thenTries: 2, mobileFrom: 'api1' }
}

const fetchWithFallback = async (vehicleNumber, { first, firstOptions, then, thenTries = 1, mobileFrom }, { userId, via } = {}) => {
  const withMobile = (result) => (mobileFrom && result.found ? addMobile(vehicleNumber, result, mobileFrom, { userId, via }) : result)
  const primary = await settle(lookupOne(first, vehicleNumber, { userId, via, options: firstOptions }))
  if (primary.status === 'fulfilled' && primary.value.found) return withMobile(primary.value)
  const why = primary.status === 'fulfilled' ? 'did not find the vehicle' : 'failed'
  console.log(`${sourceName(first)} ${why}, asking ${sourceName(then)}`)
  let second
  for (let attempt = 1; ; attempt++) {
    second = await settle(lookupOne(then, vehicleNumber, { userId, via }))
    if ((second.status === 'fulfilled' && second.value.found) || attempt >= thenTries) break
    const thenWhy = second.status === 'fulfilled' ? 'did not find the vehicle' : 'failed'
    console.log(`${sourceName(then)} ${thenWhy}, asking it again (${attempt + 1}/${thenTries})`)
  }
  if (second.status === 'rejected') throw second.reason
  return withMobile({ ...second.value, servedBy: [first, then] })
}

// Record-plus-mobile sources: every detail comes from `record`; `mobileFrom` is asked only when `record`
// found the vehicle, and only its MOBILE_NO is used (it replaces `record`'s). `record` finding nothing or
// failing is the answer. `mobileFrom` failing or having no mobile sends `record`'s reply unchanged.
const WITH_MOBILE = {
  api81: { record: 'api8', mobileFrom: 'api1' }
}

const fetchWithMobile = async (vehicleNumber, { record, mobileFrom }, { userId, via } = {}) => {
  const main = await lookupOne(record, vehicleNumber, { userId, via })
  if (!main.found) return main
  return addMobile(vehicleNumber, main, mobileFrom, { userId, via })
}

// A found record with `mobileFrom`'s mobile number in place of its own. `mobileFrom` failing or having no
// mobile sends the record unchanged.
const addMobile = async (vehicleNumber, found, mobileFrom, { userId, via } = {}) => {
  const servedBy = found.servedBy || []
  const extra = await settle(lookupOne(mobileFrom, vehicleNumber, { userId, via }))
  // How many times `mobileFrom` (API 1) was asked again, for the admin's search log
  const mobileRetries = (extra.status === 'fulfilled' ? extra.value.retries : extra.reason?.retries) || 0
  const withRetries = (result) => (mobileRetries ? { ...result, mobileRetries } : result)
  const mobile = extra.status === 'fulfilled' && extra.value.found ? extra.value.data?.MOBILE_NO : null
  if (!filled(mobile)) {
    console.log(`${sourceName(mobileFrom)} gave no mobile number, sending ${servedBy.map(sourceName).join(' + ')}'s record as it is`)
    return withRetries(found)
  }
  console.log(`${sourceName(mobileFrom)} gave the mobile number`)
  return withRetries({ ...found, data: { ...found.data, MOBILE_NO: String(mobile).trim() }, servedBy: [...servedBy, mobileFrom] })
}

const fetchFromProvider = async (vehicleNumber, { userId, provider, options } = {}) => {
  if (provider === 'api1') return fetchFromApi1(vehicleNumber, options)
  if (provider === 'api3') return fetchFromApi3(vehicleNumber, { userId })
  if (provider === 'api4') return fetchFromApi4(vehicleNumber)
  if (provider === 'api8') return fetchFromApi8(vehicleNumber, options)
  if (provider === 'api9') return fetchFromApi9(vehicleNumber)
  if (provider === 'api10') return fetchFromApi10(vehicleNumber)
  return fetchFromApi7(vehicleNumber, { userId })
}

module.exports = { fetchVehicleInfo, fetchFromApi1, fetchHsrpInfo, fetchChassisInfo, searchChassisRaw, cleanVehicleNumber, cleanChassisNumber, cleanEngineNumber, chassisProvider, chassisNeedsEngine, CHASSIS_PROVIDERS, PROVIDERS, KEY_PROVIDERS, DEFAULT_PROVIDER, USER_ONLY_PROVIDERS, FALLBACK, WITH_MOBILE, API3_USAGE_PROVIDER, API3_CHASSIS_USAGE_PROVIDER, API5_HSRP_USAGE_PROVIDER, API7_USAGE_PROVIDER, API1_USAGE_PROVIDER, API1_CHASSIS_USAGE_PROVIDER, mapApi1Fields, COMBINED, mapApi7Fields, mapRcFields, API9_FIELDS, API9_RTO_KEYS }
