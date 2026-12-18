// Needs a local MongoDB (uses a throwaway database). Run: node --test tests/
const { test, before, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const path = require('path')
const mongoose = require('mongoose')
const Kyc = require('../models/Kyc')
const ctrl = require('../controllers/kycController')

const DB = 'mongodb://127.0.0.1:27017/rto_kyc_docs_test'
const uid = new mongoose.Types.ObjectId()
const DIR = path.join(__dirname, '..', 'uploads', 'kyc-documents')

const call = async (handler, { body = {}, query = {}, params = {} } = {}) => {
  const out = {}
  const res = { status(code) { out.code = code; return this }, json(data) { Object.assign(out, data); return this } }
  await handler({ user: { id: String(uid) }, body, query, params }, res)
  return out
}
// A real file in the KYC folder, so removal from disk can be checked
const fakeUpload = (name) => {
  fs.mkdirSync(DIR, { recursive: true })
  fs.writeFileSync(path.join(DIR, name), 'x')
  return `/uploads/kyc-documents/${name}`
}
const exists = (url) => fs.existsSync(path.join(DIR, path.basename(url)))

before(async () => {
  await mongoose.connect(DB, { serverSelectionTimeoutMS: 3000 })
  await mongoose.connection.dropDatabase()
})
after(async () => {
  await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})
beforeEach(() => Kyc.deleteMany({}))

test('one record holds several documents; the first is copied to the old fields', async () => {
  const r = await call(ctrl.createKyc, {
    body: {
      clientName: ' Ramesh ',
      vehicleNumber: 'cg 04 ab-1234',
      documents: [
        { documentType: 'Aadhar', documentNumber: '1234 5678 9012', aadharFront: '/f.jpg', aadharBack: '/b.jpg', documentFile: '/ignored.jpg' },
        { documentType: 'PAN', documentNumber: 'ABCDE1234F', documentFile: '/pan.pdf', aadharFront: '/ignored.jpg' },
        { documentType: 'Other', name: 'Voter ID', documentNumber: 'XYZ123' }
      ]
    }
  })
  assert.equal(r.code, 201)
  assert.equal(r.data.clientName, 'Ramesh')
  assert.equal(r.data.vehicleNumber, 'CG04AB1234')
  assert.deepEqual(r.data.documents.map((d) => d.documentType), ['Aadhar', 'PAN', 'Other'])
  assert.equal(r.data.documents[0].documentFile, '')
  assert.equal(r.data.documents[1].aadharFront, '')
  assert.equal(r.data.documents[2].name, 'Voter ID')
  assert.equal(r.data.documentType, 'Aadhar')
  assert.equal(r.data.aadharFront, '/f.jpg')
})

test('checks: client name, at least one document, known types', async () => {
  assert.equal((await call(ctrl.createKyc, { body: { documents: [{ documentType: 'PAN' }] } })).code, 400)
  assert.match((await call(ctrl.createKyc, { body: { clientName: 'A', documents: [] } })).message, /at least one/)
  assert.match((await call(ctrl.createKyc, { body: { clientName: 'A', documents: [{ documentType: 'Ration' }] } })).message, /Unknown document type/)
})

test('older screens: one document in the old fields still saves and lists', async () => {
  const r = await call(ctrl.createKyc, { body: { clientName: 'Old App', documentType: 'PAN', documentNumber: 'P1', documentFile: '/p.pdf' } })
  assert.equal(r.code, 201)
  assert.deepEqual(r.data.documents.map((d) => [d.documentType, d.documentNumber, d.documentFile]), [['PAN', 'P1', '/p.pdf']])
  // a record saved before documents were a list
  await Kyc.collection.insertOne({ userId: uid, clientName: 'Legacy', documentType: 'GST', documentNumber: 'G1', createdAt: new Date(0) })
  const list = await call(ctrl.getAllKyc, { query: { limit: 10 } })
  const legacy = list.data.find((k) => k.clientName === 'Legacy')
  assert.deepEqual(legacy.documents.map((d) => [d.documentType, d.documentNumber]), [['GST', 'G1']])
})

test('type filter and search look inside every document', async () => {
  await call(ctrl.createKyc, { body: { clientName: 'Both', documents: [{ documentType: 'Aadhar', documentNumber: '1111' }, { documentType: 'PAN', documentNumber: 'PANX99' }] } })
  await call(ctrl.createKyc, { body: { clientName: 'Only Aadhar', documents: [{ documentType: 'Aadhar' }] } })
  await Kyc.collection.insertOne({ userId: uid, clientName: 'Legacy PAN', documentType: 'PAN' })
  const names = async (query) => (await call(ctrl.getAllKyc, { query })).data.map((k) => k.clientName).sort()
  assert.deepEqual(await names({ documentType: 'PAN' }), ['Both', 'Legacy PAN'])
  assert.deepEqual(await names({ documentType: 'Aadhar' }), ['Both', 'Only Aadhar'])
  assert.deepEqual(await names({ search: 'panx' }), ['Both'])
  assert.deepEqual(await names({ search: 'panx', documentType: 'Aadhar' }), ['Both'])
  assert.deepEqual(await names({ search: 'panx', documentType: 'GST' }), [])
})

test('update replaces the list and removes files no longer used; old-screen edits keep the other documents', async () => {
  const front = fakeUpload('test-front.jpg')
  const pan = fakeUpload('test-pan.pdf')
  const created = (await call(ctrl.createKyc, { body: { clientName: 'Ravi', documents: [{ documentType: 'Aadhar', aadharFront: front }, { documentType: 'PAN', documentFile: pan }] } })).data

  // drop the PAN, keep the Aadhar
  const r = await call(ctrl.updateKyc, { params: { id: created._id }, body: { clientName: 'Ravi', documents: [{ documentType: 'Aadhar', aadharFront: front }] } })
  assert.equal(r.data.documents.length, 1)
  assert.equal(exists(front), true)
  assert.equal(exists(pan), false)

  // add a GST, then an old screen changes only the first document's number
  await call(ctrl.updateKyc, { params: { id: created._id }, body: { documents: [{ documentType: 'Aadhar', aadharFront: front }, { documentType: 'GST', documentNumber: 'G9' }] } })
  const old = await call(ctrl.updateKyc, { params: { id: created._id }, body: { documentNumber: '9999' } })
  assert.deepEqual(old.data.documents.map((d) => [d.documentType, d.documentNumber]), [['Aadhar', '9999'], ['GST', 'G9']])
  assert.equal(old.data.documents[0].aadharFront, front)

  // delete removes every file
  await call(ctrl.deleteKyc, { params: { id: created._id } })
  assert.equal(exists(front), false)
})
