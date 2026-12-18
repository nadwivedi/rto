// Vehicle info sources (backend utils/vehicleInfoProvider PROVIDERS): ApiKey.provider and User.rcProvider
export const PROVIDER_OPTIONS = [
  // IDSPay RC to Mobile: only the registered mobile number, no other details: given to chosen app users only
  { value: 'api1', label: 'API 1 – IDSPay RC to Mobile (mobile only)', short: 'API 1 (IDSPay mobile)', tag: 'bg-violet-50 text-violet-700 border-violet-200', button: 'hover:bg-violet-100', userOnly: true },
  { value: 'api3', label: 'API 3 – Parzival API', short: 'Parzival API', tag: 'bg-emerald-50 text-emerald-700 border-emerald-200', button: 'hover:bg-emerald-100' },
  // Transport (commercial) vehicles only; no owner name, chassis, engine or mobile
  { value: 'api4', label: 'API 4 – PeriOne API (transport only)', short: 'PeriOne API', tag: 'bg-sky-50 text-sky-700 border-sky-200', button: 'hover:bg-sky-100' },
  // Basic details only (owner, address, chassis, mobile, PUC, policy no); no insurance / fitness / tax dates
  { value: 'api7', label: 'API 7 – Telegram basic details', short: 'API 7', tag: 'bg-rose-50 text-rose-700 border-rose-200', button: 'hover:bg-rose-100' },
  // PeriOne first; API 7 is called only when PeriOne has the vehicle (transport vehicles only)
  { value: 'api47', label: 'PeriOne + API 7 (transport advanced)', short: 'PeriOne + API 7 (transport advanced)', tag: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200', button: 'hover:bg-fuchsia-100' },
  // Surepass RC Full: full RC record (owner, mobile, chassis, engine, insurance, PUC, tax, permit)
  { value: 'api8', label: 'API 8 – Surepass API', short: 'API 8 (Surepass)', tag: 'bg-lime-50 text-lime-700 border-lime-200', button: 'hover:bg-lime-100' },
  // RechargeKit Advanced RC Verification: advanced RC record
  { value: 'api9', label: 'API 9 – RechargeKit API', short: 'API 9 (RechargeKit)', tag: 'bg-orange-50 text-orange-700 border-orange-200', button: 'hover:bg-orange-100' },
  // KDAPI (kdapi.in) RC details
  { value: 'api10', label: 'API 10 – KDAPI', short: 'API 10 (KDAPI)', tag: 'bg-teal-50 text-teal-700 border-teal-200', button: 'hover:bg-teal-100' },
  // API 10 first; API 7 only when API 10 fails or does not find the vehicle
  { value: 'api107', label: 'API 10 + API 7 (fallback)', short: 'API 10 + 7', tag: 'bg-cyan-50 text-cyan-700 border-cyan-200', button: 'hover:bg-cyan-100' },
  // Every detail from API 8 (Surepass); API 1 (IDSPay RC to Mobile) is asked only when API 8 found the vehicle, for the mobile number
  { value: 'api81', label: 'API 8 + API 1 (mobile)', short: 'API 8 + 1 (mobile)', tag: 'bg-green-50 text-green-700 border-green-200', button: 'hover:bg-green-100' },
  // API 7 first; API 3 only when API 7 fails or does not find the vehicle: given to chosen app users only
  { value: 'api73', label: 'API 7 or API 3 (fallback)', short: 'API 7 or API 3', tag: 'bg-indigo-50 text-indigo-700 border-indigo-200', button: 'hover:bg-indigo-100', userOnly: true },
  // Premium (Parzival is costly): API 8 (Surepass) first; API 3 (Parzival) only when API 8 fails or does not find the vehicle, asked twice when it finds nothing. App users only
  { value: 'api83', label: 'API 8 + API 3 (Surepass, then Parzival) – premium', short: 'API 8 + 3 (premium)', tag: 'bg-amber-50 text-amber-700 border-amber-200', button: 'hover:bg-amber-100', userOnly: true },
  // API 8 (at most 6 calls) first, Parzival (at most 2 calls) only when API 8 fails or finds nothing; then API 1 (IDSPay) for the mobile number: chosen app users only
  { value: 'api831', label: 'API 8 + Parzival + API 1 (mobile) – premium', short: 'API 8 + 3 + 1 (premium mobile)', tag: 'bg-yellow-50 text-yellow-700 border-yellow-200', button: 'hover:bg-yellow-100', userOnly: true }
]

// The sources an API key can use, and that everyone can be switched to at once
export const SHARED_PROVIDER_OPTIONS = PROVIDER_OPTIONS.filter((o) => !o.userOnly)

// The source used when none (or a removed one) is saved, for keys and users
export const DEFAULT_PROVIDER = 'api7'

// Removed sources: only seen on old search logs and API key calls, never offered as a choice
const REMOVED_OPTIONS = [
  { value: 'api2', label: 'API 2 (removed)', short: 'API 2 (removed)', tag: 'bg-gray-50 text-gray-500 border-gray-200', button: 'hover:bg-gray-100' },
  { value: 'api5', label: 'API 5 (removed)', short: 'API 5 (removed)', tag: 'bg-gray-50 text-gray-500 border-gray-200', button: 'hover:bg-gray-100' },
  { value: 'api24', label: 'API 2 + API 4 (removed)', short: 'API 2 + 4 (removed)', tag: 'bg-gray-50 text-gray-500 border-gray-200', button: 'hover:bg-gray-100' },
  { value: 'api32', label: 'API 3 + API 2 (removed)', short: 'API 3 + 2 (removed)', tag: 'bg-gray-50 text-gray-500 border-gray-200', button: 'hover:bg-gray-100' },
  { value: 'localapi', label: 'Localhost API (removed)', short: 'Localhost API (removed)', tag: 'bg-gray-50 text-gray-500 border-gray-200', button: 'hover:bg-gray-100' }
]

// For showing a saved or logged source (old logs keep their removed source's name)
export const providerOption = (value, fallback = DEFAULT_PROVIDER) =>
  PROVIDER_OPTIONS.find((o) => o.value === value) || REMOVED_OPTIONS.find((o) => o.value === value) || PROVIDER_OPTIONS.find((o) => o.value === fallback)

// For an edit form: the saved source when it can still be chosen, otherwise the default
export const selectableProvider = (value) => (PROVIDER_OPTIONS.some((o) => o.value === value) ? value : DEFAULT_PROVIDER)

export const providerLabel = (value) => providerOption(value).label

// 'rtosarthi_api3' (ApiKeyCall.source) -> the API 3 option
export const sourceOption = (source) => providerOption(String(source || '').replace(/^rtosarthi_/, ''))

// Chassis to RC sources (backend utils/vehicleInfoProvider CHASSIS_PROVIDERS): ApiKey.chassisProvider of a
// Chassis to RC key. '' = the server's default (CHASSIS_PROVIDER). Only PeriOne needs the engine number too.
export const CHASSIS_PROVIDER_OPTIONS = [
  { value: 'api1', label: 'API 1 – Nikhil API (chassis only)', short: 'Nikhil', engine: false, tag: 'bg-violet-50 text-violet-700 border-violet-200' },
  { value: 'api3', label: 'API 3 – ParzivalHub (chassis only)', short: 'ParzivalHub', engine: false, tag: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { value: 'api4', label: 'API 4 – PeriOne (chassis + engine number)', short: 'PeriOne', engine: true, tag: 'bg-sky-50 text-sky-700 border-sky-200' }
]

// The option a chassis key uses: its own, or the server's default
export const chassisProviderOption = (value, serverDefault = 'api4') =>
  CHASSIS_PROVIDER_OPTIONS.find((o) => o.value === value) || CHASSIS_PROVIDER_OPTIONS.find((o) => o.value === serverDefault) || CHASSIS_PROVIDER_OPTIONS[2]
