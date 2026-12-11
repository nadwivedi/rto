import { useState, useEffect, useRef } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { handleDateBlur, handleSmartDateInput } from '../../../utils/dateFormatter'
import { PERIOD_INVALID, amountInput, normalizeTypedDate, parseDMY, periodEnd, periodLabel } from '../../../utils/taxPeriod'
import { SectionTitle } from '../../../components/FormSection'
import { formInputCls as inputCls, formLabelCls as labelCls } from '../../../utils/formStyles'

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
    <div className='fixed inset-0 bg-black/60 z-[70] flex items-center justify-center p-2 md:p-4'>
      <div className='bg-white rounded-xl md:rounded-2xl shadow-2xl max-w-4xl w-full max-h-[95vh] overflow-hidden flex flex-col'>
        {/* Header */}
        <div className='bg-gradient-to-r from-blue-600 to-indigo-600 p-2 md:p-3 text-white flex-shrink-0'>
          <div className='flex items-center justify-between gap-3'>
            <div className='flex items-center gap-3'>
              <span className='hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-xl ring-1 ring-white/30 sm:flex'>🌿</span>
              <div>
                <h2 className='text-lg md:text-2xl font-bold'>{isEditMode ? 'Edit Green Tax' : 'Add New Green Tax'}</h2>
                <p className='text-blue-100 text-xs md:text-sm mt-1'>
                  {isEditMode ? 'Update the green tax record.' : 'Enter the vehicle, tax period and payment details.'}
                </p>
              </div>
            </div>
            <button type='button' onClick={onClose} className='text-white hover:bg-white/20 rounded-lg p-1.5 md:p-2 transition cursor-pointer' aria-label='Close'>
              <svg className='w-5 h-5 md:w-6 md:h-6' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M6 18L18 6M6 6l12 12' />
              </svg>
            </button>
          </div>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} className='flex flex-col flex-1 overflow-hidden'>
          <div className='flex-1 overflow-y-auto p-3 md:p-6'>
            {/* Section 1: Vehicle & owner */}
            <div className='bg-gradient-to-r from-blue-50 to-indigo-50 border-2 border-indigo-200 rounded-xl p-3 md:p-6 mb-4 md:mb-6'>
              <SectionTitle n='1' color='bg-indigo-600'>Vehicle &amp; Owner Details</SectionTitle>
              <div className='grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4'>
                <div className='relative'>
                  <label className={labelCls}>Vehicle Number <span className='text-red-500'>*</span></label>
                  <div className='relative'>
                    <input
                      type='text' placeholder='e.g. CG04AB1234' autoComplete='off' autoFocus={!isEditMode && !prefilledVehicleNumber}
                      value={formData.vehicleNumber}
                      onChange={(e) => { setFormData(prev => ({ ...prev, vehicleNumber: e.target.value.toUpperCase().replace(/\s+/g, '') })); setVehicleValidation({ isValid: false, message: '' }) }}
                      onKeyDown={onVehicleKeyDown}
                      className={`${inputCls('focus:ring-indigo-500', Boolean(vehicleError) && !vehicleError.startsWith('Vehicle not found'))} pr-9 font-mono font-bold uppercase tracking-wider ${vehicleValidation.isValid ? '!border-green-500' : ''}`}
                    />
                    <span className='pointer-events-none absolute right-3 top-1/2 -translate-y-1/2'>
                      {fetchingVehicle
                        ? <span className='block w-4 h-4 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin' />
                        : vehicleValidation.isValid && <svg className='w-5 h-5 text-green-600' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2.5} d='M5 13l4 4L19 7' /></svg>}
                    </span>
                  </div>
                  {vehicleError && <p className={`text-xs mt-1 font-semibold ${vehicleError.startsWith('Vehicle not found') ? 'text-amber-600' : 'text-red-600'}`}>{vehicleError}</p>}
                  {vehicleValidation.isValid && vehicleValidation.message !== 'Saved vehicle' && <p className='text-xs mt-1 font-semibold text-green-600'>✓ {vehicleValidation.message}</p>}
                  {showVehicleDropdown && vehicleMatches.length > 0 && (
                    <div className='absolute z-50 w-full mt-1 bg-white border border-indigo-200 rounded-lg shadow-xl max-h-56 overflow-y-auto'>
                      <p className='sticky top-0 bg-indigo-50 px-3 py-1.5 text-[11px] font-semibold text-indigo-700'>{vehicleMatches.length} vehicles match · ↑↓ and Enter to pick</p>
                      {vehicleMatches.map((v, idx) => (
                        <button key={v._id} type='button' ref={el => { dropdownItemRefs.current[idx] = el }}
                          onMouseEnter={() => setSelectedDropdownIndex(idx)}
                          onClick={() => handleSelectVehicle(v)}
                          className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition ${idx === selectedDropdownIndex ? 'bg-indigo-50' : 'hover:bg-gray-50'}`}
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
                    className={`${inputCls('focus:ring-indigo-500', Boolean(dateError.date))} font-mono`} />
                  {dateError.date && <p className='text-xs mt-1 text-red-600 font-semibold'>{dateError.date}</p>}
                </div>
                <div>
                  <label className={labelCls}>Owner Name</label>
                  <input type='text' placeholder='Owner name'
                    value={formData.ownerName} onChange={setField('ownerName')}
                    className={`${inputCls('focus:ring-indigo-500')} font-semibold`} />
                </div>
                <div>
                  <label className={labelCls}>Mobile Number</label>
                  <input type='text' placeholder='10-digit mobile' inputMode='numeric'
                    value={formData.mobileNumber}
                    onChange={(e) => setFormData(prev => ({ ...prev, mobileNumber: e.target.value.replace(/\D/g, '').slice(0, 10) }))}
                    className={`${inputCls('focus:ring-indigo-500', Boolean(formData.mobileNumber) && formData.mobileNumber.length !== 10)} font-mono`} />
                </div>
              </div>
            </div>

            {/* Section 2: Tax period */}
            <div className='bg-gradient-to-r from-emerald-50 to-teal-50 border-2 border-emerald-200 rounded-xl p-3 md:p-6 mb-4 md:mb-6'>
              <SectionTitle n='2' color='bg-emerald-600'
                right={period && (
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${period === PERIOD_INVALID ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>{period}</span>
                )}
              >
                Green Tax Period
              </SectionTitle>
              <div className='grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4'>
                <div>
                  <label className={labelCls}>Tax From <span className='text-red-500'>*</span></label>
                  <input type='text' name='taxFrom' placeholder='DD-MM-YYYY' inputMode='numeric'
                    value={formData.taxFrom} onChange={onDateChange} onBlur={onDateBlur}
                    className={`${inputCls('focus:ring-emerald-500', Boolean(dateError.taxFrom))} font-mono font-semibold`} />
                  {dateError.taxFrom && <p className='text-xs mt-1 text-red-600 font-semibold'>{dateError.taxFrom}</p>}
                </div>
                <div>
                  <label className={labelCls}>Tax To <span className='text-red-500'>*</span></label>
                  <input type='text' name='taxTo' placeholder='DD-MM-YYYY' inputMode='numeric'
                    value={formData.taxTo} onChange={onDateChange} onBlur={onDateBlur}
                    className={`${inputCls('focus:ring-emerald-500', Boolean(dateError.taxTo))} font-mono font-semibold`} />
                  {dateError.taxTo && <p className='text-xs mt-1 text-red-600 font-semibold'>{dateError.taxTo}</p>}
                  <div className='mt-2 flex flex-wrap gap-1.5'>
                    {[['+1 year', 12], ['+2 years', 24], ['+5 years', 60]].map(([label, months]) => (
                      <button key={label} type='button' tabIndex={-1} onClick={() => setPeriod(months)}
                        className='rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200 transition hover:bg-emerald-600 hover:text-white'>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 3: Payment */}
            <div className='bg-gradient-to-r from-purple-50 to-pink-50 border-2 border-purple-200 rounded-xl p-3 md:p-6 mb-4 md:mb-6'>
              <SectionTitle n='3' color='bg-purple-600'>Payment Information</SectionTitle>
              <div className='grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4'>
                <div>
                  <label className={labelCls}>Total Amount (₹) <span className='text-red-500'>*</span></label>
                  <input type='text' inputMode='decimal' placeholder='0'
                    value={formData.totalAmount} onChange={(e) => setFormData(prev => ({ ...prev, totalAmount: amountInput(e.target.value) }))}
                    onFocus={(e) => e.target.select()}
                    className={`${inputCls('focus:ring-purple-500')} font-semibold`} />
                </div>
                <div>
                  <label className={labelCls}>Paid (₹)</label>
                  <div className='flex gap-1.5'>
                    <input type='text' inputMode='decimal' placeholder='0'
                      value={formData.paidAmount} onChange={(e) => setFormData(prev => ({ ...prev, paidAmount: amountInput(e.target.value) }))}
                      onFocus={(e) => e.target.select()}
                      className={`${inputCls('focus:ring-purple-500', paidExceedsTotal)} font-semibold`} />
                    {total > 0 && paid !== total && (
                      <button type='button' tabIndex={-1} onClick={() => setFormData(prev => ({ ...prev, paidAmount: String(total) }))}
                        className='shrink-0 rounded-lg bg-white px-2.5 text-xs font-semibold text-purple-700 ring-1 ring-purple-200 hover:bg-purple-600 hover:text-white'>
                        Full
                      </button>
                    )}
                  </div>
                  {paidExceedsTotal && <p className='text-xs mt-1 text-red-600 font-semibold'>Paid amount cannot exceed total!</p>}
                </div>
                <div>
                  <label className={labelCls}>Balance (₹) <span className='text-xs text-gray-500'>(Auto)</span></label>
                  <div className={`w-full px-3 py-2 border rounded-lg font-bold ${balance > 0 ? 'border-orange-200 bg-orange-50 text-orange-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>
                    ₹{balance.toLocaleString('en-IN')}
                    {total > 0 && <span className='ml-2 text-xs font-semibold'>{balance > 0 ? 'pending' : 'fully paid'}</span>}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 4: Document + remarks */}
            <div className='bg-gradient-to-r from-sky-50 to-blue-50 border-2 border-sky-200 rounded-xl p-3 md:p-6'>
              <SectionTitle n='4' color='bg-sky-600'>Document &amp; Remarks</SectionTitle>
              <div className='grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4'>
                <div>
                  <label className={labelCls}>Green Tax Document</label>
                  {!greenTaxDocument && !uploadingDoc ? (
                    <label className='flex h-[104px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-sky-300 bg-white text-sky-700 transition hover:border-sky-500 hover:bg-sky-50'>
                      <svg className='w-7 h-7' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12' />
                      </svg>
                      <span className='text-sm font-semibold'>Click to upload</span>
                      <span className='text-[11px] text-gray-400'>JPG, PNG, WebP or PDF · max 12MB</span>
                      <input type='file' accept='image/*,application/pdf' onChange={handleDocUpload} className='hidden' />
                    </label>
                  ) : (
                    <div className='flex h-[104px] items-center gap-3 rounded-xl border-2 border-sky-200 bg-white p-2'>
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
                          <p className='flex items-center gap-2 text-sm font-semibold text-sky-700'>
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
                              {docUrl && <a href={docUrl} target='_blank' rel='noopener noreferrer' className='rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100'>View</a>}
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
                    className={`${inputCls('focus:ring-sky-500')} h-[104px] resize-none`} />
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className='border-t border-gray-200 p-3 md:p-4 bg-gray-50 flex flex-col md:flex-row justify-between items-center gap-3 flex-shrink-0'>
            <div className='text-xs md:text-sm text-gray-600'>
              <kbd className='px-2 py-1 bg-gray-200 rounded text-xs font-mono'>Ctrl+Enter</kbd> to submit quickly
            </div>
            <div className='flex gap-2 md:gap-3 w-full md:w-auto'>
              <button type='button' onClick={onClose}
                className='flex-1 md:flex-none px-4 md:px-6 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 font-semibold transition cursor-pointer'>
                Cancel
              </button>
              <button type='submit' disabled={isSubmitting || uploadingDoc}
                className='flex-1 md:flex-none px-6 md:px-8 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-lg hover:shadow-lg font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'>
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
