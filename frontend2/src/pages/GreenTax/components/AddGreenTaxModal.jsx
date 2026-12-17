import { useState, useEffect, useRef } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { handleDateBlur, handleSmartDateInput } from '../../../utils/dateFormatter'
import { validateVehicleNumberRealtime } from '../../../utils/vehicleNoCheck'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

const AddGreenTaxModal = ({ isOpen, onClose, onSubmit, initialData, isEditMode = false, prefilledVehicleNumber = '', prefilledOwnerName = '', prefilledMobileNumber = '' }) => {
  const [fetchingVehicle, setFetchingVehicle] = useState(false)
  const [vehicleError, setVehicleError] = useState('')
  const [dateError, setDateError] = useState({ taxFrom: '', taxTo: '' })
  const [vehicleValidation, setVehicleValidation] = useState({ isValid: false, message: '' })
  const [paidExceedsTotal, setPaidExceedsTotal] = useState(false)
  const [vehicleMatches, setVehicleMatches] = useState([])
  const [showVehicleDropdown, setShowVehicleDropdown] = useState(false)
  const [selectedDropdownIndex, setSelectedDropdownIndex] = useState(0)
  const dropdownItemRefs = useRef([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [uploadingDoc, setUploadingDoc] = useState(false)

  const [formData, setFormData] = useState({
    date: '',
    vehicleNumber: prefilledVehicleNumber,
    ownerName: prefilledOwnerName,
    mobileNumber: prefilledMobileNumber,
    partyId: '',
    totalAmount: '0',
    paidAmount: '0',
    balance: '0',
    taxFrom: '',
    taxTo: '',
    remarks: ''
  })
  const [greenTaxDocument, setGreenTaxDocument] = useState('')
  const [docPreview, setDocPreview] = useState(null)

  useEffect(() => {
    if (!isOpen) {
      if (!isEditMode) {
        setFormData({
          date: '', vehicleNumber: prefilledVehicleNumber, ownerName: prefilledOwnerName, mobileNumber: prefilledMobileNumber,
          partyId: '', totalAmount: '0', paidAmount: '0', balance: '0', taxFrom: '', taxTo: '', remarks: ''
        })
        setGreenTaxDocument('')
        setDocPreview(null)
        setDateError({ taxFrom: '', taxTo: '' })
        setVehicleError('')
        setFetchingVehicle(false)
        setVehicleMatches([])
        setShowVehicleDropdown(false)
        setSelectedDropdownIndex(0)
        setPaidExceedsTotal(false)
        setVehicleValidation({ isValid: false, message: '' })
      }
    }
  }, [isOpen, prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber, isEditMode])

  useEffect(() => {
    if (isOpen && isEditMode && initialData) {
      setFormData({
        date: initialData.date || '',
        vehicleNumber: initialData.vehicleNumber || '',
        ownerName: initialData.ownerName || '',
        mobileNumber: initialData.mobileNumber || '',
        partyId: initialData.partyId || '',
        totalAmount: String(initialData.totalAmount || '0'),
        paidAmount: String(initialData.paidAmount || '0'),
        balance: String(initialData.balanceAmount || '0'),
        taxFrom: initialData.taxFrom || '',
        taxTo: initialData.taxTo || '',
        remarks: initialData.remarks || ''
      })
      if (initialData.greenTaxDocument) {
        setGreenTaxDocument(initialData.greenTaxDocument)
      }
    }
  }, [isOpen, isEditMode, initialData])

  useEffect(() => {
    if (isOpen && (prefilledVehicleNumber || prefilledOwnerName || prefilledMobileNumber)) {
      setFormData(prev => ({
        ...prev, vehicleNumber: prefilledVehicleNumber, ownerName: prefilledOwnerName, mobileNumber: prefilledMobileNumber
      }))
      if (prefilledVehicleNumber) setVehicleValidation({ isValid: true, message: 'Vehicle number prefilled' })
    }
  }, [isOpen, prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber])

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  useEffect(() => {
    const fetchVehicleDetails = async () => {
      const searchInput = formData.vehicleNumber.trim()
      if (searchInput.length < 4) {
        setVehicleError(''); setVehicleMatches([]); setShowVehicleDropdown(false); setSelectedDropdownIndex(0); return
      }
      setFetchingVehicle(true); setVehicleError('')
      try {
        const response = await axios.get(`${API_URL}/api/vehicle-registrations/search/${searchInput}`, { withCredentials: true })
        if (response.data.success) {
          if (response.data.multiple) {
            setVehicleMatches(response.data.data || [])
            setShowVehicleDropdown(true)
            setSelectedDropdownIndex(0)
            setVehicleError('')
          } else {
            const vehicle = response.data.data
            setFormData(prev => ({
              ...prev, ownerName: vehicle.ownerName || prev.ownerName, mobileNumber: vehicle.mobileNumber || prev.mobileNumber,
              partyId: vehicle.partyId || prev.partyId
            }))
            setVehicleMatches([]); setShowVehicleDropdown(false)
            setVehicleValidation({ isValid: true, message: 'Vehicle found' })
          }
        }
      } catch (e) {
        if (e.response?.status === 404) {
          setVehicleError('Vehicle not found. You can still enter details manually.')
          setVehicleMatches([]); setShowVehicleDropdown(false)
        } else { setVehicleError('Error searching vehicle') }
      } finally { setFetchingVehicle(false) }
    }
    if (formData.vehicleNumber.trim().length >= 4 && !vehicleValidation.isValid) {
      const timer = setTimeout(fetchVehicleDetails, 300)
      return () => clearTimeout(timer)
    }
  }, [formData.vehicleNumber])

  const handleSelectVehicle = (vehicle) => {
    setFormData(prev => ({
      ...prev, vehicleNumber: vehicle.vehicleNumber, ownerName: vehicle.ownerName || prev.ownerName,
      mobileNumber: vehicle.mobileNumber || prev.mobileNumber, partyId: vehicle.partyId || prev.partyId
    }))
    setVehicleMatches([]); setShowVehicleDropdown(false)
    setVehicleValidation({ isValid: true, message: 'Vehicle selected' })
    setVehicleError('')
  }

  const handlePaymentChange = (field, value) => {
    const total = field === 'totalAmount' ? parseFloat(value) || 0 : parseFloat(formData.totalAmount) || 0
    let paid = field === 'paidAmount' ? parseFloat(value) || 0 : parseFloat(formData.paidAmount) || 0
    if (field === 'paidAmount' && paid > total && total > 0) paid = total
    const balance = total - paid
    setFormData(prev => ({ ...prev, totalAmount: String(total), paidAmount: String(paid), balance: String(balance) }))
    if (paid > total && total > 0) setPaidExceedsTotal(true)
    else setPaidExceedsTotal(false)
  }

  const handleDateInput = (field, value) => {
    const result = handleSmartDateInput(value)
    setFormData(prev => ({ ...prev, [field]: result }))
  }

  const handleDateFieldBlur = (field, value) => {
    const corrected = handleDateBlur(value)
    setFormData(prev => ({ ...prev, [field]: corrected }))
    if (field === 'taxFrom' || field === 'taxTo') {
      setDateError(prev => ({ ...prev, [field]: corrected === value ? '' : 'Invalid date' }))
    }
  }

  const handleDocUpload = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    const maxSize = 12 * 1024 * 1024
    if (file.size > maxSize) {
      toast.error('File size exceeds 12MB limit')
      return
    }
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)) {
      toast.error('Only JPG, PNG, WebP, and PDF formats are accepted')
      return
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
      } catch (error) {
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
    if (!formData.vehicleNumber.trim()) {
      toast.error('Vehicle number is required')
      return
    }
    if (!formData.taxFrom.trim() || !formData.taxTo.trim()) {
      toast.error('Green tax period (from/to) is required')
      return
    }
    if (paidExceedsTotal) {
      toast.error('Paid amount cannot exceed total amount')
      return
    }

    setIsSubmitting(true)
    try {
      const payload = {
        vehicleNumber: formData.vehicleNumber.toUpperCase(),
        ownerName: formData.ownerName,
        mobileNumber: formData.mobileNumber,
        date: formData.date,
        partyId: formData.partyId || undefined,
        totalAmount: parseFloat(formData.totalAmount) || 0,
        paidAmount: parseFloat(formData.paidAmount) || 0,
        balanceAmount: parseFloat(formData.balance) || 0,
        taxFrom: formData.taxFrom,
        taxTo: formData.taxTo,
        greenTaxDocument: greenTaxDocument || undefined,
        remarks: formData.remarks
      }

      let response
      if (isEditMode && initialData?._id) {
        response = await axios.put(`${API_URL}/api/green-tax/${initialData._id}`, payload, { withCredentials: true })
      } else {
        response = await axios.post(`${API_URL}/api/green-tax`, payload, { withCredentials: true })
      }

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

  return (
    <div className='fixed inset-0 bg-black/60 z-[70] flex items-center justify-center p-3 md:p-6'>
      <div className='bg-white rounded-2xl shadow-[0_24px_60px_-20px_rgba(15,23,42,0.45)] ring-1 ring-slate-900/5 w-[720px] max-w-[90vw] max-h-[94vh] overflow-hidden flex flex-col'>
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
              <h2 className='truncate text-[15px] font-bold tracking-tight md:text-xl'>{isEditMode ? 'Edit' : 'Add New'} Green Tax Record</h2>
              <p className='mt-0.5 hidden text-xs text-white/75 sm:block md:text-[13px]'>Record green tax payment details</p>
            </div>
            </div>
            <button type='button' onClick={onClose} aria-label='Close' className='ml-auto flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-white/90 ring-1 ring-white/25 transition-all duration-200 hover:bg-white/20 hover:text-white md:h-10 md:w-10'>
              <svg className='h-4 w-4 md:h-5 md:w-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M6 18L18 6M6 6l12 12' />
              </svg>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className='flex min-h-0 flex-1 flex-col overflow-hidden'>
          <div className='min-h-0 flex-1 overflow-y-auto p-4 md:p-5 space-y-4 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#9fd8cb] hover:[&::-webkit-scrollbar-thumb]:bg-[#5fa9a6]'>
          <div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
            <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
              <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>1</span>
              Vehicle & Owner Details
            </h3>
            <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2 text-sm'>
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Date of Work</label>
                <input type='text' placeholder='DD-MM-YYYY'
                  value={formData.date}
                  onChange={(e) => setFormData(prev => ({ ...prev, date: handleSmartDateInput(e.target.value) }))}
                  onBlur={(e) => { const d = handleDateBlur(e.target.value); setFormData(prev => ({ ...prev, date: d })) }}
                  className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] text-sm md:text-base font-semibold text-gray-800 focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b]'
                />
              </div>
              <div className='relative'>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Vehicle Number <span className='text-red-500'>*</span></label>
                <input
                  type='text' placeholder='Enter vehicle number'
                  value={formData.vehicleNumber}
                  onChange={(e) => { setFormData(prev => ({ ...prev, vehicleNumber: e.target.value.toUpperCase() })); setVehicleValidation({ isValid: false, message: '' }) }}
                  className={`w-full px-3.5 py-2.5 border rounded-[11px] text-sm md:text-base font-bold text-gray-800 uppercase focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] ${vehicleError ? 'border-red-400' : vehicleValidation.isValid ? 'border-green-400' : 'border-slate-200'}`}
                  autoComplete='off'
                />
                {fetchingVehicle && <div className='absolute right-3 top-9'><div className='w-4 h-4 border-2 border-[#14666b] border-t-transparent rounded-full animate-spin'></div></div>}
                {vehicleError && <p className='text-red-500 text-[10px] mt-1'>{vehicleError}</p>}
                {vehicleValidation.isValid && <p className='text-green-600 text-[10px] mt-1'>✓ {vehicleValidation.message}</p>}
                {showVehicleDropdown && vehicleMatches.length > 0 && (
                  <div className='absolute z-50 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl max-h-40 overflow-y-auto'>
                    {vehicleMatches.map((v, idx) => (
                      <button key={v._id} type='button' ref={el => dropdownItemRefs.current[idx] = el}
                        className={`w-full text-left px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-[#eef8f5] transition ${idx === selectedDropdownIndex ? 'bg-[#e3f5ef]' : ''}`}
                        onClick={() => handleSelectVehicle(v)}
                      >{v.vehicleNumber} - {v.ownerName || 'N/A'}</button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Owner Name</label>
                <input type='text' placeholder='Owner name'
                  value={formData.ownerName}
                  onChange={(e) => setFormData(prev => ({ ...prev, ownerName: e.target.value }))}
                  className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] text-sm md:text-base font-semibold text-gray-800 focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b]'
                />
              </div>
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Mobile Number</label>
                <input type='text' placeholder='Mobile number'
                  value={formData.mobileNumber}
                  onChange={(e) => setFormData(prev => ({ ...prev, mobileNumber: e.target.value }))}
                  className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] text-sm md:text-base font-semibold text-gray-800 focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b]'
                />
              </div>
            </div>
          </div>

          <div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
            <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
              <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>2</span>
              Green Tax Period
            </h3>
            <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2 text-sm'>
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Tax From <span className='text-red-500'>*</span></label>
                <input type='text' placeholder='DD-MM-YYYY'
                  value={formData.taxFrom}
                  onChange={(e) => handleDateInput('taxFrom', e.target.value)}
                  onBlur={(e) => handleDateFieldBlur('taxFrom', e.target.value)}
                  className={`w-full px-3.5 py-2.5 border rounded-[11px] text-sm md:text-base font-semibold text-gray-800 focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] ${dateError.taxFrom ? 'border-red-400' : 'border-slate-200'}`}
                />
                {dateError.taxFrom && <p className='text-red-500 text-[10px] mt-1'>{dateError.taxFrom}</p>}
              </div>
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Tax To <span className='text-red-500'>*</span></label>
                <input type='text' placeholder='DD-MM-YYYY'
                  value={formData.taxTo}
                  onChange={(e) => handleDateInput('taxTo', e.target.value)}
                  onBlur={(e) => handleDateFieldBlur('taxTo', e.target.value)}
                  className={`w-full px-3.5 py-2.5 border rounded-[11px] text-sm md:text-base font-semibold text-gray-800 focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] ${dateError.taxTo ? 'border-red-400' : 'border-slate-200'}`}
                />
                {dateError.taxTo && <p className='text-red-500 text-[10px] mt-1'>{dateError.taxTo}</p>}
              </div>
            </div>
          </div>

          <div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
            <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
              <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>3</span>
              Payment Information
            </h3>
            <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-3 text-sm'>
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Total Amount <span className='text-red-500'>*</span></label>
                <input type='number' min='0' step='0.01' placeholder='0'
                  value={formData.totalAmount}
                  onChange={(e) => { handlePaymentChange('totalAmount', e.target.value) }}
                  className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] text-sm md:text-base font-bold text-gray-800 focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b]'
                />
              </div>
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Paid Amount</label>
                <input type='number' min='0' step='0.01' placeholder='0'
                  value={formData.paidAmount}
                  onChange={(e) => { handlePaymentChange('paidAmount', e.target.value) }}
                  className={`w-full px-3.5 py-2.5 border rounded-[11px] text-sm md:text-base font-bold text-gray-800 focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] ${paidExceedsTotal ? 'border-red-400' : 'border-slate-200'}`}
                />
                {paidExceedsTotal && <p className='text-red-500 text-[10px] mt-1'>Paid exceeds total</p>}
              </div>
              <div>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Balance</label>
                <input type='number' min='0' step='0.01' placeholder='0'
                  value={formData.balance}
                  onChange={(e) => { handlePaymentChange('balance', e.target.value) }}
                  className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] text-sm md:text-base font-bold text-gray-800 focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b]'
                />
              </div>
            </div>
          </div>

          <div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
            <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
              <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>4</span>
              Document Upload
            </h3>
            <div className='text-xs md:text-sm'>
              {!greenTaxDocument ? (
                <div className='flex items-center gap-3'>
                  <label className='flex items-center gap-2 px-4 py-2.5 bg-white border-2 border-dashed border-[#9fd8cb] rounded-xl text-[#14666b] font-semibold hover:bg-[#eef8f5] hover:border-[#5fa9a6] transition-all cursor-pointer'>
                    <svg className='w-5 h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12' />
                    </svg>
                    {uploadingDoc ? 'Uploading...' : 'Upload Document'}
                    <input type='file' accept='image/*,application/pdf' onChange={handleDocUpload} className='hidden' disabled={uploadingDoc} />
                  </label>
                  <span className='text-[10px] text-gray-400'>JPG, PNG, PDF (max 12MB)</span>
                </div>
              ) : (
                <div className='flex items-center gap-3'>
                  <span className='inline-flex items-center gap-1.5 px-3 py-1.5 bg-green-100 text-green-700 rounded-lg text-xs font-semibold'>
                    <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M5 13l4 4L19 7' />
                    </svg>
                    Document uploaded
                  </span>
                  <button type='button' onClick={handleRemoveDoc} className='text-red-500 hover:text-red-600 text-xs font-semibold cursor-pointer'>Remove</button>
                </div>
              )}
              {docPreview && (
                <div className='mt-3 max-h-48 overflow-hidden rounded-xl border border-slate-200'>
                  {docPreview.startsWith('data:image') ? (
                    <img src={docPreview} alt='Preview' className='w-full h-48 object-contain bg-white' />
                  ) : (
                    <div className='flex items-center justify-center h-32 bg-white'>
                      <svg className='w-10 h-10 text-red-500' fill='currentColor' viewBox='0 0 20 20'>
                        <path fillRule='evenodd' d='M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z' clipRule='evenodd' />
                      </svg>
                      <span className='ml-2 text-xs text-gray-500 font-semibold'>PDF Document</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
            <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
              <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>5</span>
              Remarks
            </h3>
            <textarea placeholder='Additional notes...' rows={2}
              value={formData.remarks}
              onChange={(e) => setFormData(prev => ({ ...prev, remarks: e.target.value }))}
              className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] text-sm md:text-base font-semibold text-gray-800 focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] resize-none'
            />
          </div>

          </div>
          <div className='flex shrink-0 items-center justify-end gap-2 border-t border-slate-200/80 bg-white px-4 py-3 shadow-[0_-8px_20px_-16px_rgba(15,23,42,0.35)] md:gap-3 md:px-5'>
            <button type='button' onClick={onClose}
              className='flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 md:h-11 md:flex-none md:px-5 md:text-sm'>
              Cancel
            </button>
            <button type='submit' disabled={isSubmitting}
              className='flex h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#14666b] px-5 text-xs font-bold text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition hover:-translate-y-px hover:bg-[#0f5559] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#14666b]/20 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 md:h-11 md:flex-none md:px-6 md:text-sm'>
              {isSubmitting ? 'Saving...' : isEditMode ? 'Update Record' : 'Save Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default AddGreenTaxModal
