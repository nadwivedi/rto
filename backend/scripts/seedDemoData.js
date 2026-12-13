/*
 * Demo data for RTO Sarthi: owners (parties), vehicles, their documents (insurance, fitness, road tax,
 * PUC, GPS, green tax, national / state / bus permits) and Order Book orders, all for one account.
 *
 *   npm run seed:demo                          seed the account n@gmail.com
 *   npm run seed:demo -- --email=a@b.com       seed another owner account
 *   npm run seed:demo -- --dry-run             show what would be written, write nothing
 *
 * Safe to run again: it first removes only its own demo records (the vehicle numbers and party names
 * listed below, for that one account) and then inserts them fresh. Nothing else is touched.
 * Expiry dates are worked out from today, so every run gives the same mix of Active / Expiring Soon /
 * Expired records (Expiring Soon = within 30 days, the same rule the app's status jobs use).
 *
 * The mobile numbers are made up but are real-looking 10-digit numbers: do not connect WhatsApp on a
 * database that holds this demo data, or the expiry reminders would go to them.
 */
const path = require('path')
const mongoose = require('mongoose')

require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true })

const User = require('../models/User')
const Party = require('../models/Party')
const VehicleRegistration = require('../models/VehicleRegistration')
const Insurance = require('../models/Insurance')
const Fitness = require('../models/Fitness')
const Tax = require('../models/Tax')
const Puc = require('../models/Puc')
const Gps = require('../models/Gps')
const GreenTax = require('../models/GreenTax')
const NationalPermit = require('../models/NationalPermit')
const CgPermit = require('../models/CgPermit')
const BusPermit = require('../models/BusPermit')
const Order = require('../models/Order')
const OrderCounter = require('../models/OrderCounter')

const arg = (name) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`))
  return hit ? hit.slice(name.length + 3) : undefined
}
const DRY_RUN = process.argv.includes('--dry-run')
const EMAIL = (arg('email') || 'n@gmail.com').toLowerCase()
const MONGODB_URI = arg('uri') || process.env.MONGODB_URI || 'mongodb://localhost:27017/rto'

// ---------- helpers ----------

// Same random numbers on every run, so amounts and policy numbers do not jump around between seeds
let seed = 20261213
const rand = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648
  return seed / 2147483648
}
const between = (min, max) => Math.floor(min + rand() * (max - min + 1))
const round = (n, to = 10) => Math.round(n / to) * to
const digits = (n) => Array.from({ length: n }, () => between(0, 9)).join('')
const pick = (list) => list[between(0, list.length - 1)]

const TODAY = new Date()
TODAY.setHours(0, 0, 0, 0)
const addDays = (date, days) => { const d = new Date(date); d.setDate(d.getDate() + days); return d }
const addMonths = (date, months) => { const d = new Date(date); d.setMonth(d.getMonth() + months); return d }
const pad = (n) => String(n).padStart(2, '0')
const fmt = (d) => `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}` // DD-MM-YYYY, as the app stores dates

// Same rule as the app's status jobs: past -> expired, within 30 days -> expiring_soon, else active
const statusOf = (validTo) => {
  const days = Math.ceil((validTo - TODAY) / 86400000)
  if (days < 0) return 'expired'
  if (days <= 30) return 'expiring_soon'
  return 'active'
}

// A validity period that ends where the wanted status needs it to: A = active, S = expiring soon, E = expired
const periodEnding = (wanted, months) => {
  const validTo = wanted === 'S' ? addDays(TODAY, between(3, 27))
    : wanted === 'E' ? addDays(TODAY, -between(6, 110))
      : addDays(TODAY, between(45, Math.max(60, Math.min(months * 30 - 20, 330))))
  const validFrom = addDays(addMonths(validTo, -months), 1)
  return { validFrom, validTo, from: fmt(validFrom), to: fmt(validTo), status: statusOf(validTo) }
}

// A validity period that starts on a known day (work finished through an order)
const periodFrom = (validFrom, months) => {
  const validTo = addDays(addMonths(validFrom, months), -1)
  return { validFrom, validTo, from: fmt(validFrom), to: fmt(validTo), status: statusOf(validTo) }
}

// Most bills are fully paid, some still have money due
const payment = (total) => {
  const paid = rand() < 0.7 ? total : round(total * (0.4 + rand() * 0.4), 100)
  return { paid, balance: total - paid }
}

// ---------- demo owners ----------

const PARTIES = [
  { key: 'agrawal', partyName: 'Agrawal Roadlines', sonWifeDaughterOf: 'Rajesh Agrawal S/O Mohanlal Agrawal', mobile: '9827145620', email: 'agrawalroadlines@gmail.com', address: 'Transport Nagar, Ring Road No. 2, Raipur, Chhattisgarh 492001' },
  { key: 'sahu', partyName: 'Sahu Transport Company', sonWifeDaughterOf: 'Dinesh Sahu S/O Ramprasad Sahu', mobile: '9893214875', email: 'sahutransport.bhilai@gmail.com', address: 'Power House, Bhilai, Durg, Chhattisgarh 490011' },
  { key: 'balaji', partyName: 'Shree Balaji Travels', sonWifeDaughterOf: 'Manoj Verma S/O Shivcharan Verma', mobile: '9755031468', email: 'balajitravels.bsp@gmail.com', address: 'Vyapar Vihar, Bilaspur, Chhattisgarh 495001' },
  { key: 'gupta', partyName: 'Gupta Logistics', sonWifeDaughterOf: 'Anil Gupta S/O Shyamsundar Gupta', mobile: '9425208937', email: 'guptalogistics.rpr@gmail.com', address: 'Urla Industrial Area, Raipur, Chhattisgarh 493221' },
  { key: 'yadav', partyName: 'Sunil Yadav', sonWifeDaughterOf: 'S/O Baldev Yadav', mobile: '7000452318', email: '', address: 'Padmanabhpur, Durg, Chhattisgarh 491001' },
  { key: 'sharma', partyName: 'Priya Sharma', sonWifeDaughterOf: 'W/O Rohit Sharma', mobile: '8319607724', email: 'priya.sharma.rpr@gmail.com', address: 'Shankar Nagar, Raipur, Chhattisgarh 492007' },
  { key: 'mahamaya', partyName: 'Mahamaya Bus Service', sonWifeDaughterOf: 'Ramesh Patel S/O Jaglal Patel', mobile: '9406357129', email: 'mahamayabus@gmail.com', address: 'Bus Stand Road, Ambikapur, Surguja, Chhattisgarh 497001' },
  { key: 'khan', partyName: 'Mohammad Irfan Khan', sonWifeDaughterOf: 'S/O Mohammad Salim Khan', mobile: '6265814093', email: '', address: 'Mominpara, Raipur, Chhattisgarh 492001' },
  { key: 'sinha', partyName: 'Sinha Earthmovers', sonWifeDaughterOf: 'Vikas Sinha S/O Arvind Sinha', mobile: '9926570381', email: 'sinhaearthmovers@gmail.com', address: 'TP Nagar, Korba, Chhattisgarh 495677' },
  { key: 'dewangan', partyName: 'Kavita Dewangan', sonWifeDaughterOf: 'W/O Suresh Dewangan', mobile: '7898263150', email: '', address: 'Ganj Line, Rajnandgaon, Chhattisgarh 491441' }
]

// ---------- demo vehicles ----------
// docs: wanted status per document: A = active, S = expiring soon, E = expired. np = [Part A, Part B]

const GOODS_HGV = { vehicleType: 'Transport', vehicleCategory: 'Goods Carrier', vehicleClass: 'HGV', fuelType: 'DIESEL' }
const BUS = { vehicleType: 'Transport', vehicleCategory: 'PCV', vehicleClass: 'Bus', fuelType: 'DIESEL' }

const VEHICLES = [
  { reg: 'CG04NC5521', party: 'agrawal', ...GOODS_HGV, makerName: 'TATA MOTORS LTD', makerModel: 'SIGNA 4825.TK', bodyType: 'TIPPER', colour: 'WHITE', seatingCapacity: 2, ladenWeight: 47500, unladenWeight: 14200, cubicCapacity: 6700, numberOfCylinders: 6, wheelBase: 5200, regDate: '18-03-2022', manufactureYear: '2022', chassis: 'MAT828056N2', engine: 'B6.7N', docs: { insurance: 'A', fitness: 'A', tax: 'A', puc: 'A', gps: 'A', np: ['A', 'A'] } },
  { reg: 'CG04NB7734', party: 'agrawal', ...GOODS_HGV, makerName: 'ASHOK LEYLAND LTD', makerModel: '3120 TIPPER BS6', bodyType: 'TIPPER', colour: 'ORANGE', seatingCapacity: 2, ladenWeight: 31000, unladenWeight: 10450, cubicCapacity: 5660, numberOfCylinders: 6, wheelBase: 4800, regDate: '09-11-2021', manufactureYear: '2021', chassis: 'MB1PBEFC5M', engine: 'NMPS1', docs: { insurance: 'E', fitness: 'S', tax: 'A', puc: 'E', gps: 'A', np: ['A', 'S'] } },
  { reg: 'CG07BK2209', party: 'sahu', vehicleType: 'Transport', vehicleCategory: 'Goods Carrier', vehicleClass: 'MGV', fuelType: 'DIESEL', makerName: 'TATA MOTORS LTD', makerModel: 'LPT 1613', bodyType: 'OPEN BODY', colour: 'BLUE', seatingCapacity: 2, ladenWeight: 16200, unladenWeight: 5850, cubicCapacity: 5675, numberOfCylinders: 6, wheelBase: 4800, regDate: '23-06-2019', manufactureYear: '2019', chassis: 'MAT466418K3', engine: '697TC90', docs: { insurance: 'S', fitness: 'A', tax: 'E', puc: 'A', gps: 'S', cgPermit: 'A' } },
  { reg: 'CG07BH4410', party: 'sahu', vehicleType: 'Transport', vehicleCategory: 'Goods Carrier', vehicleClass: 'MGV', fuelType: 'DIESEL', makerName: 'VE COMMERCIAL VEHICLES LTD', makerModel: 'EICHER PRO 3015', bodyType: 'CLOSED BODY', colour: 'RED', seatingCapacity: 2, ladenWeight: 16020, unladenWeight: 5400, cubicCapacity: 3760, numberOfCylinders: 4, wheelBase: 4250, regDate: '14-02-2018', manufactureYear: '2018', chassis: 'MC2DAJRC0J', engine: 'E494CDJ', docs: { insurance: 'A', fitness: 'E', tax: 'S', puc: 'S', gps: 'E', cgPermit: 'S' } },
  { reg: 'CG10AT9012', party: 'sinha', ...GOODS_HGV, makerName: 'DAIMLER INDIA COMMERCIAL VEHICLES', makerModel: 'BHARATBENZ 2823R', bodyType: 'TIPPER', colour: 'YELLOW', seatingCapacity: 2, ladenWeight: 28000, unladenWeight: 9600, cubicCapacity: 6374, numberOfCylinders: 6, wheelBase: 4275, regDate: '05-08-2021', manufactureYear: '2021', chassis: 'MEC0627BAMP', engine: 'OM926LA', docs: { insurance: 'A', fitness: 'A', tax: 'A', puc: 'A', gps: 'A', cgPermit: 'A' } },
  { reg: 'CG12AS3366', party: 'sinha', ...GOODS_HGV, makerName: 'TATA MOTORS LTD', makerModel: 'LPK 2518 TC', bodyType: 'TIPPER', colour: 'WHITE', seatingCapacity: 2, ladenWeight: 25000, unladenWeight: 8900, cubicCapacity: 5883, numberOfCylinders: 6, wheelBase: 3900, regDate: '27-09-2012', manufactureYear: '2012', chassis: 'MAT447125C7', engine: 'B591803', docs: { insurance: 'S', fitness: 'A', tax: 'A', puc: 'E', gps: 'A', greenTax: 'A' } },
  { reg: 'CG04MH1180', party: 'balaji', ...BUS, makerName: 'ASHOK LEYLAND LTD', makerModel: 'VIKING 222 BS6', bodyType: 'BUS', colour: 'WHITE AND BLUE', seatingCapacity: 49, ladenWeight: 16200, unladenWeight: 10800, cubicCapacity: 5660, numberOfCylinders: 6, wheelBase: 5500, regDate: '12-01-2022', manufactureYear: '2021', chassis: 'MB1PAEHC2M', engine: 'H6NHM1', docs: { insurance: 'A', fitness: 'A', tax: 'A', puc: 'A', gps: 'A', busPermit: { status: 'A', category: 'DELUX', routeFrom: 'Bilaspur', routeTo: 'Raipur' } } },
  { reg: 'CG10AC8847', party: 'balaji', ...BUS, makerName: 'TATA MOTORS LTD', makerModel: 'STARBUS ULTRA SLEEPER', bodyType: 'BUS', colour: 'WHITE', seatingCapacity: 36, ladenWeight: 16200, unladenWeight: 11200, cubicCapacity: 5600, numberOfCylinders: 6, wheelBase: 5800, regDate: '30-04-2020', manufactureYear: '2020', chassis: 'MAT509041L2', engine: '5.6NG', docs: { insurance: 'S', fitness: 'S', tax: 'A', puc: 'A', gps: 'S', busPermit: { status: 'S', category: 'SLEEPER', routeFrom: 'Bilaspur', routeTo: 'Jagdalpur' } } },
  { reg: 'CG15AB2290', party: 'mahamaya', ...BUS, makerName: 'VE COMMERCIAL VEHICLES LTD', makerModel: 'EICHER SKYLINE 20.15', bodyType: 'BUS', colour: 'YELLOW', seatingCapacity: 41, ladenWeight: 10200, unladenWeight: 6900, cubicCapacity: 3298, numberOfCylinders: 4, wheelBase: 4570, regDate: '19-07-2013', manufactureYear: '2013', chassis: 'MC2BDKRC0D', engine: 'E483CD3', docs: { insurance: 'A', fitness: 'E', tax: 'E', puc: 'A', gps: 'E', greenTax: 'E', busPermit: { status: 'E', category: 'SCHOOL BUS', routeFrom: 'Ambikapur', routeTo: 'Surajpur' } } },
  { reg: 'CG15AC6015', party: 'mahamaya', ...BUS, makerName: 'ASHOK LEYLAND LTD', makerModel: 'LYNX STRONG', bodyType: 'BUS', colour: 'SILVER', seatingCapacity: 33, ladenWeight: 9600, unladenWeight: 6100, cubicCapacity: 3839, numberOfCylinders: 4, wheelBase: 4200, regDate: '08-12-2018', manufactureYear: '2018', chassis: 'MB1LBAGC4J', engine: 'H4LCJ', docs: { insurance: 'E', fitness: 'A', tax: 'A', puc: 'S', gps: 'A', busPermit: { status: 'A', category: 'ORDINARY', routeFrom: 'Ambikapur', routeTo: 'Manendragarh' } } },
  { reg: 'CG04PA3021', party: 'yadav', vehicleType: 'Transport', vehicleCategory: 'Motor Cab', vehicleClass: 'LMV-TR', fuelType: 'CNG', makerName: 'MARUTI SUZUKI INDIA LTD', makerModel: 'DZIRE TOUR S CNG', bodyType: 'SALOON', colour: 'WHITE', seatingCapacity: 5, ladenWeight: 1405, unladenWeight: 1020, cubicCapacity: 1197, numberOfCylinders: 4, wheelBase: 2450, regDate: '21-10-2023', manufactureYear: '2023', chassis: 'MA3CZF63SPF', engine: 'K12NP', docs: { insurance: 'A', fitness: 'A', tax: 'A', puc: 'A', gps: 'A', cgPermit: 'A' } },
  { reg: 'CG07CA5560', party: 'yadav', vehicleType: 'Transport', vehicleCategory: 'Motor Cab', vehicleClass: 'LMV-TR', fuelType: 'DIESEL', makerName: 'TOYOTA KIRLOSKAR MOTOR', makerModel: 'INNOVA CRYSTA 2.4 GX', bodyType: 'MUV', colour: 'SILVER', seatingCapacity: 8, ladenWeight: 2410, unladenWeight: 1755, cubicCapacity: 2393, numberOfCylinders: 4, wheelBase: 2750, regDate: '16-03-2020', manufactureYear: '2020', chassis: 'MBJGA3GS10', engine: '2GDC', docs: { insurance: 'S', fitness: 'S', tax: 'A', puc: 'E', gps: 'S', cgPermit: 'E' } },
  { reg: 'CG04LZ8899', party: 'sharma', vehicleType: 'Non-Transport', vehicleCategory: 'LMV-NT', vehicleClass: 'Motor Car', fuelType: 'PETROL', makerName: 'HYUNDAI MOTOR INDIA LTD', makerModel: 'CRETA 1.5 SX(O)', bodyType: 'SUV', colour: 'ABYSS BLACK', seatingCapacity: 5, ladenWeight: 1780, unladenWeight: 1310, cubicCapacity: 1497, numberOfCylinders: 4, wheelBase: 2610, regDate: '04-09-2022', manufactureYear: '2022', chassis: 'MALPC81BLNM', engine: 'G4FLNM', docs: { insurance: 'A', tax: 'A', puc: 'S' } },
  { reg: 'CG08K4471', party: 'dewangan', vehicleType: 'Non-Transport', vehicleCategory: 'LMV-NT', vehicleClass: 'Motor Car', fuelType: 'PETROL', makerName: 'MARUTI SUZUKI INDIA LTD', makerModel: 'SWIFT VXI', bodyType: 'HATCHBACK', colour: 'RED', seatingCapacity: 5, ladenWeight: 1415, unladenWeight: 965, cubicCapacity: 1197, numberOfCylinders: 4, wheelBase: 2390, regDate: '11-05-2010', manufactureYear: '2010', chassis: 'MA3EHKD1S00', engine: 'K12MN', docs: { insurance: 'E', tax: 'A', puc: 'E', greenTax: 'S' } },
  { reg: 'CG04MP2234', party: 'khan', vehicleType: 'Transport', vehicleCategory: 'PCV', vehicleClass: 'Three Wheeler (Passenger)', fuelType: 'CNG', makerName: 'BAJAJ AUTO LTD', makerModel: 'RE COMPACT 4S CNG', bodyType: 'AUTO RICKSHAW', colour: 'GREEN AND YELLOW', seatingCapacity: 4, ladenWeight: 680, unladenWeight: 390, cubicCapacity: 236, numberOfCylinders: 1, wheelBase: 2000, regDate: '13-07-2021', manufactureYear: '2021', chassis: 'MD2A27BY5M', engine: 'AEYBMM', docs: { insurance: 'A', fitness: 'A', tax: 'A', puc: 'A', cgPermit: 'A' } },
  { reg: 'CG04NE6107', party: 'khan', vehicleType: 'Transport', vehicleCategory: 'Goods Carrier', vehicleClass: 'LGV', fuelType: 'DIESEL', makerName: 'MAHINDRA AND MAHINDRA LTD', makerModel: 'BOLERO MAXX PIK-UP HD 1.7', bodyType: 'PICK UP', colour: 'DIAMOND WHITE', seatingCapacity: 2, ladenWeight: 3490, unladenWeight: 1790, cubicCapacity: 2523, numberOfCylinders: 4, wheelBase: 3150, regDate: '02-02-2023', manufactureYear: '2022', chassis: 'MA1ZN2XKKN', engine: 'XKN4M', docs: { insurance: 'S', fitness: 'A', tax: 'S', puc: 'A', gps: 'A', cgPermit: 'S' } },
  { reg: 'MH40CD7788', party: 'gupta', ...GOODS_HGV, makerName: 'TATA MOTORS LTD', makerModel: 'SIGNA 4018.S', bodyType: 'TRACTOR TRAILER', colour: 'WHITE', seatingCapacity: 2, ladenWeight: 40200, unladenWeight: 8200, cubicCapacity: 5600, numberOfCylinders: 6, wheelBase: 3800, regDate: '25-01-2021', manufactureYear: '2020', chassis: 'MAT624213L5', engine: '5.6NGB', docs: { insurance: 'A', fitness: 'A', tax: 'A', puc: 'A', gps: 'A', np: ['A', 'E'] } },
  { reg: 'OD02BX3349', party: 'gupta', vehicleType: 'Transport', vehicleCategory: 'Goods Carrier', vehicleClass: 'MGV', fuelType: 'DIESEL', makerName: 'ASHOK LEYLAND LTD', makerModel: 'ECOMET 1615 HE', bodyType: 'CLOSED BODY', colour: 'WHITE', seatingCapacity: 2, ladenWeight: 16200, unladenWeight: 5500, cubicCapacity: 3839, numberOfCylinders: 4, wheelBase: 4800, regDate: '17-10-2019', manufactureYear: '2019', chassis: 'MB1CBEFC9K', engine: 'H4KPK', docs: { insurance: 'A', fitness: 'S', tax: 'E', puc: 'A', gps: 'A', np: ['S', 'A'] } }
]

const DEMO_REGS = VEHICLES.map((v) => v.reg)
const DEMO_PARTY_NAMES = PARTIES.map((p) => p.partyName)

const INSURERS = ['The New India Assurance Co. Ltd.', 'ICICI Lombard General Insurance', 'Bajaj Allianz General Insurance', 'HDFC ERGO General Insurance', 'Tata AIG General Insurance', 'United India Insurance Co. Ltd.', 'Shriram General Insurance', 'IFFCO Tokio General Insurance']
const AGENTS = [['Rakesh Tiwari', '9826134570'], ['Neha Jain', '9753218640'], ['Amit Chandrakar', '9301457826']]
const GPS_COMPANIES = ['iTriangle Infotech', 'Rosmerta Technologies', 'Watsoo Express', 'Transight Systems']
const GPS_FITTERS = ['Deepak Nishad', 'Arjun Sahu', 'Sandeep Verma']

// Insurance premium by kind of vehicle (net of GST), TP premium as per IRDAI slabs
const premiumFor = (v) => {
  if (v.vehicleCategory === 'PCV' && v.vehicleClass === 'Bus') return { tp: v.seatingCapacity > 40 ? 30470 : 27250, od: between(32000, 52000) }
  if (v.vehicleClass === 'HGV') return { tp: v.ladenWeight > 40000 ? 44242 : 42683, od: between(18000, 36000) }
  if (v.vehicleClass === 'MGV') return { tp: 35313, od: between(9000, 16000) }
  if (v.vehicleClass === 'LGV') return { tp: 16049, od: between(4500, 7500) }
  if (v.vehicleCategory === 'Motor Cab') return { tp: v.cubicCapacity > 1500 ? 8735 : 6040, od: between(7000, 15000) }
  if (v.vehicleClass.startsWith('Three Wheeler')) return { tp: 2539, od: between(1200, 2200) }
  return { tp: v.cubicCapacity > 1000 ? 3416 : 2094, od: between(6500, 14000) } // private car
}

// ---------- build all records in memory ----------

const build = (userId, partyIdByKey) => {
  const P = Object.fromEntries(PARTIES.map((p) => [p.key, p]))
  // Documents renewed through a completed order start two days after that order's date
  const orderStart = {}
  for (const o of ORDER_PLAN) {
    for (const [type, status] of o.items) if (status === 'done' && type !== 'other') orderStart[`${o.reg}:${type}`] = addDays(TODAY, -o.daysAgo + 2)
  }
  const period = (wanted, months, reg, type) => orderStart[`${reg}:${type}`] ? periodFrom(orderStart[`${reg}:${type}`], months) : periodEnding(wanted, months)
  const out = { vehicles: [], insurance: [], fitness: [], tax: [], puc: [], gps: [], greenTax: [], np: [], cgPermit: [], busPermit: [] }

  for (const v of VEHICLES) {
    const owner = P[v.party]
    const base = { userId, partyId: partyIdByKey[v.party], vehicleNumber: v.reg, mobileNumber: owner.mobile }
    const ownerName = owner.sonWifeDaughterOf.includes(' S/O ') ? owner.sonWifeDaughterOf.split(' S/O ')[0] : owner.partyName
    const relation = owner.sonWifeDaughterOf.includes(' S/O ') ? 'S/O ' + owner.sonWifeDaughterOf.split(' S/O ')[1] : owner.sonWifeDaughterOf
    const d = v.docs

    out.vehicles.push({
      userId, partyId: partyIdByKey[v.party], registrationNumber: v.reg, dateOfRegistration: v.regDate,
      chassisNumber: `${v.chassis}${digits(17 - v.chassis.length)}`.slice(0, 17), engineNumber: `${v.engine}${digits(6)}`,
      ownerName, sonWifeDaughterOf: relation, address: owner.address, mobileNumber: owner.mobile, email: owner.email || undefined,
      makerName: v.makerName, makerModel: v.makerModel, colour: v.colour, seatingCapacity: v.seatingCapacity,
      vehicleClass: v.vehicleClass, vehicleType: v.vehicleType, vehicleCategory: v.vehicleCategory,
      ladenWeight: v.ladenWeight, unladenWeight: v.unladenWeight, manufactureYear: v.manufactureYear,
      numberOfCylinders: v.numberOfCylinders, cubicCapacity: v.cubicCapacity, fuelType: v.fuelType,
      bodyType: v.bodyType, wheelBase: v.wheelBase
    })

    if (d.insurance) {
      const p = period(d.insurance, 12, v.reg, 'insurance')
      const { tp, od } = premiumFor(v)
      const net = tp + od
      const premium = Math.round(net * 1.18) // with 18% GST
      const [agentName, agentContact] = pick(AGENTS)
      const commissionPercent = pick([10, 12.5, 15])
      const commission = Math.round(od * commissionPercent / 100)
      out.insurance.push({
        ...base, policyNumber: `${pick(['3005', '2312', 'OG-26', '9910'])}/${digits(8)}/${pad(between(0, 99))}`,
        policyHolderName: ownerName, insuranceCompany: pick(INSURERS),
        productType: v.vehicleType === 'Transport' ? (v.vehicleCategory === 'Goods Carrier' ? 'Goods Carrying Vehicle Package' : 'Passenger Carrying Vehicle Package') : 'Private Car Package',
        date: p.from, issueDate: fmt(addDays(p.validFrom, -2)), agentName, agentContact,
        validFrom: p.from, validTo: p.to, thirdPartyValidFrom: p.from, thirdPartyValidTo: p.to,
        odPremium: od, tpPremium: tp, netPremium: net, premium, totalFee: premium, ...payment(premium),
        commissionBasis: 'od', commissionPercent, commission, profit: commission,
        status: p.status, remarks: p.status === 'expired' ? 'Renewal quote sent to owner' : ''
      })
    }

    if (d.fitness) {
      const p = period(d.fitness, v.manufactureYear >= '2020' ? 24 : 12, v.reg, 'fitness') // newer transport vehicles get 2 years
      const heavy = ['HGV', 'MGV', 'Bus'].includes(v.vehicleClass)
      const feeBreakup = [
        { name: 'Fitness Fee', amount: heavy ? 1000 : 600 },
        { name: 'ATS Test Fee', amount: heavy ? 1200 : 600 },
        { name: 'Service Charge', amount: heavy ? 800 : 500 }
      ]
      const totalFee = feeBreakup.reduce((s, f) => s + f.amount, 0)
      out.fitness.push({ ...base, ownerName, date: p.from, validFrom: p.from, validTo: p.to, feeBreakup, totalFee, ...payment(totalFee), status: p.status })
    }

    if (d.tax) {
      const lifetime = v.vehicleType === 'Non-Transport'
      const p = period(d.tax, lifetime ? 180 : 3, v.reg, 'tax') // private: one-time 15-year tax; commercial: quarterly
      const taxAmount = lifetime ? round(v.cubicCapacity > 1200 ? 152000 : 48000, 100)
        : v.vehicleClass === 'Bus' ? 2000 * Math.ceil(v.seatingCapacity / 10) * 3
          : v.vehicleClass === 'HGV' ? 9500 : v.vehicleClass === 'MGV' ? 5600 : v.vehicleClass === 'LGV' ? 2100 : 1200
      const totalAmount = taxAmount + 300 // service charge
      const { paid, balance } = payment(totalAmount)
      out.tax.push({
        ...base, ownerName, receiptNo: `CG${digits(2)}${v.reg.slice(2, 4)}${digits(8)}`, date: p.from, taxAmount,
        totalAmount, paidAmount: paid, balanceAmount: balance, taxFrom: p.from, taxTo: p.to, status: p.status
      })
    }

    if (d.puc) {
      const p = period(d.puc, v.fuelType === 'PETROL' && v.manufactureYear >= '2020' ? 12 : 6, v.reg, 'puc')
      const totalFee = v.vehicleClass === 'HGV' || v.vehicleClass === 'Bus' ? 300 : v.vehicleClass.startsWith('Three') ? 100 : 150
      const paid = rand() < 0.75 ? totalFee : 0 // a small fee: either paid on the spot or still due
      out.puc.push({ ...base, ownerName, date: p.from, vehicleModel: v.makerModel, validFrom: p.from, validTo: p.to, totalFee, paid, balance: totalFee - paid, status: p.status })
    }

    if (d.gps) {
      const p = period(d.gps, 12, v.reg, 'gps')
      const totalFee = pick([3500, 4200, 5500])
      out.gps.push({ ...base, ownerName, fittedBy: pick(GPS_FITTERS), companyName: pick(GPS_COMPANIES), date: p.from, validFrom: p.from, validTo: p.to, totalFee, ...payment(totalFee), status: p.status })
    }

    if (d.greenTax) {
      const p = period(d.greenTax, v.vehicleType === 'Non-Transport' ? 60 : 12)
      const totalAmount = v.vehicleType === 'Non-Transport' ? 2500 : v.vehicleClass === 'Bus' ? 3000 : 3500
      const { paid, balance } = payment(totalAmount)
      out.greenTax.push({ ...base, ownerName, date: p.from, totalAmount, paidAmount: paid, balanceAmount: balance, taxFrom: p.from, taxTo: p.to, status: p.status, remarks: `Vehicle over ${TODAY.getFullYear() - Number(v.manufactureYear)} years old` })
    }

    if (d.np) {
      const a = period(d.np[0], 60) // Part A: 5 years
      const b = period(d.np[1], 12) // Part B (authorisation): 1 year
      const totalFee = 16500 + 1500
      const stateCode = v.reg.slice(0, 2)
      out.np.push({
        ...base, permitNumber: `${stateCode}${v.reg.slice(2, 4)}/NP/${a.validFrom.getFullYear()}/${digits(5)}`, permitHolder: ownerName,
        partAValidFrom: a.from, partAValidTo: a.to, partAStatus: a.status,
        authNumber: `${stateCode}${digits(4)}NP${digits(6)}`, partBValidFrom: b.from, partBValidTo: b.to, partBStatus: b.status,
        totalFee, ...payment(totalFee), notes: 'All India goods permit'
      })
    }

    if (d.cgPermit) {
      const p = period(d.cgPermit, 60)
      const totalFee = v.vehicleCategory === 'Goods Carrier' ? 6500 : v.vehicleCategory === 'Motor Cab' ? 4500 : 2500
      out.cgPermit.push({
        ...base, permitNumber: `CG${v.reg.slice(2, 4)}/${v.vehicleCategory === 'Goods Carrier' ? 'GP' : 'CP'}/${p.validFrom.getFullYear()}/${digits(4)}`,
        permitHolder: ownerName, validFrom: p.from, validTo: p.to, totalFee, ...payment(totalFee), status: p.status,
        notes: v.vehicleCategory === 'Goods Carrier' ? 'State goods permit, Chhattisgarh' : 'Contract carriage permit, Chhattisgarh'
      })
    }

    if (d.busPermit) {
      const bp = d.busPermit
      const p = period(bp.status, 60)
      const totalFee = bp.category === 'SCHOOL BUS' ? 5000 : bp.category === 'ORDINARY' ? 9500 : 15000
      out.busPermit.push({
        ...base, permitNumber: `CG${v.reg.slice(2, 4)}/SCP/${p.validFrom.getFullYear()}/${digits(4)}`, permitHolder: ownerName,
        validFrom: p.from, validTo: p.to, routeFrom: bp.routeFrom, routeTo: bp.routeTo, category: bp.category,
        totalFee, ...payment(totalFee), status: p.status, notes: `Stage carriage, ${bp.routeFrom} to ${bp.routeTo}`
      })
    }
  }
  return out
}

// ---------- orders (Order Book) ----------
// Each order is for one vehicle. Items marked done are linked to the matching document record,
// the same way the Order Book does it when work is marked done.

const ORDER_PLAN = [
  { reg: 'CG04NC5521', daysAgo: 64, items: [['insurance', 'done'], ['puc', 'done']], remarks: 'Yearly renewal' },
  { reg: 'CG07BK2209', daysAgo: 41, items: [['fitness', 'done'], ['puc', 'done'], ['other', 'done', 'State Permit Renewal', 6500]] },
  { reg: 'CG04MH1180', daysAgo: 35, items: [['tax', 'done'], ['insurance', 'done']], remarks: 'Paid by cheque' },
  { reg: 'CG04PA3021', daysAgo: 22, items: [['fitness', 'done'], ['puc', 'done']] },
  { reg: 'MH40CD7788', daysAgo: 18, items: [['gps', 'done'], ['other', 'dispatched', 'NP Authorisation (Part B)', 18000]], remarks: 'Part B file sent to RTO' },
  { reg: 'CG10AC8847', daysAgo: 9, items: [['fitness', 'dispatched'], ['insurance', 'pending']], remarks: 'Bus at ATS on Monday' },
  { reg: 'CG07BH4410', daysAgo: 7, items: [['fitness', 'dispatched'], ['tax', 'pending'], ['puc', 'pending']] },
  { reg: 'CG15AB2290', daysAgo: 5, items: [['fitness', 'pending'], ['tax', 'pending'], ['other', 'pending', 'Bus Permit Renewal', 5000]], remarks: 'School reopens soon, urgent' },
  { reg: 'CG04NB7734', daysAgo: 4, items: [['insurance', 'pending'], ['puc', 'pending']] },
  { reg: 'CG08K4471', daysAgo: 3, items: [['other', 'pending', 'Registration Renewal (15 years)', 3500], ['puc', 'pending']] },
  { reg: 'CG07CA5560', daysAgo: 2, items: [['other', 'dispatched', 'Contract Carriage Permit Renewal', 4500], ['tax', 'done']] },
  { reg: 'CG04LZ8899', daysAgo: 1, items: [['other', 'pending', 'HPA Termination', 1500]], remarks: 'Loan closed with HDFC Bank' }
]

const MODEL_BY_TYPE = { puc: 'Puc', fitness: 'Fitness', tax: 'Tax', insurance: 'Insurance', gps: 'Gps' }

const buildOrderItems = (plan, records) => plan.items.map(([type, status, label, amount]) => {
  const rec = type !== 'other' ? records[type].find((r) => r.vehicleNumber === plan.reg) : null
  const fee = amount || (rec ? (rec.totalFee ?? rec.totalAmount) : 0)
  const item = { type, label: label || '', amount: fee, status }
  if (status !== 'pending') {
    const sent = addDays(TODAY, -plan.daysAgo + 1)
    item.dispatchedAt = sent
    item.dispatchDate = fmt(sent)
    item.dispatchNote = pick(['Sent to RTO Raipur', 'File given to agent', 'Submitted at ATS', 'Applied online on Vahan'])
  }
  if (status === 'done') {
    item.doneAt = addDays(TODAY, -Math.max(0, plan.daysAgo - 3))
    if (rec) {
      item.validFrom = rec.validFrom || rec.taxFrom
      item.validTo = rec.validTo || rec.taxTo
      item.recordId = rec._id
      item.recordModel = MODEL_BY_TYPE[type]
      item.paidApplied = rec.paid ?? rec.paidAmount ?? 0
    }
  }
  return item
})

// ---------- run ----------

const main = async () => {
  await mongoose.connect(MONGODB_URI)
  console.log(`Database: ${mongoose.connection.name}${DRY_RUN ? '  (dry run, nothing is written)' : ''}`)

  const user = await User.findOne({ email: EMAIL })
  if (!user) throw new Error(`No owner account with email ${EMAIL}. Create it first, or pass --email=`)
  const userId = user._id
  console.log(`Account: ${user.name} <${user.email}> (${userId})`)

  // 1. Remove the previous demo records of this account (only the demo vehicles and parties)
  const byVehicle = { userId, vehicleNumber: { $in: DEMO_REGS } }
  const cleanup = [
    ['Orders', Order, byVehicle],
    ['Insurance', Insurance, byVehicle], ['Fitness', Fitness, byVehicle], ['Road Tax', Tax, byVehicle],
    ['PUC', Puc, byVehicle], ['GPS', Gps, byVehicle], ['Green Tax', GreenTax, byVehicle],
    ['National Permit', NationalPermit, byVehicle], ['State Permit', CgPermit, byVehicle], ['Bus Permit', BusPermit, byVehicle],
    ['Vehicles', VehicleRegistration, { userId, registrationNumber: { $in: DEMO_REGS } }],
    ['Parties', Party, { userId, partyName: { $in: DEMO_PARTY_NAMES } }]
  ]
  for (const [label, Model, filter] of cleanup) {
    const n = DRY_RUN ? await Model.countDocuments(filter) : (await Model.deleteMany(filter)).deletedCount
    if (n) console.log(`  ${DRY_RUN ? 'would remove' : 'removed'} ${n} old demo ${label}`)
  }
  // With no real orders left on the account, start the numbering again at ORD-0001 instead of after
  // the removed demo orders. If real orders exist the counter is left alone, so their numbers never repeat.
  if (!DRY_RUN && await Order.countDocuments({ userId }) === 0) await OrderCounter.updateOne({ userId }, { $set: { seq: 0 } })

  // 2. Parties
  const partyIdByKey = {}
  for (const p of PARTIES) {
    const doc = new Party({ userId, partyName: p.partyName, sonWifeDaughterOf: p.sonWifeDaughterOf, mobile: p.mobile, email: p.email || undefined, address: p.address })
    partyIdByKey[p.key] = doc._id
    if (!DRY_RUN) await doc.save()
  }

  // 3. Vehicles and documents (validated by the app's own models)
  const data = build(userId, partyIdByKey)
  const sections = [
    ['Vehicles', VehicleRegistration, data.vehicles], ['Insurance', Insurance, data.insurance], ['Fitness', Fitness, data.fitness],
    ['Road Tax', Tax, data.tax], ['PUC', Puc, data.puc], ['GPS', Gps, data.gps], ['Green Tax', GreenTax, data.greenTax],
    ['National Permit', NationalPermit, data.np], ['State Permit', CgPermit, data.cgPermit], ['Bus Permit', BusPermit, data.busPermit]
  ]
  const records = {}
  const summary = [['Parties', PARTIES.length, '']]
  for (const [label, Model, rows] of sections) {
    const docs = rows.map((r) => new Model(r))
    for (const doc of docs) await doc.validate()
    if (!DRY_RUN) await Model.insertMany(docs)
    const key = { Insurance: 'insurance', Fitness: 'fitness', 'Road Tax': 'tax', PUC: 'puc', GPS: 'gps' }[label]
    if (key) records[key] = docs
    const statuses = rows.map((r) => r.status || (r.partBStatus && `B:${r.partBStatus}`)).filter(Boolean)
    const mix = ['active', 'expiring_soon', 'expired'].map((s) => `${statuses.filter((x) => x.endsWith(s)).length} ${s}`).join(', ')
    summary.push([label, rows.length, statuses.length ? mix : ''])
  }

  // 4. Orders, numbered with the account's own order counter like the Order Book does
  let ordersMade = 0
  for (const plan of ORDER_PLAN) {
    const v = VEHICLES.find((x) => x.reg === plan.reg)
    const owner = PARTIES.find((p) => p.key === v.party)
    const items = buildOrderItems(plan, records)
    const total = items.reduce((s, i) => s + i.amount, 0)
    // Money received = what went into the finished documents' "paid" (other work done counts as paid),
    // plus sometimes an advance on the work still open
    const paidForDone = items.filter((i) => i.status === 'done').reduce((s, i) => s + (i.recordId ? i.paidApplied : i.amount), 0)
    const openTotal = items.filter((i) => i.status !== 'done').reduce((s, i) => s + i.amount, 0)
    const received = paidForDone + (openTotal && rand() < 0.5 ? round(openTotal * 0.5, 100) : 0)
    let orderNumber = 'ORD-XXXX'
    if (!DRY_RUN) {
      const counter = await OrderCounter.findOneAndUpdate({ userId }, { $inc: { seq: 1 } }, { new: true, upsert: true, setDefaultsOnInsert: true })
      orderNumber = `ORD-${String(counter.seq).padStart(4, '0')}`
    }
    const order = new Order({
      userId, orderNumber, orderDate: fmt(addDays(TODAY, -plan.daysAgo)), partyId: partyIdByKey[v.party], partyName: owner.partyName,
      vehicleNumber: v.reg, ownerName: data.vehicles.find((x) => x.registrationNumber === v.reg).ownerName, mobileNumber: owner.mobile,
      items, received, remarks: plan.remarks || ''
    })
    await order.validate()
    if (!DRY_RUN) {
      await order.save()
      // Link the document records back to the order, as marking work done does
      for (const item of items.filter((i) => i.recordId)) {
        const Model = { Puc, Fitness, Tax, Insurance, Gps }[item.recordModel]
        await Model.updateOne({ _id: item.recordId, userId }, { $set: { orderId: order._id, orderNumber } })
      }
    }
    ordersMade++
  }
  summary.push(['Orders', ordersMade, `${ORDER_PLAN.filter((o) => o.items.every((i) => i[1] === 'done')).length} completed, ${ORDER_PLAN.filter((o) => o.items.some((i) => i[1] !== 'pending') && !o.items.every((i) => i[1] === 'done')).length} in progress, ${ORDER_PLAN.filter((o) => o.items.every((i) => i[1] === 'pending')).length} pending`])

  // 5. Green Tax is a paid feature: switch it on for this account so its page shows in the menu
  if (!user.features?.greenTax) {
    if (!DRY_RUN) await User.updateOne({ _id: userId }, { $set: { 'features.greenTax': true } })
    console.log(`  ${DRY_RUN ? 'would switch' : 'switched'} on the Green Tax feature for this account`)
  }

  console.log(`\n${DRY_RUN ? 'Would insert' : 'Inserted'}:`)
  for (const [label, n, mix] of summary) console.log(`  ${label.padEnd(16)} ${String(n).padStart(3)}  ${mix}`)
  console.log('\n(National Permit status shown is Part B, the yearly authorisation.)')
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error('Seed failed:', err.message)
    await mongoose.disconnect()
    process.exit(1)
  })
