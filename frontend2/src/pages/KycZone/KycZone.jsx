import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { 
  Plus, ShieldCheck, FileText,
  Trash2, Edit3, Eye, Upload,
  FileCheck, Layers, FileDown, ChevronDown, X, Car, CheckCircle2
} from 'lucide-react'
import { PageWaves, NavbarBand } from '../../components/Waves'
import PageTopBar from '../../layout/PageTopBar'
import RowActionsMenu from '../../components/RowActionsMenu'
import { navSections } from '../../layout/navConfig'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

// The sidebar's own KYC Zone icon, used in the heading
const KycIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/kyc').icon

// Every document type, in the order the lists show them (the server keeps the same list)
const DOC_LABELS = {
  Aadhar: 'Aadhar Card',
  PAN: 'PAN Card',
  DrivingLicence: 'Driving Licence',
  HazardousLicence: 'Hazardous Licence',
  DriverPhoto: 'Driver Photo',
  BankPassbook: 'Bank Passbook',
  Cheque: 'Cheque',
  ESIC: 'ESIC Certificate',
  GST: 'GST Document',
  Other: 'Other',
}
const NUMBER_HINTS = {
  Aadhar: 'e.g. 1234 5678 9012',
  PAN: 'e.g. ABCDE1234F',
  DrivingLicence: 'e.g. CG0420190012345',
  HazardousLicence: 'Licence number',
  BankPassbook: 'Account number',
  Cheque: 'Cheque or account number',
  ESIC: 'ESIC number',
  GST: 'e.g. 22AAAAA0000A1Z5',
  Other: 'Document number',
}
// Tag colours in the list
const TYPE_TAGS = {
  Aadhar: 'bg-teal-50 text-teal-700 ring-teal-100',
  PAN: 'bg-orange-50 text-orange-700 ring-orange-100',
  DrivingLicence: 'bg-blue-50 text-blue-700 ring-blue-100',
  HazardousLicence: 'bg-red-50 text-red-700 ring-red-100',
  DriverPhoto: 'bg-violet-50 text-violet-700 ring-violet-100',
  BankPassbook: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  Cheque: 'bg-sky-50 text-sky-700 ring-sky-100',
  ESIC: 'bg-indigo-50 text-indigo-700 ring-indigo-100',
  GST: 'bg-pink-50 text-pink-700 ring-pink-100',
}
const FILE_FIELD = { front: 'aadharFront', back: 'aadharBack', file: 'documentFile' }

// One document in the form; key only tells the rows apart on screen
let docSeq = 0
const newDoc = (documentType = 'Aadhar') => ({ key: `doc${++docSeq}`, documentType, name: '', documentNumber: '', aadharFront: '', aadharBack: '', documentFile: '' })

// A record's documents (older records come back with one)
const docsOf = (r) => (r.documents && r.documents.length ? r.documents : [r])
const docLabel = (d) => (d.documentType === 'Other' && d.name ? d.name : DOC_LABELS[d.documentType] || d.documentType)

const KycZone = () => {
  const [kycRecords, setKycRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedDocType, setSelectedDocType] = useState('All')
  const [stats, setStats] = useState({ total: 0, aadhar: 0, pan: 0, gst: 0, other: 0 })
  
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState('add') // 'add' or 'edit'
  const [currentRecordId, setCurrentRecordId] = useState(null)
  
  // Form State
  const [clientName, setClientName] = useState('')
  const [vehicleNumber, setVehicleNumber] = useState('')
  const [documents, setDocuments] = useState(() => [newDoc()])
  const [remarks, setRemarks] = useState('')
  const [saving, setSaving] = useState(false)

  // Uploads in progress, by "documentKey:side"
  const [uploading, setUploading] = useState({})

  const [previewUrl, setPreviewUrl] = useState(null)

  useEffect(() => {
    fetchKycRecords()
  }, [searchQuery, selectedDocType])

  useEffect(() => {
    if (!isModalOpen) return

    // Escape closes an open preview first, then the form
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return
      if (previewUrl) setPreviewUrl(null)
      else setIsModalOpen(false)
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isModalOpen, previewUrl])

  const fetchKycRecords = async () => {
    try {
      setLoading(true)
      let url = `${API_URL}/api/kyc?limit=100`
      if (searchQuery) {
        url += `&search=${encodeURIComponent(searchQuery)}`
      }
      if (selectedDocType !== 'All') {
        url += `&documentType=${selectedDocType}`
      }
      
      const response = await axios.get(url, { withCredentials: true })
      if (response.data.success) {
        const records = response.data.data
        setKycRecords(records)
        
        // Calculate statistics based on current full search / or from local
        // A record counts for every document type it holds
        const holding = (type) => records.filter((r) => docsOf(r).some((d) => d.documentType === type)).length
        const total = records.length
        const aadhar = holding('Aadhar')
        const pan = holding('PAN')
        const gst = holding('GST')
        const other = holding('Other')
        
        setStats({ total, aadhar, pan, gst, other })
      }
    } catch (error) {
      console.error('Error fetching KYC records:', error)
      toast.error('Failed to load KYC records')
    } finally {
      setLoading(false)
    }
  }

  const updateDoc = (key, patch) => setDocuments((list) => list.map((d) => (d.key === key ? { ...d, ...patch } : d)))
  const removeDoc = (key) => setDocuments((list) => list.filter((d) => d.key !== key))
  // The next document starts as a type not used yet (Aadhar, then PAN, GST, Other)
  const addDoc = () => setDocuments((list) => {
    const used = new Set(list.map((d) => d.documentType))
    return [...list, newDoc(['Aadhar', 'PAN', 'GST'].find((t) => !used.has(t)) || 'Other')]
  })
  // Aadhar keeps front and back, the others one file: switching drops the files that no longer fit
  const changeDocType = (doc, documentType) => updateDoc(doc.key, documentType === 'Aadhar'
    ? { documentType, name: '', documentFile: '' }
    : { documentType, name: documentType === 'Other' ? doc.name : '', aadharFront: '', aadharBack: '' })

  const handleFileUpload = (e, doc, side) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    const busyKey = `${doc.key}:${side}`
    setUploading((u) => ({ ...u, [busyKey]: true }))

    const reader = new FileReader()
    reader.onloadend = async () => {
      try {
        const payload = {
          imageData: reader.result,
          clientName: clientName || 'Unnamed Client',
          documentType: doc.documentType,
          side
        }
        const response = await axios.post(`${API_URL}/api/upload/kyc-document`, payload, { withCredentials: true })
        if (response.data.success) {
          updateDoc(doc.key, { [FILE_FIELD[side]]: response.data.data.path })
          toast.success('Document uploaded successfully!')
        }
      } catch (error) {
        console.error('Upload failed:', error)
        toast.error('Document upload failed')
      } finally {
        setUploading((u) => { const next = { ...u }; delete next[busyKey]; return next })
      }
    }
    reader.readAsDataURL(file)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!clientName.trim()) {
      toast.warning('Client Name is required')
      return
    }
    if (Object.keys(uploading).length) {
      toast.warning('Please wait, a document is still uploading')
      return
    }

    try {
      setSaving(true)
      const payload = {
        clientName,
        vehicleNumber,
        remarks,
        documents: documents.map((d) => ({ documentType: d.documentType, name: d.name, documentNumber: d.documentNumber, aadharFront: d.aadharFront, aadharBack: d.aadharBack, documentFile: d.documentFile }))
      }

      let response
      if (modalMode === 'add') {
        response = await axios.post(`${API_URL}/api/kyc`, payload, { withCredentials: true })
      } else {
        response = await axios.put(`${API_URL}/api/kyc/${currentRecordId}`, payload, { withCredentials: true })
      }

      if (response.data.success) {
        toast.success(modalMode === 'add' ? 'KYC added successfully!' : 'KYC updated successfully!')
        setIsModalOpen(false)
        resetForm()
        fetchKycRecords()
      }
    } catch (error) {
      console.error('Error saving KYC record:', error)
      toast.error(error.response?.data?.message || 'Failed to save KYC record')
    } finally {
      setSaving(false)
    }
  }

  const handleEdit = (record) => {
    setModalMode('edit')
    setCurrentRecordId(record._id)
    setClientName(record.clientName)
    setVehicleNumber(record.vehicleNumber || '')
    setDocuments(docsOf(record).map((d) => ({
      ...newDoc(d.documentType),
      name: d.name || '',
      documentNumber: d.documentNumber || '',
      aadharFront: d.aadharFront || '',
      aadharBack: d.aadharBack || '',
      documentFile: d.documentFile || ''
    })))
    setRemarks(record.remarks || '')
    setUploading({})
    setIsModalOpen(true)
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this KYC record? This will also remove the physical files.')) return

    try {
      const response = await axios.delete(`${API_URL}/api/kyc/${id}`, { withCredentials: true })
      if (response.data.success) {
        toast.success('KYC record deleted')
        fetchKycRecords()
      }
    } catch (error) {
      console.error('Error deleting KYC record:', error)
      toast.error('Failed to delete KYC record')
    }
  }

  const resetForm = () => {
    setClientName('')
    setVehicleNumber('')
    setDocuments([newDoc()])
    setRemarks('')
    setUploading({})
    setCurrentRecordId(null)
  }

  // KYC document type (dropdown next to the heading and the clickable cards)
  const DOC_TYPES = [
    { value: 'All', label: 'All Documents' },
    ...Object.entries(DOC_LABELS).map(([value, label]) => ({ value, label: value === 'Other' ? 'Other Docs' : label })),
  ]
  // National Permit card colours: soft tint, matching icon box and wave
  const statCards = [
    { type: 'All', label: 'Total KYC Records', value: stats.total, icon: Layers,
      card: 'bg-[#f2f6ff] border-blue-100', box: 'bg-blue-100 text-brand', wave: 'text-blue-300' },
    { type: 'Aadhar', label: 'Aadhar Card', value: stats.aadhar, icon: FileCheck,
      card: 'bg-[#effbf5] border-emerald-100', box: 'bg-emerald-100 text-emerald-600', wave: 'text-emerald-300' },
    { type: 'PAN', label: 'PAN Card', value: stats.pan, icon: FileText,
      card: 'bg-[#fff7f0] border-orange-100', box: 'bg-orange-100 text-orange-600', wave: 'text-orange-300' },
    { type: 'GST', label: 'GST Document', value: stats.gst, icon: ShieldCheck,
      card: 'bg-[#f7f3ff] border-violet-100', box: 'bg-gradient-to-br from-violet-500 to-violet-600 text-white shadow-md shadow-violet-500/25', wave: 'text-violet-300' },
    { type: 'Other', label: 'Other Docs', value: stats.other, icon: FileText,
      card: 'bg-slate-50 border-slate-200', box: 'bg-slate-100 text-slate-600', wave: 'text-slate-300' },
  ]
  const openAdd = () => { setModalMode('add'); resetForm(); setIsModalOpen(true) }
  const filesOfDoc = (d) => (d.documentType === 'Aadhar' ? [d.aadharFront, d.aadharBack] : [d.documentFile]).filter(Boolean)
  const firstFile = (r) => docsOf(r).flatMap(filesOfDoc)[0]
  const typeTag = (t) => TYPE_TAGS[t] || 'bg-slate-100 text-slate-600 ring-slate-200'
  const fileBtn = 'inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#e3f5ef] px-2 py-0.5 text-[11px] font-semibold text-[#0f5559] transition hover:bg-[#c9ede1]'

  // One line per document: type, number and its file buttons
  const DocLines = ({ record }) => (
    <ul className="space-y-1.5">
      {docsOf(record).map((d, i) => (
        <li key={d._id || i} className="flex flex-wrap items-center gap-1.5">
          <span className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ring-1 ${typeTag(d.documentType)}`}>{docLabel(d)}</span>
          {d.documentNumber && <span className="font-mono text-xs font-semibold text-slate-600">{d.documentNumber}</span>}
          {d.documentType === 'Aadhar' ? (
            <>
              {d.aadharFront && <button type="button" onClick={() => setPreviewUrl(d.aadharFront)} className={fileBtn} title="View Front"><Eye size={12} /> Front</button>}
              {d.aadharBack && <button type="button" onClick={() => setPreviewUrl(d.aadharBack)} className={fileBtn} title="View Back"><Eye size={12} /> Back</button>}
            </>
          ) : d.documentFile && (
            <button type="button" onClick={() => setPreviewUrl(d.documentFile)} className={fileBtn} title="View file"><Eye size={12} /> View</button>
          )}
          {!filesOfDoc(d).length && <span className="text-[11px] italic text-slate-400">No file</span>}
        </li>
      ))}
    </ul>
  )

  // An upload box for one side of one document (called as a function so typing never loses focus)
  const uploadBox = (doc, side, title) => {
    const path = doc[FILE_FIELD[side]]
    const busy = uploading[`${doc.key}:${side}`]
    const input = <input type="file" accept="image/*,application/pdf" onChange={(e) => handleFileUpload(e, doc, side)} className="hidden" disabled={busy} />
    return (
      <div>
        <span className="mb-1.5 block text-xs font-semibold text-gray-700">{title}</span>
        {path ? (
          <div className="flex min-h-[52px] items-center gap-2 rounded-xl border-2 border-green-400 bg-green-50 px-3 py-2">
            <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-green-600" />
            <span className="min-w-0 flex-1 text-xs font-bold text-green-700">Uploaded</span>
            <button type="button" onClick={() => setPreviewUrl(path)} className="cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold text-[#14666b] hover:bg-white">View</button>
            <label className="cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold text-[#14666b] hover:bg-white">Change{input}</label>
            <button type="button" aria-label={`Remove ${title.toLowerCase()}`} onClick={() => updateDoc(doc.key, { [FILE_FIELD[side]]: '' })} className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-rose-600"><X className="h-4 w-4" /></button>
          </div>
        ) : (
          <label className={`flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-gray-300 bg-white px-3 py-2 transition ${busy ? 'cursor-wait' : 'cursor-pointer hover:border-teal-400 hover:bg-[#e3f5ef]'}`}>
            {busy ? (
              <><span className="h-4 w-4 animate-spin rounded-full border-2 border-teal-600/30 border-t-[#14666b]" /><span className="text-xs font-semibold text-gray-500">Uploading…</span></>
            ) : (
              <><Upload size={18} className="text-gray-400" /><span className="text-xs font-semibold text-gray-500">Click to upload</span><span className="text-[10px] text-gray-400">Image or PDF</span></>
            )}
            {input}
          </label>
        )}
      </div>
    )
  }

  return (
    <>
    <div className="relative isolate min-h-screen bg-canvas">
      {/* Waves and navbar band: same teal as the Leads page */}
      <PageWaves palette="teal" />
      <NavbarBand palette="teal" compact />
      <main className="mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8">
        <PageTopBar
          current="KYC Zone"
          scope="kyc"
          boxedMenu
          badge="count"
          divider
          className="mb-5"
          search={{ value: searchQuery, onChange: setSearchQuery, placeholder: 'Search by client name, document or vehicle number...' }}
        />

        {/* Page heading, with the document type on the right */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <span className="relative flex h-[60px] w-[60px] shrink-0 items-center justify-center sm:h-16 sm:w-16">
              <svg viewBox="0 0 64 64" aria-hidden="true" className="absolute inset-0 h-full w-full drop-shadow-[0_8px_14px_rgba(20,102,107,0.3)]">
                <defs>
                  <linearGradient id="kycHex" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#14666b" />
                    <stop offset="1" stopColor="#0f5559" />
                  </linearGradient>
                </defs>
                <path d="M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z" fill="url(#kycHex)" />
              </svg>
              <KycIcon className="relative h-7 w-7 text-white sm:h-8 sm:w-8" strokeWidth={2.2} />
            </span>
            <div className="min-w-0">
              <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">KYC Zone</h1>
              <p className="mt-0.5 text-sm text-slate-600 sm:text-[17px]">Store and find your clients' KYC documents</p>
            </div>
          </div>
          <label className="relative flex h-11 shrink-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-white/90 pl-3.5 pr-3 text-[15px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-10px_rgba(30,64,175,0.3)] transition hover:border-blue-200">
            <FileText aria-hidden="true" className="h-[18px] w-[18px] text-slate-700" />
            <span>{(DOC_TYPES.find((d) => d.value === selectedDocType) || DOC_TYPES[0]).label}</span>
            <ChevronDown aria-hidden="true" className="h-4 w-4 text-slate-600" />
            <select
              aria-label="Document type"
              value={selectedDocType}
              onChange={(e) => setSelectedDocType(e.target.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            >
              {DOC_TYPES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
          </label>
        </div>

        {/* Summary cards (National Permit card design). Click one to show only that type, again for all */}
        <div className="mb-5 grid grid-cols-1 gap-3 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-3 min-[1340px]:grid-cols-5">
          {statCards.map((c) => {
            const CardIcon = c.icon
            const active = c.type !== 'All' && selectedDocType === c.type
            return (
              <button
                key={c.type}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedDocType(active ? 'All' : c.type)}
                className={`group relative flex h-full min-h-[86px] cursor-pointer items-center gap-3 overflow-hidden rounded-2xl border px-3.5 py-3 text-left min-[1340px]:gap-2.5 min-[1340px]:px-3 2xl:gap-3 2xl:px-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)] transition duration-200 ${c.card} ${active ? 'ring-2 ring-brand ring-offset-2 ring-offset-canvas' : 'hover:-translate-y-px hover:shadow-[0_10px_24px_-14px_rgba(15,23,42,0.35)]'}`}
              >
                {/* soft wave in the bottom-right corner */}
                <svg aria-hidden="true" viewBox="0 0 160 70" preserveAspectRatio="none" className={`pointer-events-none absolute bottom-0 right-0 h-[62%] w-[58%] ${c.wave}`}>
                  <path d="M0 70 C 30 66, 45 40, 72 44 S 118 30, 132 14 S 152 2, 160 0 L160 70 Z" fill="currentColor" fillOpacity="0.25" />
                  <path d="M20 70 C 48 68, 66 52, 92 54 S 132 40, 160 22 L160 70 Z" fill="currentColor" fillOpacity="0.35" />
                </svg>
                <span className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl min-[1340px]:h-9 min-[1340px]:w-9 2xl:h-11 2xl:w-11 ${c.box}`}>
                  <CardIcon className="h-[22px] w-[22px] min-[1340px]:h-5 min-[1340px]:w-5 2xl:h-[22px] 2xl:w-[22px]" strokeWidth={2.2} />
                </span>
                <span className="relative min-w-0">
                  <span className="block text-[13px] font-semibold leading-snug text-ink">{c.label}</span>
                  <span className="mt-1 block whitespace-nowrap text-[22px] font-bold leading-none tracking-tight text-ink">{c.value}</span>
                </span>
              </button>
            )
          })}
        </div>

        {/* KYC records: same card and toolbar as Leads */}
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl">
          <div className="border-b border-slate-100 bg-white px-4 py-3.5 sm:px-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={openAdd}
                className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] bg-[#14666b] px-4 text-[13px] font-medium text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition duration-150 hover:bg-[#0f5559] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/25 focus-visible:ring-offset-2"
              >
                <Plus className="h-4 w-4" strokeWidth={2.4} />
                Add KYC
              </button>
              <p className="text-sm text-slate-600 lg:ml-auto">
                <b className="text-ink">{kycRecords.length}</b> {kycRecords.length === 1 ? 'record' : 'records'}
                {selectedDocType !== 'All' && <> · {(DOC_TYPES.find((d) => d.value === selectedDocType) || {}).label}</>}
              </p>
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="mb-4 h-10 w-10 animate-spin rounded-full border-4 border-[#14666b] border-r-transparent" />
              <span className="text-sm text-slate-400">Loading KYC records…</span>
            </div>
          ) : kycRecords.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-20 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#e3f5ef] text-[#14666b]">
                <ShieldCheck className="h-7 w-7" />
              </span>
              <p className="font-semibold text-ink">No KYC Records Found</p>
              <p className="max-w-md text-sm text-slate-500">Establish a secure records repository by uploading document credentials for your clients.</p>
              <button
                type="button"
                onClick={openAdd}
                className="mt-2 h-10 cursor-pointer rounded-[11px] bg-[#14666b] px-5 text-[13px] font-medium text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] hover:bg-[#0f5559]"
              >
                Add Your First Record
              </button>
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-[#eef2f8] text-xs font-bold uppercase tracking-wide text-ink 2xl:text-[13px]">
                      <th className="whitespace-nowrap py-4 pl-6 pr-3">Client Name</th>
                      <th className="whitespace-nowrap px-3 py-4">Vehicle Number</th>
                      <th className="whitespace-nowrap px-3 py-4">Documents</th>
                      <th className="whitespace-nowrap px-3 py-4">Remarks</th>
                      <th className="whitespace-nowrap px-3 py-4 pr-6 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {kycRecords.map((record) => (
                      <tr key={record._id} className="align-top transition-colors hover:bg-[#f6f9fd]">
                        <td className="py-4 pl-6 pr-3">
                          <span className="text-sm font-bold text-ink">{record.clientName}</span>
                          {docsOf(record).length > 1 && <span className="mt-0.5 block text-xs text-slate-500">{docsOf(record).length} documents</span>}
                        </td>
                        <td className="whitespace-nowrap px-3 py-4">
                          {record.vehicleNumber
                            ? <span className="inline-flex items-center gap-1.5 font-mono text-sm font-bold tracking-wide text-ink"><Car aria-hidden="true" className="h-4 w-4 text-slate-400" />{record.vehicleNumber}</span>
                            : <span className="text-sm text-slate-300">—</span>}
                        </td>
                        <td className="px-3 py-4">
                          <DocLines record={record} />
                        </td>
                        <td className="max-w-[220px] px-3 py-4">
                          {record.remarks ? <span className="line-clamp-2 text-sm text-slate-600">{record.remarks}</span> : <span className="text-sm text-slate-300">—</span>}
                        </td>
                        <td className="whitespace-nowrap py-4 pl-3 pr-6">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewUrl(firstFile(record))}
                              disabled={!firstFile(record)}
                              title="View document"
                              aria-label="View document"
                              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white text-blue-700 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-blue-200 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Eye className="h-[18px] w-[18px]" strokeWidth={2.2} />
                            </button>
                            <RowActionsMenu
                              size="h-9 w-9"
                              actions={[
                                { key: 'edit', label: 'Edit', icon: Edit3, onClick: () => handleEdit(record) },
                                { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => handleDelete(record._id), danger: true },
                              ]}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <ul className="space-y-3 p-3 lg:hidden">
                {kycRecords.map((record) => (
                  <li key={record._id} className="rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_26px_-18px_rgba(30,41,90,0.3)]">
                    <div className="p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-[15px] font-semibold text-ink">{record.clientName}</h3>
                          {record.vehicleNumber && <span className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs font-bold text-slate-700"><Car aria-hidden="true" className="h-3.5 w-3.5 text-slate-400" />{record.vehicleNumber}</span>}
                        </div>
                        <RowActionsMenu
                          size="h-9 w-9"
                          actions={[
                            { key: 'edit', label: 'Edit', icon: Edit3, onClick: () => handleEdit(record) },
                            { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => handleDelete(record._id), danger: true },
                          ]}
                        />
                      </div>
                      {record.remarks && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{record.remarks}</p>}
                    </div>
                    <div className="rounded-b-xl border-t border-slate-100 bg-gradient-to-r from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef] px-3.5 py-2.5">
                      <DocLines record={record} />
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </main>
    </div>
      {/* Popups sit outside the page layer so the sidebar can't cover them */}
      {/* View Document Dialog Overlay - Light Mode Lightbox */}
      {previewUrl && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="popup-surface w-full max-w-4xl bg-white border border-slate-200 rounded-3xl shadow-2xl overflow-hidden relative flex flex-col max-h-[90vh]">
            <div className="px-5 py-4 border-b border-slate-100 flex justify-between items-center gap-3 bg-gradient-to-r from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef]">
              <span className="text-base font-bold text-ink">Document Preview</span>
              <div className="flex items-center gap-2">
                <a 
                  href={`${API_URL}${previewUrl}`} 
                  download
                  className="flex h-9 items-center gap-1.5 px-3 bg-[#14666b] hover:bg-[#0f5559] text-white rounded-[10px] text-xs font-semibold shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition"
                >
                  <FileDown size={14} />
                  Download
                </a>
                <a 
                  href={`${API_URL}${previewUrl}`} 
                  target="_blank" 
                  rel="noreferrer"
                  className="flex h-9 items-center gap-1.5 px-3 border border-slate-200 bg-white hover:bg-slate-50 text-ink rounded-[10px] text-xs font-semibold transition"
                >
                  Open in New Tab
                </a>
                <button 
                  onClick={() => setPreviewUrl(null)} 
                  aria-label="Close preview"
                  className="flex h-9 w-9 items-center justify-center text-slate-500 hover:text-ink hover:bg-white rounded-full transition cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            
            <div className="flex-1 bg-[#f6f9fd] flex items-center justify-center p-6 overflow-auto">
              {previewUrl.toLowerCase().endsWith('.pdf') ? (
                <iframe 
                  src={`${API_URL}${previewUrl}`} 
                  title="PDF Document" 
                  className="w-full h-[60vh] border-0 rounded-xl"
                />
              ) : (
                <img 
                  src={`${API_URL}${previewUrl}`} 
                  alt="KYC Document Preview" 
                  className="max-w-full max-h-[60vh] object-contain rounded-xl shadow-lg border border-slate-200"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Add / Edit KYC Modal ── */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-2 md:p-4 bg-black/60 backdrop-blur-sm">
          <div className="popup-surface bg-white rounded-xl md:rounded-2xl shadow-2xl max-w-2xl w-full max-h-[95vh] overflow-hidden flex flex-col">

            {/* Gradient Header */}
            <div className="bg-gradient-to-r from-[#14666b] to-[#0f5559] p-3 md:p-4 text-white flex-shrink-0">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg md:text-xl font-bold">
                    {modalMode === 'add' ? 'Store Client KYC' : 'Edit KYC Record'}
                  </h2>
                  <p className="text-teal-50/90 text-xs mt-0.5">
                    {modalMode === 'add'
                      ? 'Add a new verified document record for your client.'
                      : 'Update the details of the existing KYC record.'}
                  </p>
                </div>
                <button
                  onClick={() => setIsModalOpen(false)}
                  className="text-white hover:bg-white/20 rounded-lg p-1.5 md:p-2 transition cursor-pointer flex-shrink-0"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Form Body */}
            <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
              <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-5">

                {/* Section 1 — Client Information */}
                <div className="bg-gradient-to-r from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef] border border-slate-200 rounded-xl p-4 md:p-5">
                  <h3 className="text-sm md:text-base font-bold text-ink mb-4 flex items-center gap-2">
                    <span className="bg-[#14666b] text-white w-6 h-6 rounded-full flex items-center justify-center text-xs font-black">1</span>
                    Client Information
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="kyc-client" className="block text-xs font-semibold text-gray-700 mb-1.5">
                        Client Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        id="kyc-client"
                        type="text"
                        required
                        placeholder="Enter client's full name"
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-600/30 focus:border-transparent bg-white text-gray-800 placeholder-gray-400 font-medium transition"
                      />
                    </div>
                    <div>
                      <label htmlFor="kyc-vehicle" className="block text-xs font-semibold text-gray-700 mb-1.5">
                        Vehicle Number <span className="font-normal text-gray-400">(optional)</span>
                      </label>
                      <input
                        id="kyc-vehicle"
                        type="text"
                        placeholder="e.g. CG04AB1234"
                        value={vehicleNumber}
                        onChange={(e) => setVehicleNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
                        className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-600/30 focus:border-transparent bg-white text-gray-800 placeholder-gray-400 font-medium font-mono uppercase tracking-wide transition"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 2 — Documents: as many as the client or vehicle has */}
                <div className="bg-gradient-to-r from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef] border border-slate-200 rounded-xl p-4 md:p-5">
                  <h3 className="text-sm md:text-base font-bold text-ink mb-4 flex items-center gap-2">
                    <span className="bg-[#14666b] text-white w-6 h-6 rounded-full flex items-center justify-center text-xs font-black">2</span>
                    Documents
                    <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-[#14666b] ring-1 ring-teal-200">{documents.length}</span>
                  </h3>

                  <div className="space-y-3">
                    {documents.map((doc, i) => (
                      <div key={doc.key} data-kyc-doc className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-4">
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <span className="text-[13px] font-bold text-ink">Document {i + 1}</span>
                          {documents.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeDoc(doc.key)}
                              aria-label={`Remove document ${i + 1}`}
                              className="flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                            >
                              <Trash2 size={14} /> Remove
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          <div>
                            <label htmlFor={`${doc.key}-type`} className="block text-xs font-semibold text-gray-700 mb-1.5">Document Type</label>
                            <select
                              id={`${doc.key}-type`}
                              value={doc.documentType}
                              onChange={(e) => changeDocType(doc, e.target.value)}
                              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-600/30 focus:border-transparent bg-white text-gray-800 font-medium transition cursor-pointer"
                            >
                              {Object.entries(DOC_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                            </select>
                          </div>
                          {doc.documentType !== 'DriverPhoto' && <div>
                            <label htmlFor={`${doc.key}-number`} className="block text-xs font-semibold text-gray-700 mb-1.5">Document Number</label>
                            <input
                              id={`${doc.key}-number`}
                              type="text"
                              placeholder={NUMBER_HINTS[doc.documentType]}
                              value={doc.documentNumber}
                              onChange={(e) => updateDoc(doc.key, { documentNumber: e.target.value })}
                              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-600/30 focus:border-transparent bg-white text-gray-800 placeholder-gray-400 font-medium font-mono transition"
                            />
                          </div>}
                          {doc.documentType === 'Other' && (
                            <div className="md:col-span-2">
                              <label htmlFor={`${doc.key}-name`} className="block text-xs font-semibold text-gray-700 mb-1.5">Document Name</label>
                              <input
                                id={`${doc.key}-name`}
                                type="text"
                                maxLength={60}
                                placeholder="e.g. Voter ID, Passport, RC, Driving Licence"
                                value={doc.name}
                                onChange={(e) => updateDoc(doc.key, { name: e.target.value })}
                                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-600/30 focus:border-transparent bg-white text-gray-800 placeholder-gray-400 font-medium transition"
                              />
                            </div>
                          )}
                          {doc.documentType === 'Aadhar' ? (
                            <>
                              {uploadBox(doc, 'front', 'Front Side')}
                              {uploadBox(doc, 'back', 'Back Side')}
                            </>
                          ) : (
                            <div className="md:col-span-2">{uploadBox(doc, 'file', `${docLabel(doc)} File`)}</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={addDoc}
                    disabled={documents.length >= 20}
                    className="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-teal-300 bg-white/70 py-2.5 text-sm font-semibold text-[#14666b] transition hover:border-teal-400 hover:bg-[#e3f5ef] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2.4} />
                    Add another document
                  </button>
                </div>

                {/* Remarks */}
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1.5">Remarks / Notes</label>
                  <textarea
                    rows={3}
                    placeholder="Additional information about this client's document..."
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-600/30 focus:border-transparent bg-white text-gray-800 placeholder-gray-400 font-medium text-sm transition resize-none"
                  />
                </div>
              </div>

              {/* Sticky Footer */}
              <div className="flex gap-3 p-4 md:p-5 border-t border-gray-200 bg-white flex-shrink-0">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-3 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-xl font-bold text-sm transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="disabled:opacity-60 flex-1 py-3 bg-[#14666b] hover:bg-[#0f5559] text-white rounded-xl font-bold text-sm shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition-all active:scale-95 cursor-pointer"
                >
                  {modalMode === 'add' ? '✓ Save KYC Record' : '✓ Update Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  )
}

export default KycZone

