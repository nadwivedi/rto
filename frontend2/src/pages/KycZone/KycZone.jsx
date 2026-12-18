import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { 
  Plus, ShieldCheck, FileText,
  Trash2, Edit3, Eye, Upload,
  FileCheck, Layers, FileDown, ChevronDown, X, Car
} from 'lucide-react'
import { PageWaves, NavbarBand } from '../../components/Waves'
import PageTopBar from '../../layout/PageTopBar'
import RowActionsMenu from '../../components/RowActionsMenu'
import { navSections } from '../../layout/navConfig'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

// The sidebar's own KYC Zone icon, used in the heading
const KycIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/kyc').icon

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
  const [documentType, setDocumentType] = useState('Aadhar')
  const [documentNumber, setDocumentNumber] = useState('')
  const [vehicleNumber, setVehicleNumber] = useState('')
  const [aadharFront, setAadharFront] = useState('')
  const [aadharBack, setAadharBack] = useState('')
  const [documentFile, setDocumentFile] = useState('')
  const [remarks, setRemarks] = useState('')
  
  // File upload previews/loading
  const [uploadingFront, setUploadingFront] = useState(false)
  const [uploadingBack, setUploadingBack] = useState(false)
  const [uploadingFile, setUploadingFile] = useState(false)

  const [previewUrl, setPreviewUrl] = useState(null)

  useEffect(() => {
    fetchKycRecords()
  }, [searchQuery, selectedDocType])

  useEffect(() => {
    if (!isModalOpen) return

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsModalOpen(false)
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isModalOpen])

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
        const total = records.length
        const aadhar = records.filter(r => r.documentType === 'Aadhar').length
        const pan = records.filter(r => r.documentType === 'PAN').length
        const gst = records.filter(r => r.documentType === 'GST').length
        const other = records.filter(r => r.documentType === 'Other').length
        
        setStats({ total, aadhar, pan, gst, other })
      }
    } catch (error) {
      console.error('Error fetching KYC records:', error)
      toast.error('Failed to load KYC records')
    } finally {
      setLoading(false)
    }
  }

  const handleFileUpload = async (e, field) => {
    const file = e.target.files[0]
    if (!file) return

    const reader = new FileReader()
    reader.onloadstart = () => {
      if (field === 'front') setUploadingFront(true)
      if (field === 'back') setUploadingBack(true)
      if (field === 'file') setUploadingFile(true)
    }

    reader.onloadend = async () => {
      try {
        const base64Data = reader.result
        const payload = {
          imageData: base64Data,
          clientName: clientName || 'Unnamed Client',
          documentType,
          side: field
        }

        const response = await axios.post(`${API_URL}/api/upload/kyc-document`, payload, { withCredentials: true })
        if (response.data.success) {
          const filePath = response.data.data.path
          if (field === 'front') setAadharFront(filePath)
          if (field === 'back') setAadharBack(filePath)
          if (field === 'file') setDocumentFile(filePath)
          toast.success('Document uploaded successfully!')
        }
      } catch (error) {
        console.error('Upload failed:', error)
        toast.error('Document upload failed')
      } finally {
        setUploadingFront(false)
        setUploadingBack(false)
        setUploadingFile(false)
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

    try {
      const payload = {
        clientName,
        documentType,
        documentNumber,
        vehicleNumber,
        aadharFront: documentType === 'Aadhar' ? aadharFront : '',
        aadharBack: documentType === 'Aadhar' ? aadharBack : '',
        documentFile: documentType !== 'Aadhar' ? documentFile : '',
        remarks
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
      toast.error('Failed to save KYC record')
    }
  }

  const handleEdit = (record) => {
    setModalMode('edit')
    setCurrentRecordId(record._id)
    setClientName(record.clientName)
    setDocumentType(record.documentType)
    setDocumentNumber(record.documentNumber || '')
    setVehicleNumber(record.vehicleNumber || '')
    setAadharFront(record.aadharFront || '')
    setAadharBack(record.aadharBack || '')
    setDocumentFile(record.documentFile || '')
    setRemarks(record.remarks || '')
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
    setDocumentType('Aadhar')
    setDocumentNumber('')
    setVehicleNumber('')
    setAadharFront('')
    setAadharBack('')
    setDocumentFile('')
    setRemarks('')
    setCurrentRecordId(null)
  }

  // KYC document type (dropdown next to the heading and the clickable cards)
  const DOC_TYPES = [
    { value: 'All', label: 'All Documents' },
    { value: 'Aadhar', label: 'Aadhar Card' },
    { value: 'PAN', label: 'PAN Card' },
    { value: 'GST', label: 'GST Document' },
    { value: 'Other', label: 'Other Docs' },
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
  const firstFile = (r) => (r.documentType === 'Aadhar' ? r.aadharFront || r.aadharBack : r.documentFile)
  const typeTag = (t) => (t === 'Aadhar' ? 'bg-teal-50 text-teal-700 ring-teal-100' : t === 'PAN' ? 'bg-orange-50 text-orange-700 ring-orange-100' : t === 'GST' ? 'bg-pink-50 text-pink-700 ring-pink-100' : 'bg-slate-100 text-slate-600 ring-slate-200')
  const fileBtn = 'inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#e3f5ef] px-2.5 py-1 text-xs font-semibold text-[#0f5559] transition hover:bg-[#c9ede1]'

  // The file buttons for a record: Aadhar front/back, or the single document
  const FileButtons = ({ record }) => (
    record.documentType === 'Aadhar' ? (
      <>
        {record.aadharFront ? (
          <button type="button" onClick={() => setPreviewUrl(record.aadharFront)} className={fileBtn} title="View Front"><Eye size={13} /> Front</button>
        ) : <span className="text-xs italic text-slate-400">No Front</span>}
        {record.aadharBack ? (
          <button type="button" onClick={() => setPreviewUrl(record.aadharBack)} className={fileBtn} title="View Back"><Eye size={13} /> Back</button>
        ) : <span className="text-xs italic text-slate-400">No Back</span>}
      </>
    ) : record.documentFile ? (
      <button type="button" onClick={() => setPreviewUrl(record.documentFile)} className={fileBtn} title="View Document"><Eye size={13} /> View File</button>
    ) : <span className="text-xs italic text-slate-400">No file</span>
  )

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
                      <th className="whitespace-nowrap px-3 py-4">Document Type</th>
                      <th className="whitespace-nowrap px-3 py-4">Document Number</th>
                      <th className="whitespace-nowrap px-3 py-4">Vehicle Number</th>
                      <th className="whitespace-nowrap px-3 py-4">Preview</th>
                      <th className="whitespace-nowrap px-3 py-4">Remarks</th>
                      <th className="whitespace-nowrap px-3 py-4 pr-6 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {kycRecords.map((record) => (
                      <tr key={record._id} className="transition-colors hover:bg-[#f6f9fd]">
                        <td className="py-4 pl-6 pr-3">
                          <span className="text-sm font-bold text-ink">{record.clientName}</span>
                        </td>
                        <td className="px-3 py-4">
                          <span className={`inline-block rounded-lg px-2.5 py-1 text-xs font-semibold ring-1 ${typeTag(record.documentType)}`}>{record.documentType}</span>
                        </td>
                        <td className="px-3 py-4">
                          <span className="font-mono text-sm font-semibold text-slate-700">{record.documentNumber || '—'}</span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-4">
                          {record.vehicleNumber
                            ? <span className="inline-flex items-center gap-1.5 font-mono text-sm font-bold tracking-wide text-ink"><Car aria-hidden="true" className="h-4 w-4 text-slate-400" />{record.vehicleNumber}</span>
                            : <span className="text-sm text-slate-300">—</span>}
                        </td>
                        <td className="px-3 py-4">
                          <div className="flex items-center gap-1.5"><FileButtons record={record} /></div>
                        </td>
                        <td className="max-w-[220px] px-3 py-4">
                          {record.remarks ? <span className="line-clamp-1 text-sm text-slate-600">{record.remarks}</span> : <span className="text-sm text-slate-300">—</span>}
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
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold ring-1 ${typeTag(record.documentType)}`}>{record.documentType}</span>
                            {record.documentNumber && <span className="font-mono text-xs font-semibold text-slate-500">{record.documentNumber}</span>}
                            {record.vehicleNumber && <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-slate-700"><Car aria-hidden="true" className="h-3.5 w-3.5 text-slate-400" />{record.vehicleNumber}</span>}
                          </div>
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
                    <div className="flex flex-wrap items-center gap-1.5 rounded-b-xl border-t border-slate-100 bg-gradient-to-r from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef] px-3.5 py-2">
                      <FileButtons record={record} />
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
                      <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                        Client Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Enter client's full name"
                        value={clientName}
                        onChange={(e) => setClientName(e.target.value)}
                        className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-600/30 focus:border-transparent bg-white text-gray-800 placeholder-gray-400 font-medium transition"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                        Vehicle Number <span className="font-normal text-gray-400">(optional)</span>
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. CG04AB1234"
                        value={vehicleNumber}
                        onChange={(e) => setVehicleNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
                        className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-600/30 focus:border-transparent bg-white text-gray-800 placeholder-gray-400 font-medium font-mono uppercase tracking-wide transition"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1.5">Document Type</label>
                      <select
                        value={documentType}
                        onChange={(e) => { setDocumentType(e.target.value); resetFormFiles() }}
                        className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-600/30 focus:border-transparent bg-white text-gray-800 font-medium transition cursor-pointer"
                      >
                        <option value="Aadhar">Aadhar Card</option>
                        <option value="PAN">PAN Card</option>
                        <option value="GST">GST Document</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1.5">Document Number</label>
                      <input
                        type="text"
                        placeholder="e.g. 1234 5678 9012"
                        value={documentNumber}
                        onChange={(e) => setDocumentNumber(e.target.value)}
                        className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-teal-600/30 focus:border-transparent bg-white text-gray-800 placeholder-gray-400 font-medium font-mono transition"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 2 — Document Upload */}
                <div className="bg-gradient-to-r from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef] border border-slate-200 rounded-xl p-4 md:p-5">
                  <h3 className="text-sm md:text-base font-bold text-ink mb-4 flex items-center gap-2">
                    <span className="bg-[#14666b] text-white w-6 h-6 rounded-full flex items-center justify-center text-xs font-black">2</span>
                    Document Upload
                  </h3>

                  {documentType === 'Aadhar' ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Front */}
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-2">Aadhar — Front Side</label>
                        <label className={`flex flex-col items-center justify-center gap-2 w-full border-2 border-dashed rounded-xl p-4 cursor-pointer transition-all ${aadharFront ? 'border-green-400 bg-green-50' : 'border-gray-300 bg-white hover:border-teal-400 hover:bg-[#e3f5ef]'}`}>
                          {uploadingFront ? (
                            <div className="w-5 h-5 border-2 border-teal-600/30 border-t-[#14666b] rounded-full animate-spin" />
                          ) : aadharFront ? (
                            <>
                              <svg className="w-7 h-7 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                              </svg>
                              <span className="text-xs font-bold text-green-700">Front Uploaded ✓</span>
                            </>
                          ) : (
                            <>
                              <Upload size={22} className="text-gray-400" />
                              <span className="text-xs font-semibold text-gray-500">Click to upload front</span>
                              <span className="text-[10px] text-gray-400">Image or PDF</span>
                            </>
                          )}
                          <input type="file" accept="image/*,application/pdf" onChange={(e) => handleFileUpload(e, 'front')} className="hidden" />
                        </label>
                      </div>
                      {/* Back */}
                      <div>
                        <label className="block text-xs font-semibold text-gray-700 mb-2">Aadhar — Back Side</label>
                        <label className={`flex flex-col items-center justify-center gap-2 w-full border-2 border-dashed rounded-xl p-4 cursor-pointer transition-all ${aadharBack ? 'border-green-400 bg-green-50' : 'border-gray-300 bg-white hover:border-teal-400 hover:bg-[#e3f5ef]'}`}>
                          {uploadingBack ? (
                            <div className="w-5 h-5 border-2 border-teal-600/30 border-t-[#14666b] rounded-full animate-spin" />
                          ) : aadharBack ? (
                            <>
                              <svg className="w-7 h-7 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                              </svg>
                              <span className="text-xs font-bold text-green-700">Back Uploaded ✓</span>
                            </>
                          ) : (
                            <>
                              <Upload size={22} className="text-gray-400" />
                              <span className="text-xs font-semibold text-gray-500">Click to upload back</span>
                              <span className="text-[10px] text-gray-400">Image or PDF</span>
                            </>
                          )}
                          <input type="file" accept="image/*,application/pdf" onChange={(e) => handleFileUpload(e, 'back')} className="hidden" />
                        </label>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-2">
                        {documentType} Document <span className="text-gray-400">(Image or PDF)</span>
                      </label>
                      <label className={`flex flex-col items-center justify-center gap-3 w-full border-2 border-dashed rounded-xl p-6 cursor-pointer transition-all ${documentFile ? 'border-green-400 bg-green-50' : 'border-gray-300 bg-white hover:border-teal-400 hover:bg-[#e3f5ef]'}`}>
                        {uploadingFile ? (
                          <div className="w-6 h-6 border-2 border-teal-600/30 border-t-[#14666b] rounded-full animate-spin" />
                        ) : documentFile ? (
                          <>
                            <svg className="w-8 h-8 text-green-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                            <span className="text-sm font-bold text-green-700">Document Uploaded ✓</span>
                          </>
                        ) : (
                          <>
                            <Upload size={26} className="text-gray-400" />
                            <span className="text-sm font-semibold text-gray-500">Click to upload {documentType} document</span>
                            <span className="text-xs text-gray-400">Supports: JPG, PNG, PDF</span>
                          </>
                        )}
                        <input type="file" accept="image/*,application/pdf" onChange={(e) => handleFileUpload(e, 'file')} className="hidden" />
                      </label>
                    </div>
                  )}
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
                  className="flex-1 py-3 bg-[#14666b] hover:bg-[#0f5559] text-white rounded-xl font-bold text-sm shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition-all active:scale-95 cursor-pointer"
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

  function resetFormFiles() {
    setAadharFront('')
    setAadharBack('')
    setDocumentFile('')
  }
}

export default KycZone

