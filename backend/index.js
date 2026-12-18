// override: .env always wins. The admin Deploy button restarts pm2 with --update-env from the running
// backend's own environment, which still holds the values read at the last start, so without this an
// edited .env (e.g. a new VEHICLE_INFO_API2_URL) would never take effect.
require('dotenv').config({ override: true, quiet: true })
// Copy every console line into the database for the admin panel's Logs page (before anything logs)
require('./utils/serverLogs').installServerLogs()
require('./utils/logProviderConfig')()
const express = require('express')
const cors = require('cors')
const path = require('path')
const cookieParser = require('cookie-parser')
const connectDB = require('./utils/mongodb')

const app = express()
const PORT = process.env.PORT

// CORS configuration
const allowedOrigins = [
  'https://adm.rtosarthi.com',
  'https://rtosarthi.com',
  'https://www.rtosarthi.com',
  'https://app.rtosarthi.com',
  'http://app2.rtosarthi.com',
  'https://app2.rtosarthi.com',
  // API console: developers' sandbox / keys / calls
  'https://apiconsole.rtosarthi.com',
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://localhost:5176',
  'http://localhost:5177',
  'http://localhost:5178'
]

app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true)

    if (allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true)
    } else {
      callback(new Error('Not allowed by CORS'))
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Origin', 'X-Requested-With', 'Content-Type', 'Accept', 'Authorization', 'X-API-Key']
}))

// Middleware (12MB limit for image uploads)
app.use(express.json({ limit: '12mb' }))
app.use(express.urlencoded({ extended: true, limit: '12mb' }))
app.use(cookieParser())

// Serve static files (PDFs) from uploads folder
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.avif')) {
      res.setHeader('Content-Type', 'image/avif')
    } else if (filePath.endsWith('.pdf')) {
      res.setHeader('Content-Type', 'application/pdf')
      res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition')
    }
  }
}))

// MongoDB Connection
const whatsappService = require('./services/whatsappService')
connectDB().then(() => {
  require('./utils/migrateRemovedProviders')()
  whatsappService.start().catch(err => console.error('[WHATSAPP] Startup failed:', err))
})

// Initialize Cron Jobs
const { initTemporaryPermitStatusCron } = require('./jobs/updateTemporaryPermitStatus')
const { initCgPermitStatusCron } = require('./jobs/updateCgPermitStatus')
const { initNationalPermitStatusCron } = require('./jobs/updateNationalPermitStatus')
const { initFitnessStatusCron } = require('./jobs/updateFitnessStatus')
const { initTaxStatusCron } = require('./jobs/updateTaxStatus')
const { initInsuranceStatusCron } = require('./jobs/updateInsuranceStatus')
const { initTemporaryPermitOtherStateStatusCron } = require('./jobs/updateTemporaryPermitOtherStateStatus')
const { initPucStatusCron } = require('./jobs/updatePucStatus')
const { initEmailDataExportCron } = require('./jobs/emailDataExport')

// Whatsapp Jobs
const { initWhatsAppDailyChecker } = require('./jobs/whatsappDailyExpiryChecker')
const { initWhatsAppMessageSender } = require('./jobs/whatsappMessageSender')

initTemporaryPermitStatusCron()
initCgPermitStatusCron()
initNationalPermitStatusCron()
initFitnessStatusCron()
initTaxStatusCron()
initInsuranceStatusCron()
initTemporaryPermitOtherStateStatusCron()
initPucStatusCron()
initEmailDataExportCron()

// Whatsapp jobs
initWhatsAppDailyChecker()
initWhatsAppMessageSender()

// Import Middleware
const userAuth = require('./middleware/userAuth')

// Import Routes
const authRoutes = require('./routes/auth')
const adminAuthRoutes = require('./routes/adminAuth')
const adminUsersRoutes = require('./routes/adminUsers')
const adminVehicleRegistrationsRoutes = require('./routes/adminVehicleRegistrations')
const adminApiCreditsRoutes = require('./routes/adminApiCredits')
const adminApiKeysRoutes = require('./routes/adminApiKeys')
const adminFitnessWorkRoutes = require('./routes/adminFitnessWork')
const publicVehicleApiRoutes = require('./routes/publicVehicleApi')
const adminAuditRoutes = require('./routes/adminAudit')
const adminDeployRoutes = require('./routes/adminDeploy')
const adminAlertsRoutes = require('./routes/adminAlerts')
const adminLogsRoutes = require('./routes/adminLogs')
const adminSearchesRoutes = require('./routes/adminSearches')
const adminChassisSearchRoutes = require('./routes/adminChassisSearch')
const exportRoutes = require('./routes/export')
const drivingLicenseRoutes = require('./routes/drivingLicense')
const nationalPermitRoutes = require('./routes/nationalPermit')
const cgPermitRoutes = require('./routes/cgPermit')
const busPermitRoutes = require('./routes/busPermit')
const temporaryPermitRoutes = require('./routes/temporaryPermit')
const temporaryPermitOtherStateRoutes = require('./routes/temporaryPermitOtherState')
const vehicleRegistrationRoutes = require('./routes/vehicleRegistration')
const fitnessRoutes = require('./routes/fitness')
const customBillRoutes = require('./routes/customBill')
const taxRoutes = require('./routes/tax')
const greenTaxRoutes = require('./routes/greenTax')
const professionalTaxRoutes = require('./routes/professionalTax')
const insuranceRoutes = require('./routes/insurance')
const vehicleTransferRoutes = require('./routes/vehicleTransfer')
const registrationRenewalRoutes = require('./routes/registrationRenewal')
const pucRoutes = require('./routes/puc')
const gpsRoutes = require('./routes/gpsRoutes')
const uploadRoutes = require('./routes/upload')
const dashboardRoutes = require('./routes/dashboard')
const orderRoutes = require('./routes/orders')
const partyRoutes = require('./routes/party')
const agentRoutes = require('./routes/agent')
const kycRoutes = require('./routes/kyc')
const bookmarkRoutes = require('./routes/bookmark')
const nocRoutes = require('./routes/noc')
const ocrRoutes = require('./routes/ocrRoutes')
const employeeRoutes = require('./routes/employeeRoutes')
const whatsappRoutes = require('./routes/whatsapp')
const whatsappSettingsRoutes = require('./routes/whatsappSettings')
const javakRoutes = require('./routes/javak')
const leadRoutes = require('./routes/lead')
const renewalRoutes = require('./routes/renewal')
const expenseRoutes = require('./routes/expenses')
const paymentFollowUpRoutes = require('./routes/paymentFollowUp')
const quotationRoutes = require('./routes/quotation')
const hpaHptRoutes = require('./routes/hpaHpt')
const blogRoutes = require('./routes/blogRoutes')
const publicBlogRoutes = require('./routes/publicBlogRoutes')
const paymentReceivedRoutes = require('./routes/paymentReceivedRoutes')
const expenseBreakdownRoutes = require('./routes/expenseBreakdownRoutes')
const defaultExpenseSettingsRoutes = require('./routes/defaultExpenseSettings')
const reportRoutes = require('./routes/reportRoutes')
const licenseClassRoutes = require('./routes/licenseClassRoutes')
const speedGovernorRoutes = require('./routes/speedGovernor')
const sarthiDashboardRoutes = require('./routes/sarthiDashboard')
const vehicleInfoRoutes = require('./routes/vehicleInfo')
const hsrpRoutes = require('./routes/hsrp')
const chassisToRcRoutes = require('./routes/chassisToRc')

// Use Routes

// Admin routes
app.use('/api/admin/auth', adminAuthRoutes)
app.use('/api/admin/users', adminUsersRoutes)
app.use('/api/admin/vehicle-registrations', adminVehicleRegistrationsRoutes)
app.use('/api/admin/api-credits', adminApiCreditsRoutes)
app.use('/api/admin/api-keys', adminApiKeysRoutes)
app.use('/api/admin/fitness-work', adminFitnessWorkRoutes)
app.use('/api/admin/audit', adminAuditRoutes)
app.use('/api/admin/deploy', adminDeployRoutes)
app.use('/api/admin/alerts', adminAlertsRoutes)
app.use('/api/admin/logs', adminLogsRoutes)
app.use('/api/admin/searches', adminSearchesRoutes)
app.use('/api/admin/chassis-search', adminChassisSearchRoutes)
app.use('/api/admin/console-users', require('./routes/adminConsoleUsers'))
app.use('/api/admin/export', exportRoutes)
app.use('/api/admin/blogs', blogRoutes)

// User routes
app.use('/api/auth', authRoutes)
app.use('/api/dashboard', userAuth, dashboardRoutes)
app.use('/api/orders', userAuth, orderRoutes)
// Protect all routes below with userAuth middleware
app.use('/api/upload', userAuth, uploadRoutes)
app.use('/api/vehicle-info', userAuth, vehicleInfoRoutes)
app.use('/api/hsrp', userAuth, hsrpRoutes)
app.use('/api/chassis-to-rc', userAuth, chassisToRcRoutes)

app.use('/api/driving-licenses', userAuth, drivingLicenseRoutes)
app.use('/api/national-permits', userAuth, nationalPermitRoutes)
app.use('/api/cg-permits', userAuth, cgPermitRoutes)
app.use('/api/bus-permits', userAuth, busPermitRoutes)
app.use('/api/temporary-permits', userAuth, temporaryPermitRoutes)
app.use('/api/temporary-permits-other-state', userAuth, temporaryPermitOtherStateRoutes)
app.use('/api/vehicle-registrations', userAuth, vehicleRegistrationRoutes)
app.use('/api/fitness', userAuth, fitnessRoutes)
app.use('/api/custom-bills', userAuth, customBillRoutes)
app.use('/api/tax', userAuth, taxRoutes)
app.use('/api/green-tax', userAuth, greenTaxRoutes)
app.use('/api/professional-tax', userAuth, professionalTaxRoutes)
app.use('/api/insurance', userAuth, insuranceRoutes)
app.use('/api/vehicle-transfers', userAuth, vehicleTransferRoutes)
app.use('/api/registration-renewals', userAuth, registrationRenewalRoutes)
app.use('/api/puc', userAuth, pucRoutes)
app.use('/api/gps', userAuth, gpsRoutes)
app.use('/api/parties', userAuth, partyRoutes)
app.use('/api/agents', userAuth, agentRoutes)
app.use('/api/kyc', userAuth, kycRoutes)
app.use('/api/bookmarks', userAuth, bookmarkRoutes)
app.use('/api/noc', userAuth, nocRoutes)
app.use('/api/ocr', userAuth, ocrRoutes)
app.use('/api/employees', userAuth, employeeRoutes)
app.use('/api/whatsapp', userAuth, whatsappRoutes)
app.use('/api/whatsapp-settings', userAuth, whatsappSettingsRoutes)
app.use('/api/javak', userAuth, javakRoutes)
app.use('/api/leads', userAuth, leadRoutes)
app.use('/api/renewals', userAuth, renewalRoutes)
app.use('/api/expenses', userAuth, expenseRoutes)
app.use('/api/payment-follow-ups', userAuth, paymentFollowUpRoutes)
app.use('/api/quotations', userAuth, quotationRoutes)
app.use('/api/hpa-hpt', userAuth, hpaHptRoutes)
app.use('/api/payment-received', userAuth, paymentReceivedRoutes)
app.use('/api/expense-breakdown', userAuth, expenseBreakdownRoutes)
app.use('/api/default-expense-settings', userAuth, defaultExpenseSettingsRoutes)
app.use('/api/reports', userAuth, reportRoutes)
app.use('/api/license-classes', userAuth, licenseClassRoutes)
app.use('/api/speed-governor', userAuth, speedGovernorRoutes)
app.use('/api/sarthi-dashboard', userAuth, sarthiDashboardRoutes)

// Public routes (no auth)
app.use('/api/blogs', publicBlogRoutes)
// Vehicle info API for customers with an API key
app.use('/api/v1', publicVehicleApiRoutes)
// API console (apiconsole.rtosarthi.com): its own login, separate from app users and admins
app.use('/api/console', require('./routes/console'))

// Root route
app.get('/', (req, res) => {
  res.json({
    message: 'RTO Management System API',
    version: '1.0.0',
  })
})

// Simple error handling middleware - fallback only
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err.stack)

  // Simplified timestamp
  const now = new Date()
  const date = String(now.getDate()).padStart(2, '0')
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const year = now.getFullYear()
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  const seconds = String(now.getSeconds()).padStart(2, '0')
  const timestamp = `${date}-${month}-${year} ${hours}:${minutes}:${seconds}`

  res.status(500).json({
    success: false,
    message: 'Something went wrong!',
    errors: [err.message || 'Internal server error'],
    errorCount: 1,
    timestamp
  })
})

// Start server
const server = app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`)
})

// Graceful shutdown: close every WhatsApp browser properly so the login is written to disk.
// Killing Chrome mid-write is what corrupts the saved session and brings the QR scanner back.
// (pm2: set kill_timeout >= 30000 — see ecosystem.config.js)
let shuttingDown = false
const shutdown = async (signal) => {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`${signal} received — shutting down...`)
  const forceExit = setTimeout(() => process.exit(0), 25000)
  forceExit.unref()
  server.close()
  try { await whatsappService.shutdown() } catch (err) { console.error('WhatsApp shutdown error:', err) }
  if (signal === 'SIGUSR2') process.kill(process.pid, 'SIGUSR2') // nodemon restart
  else process.exit(0)
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.once('SIGUSR2', () => shutdown('SIGUSR2'))
// pm2 on Windows sends a 'shutdown' message instead of a signal
process.on('message', (msg) => { if (msg === 'shutdown') shutdown('shutdown') })

// Handle uncaught exceptions and unhandled rejections to prevent third-party crashes (like Puppeteer target closed) from bringing down the server
process.on('unhandledRejection', (reason, promise) => {
  console.error('⚠️ Unhandled Promise Rejection:', reason)
})

process.on('uncaughtException', (error) => {
  console.error('⚠️ Uncaught Exception:', error)
})

