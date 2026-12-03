const crypto = require('crypto')

// Localhost API (Permit): the owner's PC (Desktop/demo/backend/agent.js) asks this server for searches over
// normal HTTPS (a "long poll": the request is held until there is a search), runs each on the Surepass
// console and posts the JSON back. No WebSocket, so nginx needs no special setting.
//
//   POST /api/local-agent/poll   { agent } -> { jobs: [{ id, vehicleNumber, timeoutMs }] }
//   POST /api/local-agent/result { id, ok: true, httpStatus, mode, result } | { id, ok: false, code, error }
//
// The backend must run as one process (pm2 fork).
const pollMs = () => Number(process.env.LOCAL_AGENT_POLL_MS) || 25000
// Between polls the PC is away for a moment only; after this long it counts as not connected
const GONE_MS = 15000
// Under nginx's usual 60s, so the user gets our answer and not a gateway error
const timeoutMs = () => Number(process.env.LOCAL_AGENT_TIMEOUT_MS) || 55000

// SHA-256 of the owner's PC token (random, 256 bits; the token itself is only in the PC's .env), so the
// server needs no setting. DEMOAPI_AGENT_TOKEN in the server's .env, if set, is used instead.
const AGENT_TOKEN_SHA256 = '7c6d710218b18ae41ea510dce4a2008b38107154e825dbfc4c4eecfdce453199'
const sha256 = (s) => crypto.createHash('sha256').update(s).digest()

let waiter = null // ends the poll being held: (jobs) => void
let queue = [] // jobs the PC has not taken yet
const pending = new Map() // id -> { resolve, reject, timer }
let name = ''
let connectedAt = null
let lastSeen = 0

const agentError = (message, code) => Object.assign(new Error(message), { agentCode: code })

const isConnected = () => Boolean(waiter) || Date.now() - lastSeen < GONE_MS

const settle = (id, fn) => {
  const job = pending.get(id)
  if (!job) return false
  pending.delete(id)
  queue = queue.filter((j) => j.id !== id)
  clearTimeout(job.timer)
  fn(job)
  return true
}

// Time left is worked out when the PC takes the job, so a job that waited is not given extra time
const takeJobs = () => {
  const jobs = queue.map(({ id, vehicleNumber, deadline }) => ({ id, vehicleNumber, timeoutMs: Math.max(1, deadline - Date.now()) }))
  queue = []
  return jobs
}

const requireAgent = (req, res, next) => {
  const token = process.env.DEMOAPI_AGENT_TOKEN
  const expected = token ? sha256(token) : Buffer.from(AGENT_TOKEN_SHA256, 'hex')
  const sent = String(req.headers.authorization || '').replace(/^Bearer /, '')
  if (!crypto.timingSafeEqual(sha256(sent), expected)) return res.status(401).json({ success: false, message: 'Wrong token' })
  next()
}

const poll = (req, res) => {
  if (!isConnected()) {
    connectedAt = new Date()
    console.log('[Localhost API] PC connected')
  }
  lastSeen = Date.now()
  name = String(req.body?.agent || '').slice(0, 60)
  // A newer poll (the demo was restarted) takes over from one still held
  if (waiter) waiter([])

  let timer
  const finish = (jobs) => {
    clearTimeout(timer)
    if (waiter === finish) waiter = null
    lastSeen = Date.now()
    res.json({ success: true, jobs })
  }
  if (queue.length) return finish(takeJobs())
  waiter = finish
  timer = setTimeout(() => finish([]), pollMs())
  res.on('close', () => {
    clearTimeout(timer)
    if (waiter === finish) waiter = null
  })
}

const result = (req, res) => {
  lastSeen = Date.now()
  const msg = req.body || {}
  const used = settle(msg.id, (job) => msg.ok === true
    ? job.resolve({ httpStatus: msg.httpStatus, mode: msg.mode, result: msg.result })
    : job.reject(agentError(String(msg.error || 'Lookup failed on the PC').slice(0, 300), String(msg.code || 'LOOKUP_FAILED').slice(0, 40))))
  res.json({ success: true, used })
}

const closeLocalAgent = () => { if (waiter) waiter([]) }

const localAgentStatus = () => ({ connected: isConnected(), name, connectedAt: isConnected() ? connectedAt : null })

// Resolves { httpStatus, mode, result } (Surepass's JSON); rejects with err.agentCode
const askLocalAgent = (vehicleNumber) => new Promise((resolve, reject) => {
  if (!isConnected()) return reject(agentError('The PC is not connected. Start the demo backend on your PC.', 'AGENT_OFFLINE'))
  const id = crypto.randomUUID()
  const ms = timeoutMs()
  const timer = setTimeout(() => settle(id, (job) => job.reject(agentError(`The PC did not answer in ${Math.round(ms / 1000)} seconds`, 'AGENT_TIMEOUT'))), ms)
  pending.set(id, { resolve, reject, timer })
  queue.push({ id, vehicleNumber, deadline: Date.now() + ms })
  if (waiter) waiter(takeJobs())
})

module.exports = { requireAgent, poll, result, closeLocalAgent, localAgentStatus, askLocalAgent }
