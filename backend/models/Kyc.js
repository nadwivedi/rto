const mongoose = require('mongoose')

// Every KYC document type. Aadhar keeps a front and a back; the rest keep one file.
const DOC_TYPES = ['Aadhar', 'PAN', 'DrivingLicence', 'HazardousLicence', 'DriverPhoto', 'BankPassbook', 'Cheque', 'ESIC', 'GST', 'Other']

// One document of a client: Aadhar keeps a front and a back, the others one file
const documentSchema = new mongoose.Schema({
  documentType: { type: String, enum: DOC_TYPES, required: true },
  name: { type: String, trim: true, default: '' }, // what an "Other" document is: Voter ID, Passport ...
  documentNumber: { type: String, trim: true, default: '' },
  aadharFront: { type: String, trim: true, default: '' },
  aadharBack: { type: String, trim: true, default: '' },
  documentFile: { type: String, trim: true, default: '' }
}, { _id: true })

const kycSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  clientName: {
    type: String,
    required: true,
    trim: true
  },
  documentType: {
    type: String,
    enum: DOC_TYPES,
    required: true
  },
  documentNumber: {
    type: String,
    trim: true
  },
  // Optional; kept in capitals without spaces (CG04AB1234) so a search finds it however it is typed
  vehicleNumber: {
    type: String,
    trim: true,
    uppercase: true
  },
  // If documentType is Aadhar, store front and back
  aadharFront: {
    type: String, // Path or url
    trim: true
  },
  aadharBack: {
    type: String, // Path or url
    trim: true
  },
  // If PAN, GST, or Other, store in documentFile
  documentFile: {
    type: String, // Path or url
    trim: true
  },
  remarks: {
    type: String,
    trim: true
  },
  // Every document of this client or vehicle. Records saved before this have none: their single
  // document is in the fields above. The fields above always copy the first document, for older screens.
  documents: { type: [documentSchema], default: [] }
}, {
  timestamps: true
})

// Index for searching clientName and documentNumber
kycSchema.index({ clientName: 'text', documentNumber: 'text' })
kycSchema.index({ userId: 1, vehicleNumber: 1 })
kycSchema.index({ userId: 1, 'documents.documentType': 1 })

const Kyc = mongoose.model('Kyc', kycSchema)
Kyc.DOC_TYPES = DOC_TYPES

module.exports = Kyc
