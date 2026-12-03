const crypto = require('crypto')
const { WebSocketServer, WebSocket } = require('ws')

// Localhost API (Permit): the owner's PC (Desktop/demo/backend/agent.js) keeps a WebSocket open to this
// server, and each lookup is sent to it. The PC searches the Surepass console and sends the JSON back.
//
//   server -> PC: { type: 'lookup', id, vehicleNumber, timeoutMs }
//   PC -> server: { type: 'hello', agent } | { type: 'result', id, ok: true, httpStatus, mode, result }
//                 | { type: 'result', id, ok: false, code, error }
//
// One PC at a time: a new connection replaces the old one. The backend must run as one process (pm2 fork).
const AGENT_PATH = '/ws/demoapi-agent'
const PING_MS = 25000
// Under nginx's usual 60s, so the user gets our answer and not a gateway error
const timeoutMs = () => Number(process.env.LOCAL_AGENT_TIMEOUT_MS) || 55000

let agent = null // { ws, name, connectedAt }
const pending = new Map() // id -> { ws, resolve, reject, timer }

const agentError = (message, code) => Object.assign(new Error(message), { agentCode: code })

const settle = (id, ws, fn) => {
  const job = pending.get(id)
  if (!job || job.ws !== ws) return
  pending.delete(id)
  clearTimeout(job.timer)
  fn(job)
}

// SHA-256 of the owner's PC token (random, 256 bits; the token itself is only in the PC's .env), so the
// server needs no setting. DEMOAPI_AGENT_TOKEN in the server's .env, if set, is used instead.
const AGENT_TOKEN_SHA256 = '7c6d710218b18ae41ea510dce4a2008b38107154e825dbfc4c4eecfdce453199'
const sha256 = (s) => crypto.createHash('sha256').update(s).digest()

const tokenMatches = (req) => {
  const token = process.env.DEMOAPI_AGENT_TOKEN
  const expected = token ? sha256(token) : Buffer.from(AGENT_TOKEN_SHA256, 'hex')
  const sent = String(req.headers.authorization || '').replace(/^Bearer /, '')
  return crypto.timingSafeEqual(sha256(sent), expected)
}

const onMessage = (ws, data) => {
  let msg
  try { msg = JSON.parse(data.toString()) } catch { return }
  if (msg?.type === 'hello' && agent?.ws === ws) agent.name = String(msg.agent || '').slice(0, 60)
  if (msg?.type !== 'result') return
  settle(msg.id, ws, (job) => msg.ok
    ? job.resolve({ httpStatus: msg.httpStatus, mode: msg.mode, result: msg.result })
    : job.reject(agentError(String(msg.error || 'Lookup failed on the PC').slice(0, 300), String(msg.code || 'LOOKUP_FAILED').slice(0, 40))))
}

const onConnection = (ws) => {
  if (agent) agent.ws.terminate()
  agent = { ws, name: '', connectedAt: new Date() }
  console.log('[Localhost API] PC connected')

  // A PC that went to sleep or lost its internet never says goodbye: no pong means it is gone
  let alive = true
  const ping = setInterval(() => {
    if (!alive) return ws.terminate()
    alive = false
    ws.ping()
  }, PING_MS)
  ping.unref()

  ws.on('pong', () => { alive = true })
  ws.on('message', (data) => onMessage(ws, data))
  ws.on('error', (err) => console.warn('[Localhost API] connection error:', err.message))
  ws.on('close', () => {
    clearInterval(ping)
    if (agent?.ws === ws) agent = null
    console.warn('[Localhost API] PC disconnected')
    for (const [id, job] of pending) {
      if (job.ws === ws) settle(id, ws, (j) => j.reject(agentError('The PC disconnected during the search', 'AGENT_DISCONNECTED')))
    }
  })
}

// Take WebSocket connections from the PC on the backend's own HTTP server
const attachLocalAgent = (server) => {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 })
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {})
    const path = String(req.url || '').split('?')[0]
    if (path !== AGENT_PATH || !tokenMatches(req)) {
      socket.end(`HTTP/1.1 ${path === AGENT_PATH ? '401 Unauthorized' : '404 Not Found'}\r\nConnection: close\r\n\r\n`)
      return
    }
    wss.handleUpgrade(req, socket, head, onConnection)
  })
}

const closeLocalAgent = () => { if (agent) agent.ws.terminate() }

const localAgentStatus = () => ({
  connected: agent?.ws.readyState === WebSocket.OPEN,
  name: agent?.name || '',
  connectedAt: agent?.connectedAt || null
})

// Resolves { httpStatus, mode, result } (Surepass's JSON); rejects with err.agentCode
const askLocalAgent = (vehicleNumber) => new Promise((resolve, reject) => {
  const { connected } = localAgentStatus()
  if (!connected) return reject(agentError('The PC is not connected. Start the demo backend on your PC.', 'AGENT_OFFLINE'))
  const { ws } = agent
  const id = crypto.randomUUID()
  const ms = timeoutMs()
  const timer = setTimeout(() => settle(id, ws, (job) => job.reject(agentError(`The PC did not answer in ${Math.round(ms / 1000)} seconds`, 'AGENT_TIMEOUT'))), ms)
  pending.set(id, { ws, resolve, reject, timer })
  ws.send(JSON.stringify({ type: 'lookup', id, vehicleNumber, timeoutMs: ms }), (err) => {
    if (err) settle(id, ws, (job) => job.reject(agentError('Could not reach the PC', 'AGENT_DISCONNECTED')))
  })
})

module.exports = { attachLocalAgent, closeLocalAgent, localAgentStatus, askLocalAgent, AGENT_PATH }
