import { useState, useEffect, useRef } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { handleDateBlur, handleSmartDateInput } from '../../../utils/dateFormatter'
import { PERIOD_INVALID, amountInput, normalizeTypedDate, parseDMY, periodEnd, periodLabel } from '../../../utils/taxPeriod'

// Teal compact popup look (same as Add Fitness): field styles and numbered section heading
const labelCls = 'block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'
const inputCls = (_ring, error = false) =>
  `w-full px-3.5 py-2.5 border rounded-[11px] text-sm md:text-base text-gray-800 placeholder:text-gray-400 bg-white focus:outline-none focus:ring-4 ${error ? 'border-red-400 bg-red-50 focus:ring-red-500/10 focus:border-red-500' : 'border-slate-200 focus:ring-[#14666b]/10 focus:border-[#14666b]'}`
const SectionTitle = ({ n, children, right }) => (
  <div className='-mx-4 -mt-4 mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5'>
    <h3 className='flex items-center gap-3 text-sm font-bold text-slate-800 md:text-[17px]'>
      <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>{n}</span>
      {children}
    </h3>
    {right}
  </div>
)

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

// Vehicle Registration search returns registrationNumber, and partyId as a populated party
const plateOf = (v) => v.registrationNumber || v.vehicleNumber || ''
const partyIdOf = (v) => (v.partyId && typeof v.partyId === 'object' ? v.partyId._id : v.partyId) || ''

const emptyForm = (vehicleNumber = '', ownerName = '', mobileNumber = '') => ({
  date: '', vehicleNumber, ownerName, mobileNumber, partyId: '',
  totalAmount: '', paidAmount: '', taxFrom: '', taxTo: '', remarks: ''
})

const AddGreenTaxModal = ({ isOpen, onClose, onSubmit, initialData, isEditMode = false, prefilledVehicleNumber = '', prefilledOwnerName = '', prefilledMobileNumber = '' }) => {
  const [fetchingVehicle, setFetchingVehicle] = useState(false)
  const [vehicleError, setVehicleError] = useState('')
  const [dateError, setDateError] = useState({ date: '', taxFrom: '', taxTo: '' })
  const [vehicleValidation, setVehicleValidation] = useState({ isValid: false, message: '' })
  const [vehicleMatches, setVehicleMatches] = useState([])
  const [showVehicleDropdown, setShowVehicleDropdown] = useState(false)
  const [selectedDropdownIndex, setSelectedDropdownIndex] = useState(0)
  const dropdownItemRefs = useRef([])
  const formRef = useRef(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [uploadingDoc, setUploadingDoc] = useState(false)

  const [formData, setFormData] = useState(() => emptyForm(prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber))
  const [greenTaxDocument, setGreenTaxDocument] = useState('')
  const [docPreview, setDocPreview] = useState(null)

  const total = parseFloat(formData.totalAmount) || 0
  const paid = parseFloat(formData.paidAmount) || 0
  const balance = Math.max(0, total - paid)
  const paidExceedsTotal = paid > total && total > 0
  const period = periodLabel(formData.taxFrom, formData.taxTo)

  useEffect(() => {
    if (!isOpen && !isEditMode) {
      setFormData(emptyForm(prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber))
      setGreenTaxDocument('')
      setDocPreview(null)
      setDateError({ date: '', taxFrom: '', taxTo: '' })
      setVehicleError('')
      setFetchingVehicle(false)
      setVehicleMatches([])
      setShowVehicleDropdown(false)
      setSelectedDropdownIndex(0)
      setVehicleValidation({ isValid: false, message: '' })
    }
  }, [isOpen, prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber, isEditMode])

  useEffect(() => {
    if (isOpen && isEditMode && initialData) {
      setFormData({
        date: initialData.date || '',
        vehicleNumber: initialData.vehicleNumber || '',
        ownerName: initialData.ownerName || '',
        mobileNumber: initialData.mobileNumber || '',
        partyId: partyIdOf(initialData),
        totalAmount: initialData.totalAmount ? String(initialData.totalAmount) : '',
        paidAmount: initialData.paidAmount ? String(initialData.paidAmount) : '',
        taxFrom: initialData.taxFrom || '',
        taxTo: initialData.taxTo || '',
        remarks: initialData.remarks || ''
      })
      // The saved vehicle is already chosen: don't search it again on open
      if (initialData.vehicleNumber) setVehicleValidation({ isValid: true, message: 'Saved vehicle' })
      if (initialData.greenTaxDocument) setGreenTaxDocument(initialData.greenTaxDocument)
    }
  }, [isOpen, isEditMode, initialData])

  useEffect(() => {
    if (isOpen && (prefilledVehicleNumber || prefilledOwnerName || prefilledMobileNumber)) {
      setFormData(prev => ({ ...prev, vehicleNumber: prefilledVehicleNumber, ownerName: prefilledOwnerName, mobileNumber: prefilledMobileNumber }))
      if (prefilledVehicleNumber) setVehicleValidation({ isValid: true, message: 'Vehicle number prefilled' })
    }
  }, [isOpen, prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showVehicleDropdown) setShowVehicleDropdown(false)
        else onClose()
      }
      // Ctrl+Enter saves, like Add Fitness
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        formRef.current?.requestSubmit()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose, showVehicleDropdown])

  // Look the vehicle up in Vehicle Registration as it is typed, to fill owner and mobile
  useEffect(() => {
    const fetchVehicleDetails = async () => {
      const searchInput = formData.vehicleNumber.trim()
      setFetchingVehicle(true); setVehicleError('')
      try {
        const response = await axios.get(`${API_URL}/api/vehicle-registrations/search/${searchInput}`, { withCredentials: true })
        if (response.data.success) {
          if (response.data.multiple) {
            setVehicleMatches(response.data.data || [])
            setShowVehicleDropdown(true)
            setSelectedDropdownIndex(0)
          } else {
            const vehicle = response.data.data
            setFormData(prev => ({
              ...prev, ownerName: vehicle.ownerName || prev.ownerName, mobileNumber: vehicle.mobileNumber || prev.mobileNumber,
              partyId: partyIdOf(vehicle) || prev.partyId
            }))
            setVehicleMatches([]); setShowVehicleDropdown(false)
            setVehicleValidation({ isValid: true, message: 'Vehicle found — owner details filled' })
          }
        }
      } catch (e) {
        if (e.response?.status === 404) {
          setVehicleError('Vehicle not found. You can still enter details manually.')
          setVehicleMatches([]); setShowVehicleDropdown(false)
        } else { setVehicleError('Error searching vehicle') }
      } finally { setFetchingVehicle(false) }
    }
    if (formData.vehicleNumber.trim().length < 4) {
      setVehicleError(''); setVehicleMatches([]); setShowVehicleDropdown(false); setSelectedDropdownIndex(0)
      return
    }
    if (!vehicleValidation.isValid) {
      const timer = setTimeout(fetchVehicleDetails, 300)
      return () => clearTimeout(timer)
    }
  }, [formData.vehicleNumber]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    dropdownItemRefs.current[selectedDropdownIndex]?.scrollIntoView({ block: 'nearest' })
  }, [selectedDropdownIndex])

  const handleSelectVehicle = (vehicle) => {
    setFormData(prev => ({
      ...prev, vehicleNumber: plateOf(vehicle) || prev.vehicleNumber, ownerName: vehicle.ownerName || prev.ownerName,
      mobileNumber: vehicle.mobileNumber || prev.mobileNumber, partyId: partyIdOf(vehicle) || prev.partyId
    }))
    setVehicleMatches([]); setShowVehicleDropdown(false)
    setVehicleValidation({ isValid: true, message: 'Vehicle selected — owner details filled' })
    setVehicleError('')
  }

  const onVehicleKeyDown = (e) => {
    if (!showVehicleDropdown || !vehicleMatches.length) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelectedDropdownIndex(i => Math.min(i + 1, vehicleMatches.length - 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSelectedDropdownIndex(i => Math.max(i - 1, 0)) }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); handleSelectVehicle(vehicleMatches[selectedDropdownIndex]) }
  }

  const setField = (field) => (e) => setFormData(prev => ({ ...prev, [field]: e.target.value }))

  const onDateChange = (e) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: handleSmartDateInput(value, prev[name]) }))
    setDateError(prev => ({ ...prev, [name]: '' }))
  }
  const onDateBlur = (e) => {
    handleDateBlur(e, setFormData)
    const { name, value } = e.target
    setDateError(prev => ({ ...prev, [name]: value && !parseDMY(normalizeTypedDate(value)) ? 'Enter a valid date (DD-MM-YYYY)' : '' }))
  }

  const setPeriod = (months) => {
    const to = periodEnd(formData.taxFrom, months)
    if (!to) return toast.error('Enter Tax From first')
    setFormData(prev => ({ ...prev, taxTo: to }))
    setDateError(prev => ({ ...prev, taxTo: '' }))
  }

  const handleDocUpload = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 12 * 1024 * 1024) return toast.error('File size exceeds 12MB limit')
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)) {
      return toast.error('Only JPG, PNG, WebP, and PDF formats are accepted')
    }
    const reader = new FileReader()
    reader.onload = async (event) => {
      const base64Data = event.target.result
      setDocPreview(base64Data)
      setUploadingDoc(true)
      try {
        const response = await axios.post(`${API_URL}/api/upload/green-tax-document`,
          { imageData: base64Data, vehicleNumber: formData.vehicleNumber },
          { withCredentials: true }
        )
        if (response.data.success) {
          setGreenTaxDocument(response.data.data.path)
          toast.success('Document uploaded successfully')
        }
      } catch {
        toast.error('Failed to upload document')
        setDocPreview(null)
      } finally { setUploadingDoc(false) }
    }
    reader.readAsDataURL(file)
  }

  const handleRemoveDoc = () => {
    setGreenTaxDocument('')
    setDocPreview(null)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!formData.vehicleNumber.trim()) return toast.error('Vehicle number is required')
    if (!formData.taxFrom.trim() || !formData.taxTo.trim()) return toast.error('Green tax period (from/to) is required')
    if (!parseDMY(formData.taxFrom) || !parseDMY(formData.taxTo)) return toast.error('Enter valid Tax From and Tax To dates (DD-MM-YYYY)')
    if (parseDMY(formData.taxTo) < parseDMY(formData.taxFrom)) return toast.error('Tax To cannot be before Tax From')
    if (paidExceedsTotal) return toast.error('Paid amount cannot exceed total amount')

    setIsSubmitting(true)
    try {
      const payload = {
        vehicleNumber: formData.vehicleNumber.toUpperCase(),
        ownerName: formData.ownerName,
        mobileNumber: formData.mobileNumber,
        date: formData.date,
        partyId: formData.partyId || undefined,
        totalAmount: total,
        paidAmount: paid,
        balanceAmount: balance,
        taxFrom: formData.taxFrom,
        taxTo: formData.taxTo,
        greenTaxDocument: greenTaxDocument || undefined,
        remarks: formData.remarks
      }
      const response = isEditMode && initialData?._id
        ? await axios.put(`${API_URL}/api/green-tax/${initialData._id}`, payload, { withCredentials: true })
        : await axios.post(`${API_URL}/api/green-tax`, payload, { withCredentials: true })

      if (response.data.success) {
        toast.success(response.data.message || `Green tax record ${isEditMode ? 'updated' : 'created'} successfully`)
        onSubmit && onSubmit()
        onClose()
      } else {
        toast.error(response.data.message || 'Failed to save green tax record')
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to save green tax record')
    } finally { setIsSubmitting(false) }
  }

  if (!isOpen) return null

  const docUrl = greenTaxDocument
    ? (greenTaxDocument.startsWith('http') ? greenTaxDocument : `${API_URL}${greenTaxDocument}`)
    : ''
  // New upload: its preview; saved record: the stored image (PDFs show an icon)
  const thumb = docPreview
    ? (docPreview.startsWith('data:image') ? docPreview : null)
    : (docUrl && !/\.pdf($|\?)/i.test(docUrl) ? docUrl : null)

  return (
    <div className='fixed inset-0 bg-black/60 z-[70] flex items-center justify-center p-3 md:p-6'>
      <div className='bg-white rounded-2xl shadow-[0_24px_60px_-20px_rgba(15,23,42,0.45)] ring-1 ring-slate-900/5 w-[720px] max-w-[90vw] max-h-[94vh] overflow-hidden flex flex-col'>
        {/* Header */}
        <div className='relative shrink-0 overflow-hidden bg-gradient-to-r from-[#0f5559] via-[#14666b] to-[#1d8a84] px-4 py-3 text-white shadow-[0_8px_20px_-12px_rgba(15,85,89,0.7)] md:px-5 md:py-4'>
          <svg aria-hidden='true' viewBox='0 0 160 70' preserveAspectRatio='none' className='pointer-events-none absolute bottom-0 right-0 h-full w-1/2 text-white'>
            <path d='M0 70 C 30 66, 45 40, 72 44 S 118 30, 132 14 S 152 2, 160 0 L160 70 Z' fill='currentColor' fillOpacity='0.06' />
            <path d='M20 70 C 48 68, 66 52, 92 54 S 132 40, 160 22 L160 70 Z' fill='currentColor' fillOpacity='0.08' />
          </svg>
          <div className='relative flex flex-wrap items-center justify-between gap-x-3 gap-y-2'>
            <div className='flex min-w-[200px] flex-1 items-center gap-2.5 md:gap-3.5'>
              <div className='flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25 md:h-11 md:w-11'>
                <svg className='h-[18px] w-[18px] md:h-6 md:w-6' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M5 19c7 0 14-5 14-14-9 0-14 6-14 14zm0 0l7-7' />
                </svg>
              </div>
              <div className='min-w-0'>
                <h2 className='truncate text-[15px] font-bold tracking-tight md:text-xl'>{isEditMode ? 'Edit Green Tax' : 'Add New Green Tax'}</h2>
                <p className='mt-0.5 hidden text-xs text-white/75 sm:block md:text-[13px]'>
                  {isEditMode ? 'Update the green tax record.' : 'Enter the vehicle, tax period and payment details.'}
                </p>
              </div>
            </div>
            <button type='button' onClick={onClose} aria-label='Close' className='ml-auto flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-white/90 ring-1 ring-white/25 transition-all duration-200 hover:bg-white/20 hover:text-white md:h-10 md:w-10'>
              <svg className='h-4 w-4 md:h-5 md:w-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M6 18L18 6M6 6l12 12' />
              </svg>
            </button>
          </div>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} className='flex min-h-0 flex-1 flex-col overflow-hidden'>
          <div className='min-h-0 flex-1 overflow-y-auto p-4 md:p-5 space-y-4 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#9fd8cb] hover:[&::-webkit-scrollbar-thumb]:bg-[#5fa9a6]'>
            {/* Section 1: Vehicle & owner */}
            <div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <SectionTitle n='1' color='bg-[#14666b]'>Vehicle &amp; Owner Details</SectionTitle>
              <div className='grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4'>
                <div className='relative'>
                  <label className={labelCls}>Vehicle Number <span className='text-red-500'>*</span></label>
                  <div className='relative'>
                    <input
                      type='text' placeholder='e.g. CG04AB1234' autoComplete='off' autoFocus={!isEditMode && !prefilledVehicleNumber}
                      value={formData.vehicleNumber}
                      onChange={(e) => { setFormData(prev => ({ ...prev, vehicleNumber: e.target.value.toUpperCase().replace(/\s+/g, '') })); setVehicleValidation({ isValid: false, message: '' }) }}
                      onKeyDown={onVehicleKeyDown}
                      className={`${inputCls('focus:ring-[#14666b]', Boolean(vehicleError) && !vehicleError.startsWith('Vehicle not found'))} pr-9 font-mono font-bold uppercase tracking-wider ${vehicleValidation.isValid ? '!border-green-500' : ''}`}
                    />
                    <span className='pointer-events-none absolute right-3 top-1/2 -translate-y-1/2'>
                      {fetchingVehicle
                        ? <span className='block w-4 h-4 border-2 border-[#14666b] border-t-transparent rounded-full animate-spin' />
                        : vehicleValidation.isValid && <svg className='w-5 h-5 text-green-600' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2.5} d='M5 13l4 4L19 7' /></svg>}
                    </span>
                  </div>
                  {vehicleError && <p className={`text-xs mt-1 font-semibold ${vehicleError.startsWith('Vehicle not found') ? 'text-amber-600' : 'text-red-600'}`}>{vehicleError}</p>}
                  {vehicleValidation.isValid && vehicleValidation.message !== 'Saved vehicle' && <p className='text-xs mt-1 font-semibold text-green-600'>✓ {vehicleValidation.message}</p>}
                  {showVehicleDropdown && vehicleMatches.length > 0 && (
                    <div className='absolute z-50 w-full mt-1 bg-white border border-[#c9ede1] rounded-lg shadow-xl max-h-56 overflow-y-auto'>
                      <p className='sticky top-0 bg-[#eef8f5] px-3 py-1.5 text-[11px] font-semibold text-[#0f5559]'>{vehicleMatches.length} vehicles match · ↑↓ and Enter to pick</p>
                      {vehicleMatches.map((v, idx) => (
                        <button key={v._id} type='button' ref={el => { dropdownItemRefs.current[idx] = el }}
                          onMouseEnter={() => setSelectedDropdownIndex(idx)}
                          onClick={() => handleSelectVehicle(v)}
                          className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition ${idx === selectedDropdownIndex ? 'bg-[#eef8f5]' : 'hover:bg-gray-50'}`}
                        >
                          <span className='font-mono font-bold text-gray-800'>{plateOf(v)}</span>
                          <span className='truncate text-xs text-gray-500'>{v.ownerName || 'N/A'}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <label className={labelCls}>Date of Work</label>
                  <input type='text' name='date' placeholder='DD-MM-YYYY' inputMode='numeric'
                    value={formData.date} onChange={onDateChange} onBlur={onDateBlur}
                    className={`${inputCls('focus:ring-[#14666b]', Boolean(dateError.date))} font-mono`} />
                  {dateError.date && <p className='text-xs mt-1 text-red-600 font-semibold'>{dateError.date}</p>}
                </div>
                <div>
                  <label className={labelCls}>Owner Name</label>
                  <input type='text' placeholder='Owner name'
                    value={formData.ownerName} onChange={setField('ownerName')}
                    className={`${inputCls('focus:ring-[#14666b]')} font-semibold`} />
                </div>
                <div>
                  <label className={labelCls}>Mobile Number</label>
                  <input type='text' placeholder='10-digit mobile' inputMode='numeric'
                    value={formData.mobileNumber}
                    onChange={(e) => setFormData(prev => ({ ...prev, mobileNumber: e.target.value.replace(/\D/g, '').slice(0, 10) }))}
                    className={`${inputCls('focus:ring-[#14666b]', Boolean(formData.mobileNumber) && formData.mobileNumber.length !== 10)} font-mono`} />
                </div>
              </div>
            </div>

            {/* Section 2: Tax period */}
            <div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <SectionTitle n='2' color='bg-[#14666b]'
                right={period && (
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${period === PERIOD_INVALID ? 'bg-red-100 text-red-700' : 'bg-[#e3f5ef] text-[#0f5559]'}`}>{period}</span>
                )}
              >
                Green Tax Period
              </SectionTitle>
              <div className='grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4'>
                <div>
                  <label className={labelCls}>Tax From <span className='text-red-500'>*</span></label>
                  <input type='text' name='taxFrom' placeholder='DD-MM-YYYY' inputMode='numeric'
                    value={formData.taxFrom} onChange={onDateChange} onBlur={onDateBlur}
                    className={`${inputCls('focus:ring-[#14666b]', Boolean(dateError.taxFrom))} font-mono font-semibold`} />
                  {dateError.taxFrom && <p className='text-xs mt-1 text-red-600 font-semibold'>{dateError.taxFrom}</p>}
                </div>
                <div>
                  <label className={labelCls}>Tax To <span className='text-red-500'>*</span></label>
                  <input type='text' name='taxTo' placeholder='DD-MM-YYYY' inputMode='numeric'
                    value={formData.taxTo} onChange={onDateChange} onBlur={onDateBlur}
                    className={`${inputCls('focus:ring-[#14666b]', Boolean(dateError.taxTo))} font-mono font-semibold`} />
                  {dateError.taxTo && <p className='text-xs mt-1 text-red-600 font-semibold'>{dateError.taxTo}</p>}
                  <div className='mt-2 flex flex-wrap gap-1.5'>
                    {[['+1 year', 12], ['+2 years', 24], ['+5 years', 60]].map(([label, months]) => (
                      <button key={label} type='button' tabIndex={-1} onClick={() => setPeriod(months)}
                        className='rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0f5559] ring-1 ring-[#c9ede1] transition hover:bg-[#14666b] hover:text-white'>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 3: Payment */}
            <div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <SectionTitle n='3' color='bg-[#14666b]'>Payment Information</SectionTitle>
              <div className='grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4'>
                <div>
                  <label className={labelCls}>Total Amount (₹) <span className='text-red-500'>*</span></label>
                  <input type='text' inputMode='decimal' placeholder='0'
                    value={formData.totalAmount} onChange={(e) => setFormData(prev => ({ ...prev, totalAmount: amountInput(e.target.value) }))}
                    onFocus={(e) => e.target.select()}
                    className={`${inputCls('focus:ring-[#14666b]')} font-semibold`} />
                </div>
                <div>
                  <label className={labelCls}>Paid (₹)</label>
                  <div className='flex gap-1.5'>
                    <input type='text' inputMode='decimal' placeholder='0'
                      value={formData.paidAmount} onChange={(e) => setFormData(prev => ({ ...prev, paidAmount: amountInput(e.target.value) }))}
                      onFocus={(e) => e.target.select()}
                      className={`${inputCls('focus:ring-[#14666b]', paidExceedsTotal)} font-semibold`} />
                    {total > 0 && paid !== total && (
                      <button type='button' tabIndex={-1} onClick={() => setFormData(prev => ({ ...prev, paidAmount: String(total) }))}
                        className='shrink-0 rounded-lg bg-white px-2.5 text-xs font-semibold text-[#0f5559] ring-1 ring-[#c9ede1] hover:bg-[#14666b] hover:text-white'>
                        Full
                      </button>
                    )}
                  </div>
                  {paidExceedsTotal && <p className='text-xs mt-1 text-red-600 font-semibold'>Paid amount cannot exceed total!</p>}
                </div>
                <div>
                  <label className={labelCls}>Balance (₹) <span className='text-xs text-gray-500'>(Auto)</span></label>
                  <div className={`w-full px-3 py-2 border rounded-lg font-bold ${balance > 0 ? 'border-orange-200 bg-orange-50 text-orange-700' : 'border-[#c9ede1] bg-[#eef8f5] text-[#0f5559]'}`}>
                    ₹{balance.toLocaleString('en-IN')}
                    {total > 0 && <span className='ml-2 text-xs font-semibold'>{balance > 0 ? 'pending' : 'fully paid'}</span>}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 4: Document + remarks */}
            <div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <SectionTitle n='4' color='bg-[#14666b]'>Document &amp; Remarks</SectionTitle>
              <div className='grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4'>
                <div>
                  <label className={labelCls}>Green Tax Document</label>
                  {!greenTaxDocument && !uploadingDoc ? (
                    <label className='flex h-[104px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#9fd8cb] bg-white text-[#0f5559] transition hover:border-[#14666b] hover:bg-[#eef8f5]'>
                      <svg className='w-7 h-7' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12' />
                      </svg>
                      <span className='text-sm font-semibold'>Click to upload</span>
                      <span className='text-[11px] text-gray-400'>JPG, PNG, WebP or PDF · max 12MB</span>
                      <input type='file' accept='image/*,application/pdf' onChange={handleDocUpload} className='hidden' />
                    </label>
                  ) : (
                    <div className='flex h-[104px] items-center gap-3 rounded-xl border-2 border-[#c9ede1] bg-white p-2'>
                      <div className='flex h-full w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-50'>
                        {thumb ? (
                          <img src={thumb} alt='Document preview' className='h-full w-full object-contain' />
                        ) : (
                          <svg className='w-9 h-9 text-red-500' fill='currentColor' viewBox='0 0 20 20'>
                            <path fillRule='evenodd' d='M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z' clipRule='evenodd' />
                          </svg>
                        )}
                      </div>
                      <div className='min-w-0 flex-1'>
                        {uploadingDoc ? (
                          <p className='flex items-center gap-2 text-sm font-semibold text-[#0f5559]'>
                            <svg className='h-4 w-4 animate-spin' fill='none' viewBox='0 0 24 24'><circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4' /><path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z' /></svg>
                            Uploading…
                          </p>
                        ) : (
                          <>
                            <p className='flex items-center gap-1.5 text-sm font-semibold text-green-700'>
                              <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M5 13l4 4L19 7' /></svg>
                              Document uploaded
                            </p>
                            <div className='mt-2 flex gap-2'>
                              {docUrl && <a href={docUrl} target='_blank' rel='noopener noreferrer' className='rounded-lg bg-[#eef8f5] px-2.5 py-1 text-xs font-semibold text-[#0f5559] hover:bg-[#e3f5ef]'>View</a>}
                              <label className='cursor-pointer rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-200'>
                                Replace
                                <input type='file' accept='image/*,application/pdf' onChange={handleDocUpload} className='hidden' />
                              </label>
                              <button type='button' onClick={handleRemoveDoc} className='rounded-lg px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50'>Remove</button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <label className={labelCls}>Remarks</label>
                  <textarea placeholder='Additional notes...' rows={4}
                    value={formData.remarks} onChange={setField('remarks')}
                    className={`${inputCls('focus:ring-[#14666b]')} h-[104px] resize-none`} />
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className='flex shrink-0 flex-col items-center justify-between gap-3 border-t border-slate-200/80 bg-white px-4 py-3 shadow-[0_-8px_20px_-16px_rgba(15,23,42,0.35)] md:flex-row md:px-5'>
            <div className='hidden items-center gap-2 rounded-xl border border-emerald-100 bg-gradient-to-r from-emerald-50 to-teal-50/70 px-3 py-1.5 text-xs text-slate-600 md:flex'>
              <kbd className='rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-700'>Ctrl+Enter</kbd> to submit quickly
            </div>
            <div className='flex w-full gap-2 md:ml-auto md:w-auto md:gap-3'>
              <button type='button' onClick={onClose}
                className='flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 md:h-11 md:flex-none md:px-5 md:text-sm'>
                Cancel
              </button>
              <button type='submit' disabled={isSubmitting || uploadingDoc}
                className='flex h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#14666b] px-5 text-xs font-bold text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition hover:-translate-y-px hover:bg-[#0f5559] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#14666b]/20 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 md:h-11 md:flex-none md:px-6 md:text-sm'>
                {isSubmitting ? (
                  <>
                    <svg className='animate-spin h-5 w-5 text-white' fill='none' viewBox='0 0 24 24'>
                      <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4' />
                      <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z' />
                    </svg>
                    Saving...
                  </>
                ) : (
                  <>
                    <svg className='w-4 h-4 md:w-5 md:h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M5 13l4 4L19 7' />
                    </svg>
                    {isEditMode ? 'Update Green Tax' : 'Add Green Tax'}
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

export default AddGreenTaxModal
