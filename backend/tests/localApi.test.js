// Localhost API (Permit): real HTTP between the server side and a fake PC; no Surepass, no database.
process.env.DEMOAPI_AGENT_TOKEN = 'secret'
process.env.LOCAL_AGENT_TIMEOUT_MS = '400'
process.env.LOCAL_AGENT_POLL_MS = '100'
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')
const express = require('express')

const alerts = []
const stubModule = (rel, exports) => {
  const file = path.join(__dirname, '..', rel)
  require.cache[file] = { id: file, filename: file, loaded: true, exports }
}
stubModule('models/ApiUsage.js', { findOneAndUpdate: async () => {} })
stubModule('utils/adminAlerts.js', { raiseAlert: async (a) => { alerts.push(a.code) }, autoResolveAlerts: async () => {} })

const { closeLocalAgent, localAgentStatus } = require('../utils/localAgent')
const { fetchVehicleInfo, KEY_PROVIDERS } = require('../utils/vehicleInfoProvider')

let server
let answer
let stop = false
const lookup = (vno) => fetchVehicleInfo(vno, { provider: 'localapi' })
const post = (route, body, token = 'secret') => fetch(`http://localhost:${server.address().port}/api/local-agent/${route}`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
})
const send = (id, reply) => post('result', { id, ...reply })
const runPc = async () => {
  while (!stop) {
    const { jobs } = await (await post('poll', { agent: 'PC' })).json()
    for (const job of jobs) {
      const reply = answer(job)
      if (reply) await send(job.id, reply)
    }
  }
}
const surepass = (data, more) => ({ ok: true, httpStatus: 200, mode: 'sandbox', result: { success: true, status_code: 200, message_code: 'success', data, ...more } })
const RECORD = {
  client_id: 'x', rc_number: 'CG04AB1234', registration_date: '2017-09-05', owner_name: 'RAM', vehicle_chasi_number: 'CH1', vehicle_engine_number: 'EN1',
  maker_description: 'EICHER', vehicle_category_description: 'Bus', vehicle_category: 'HPV', no_cylinders: '4', vehicle_gross_weight: '9850', owner_number: '1',
  manufacturing_date: '8/2017', tax_upto: null, tax_paid_upto: '2027-11-30', permit_number: 'P/1', permit_valid_upto: '2028-11-06', national_permit_upto: '2029-01-02', financed: true
}

before(async () => {
  const app = express()
  app.use(express.json())
  app.use('/api/local-agent', require('../routes/localAgent'))
  server = app.listen(0)
  await new Promise((resolve) => server.on('listening', resolve))
})
after(() => { stop = true; closeLocalAgent(); server.close(); server.closeAllConnections() })

test('no PC connected: unavailable, the admin is alerted', async () => {
  await assert.rejects(lookup('CG04AB1234'), (e) => e.providerUnavailable === true)
  assert.equal(alerts.at(-1), 'AGENT_OFFLINE')
})

test('a wrong token is refused', async () => {
  assert.equal((await post('poll', {}, 'wrong')).status, 401)
  assert.equal((await post('result', { id: 'x', ok: true }, 'wrong')).status, 401)
  assert.equal(localAgentStatus().connected, false)
})

test('a found vehicle comes back in the regular format', async () => {
  answer = () => surepass(RECORD)
  runPc().catch(() => {})
  while (!localAgentStatus().connected) await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(localAgentStatus().name, 'PC')
  const r = await lookup('CG04AB1234')
  const d = r.data
  assert.equal(r.found, true)
  assert.deepEqual(r.servedBy, ['localapi'])
  assert.deepEqual([d.REGN_NO, d.OWNER_NAME, d.CHASI_NO, d.ENG_NO, d.REGN_DT, d.VEHICLE_CLASS, d.NO_OF_CYLINDERS, d.LADEN_WEIGHT, d.OWNER_SERIAL_NO, d.MANU_MONTH_YR, d.TAX_UPTO, d.PERMIT_NO, d.PERMIT_VALID_UPTO],
    ['CG04AB1234', 'RAM', 'CH1', 'EN1', '05-Sep-2017', 'Bus', '4', '9850', '1', '08/2017', '30-Nov-2027', 'P/1', '06-Nov-2028'])
  assert.equal(d.MOBILE_NO, 'NA')
  assert.equal(d.EXTRA_DETAILS['National Permit Upto'], '02-Jan-2029')
  assert.equal(d.EXTRA_DETAILS['Client Id'], undefined)
})

test('answers in another order reach the right search', async () => {
  const held = []
  answer = (msg) => {
    held.push(msg)
    if (held.length === 2) for (const m of held.reverse()) send(m.id, surepass({ ...RECORD, rc_number: m.vehicleNumber }))
  }
  const [a, b] = await Promise.all([lookup('CG04AA0001'), lookup('CG04AA0002')])
  assert.deepEqual([a.data.REGN_NO, b.data.REGN_NO], ['CG04AA0001', 'CG04AA0002'])
})

test("another vehicle's (sample) details are never shown", async () => {
  answer = () => surepass({ ...RECORD, rc_number: 'AB12CD3456' })
  await assert.rejects(lookup('CG04AB1234'), (e) => e.providerUnavailable === true)
  assert.equal(alerts.at(-1), 'WRONG_VEHICLE')
})

test('not found is not found; no credit, logged out and no answer are failures', async () => {
  answer = () => ({ ok: true, httpStatus: 422, result: { success: false, status_code: 422, message: 'Invalid RC Number', data: null } })
  assert.equal((await lookup('CG04AB1234')).found, false)
  answer = () => ({ ok: true, httpStatus: 422, result: { success: false, status_code: 422, message: 'Insufficient credits' } })
  await assert.rejects(lookup('CG04AB1234'))
  assert.equal(alerts.at(-1), 'HTTP_422')
  answer = () => ({ ok: false, code: 'CONSOLE_LOGGED_OUT', error: 'Not logged in' })
  await assert.rejects(lookup('CG04AB1234'))
  assert.equal(alerts.at(-1), 'CONSOLE_LOGGED_OUT')
  answer = () => null
  await assert.rejects(lookup('CG04AB1234'))
  assert.equal(alerts.at(-1), 'AGENT_TIMEOUT')
})

test('a late answer is ignored', async () => {
  let id
  answer = (job) => { id = job.id; return null }
  await assert.rejects(lookup('CG04AB1234'))
  assert.equal((await (await send(id, surepass(RECORD))).json()).used, false)
})

test('API keys cannot use it', () => assert.equal(KEY_PROVIDERS.localapi, undefined))
