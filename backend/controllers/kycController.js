const fs = require('fs')
const path = require('path')
const Kyc = require('../models/Kyc')
const { logError, getUserFriendlyError } = require('../utils/errorLogger')

const { DOC_TYPES } = Kyc
const FILE_FIELDS = ['aadharFront', 'aadharBack', 'documentFile']

const escapeRegex = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// "cg 04 ab-1234" -> "CG04AB1234"
const plate = (value) => String(value || '').replace(/[\s-]/g, '').toUpperCase()
const text = (value) => String(value ?? '').trim()

// A record's documents. Records saved before documents were a list hold one, in the top-level fields.
const docsOf = (kyc) => {
  if (kyc.documents && kyc.documents.length) return kyc.documents
  if (!kyc.documentType) return []
  return [{
    documentType: kyc.documentType,
    name: '',
    documentNumber: kyc.documentNumber || '',
    aadharFront: kyc.aadharFront || '',
    aadharBack: kyc.aadharBack || '',
    documentFile: kyc.documentFile || ''
  }]
}

// Every record goes out with its documents list filled in, old records included
const present = (kyc) => {
  const k = kyc.toObject ? kyc.toObject() : kyc
  return { ...k, documents: docsOf(k) }
}

// Checks the documents sent; Aadhar keeps front and back, the others one file
const cleanDocuments = (list) => {
  if (!Array.isArray(list) || list.length === 0) return { error: 'Add at least one document' }
  if (list.length > 20) return { error: 'A record can hold up to 20 documents' }
  const out = []
  for (const raw of list) {
    const documentType = text(raw?.documentType)
    if (!DOC_TYPES.includes(documentType)) return { error: `Unknown document type: ${documentType || 'blank'}` }
    const aadhar = documentType === 'Aadhar'
    out.push({
      documentType,
      name: documentType === 'Other' ? text(raw.name).slice(0, 60) : '',
      documentNumber: text(raw.documentNumber).slice(0, 60),
      aadharFront: aadhar ? text(raw.aadharFront) : '',
      aadharBack: aadhar ? text(raw.aadharBack) : '',
      documentFile: aadhar ? '' : text(raw.documentFile)
    })
  }
  return { documents: out }
}

// The top-level fields copy the first document, so screens that know only those still work
const mirrorFirst = (kyc) => {
  const first = kyc.documents[0]
  kyc.documentType = first.documentType
  kyc.documentNumber = first.documentNumber
  kyc.aadharFront = first.aadharFront
  kyc.aadharBack = first.aadharBack
  kyc.documentFile = first.documentFile
}

const filesOf = (docs) => docs.flatMap((d) => FILE_FIELDS.map((f) => d[f])).filter(Boolean)

// Removes uploaded files from disk; only names inside the KYC folder are touched
const removeFiles = (urls) => {
  urls.forEach((fileUrl) => {
    try {
      const filePath = path.join(__dirname, '..', 'uploads', 'kyc-documents', path.basename(fileUrl))
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
    } catch (err) {
      console.error('Error deleting physical file:', err)
    }
  })
}

const serverError = (res, req, error, extra = {}) => {
  logError(error, req)
  const userError = getUserFriendlyError(error)
  res.status(500).json({ success: false, message: userError.message, ...extra })
}

// Get all KYC records with search, pagination and filtering
exports.getAllKyc = async (req, res) => {
  try {
    const { search, documentType, page = 1, limit = 10 } = req.query
    const query = { userId: req.user.id, $and: [] }

    // A record counts for a type when any of its documents is that type
    if (documentType && DOC_TYPES.includes(documentType)) {
      query.$and.push({ $or: [{ documentType, 'documents.0': { $exists: false } }, { 'documents.documentType': documentType }] })
    }

    if (search) {
      const rx = { $regex: escapeRegex(String(search).trim()), $options: 'i' }
      const or = [
        { clientName: rx },
        { documentNumber: rx },
        { 'documents.documentNumber': rx },
        { 'documents.name': rx }
      ]
      // Vehicle numbers match with or without spaces and dashes
      const vehicle = plate(search)
      if (vehicle) or.push({ vehicleNumber: { $regex: escapeRegex(vehicle), $options: 'i' } })
      query.$and.push({ $or: or })
    }
    if (!query.$and.length) delete query.$and

    const totalRecords = await Kyc.countDocuments(query)
    const records = await Kyc.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit))
      .lean()

    res.status(200).json({
      success: true,
      data: records.map(present),
      pagination: {
        totalRecords,
        currentPage: Number(page),
        totalPages: Math.ceil(totalRecords / limit),
        limit: Number(limit)
      }
    })
  } catch (error) {
    serverError(res, req, error, { errors: getUserFriendlyError(error).details, errorCount: getUserFriendlyError(error).errorCount })
  }
}

// Get single KYC record by ID
exports.getKycById = async (req, res) => {
  try {
    const kyc = await Kyc.findOne({ _id: req.params.id, userId: req.user.id })
    if (!kyc) return res.status(404).json({ success: false, message: 'KYC record not found' })
    res.status(200).json({ success: true, data: present(kyc) })
  } catch (error) {
    serverError(res, req, error)
  }
}

// Create a KYC record: { clientName, vehicleNumber, remarks, documents: [...] }
// Older screens send one document in documentType, documentNumber and the file fields instead.
exports.createKyc = async (req, res) => {
  try {
    const { clientName, documentType, documentNumber, vehicleNumber, aadharFront, aadharBack, documentFile, remarks, documents } = req.body

    if (!text(clientName)) {
      return res.status(400).json({ success: false, message: 'Client Name is required' })
    }

    const sent = Array.isArray(documents)
      ? documents
      : documentType ? [{ documentType, documentNumber, aadharFront, aadharBack, documentFile }] : null
    if (!sent) return res.status(400).json({ success: false, message: 'Client Name and Document Type are required' })
    const cleaned = cleanDocuments(sent)
    if (cleaned.error) return res.status(400).json({ success: false, message: cleaned.error })

    const kyc = new Kyc({
      userId: req.user.id,
      clientName: text(clientName),
      vehicleNumber: plate(vehicleNumber),
      remarks,
      documents: cleaned.documents
    })
    mirrorFirst(kyc)
    await kyc.save()

    res.status(201).json({ success: true, message: 'KYC record created successfully', data: present(kyc) })
  } catch (error) {
    serverError(res, req, error, { errors: getUserFriendlyError(error).details })
  }
}

// Update a KYC record. Files left out of the new documents are removed from disk.
exports.updateKyc = async (req, res) => {
  try {
    const { clientName, documentType, documentNumber, vehicleNumber, aadharFront, aadharBack, documentFile, remarks, documents } = req.body

    const kyc = await Kyc.findOne({ _id: req.params.id, userId: req.user.id })
    if (!kyc) return res.status(404).json({ success: false, message: 'KYC record not found' })

    const before = filesOf(docsOf(kyc))
    let next
    if (Array.isArray(documents)) {
      next = documents
    } else {
      // An older screen edits the first document only; the rest stay as they are
      const [first, ...rest] = docsOf(kyc).map((d) => (d.toObject ? d.toObject() : d))
      next = [{
        ...first,
        documentType: documentType || first?.documentType,
        documentNumber: documentNumber !== undefined ? documentNumber : first?.documentNumber,
        aadharFront: aadharFront !== undefined ? aadharFront : first?.aadharFront,
        aadharBack: aadharBack !== undefined ? aadharBack : first?.aadharBack,
        documentFile: documentFile !== undefined ? documentFile : first?.documentFile
      }, ...rest]
    }
    const cleaned = cleanDocuments(next)
    if (cleaned.error) return res.status(400).json({ success: false, message: cleaned.error })

    kyc.clientName = text(clientName) || kyc.clientName
    if (vehicleNumber !== undefined) kyc.vehicleNumber = plate(vehicleNumber)
    if (remarks !== undefined) kyc.remarks = remarks
    kyc.documents = cleaned.documents
    mirrorFirst(kyc)
    await kyc.save()

    const kept = new Set(filesOf(cleaned.documents))
    removeFiles(before.filter((f) => !kept.has(f)))

    res.status(200).json({ success: true, message: 'KYC record updated successfully', data: present(kyc) })
  } catch (error) {
    serverError(res, req, error)
  }
}

// Delete a KYC record and all its files
exports.deleteKyc = async (req, res) => {
  try {
    const kyc = await Kyc.findOneAndDelete({ _id: req.params.id, userId: req.user.id })
    if (!kyc) return res.status(404).json({ success: false, message: 'KYC record not found' })

    removeFiles([...new Set([...filesOf(docsOf(kyc)), kyc.aadharFront, kyc.aadharBack, kyc.documentFile].filter(Boolean))])

    res.status(200).json({ success: true, message: 'KYC record and associated documents deleted successfully' })
  } catch (error) {
    serverError(res, req, error)
  }
}

exports._test = { docsOf, cleanDocuments }
