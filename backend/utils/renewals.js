// Works out the renewal state of every document of a user, for the Renewals page.
//   soon        latest record of the vehicle's document, not expired yet
//   overdue     latest record, already expired and not renewed with us
//   renewed     a later record of the same document exists (or the record is flagged renewed)
//   lost        marked lost on the Renewals page, or a lost lead
//   opportunity a lead or RC-searched vehicle whose document we have never done
const Lead = require('../models/Lead')
const RenewalLost = require('../models/RenewalLost')
const VehicleSearchHistory = require('../models/VehicleSearchHistory')
const { normalizeVehicle } = require('./expiryAlertSupersede')
const { parseExpiryDate, daysUntil, getVehicleDocuments } = require('./vehicleExpiry')

const STATUSES = ['soon', 'overdue', 'renewed', 'lost', 'opportunity']

const holder = { name: 'permitHolder', mobile: 'mobileNumber', vehicle: 'vehicleNumber', to: 'validTo' }
const owner = { name: 'ownerName', mobile: 'mobileNumber', vehicle: 'vehicleNumber', to: 'validTo' }

// `lead`: the lead type (models/Lead.js) that is about the same document.
// `flag: false`: isRenewed is missing, or (National Permit) covers both parts, so only dates count.
const SOURCES = [
  { type: 'insurance', model: require('../models/Insurance'), ...owner, name: 'policyHolderName', lead: 'Insurance' },
  { type: 'fitness', model: require('../models/Fitness'), ...owner, lead: 'Fitness' },
  { type: 'tax', model: require('../models/Tax'), ...owner, to: 'taxTo', lead: 'Tax' },
  { type: 'greenTax', model: require('../models/GreenTax'), ...owner, to: 'taxTo', flag: false },
  { type: 'puc', model: require('../models/Puc'), ...owner, lead: 'PUC' },
  { type: 'gps', model: require('../models/Gps'), ...owner },
  { type: 'nationalPermitA', model: require('../models/NationalPermit'), ...holder, to: 'partAValidTo', flag: false, lead: 'Permit' },
  { type: 'nationalPermitB', model: require('../models/NationalPermit'), ...holder, to: 'partBValidTo', flag: false, lead: 'Permit' },
  { type: 'cgPermit', model: require('../models/CgPermit'), ...holder, lead: 'Permit' },
  { type: 'busPermit', model: require('../models/BusPermit'), ...holder, lead: 'Permit' },
  { type: 'temporaryPermit', model: require('../models/TemporaryPermit'), ...holder, lead: 'Permit' },
  { type: 'temporaryPermitOtherState', model: require('../models/TemporaryPermitOtherState'), ...holder, vehicle: 'vehicleNo', mobile: 'mobileNo', lead: 'Permit' },
  { type: 'rcRenewal', model: require('../models/registrationRenewal'), ...owner, mobile: 'ownerMobile', flag: false }
]

// Page type of an opportunity, from its lead type
const LEAD_TO_TYPE = { Insurance: 'insurance', Fitness: 'fitness', Tax: 'tax', PUC: 'puc', Permit: 'permit' }

const cleanMobile = (value) => {
  const digits = String(value || '').replace(/\D/g, '')
  return /^\d{10}$/.test(digits) ? digits : ''
}

// Calendar date in India of a timestamp
const istDate = (value) => (value ? new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : '')

const makeKey = (type, vehicle, expiryDate, id) => `${type}|${vehicle || `id:${id}`}|${expiryDate}`

const loadDocumentRows = async (userId, source) => {
  const { type, model, to, flag } = source
  const records = await model.find({ userId })
    .select(`${source.name} ${source.mobile} ${source.vehicle} ${to} isRenewed createdAt`)
    .lean()

  const groups = new Map()
  records.forEach((record) => {
    const expiryDate = parseExpiryDate(record[to])
    if (!expiryDate) return
    const vehicleNumber = normalizeVehicle(record[source.vehicle])
    const groupKey = vehicleNumber || `id:${record._id}`
    if (!groups.has(groupKey)) groups.set(groupKey, new Map())
    // Same expiry twice (a duplicate entry, or the untouched part of a National Permit): the newer one counts
    const byExpiry = groups.get(groupKey)
    const seen = byExpiry.get(expiryDate)
    const isFirst = !seen || record.createdAt < seen.firstCreatedAt
    byExpiry.set(expiryDate, {
      record: !seen || record.createdAt > seen.record.createdAt ? record : seen.record,
      firstCreatedAt: isFirst ? record.createdAt : seen.firstCreatedAt,
      vehicleNumber,
      expiryDate
    })
  })

  const rows = []
  groups.forEach((byExpiry) => {
    const chain = [...byExpiry.values()].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
    chain.forEach(({ record, vehicleNumber, expiryDate }, i) => {
      const next = chain[i + 1]
      rows.push({
        key: makeKey(type, vehicleNumber, expiryDate, record._id),
        source: 'record',
        type,
        vehicleNumber,
        name: record[source.name] || '',
        mobile: cleanMobile(record[source.mobile]),
        expiryDate,
        renewed: Boolean(next) || (flag !== false && record.isRenewed === true),
        renewedTo: next?.expiryDate || '',
        renewedOn: istDate(next?.firstCreatedAt)
      })
    })
  })
  return rows
}

const loadOpportunityRows = async (userId, today, ownedDocuments) => {
  const [leads, searches] = await Promise.all([
    Lead.find({ userId })
      .select('name mobile vehicleNumber leadType expiryDate status lostReason statusChangedAt updatedAt')
      .sort({ createdAt: -1 })
      .lean(),
    VehicleSearchHistory.find({ userId })
      .select('vehicleNumber ownerName mobileNo insuranceUpto fitnessUpto taxUpto pucUpto rawResponse.INSURANCE_UPTO rawResponse.FIT_UPTO rawResponse.TAX_UPTO rawResponse.PUCC_UPTO rawResponse.PUC_UPTO rawResponse.MOBILE_NO')
      .sort({ lastSearchedAt: -1 })
      .lean()
  ])

  const rows = []
  const taken = new Set(ownedDocuments)

  // An open lead wins over a closed one for the same document (sort is stable: newest first otherwise)
  const isOpen = (lead) => Lead.OPEN_STATUSES.includes(lead.status)
  leads.sort((a, b) => isOpen(b) - isOpen(a))
  leads.forEach((lead) => {
    const vehicleNumber = normalizeVehicle(lead.vehicleNumber)
    if (vehicleNumber) {
      const doc = `${lead.leadType}|${vehicleNumber}`
      if (taken.has(doc)) return
      taken.add(doc)
    }
    if (lead.status === 'converted') return
    const lost = lead.status === 'lost'
    rows.push({
      key: `lead|${lead._id}`,
      source: 'lead',
      type: LEAD_TO_TYPE[lead.leadType],
      vehicleNumber,
      name: lead.name || '',
      mobile: cleanMobile(lead.mobile),
      expiryDate: lead.expiryDate || '',
      ...(lost ? { lostOn: istDate(lead.statusChangedAt || lead.updatedAt), lostReason: lead.lostReason || '' } : {})
    })
  })

  searches.forEach((record) => {
    const vehicleNumber = normalizeVehicle(record.vehicleNumber)
    getVehicleDocuments(record, today).forEach(({ type: leadType, expiryDate }) => {
      const doc = `${leadType}|${vehicleNumber}`
      if (taken.has(doc)) return
      taken.add(doc)
      const type = LEAD_TO_TYPE[leadType]
      rows.push({
        key: makeKey(type, vehicleNumber, expiryDate),
        source: 'search',
        type,
        leadType,
        vehicleNumber,
        name: record.ownerName || '',
        mobile: cleanMobile(record.mobileNo || record.rawResponse?.MOBILE_NO),
        expiryDate
      })
    })
  })
  return rows
}

// Every renewal row of the user, each with its `status` and `daysLeft` (null when there is no expiry date)
const buildRenewals = async (userId, today) => {
  const [marks, ...perSource] = await Promise.all([
    RenewalLost.find({ userId }).lean(),
    ...SOURCES.map((source) => loadDocumentRows(userId, source))
  ])
  const lostByKey = new Map(marks.map((mark) => [mark.key, mark]))

  const owned = new Set()
  perSource.forEach((rows, i) => {
    const { lead } = SOURCES[i]
    if (lead) rows.forEach((row) => { if (row.vehicleNumber) owned.add(`${lead}|${row.vehicleNumber}`) })
  })
  const opportunities = await loadOpportunityRows(userId, today, owned)

  return [...perSource.flat(), ...opportunities].map(({ renewed, ...row }) => {
    const daysLeft = row.expiryDate ? daysUntil(row.expiryDate, today) : null
    // Renewed wins over an old lost mark: the customer came back
    if (renewed) return { ...row, daysLeft, status: 'renewed' }
    const mark = lostByKey.get(row.key)
    if (mark) return { ...row, daysLeft, status: 'lost', lostOn: mark.lostOn, lostReason: mark.reason }
    if (row.lostOn) return { ...row, daysLeft, status: 'lost' }
    if (row.source !== 'record') return { ...row, daysLeft, status: 'opportunity' }
    return { ...row, daysLeft, status: daysLeft < 0 ? 'overdue' : 'soon' }
  })
}

// Is the row inside the chosen period? `days` null means any time. Rows without the date it is about stay in.
const inPeriod = (row, days, today) => {
  if (days === null) return true
  if (row.status === 'renewed' || row.status === 'lost') {
    const date = row.status === 'renewed' ? row.renewedOn : row.lostOn
    return !date || daysUntil(date, today) >= -days
  }
  return row.daysLeft === null || Math.abs(row.daysLeft) <= days
}

const byDateDesc = (field) => (a, b) => String(b[field] || '').localeCompare(String(a[field] || ''))
const byNearest = (a, b) => Math.abs(a.daysLeft ?? 1e9) - Math.abs(b.daysLeft ?? 1e9)
const SORTERS = {
  soon: byNearest,
  overdue: byNearest,
  opportunity: byNearest,
  renewed: byDateDesc('renewedOn'),
  lost: byDateDesc('lostOn')
}

module.exports = { STATUSES, SORTERS, buildRenewals, inPeriod }
