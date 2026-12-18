// State / UT codes used on Indian number plates (old and new ones both)
const STATE_CODES = new Set([
  'AN', 'AP', 'AR', 'AS', 'BR', 'CG', 'CH', 'DD', 'DL', 'DN', 'GA', 'GJ', 'HP', 'HR', 'JH', 'JK', 'KA', 'KL', 'LA', 'LD',
  'MH', 'ML', 'MN', 'MP', 'MZ', 'NL', 'OD', 'OR', 'PB', 'PY', 'RJ', 'SK', 'TG', 'TN', 'TR', 'TS', 'UA', 'UK', 'UP', 'WB'
])
// SS DD [A-Z]{0,3} NNNN, e.g. CG04AB1234, MH12A1234, MH121234. Only Delhi has one-digit RTO codes (DL1CAB1234);
// everywhere else the RTO code is two digits (WB07T6123, not WB7T6123).
// The number is always 4 digits (0001-9999): MP20MZ636 is wrong and is not padded; the user must type MP20MZ0636
const STANDARD_VNO = /^([A-Z]{2})(\d{1,2})[A-Z]{0,3}\d{4}$/
// Bharat series, e.g. 22BH1234AB
const BH_VNO = /^\d{2}BH\d{4}[A-Z]{1,2}$/
const MAX_VNO_LENGTH = 10
const INVALID_VEHICLE_MESSAGE = 'Invalid vehicle number. Please enter a correct registration number (e.g., CG04AB1234).'

/**
 * Whether a cleaned vehicle number (see cleanVehicleNumber) looks like a real Indian registration number.
 * Checked before any provider call so typos (MH14FT1191\, WB7T6123, MP09, a mobile number,
 * YOUR_VEHICLE_NUMBER) never use up an API credit.
 */
const isValidVehicleNumber = (vno) => {
  if (typeof vno !== 'string') return false
  // A registration number is at most 10 characters (CG04AB1234, DL1CAB1234, 22BH1234AB): DL04SCB2791 is wrong
  if (vno.length > MAX_VNO_LENGTH) return false
  if (BH_VNO.test(vno)) return true
  const match = STANDARD_VNO.exec(vno)
  if (!match) return false
  const [, state, rto] = match
  if (!STATE_CODES.has(state)) return false
  if (rto.length === 1 && state !== 'DL') return false
  return true
}

module.exports = { isValidVehicleNumber, INVALID_VEHICLE_MESSAGE }
