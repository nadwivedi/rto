import { useState, useEffect, useRef } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { validateVehicleNumberRealtime } from '../../../utils/vehicleNoCheck'
import { handlePaymentCalculation } from '../../../utils/paymentValidation'
import { handleSmartDateInput } from '../../../utils/dateFormatter'
import { replacePaymentsForWork } from '../../../utils/paymentReceivedApi'
import { replaceExpensesForWork } from '../../../utils/expenseBreakdownApi'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8080'

const IssueCgPermitModal = ({ isOpen, onClose, onSubmit, initialData = null, prefilledVehicleNumber = '', prefilledOwnerName = '', prefilledMobileNumber = '' }) => {
  const [formData, setFormData] = useState({
    // Required fields
    permitNumber: '',
    permitHolderName: prefilledOwnerName,
    vehicleNumber: prefilledVehicleNumber,
    validFrom: '',
    validTo: '',

    // Optional fields
    mobileNumber: prefilledMobileNumber,
    partyId: '',

    // Fees
    totalFee: '0',
    paid: '0',
    balance: '0'
  })

  const [fetchingVehicle, setFetchingVehicle] = useState(false)
  const [vehicleError, setVehicleError] = useState('')
  const [vehicleValidation, setVehicleValidation] = useState({ isValid: false, message: '' })
  const [paidExceedsTotal, setPaidExceedsTotal] = useState(false)
  const [vehicleMatches, setVehicleMatches] = useState([])
  const [showVehicleDropdown, setShowVehicleDropdown] = useState(false)
  const [selectedDropdownIndex, setSelectedDropdownIndex] = useState(0)
  const dropdownItemRefs = useRef([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [paymentReceived, setPaymentReceived] = useState([{ date: '', amount: '', paymentMode: 'Cash', remark: '', receivedBy: '' }])
  const [expenseItems, setExpenseItems] = useState([{ date: '', name: '', amount: '', remark: '' }])
  const [showAdditionalDetails, setShowAdditionalDetails] = useState(false)
  const [employees, setEmployees] = useState([])

  // File upload state
  const [selectedFile, setSelectedFile] = useState(null)
  const [permitDocumentBase64, setPermitDocumentBase64] = useState('')
  const [uploadingDocument, setUploadingDocument] = useState(false)
  const [uploadedDocumentPath, setUploadedDocumentPath] = useState('')

  const handleFileSelect = (e) => {
    const file = e.target.files[0]
    if (!file) return

    const isImage = file.type.startsWith('image/')
    const isPDF = file.type === 'application/pdf'
    if (!isImage && !isPDF) {
      toast.error('Please upload an image or PDF file')
      e.target.value = ''
      return
    }

    if (file.size > 12 * 1024 * 1024) {
      toast.error('File size must be less than 12MB')
      e.target.value = ''
      return
    }

    setSelectedFile(file)
    setUploadedDocumentPath('')
    const reader = new FileReader()
    reader.onloadend = () => {
      setPermitDocumentBase64(reader.result)
    }
    reader.readAsDataURL(file)
  }

  const handleRemoveFile = () => {
    setSelectedFile(null)
    setPermitDocumentBase64('')
    setUploadedDocumentPath('')
  }

  const handleQuickUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      toast.error('Please upload an image or PDF file')
      e.target.value = ''
      return
    }

    if (!formData.vehicleNumber) {
      toast.error('Please enter vehicle number first')
      e.target.value = ''
      return
    }

    setUploadingDocument(true)
    try {
      const reader = new FileReader()
      reader.onloadend = async () => {
        try {
          const base64 = reader.result
          const res = await axios.post(`${API_URL}/api/upload/cg-permit-document`, {
            imageData: base64,
            vehicleNumber: formData.vehicleNumber
          }, { withCredentials: true })
          if (res.data.success) {
            setSelectedFile(file)
            setPermitDocumentBase64('')
            setUploadedDocumentPath(res.data.data.path)
            toast.success('Document uploaded successfully!')
          }
        } catch {
          toast.error('Failed to upload document')
        } finally {
          setUploadingDocument(false)
        }
      }
      reader.readAsDataURL(file)
    } catch {
      setUploadingDocument(false)
      toast.error('Failed to read file')
    }
    e.target.value = ''
  }

  // Pre-fill form when initialData is provided (for renewal)
  useEffect(() => {
    if (initialData && isOpen) {
      setFormData(prev => ({
        ...prev,
        vehicleNumber: initialData.vehicleNumber || '',
        permitHolderName: initialData.permitHolderName || '',
        mobileNumber: initialData.mobileNumber || ''
      }))
    } else if (!isOpen) {
      // Reset form when modal closes
      setFormData({
        permitNumber: '',
        permitHolderName: prefilledOwnerName,
        vehicleNumber: prefilledVehicleNumber,
        validFrom: '',
        validTo: '',
        mobileNumber: prefilledMobileNumber,
        partyId: '',
        totalFee: '0',
        paid: '0',
        balance: '0'
      })
      setVehicleError('')
      setFetchingVehicle(false)
      setVehicleMatches([])
      setShowVehicleDropdown(false)
      setSelectedDropdownIndex(0)
      setSelectedFile(null)
      setPermitDocumentBase64('')
    }
  }, [initialData, isOpen, prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber])

  // Set prefilled values when modal opens (for quick add from vehicle registration)
  useEffect(() => {
    if (isOpen && !initialData && (prefilledVehicleNumber || prefilledOwnerName || prefilledMobileNumber)) {
      setFormData(prev => ({
        ...prev,
        vehicleNumber: prefilledVehicleNumber,
        permitHolderName: prefilledOwnerName,
        mobileNumber: prefilledMobileNumber
      }));
      // Mark vehicle as valid if prefilled
      if (prefilledVehicleNumber) {
        setVehicleValidation({ isValid: true, message: 'Vehicle number prefilled' });
      }
    }
  }, [isOpen, prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber, initialData])

  // Fetch vehicle details when registration number is entered
  useEffect(() => {
    const fetchVehicleDetails = async () => {
      const searchInput = formData.vehicleNumber.trim()

      // Only fetch if search input has at least 4 characters
      if (searchInput.length < 4) {
        setVehicleError('')
        setVehicleMatches([])
        setShowVehicleDropdown(false)
        setSelectedDropdownIndex(0)
        return
      }

      setFetchingVehicle(true)
      setVehicleError('')

      try {
        const response = await axios.get(`${API_URL}/api/vehicle-registrations/search/${searchInput}`, {
          withCredentials: true
        })

        if (response.data.success) {
          // Check if multiple vehicles found
          if (response.data.multiple) {
            // Show dropdown with multiple matches
            setVehicleMatches(response.data.data)
            setShowVehicleDropdown(true)
            setSelectedDropdownIndex(0) // Reset to first item
            setVehicleError('')
          } else {
            // Single match found - auto-fill including full vehicle number and partyId
            const vehicleData = response.data.data
            setFormData(prev => ({
              ...prev,
              vehicleNumber: vehicleData.registrationNumber, // Replace partial input with full number
              permitHolderName: vehicleData.ownerName || prev.permitHolderName,
              address: vehicleData.address || prev.address,
              chassisNumber: vehicleData.chassisNumber || prev.chassisNumber,
              engineNumber: vehicleData.engineNumber || prev.engineNumber,
              ladenWeight: vehicleData.ladenWeight || prev.ladenWeight,
              unladenWeight: vehicleData.unladenWeight || prev.unladenWeight,
              mobileNumber: vehicleData.mobileNumber || prev.mobileNumber,
              email: vehicleData.email || prev.email,
              partyId: vehicleData.partyId?._id || vehicleData.partyId || ''
            }))
            // Validate the full vehicle number
            const validation = validateVehicleNumberRealtime(vehicleData.registrationNumber)
            setVehicleValidation(validation)
            setVehicleError('')
            setVehicleMatches([])
            setShowVehicleDropdown(false)
          }
        }
      } catch (error) {
        console.error('Error fetching vehicle details:', error)
        if (error.response && error.response.status === 404) {
          setVehicleError('No vehicles found matching the search')
        } else {
          setVehicleError('Error fetching vehicle details')
        }
        setVehicleMatches([])
        setShowVehicleDropdown(false)
        setSelectedDropdownIndex(0)
      } finally {
        setFetchingVehicle(false)
      }
    }

    // Debounce the API call - wait 500ms after user stops typing
    const timeoutId = setTimeout(() => {
      if (formData.vehicleNumber) {
        fetchVehicleDetails()
      }
    }, 500) // Wait 500ms after user stops typing

    return () => clearTimeout(timeoutId)
  }, [formData.vehicleNumber])

  // Calculate valid to date (5 years from valid from)
  useEffect(() => {
    if (formData.validFrom) {
      // Parse DD-MM-YYYY or DD/MM/YYYY format
      const parts = formData.validFrom.split(/[/-]/)
      if (parts.length === 3) {
        const day = parseInt(parts[0], 10)
        const month = parseInt(parts[1], 10) - 1 // Month is 0-indexed
        const year = parseInt(parts[2], 10)

        // Check if date is valid
        if (!isNaN(day) && !isNaN(month) && !isNaN(year) && year > 1900) {
          const validFromDate = new Date(year, month, day)

          // Check if the date object is valid
          if (!isNaN(validFromDate.getTime())) {
            const validToDate = new Date(validFromDate)
            validToDate.setFullYear(validToDate.getFullYear() + 5)
            // Subtract 1 day (5 years minus 1 day)
            validToDate.setDate(validToDate.getDate() - 1)

            // Format date to DD-MM-YYYY
            const newDay = String(validToDate.getDate()).padStart(2, '0')
            const newMonth = String(validToDate.getMonth() + 1).padStart(2, '0')
            const newYear = validToDate.getFullYear()

            setFormData(prev => ({
              ...prev,
              validTo: `${newDay}-${newMonth}-${newYear}`
            }))
          }
        }
      }
    }
  }, [formData.validFrom])

  // Auto-scroll to selected dropdown item
  useEffect(() => {
    if (showVehicleDropdown && dropdownItemRefs.current[selectedDropdownIndex]) {
      dropdownItemRefs.current[selectedDropdownIndex]?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest'
      })
    }
  }, [selectedDropdownIndex, showVehicleDropdown])

  // Keyboard shortcuts and dropdown navigation
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Handle dropdown navigation
      if (showVehicleDropdown && vehicleMatches.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setSelectedDropdownIndex(prev =>
            prev < vehicleMatches.length - 1 ? prev + 1 : 0
          )
          return
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          setSelectedDropdownIndex(prev =>
            prev > 0 ? prev - 1 : vehicleMatches.length - 1
          )
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          if (vehicleMatches[selectedDropdownIndex]) {
            handleVehicleSelect(vehicleMatches[selectedDropdownIndex])
          }
          return
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          setShowVehicleDropdown(false)
          setVehicleMatches([])
          setSelectedDropdownIndex(0)
          return
        }
      }

      // Ctrl+Enter to submit (only when dropdown is not showing)
      if (!showVehicleDropdown && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        document.querySelector('form')?.requestSubmit()
      }
      // Escape to close modal (only when dropdown is not showing)
      if (!showVehicleDropdown && e.key === 'Escape') {
        onClose()
      }
    }

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose, showVehicleDropdown, vehicleMatches, selectedDropdownIndex])

  useEffect(() => {
    axios.get(`${API_URL}/api/employees`, { withCredentials: true })
      .then(res => setEmployees(res.data.data || []))
      .catch(() => {})
  }, [])

  // Handle vehicle selection from dropdown
  const handleVehicleSelect = (vehicle) => {
    setFormData(prev => ({
      ...prev,
      vehicleNumber: vehicle.registrationNumber,
      permitHolderName: vehicle.ownerName || prev.permitHolderName,
      address: vehicle.address || prev.address,
      chassisNumber: vehicle.chassisNumber || prev.chassisNumber,
      engineNumber: vehicle.engineNumber || prev.engineNumber,
      ladenWeight: vehicle.ladenWeight || prev.ladenWeight,
      unladenWeight: vehicle.unladenWeight || prev.unladenWeight,
      mobileNumber: vehicle.mobileNumber || prev.mobileNumber,
      email: vehicle.email || prev.email,
      partyId: vehicle.partyId?._id || vehicle.partyId || ''
    }))
    setShowVehicleDropdown(false)
    setVehicleMatches([])
    setVehicleError('')
    setSelectedDropdownIndex(0)

    // Validate the selected vehicle number
    const validation = validateVehicleNumberRealtime(vehicle.registrationNumber)
    setVehicleValidation(validation)
  }

  const handleChange = (e) => {
    const { name, value } = e.target

    // Handle vehicle number with validation only (no enforcement)
    if (name === 'vehicleNumber') {
      // Convert to uppercase
      const upperValue = value.toUpperCase()

      const validation = validateVehicleNumberRealtime(upperValue)
      setVehicleValidation(validation)

      setFormData(prev => ({
        ...prev,
        [name]: upperValue
      }))
      return
    }

    // Auto-calculate balance when totalFee or paid changes
    if (name === 'totalFee' || name === 'paid') {
      // Remove leading zero when user starts typing
      let finalValue = value
      if (value.length > 0) {
        if (name === 'totalFee' && formData.totalFee === '0') {
          finalValue = value.replace(/^0+/, '') || '0'
        } else if (name === 'paid' && formData.paid === '0') {
          finalValue = value.replace(/^0+/, '') || '0'
        }
      }

      setFormData(prev => {
        const paymentResult = handlePaymentCalculation(name, finalValue, prev)

        // Reset validation flag since paid is now capped
        setPaidExceedsTotal(paymentResult.paidExceedsTotal)

        return {
          ...prev,
          [name]: name === 'paid' ? paymentResult.paid : finalValue,
          totalFee: name === 'totalFee' ? finalValue : prev.totalFee,
          paid: name === 'paid' ? paymentResult.paid : prev.paid,
          balance: paymentResult.balance
        }
      })
      return
    }

    // Auto-format date fields with automatic dash insertion
    if (name === 'validFrom' || name === 'validTo') {
      const formatted = handleSmartDateInput(value, formData[name] || '')
      setFormData(prev => ({
        ...prev,
        [name]: formatted
      }))
      return
    }

    // Auto-uppercase for permit numbers
    if (name === 'permitNumber') {
      setFormData(prev => ({
        ...prev,
        [name]: value.toUpperCase()
      }))
      return
    }

    // Convert specific fields to uppercase
    const uppercaseFields = ['permitHolderName', 'fatherName', 'address', 'chassisNumber', 'engineNumber']
    const finalValue = uppercaseFields.includes(name) ? value.toUpperCase() : value

    // For other fields, just store the value
    setFormData(prev => ({
      ...prev,
      [name]: finalValue
    }))
  }

  // Handle date formatting when user leaves the field (onBlur)
  const handleDateBlur = (e) => {
    const { name, value } = e.target

    // Only format date fields
    if (name === 'validFrom' || name === 'validTo') {
      const parts = value.split(/[/-]/)

      // Only format if we have a complete date with 3 parts
      if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
        const day = parts[0]
        const month = parts[1]
        let year = parts[2]

        // Auto-expand 2-digit year to 4-digit (only when exactly 2 digits)
        if (year.length === 2 && /^\d{2}$/.test(year)) {
          const yearNum = parseInt(year, 10)
          // Convert 2-digit year to 4-digit (00-50 → 2000-2050, 51-99 → 1951-1999)
          year = yearNum <= 50 ? 2000 + yearNum : 1900 + yearNum
        }

        // Normalize to DD-MM-YYYY format (if year is 4 digits or was expanded)
        if (year.toString().length === 4) {
          const formattedValue = `${day}-${month}-${year}`
          setFormData(prev => ({
            ...prev,
            [name]: formattedValue
          }))
        }
      }
    }
  }

  // Handle Enter key to navigate to next field instead of submitting
  const handleInputKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()

      // Get current tabIndex
      const currentTabIndex = parseInt(e.target.getAttribute('tabIndex'))

      // If we're on the last field (paid = tabIndex 8), submit the form
      if (currentTabIndex === 8) {
        document.querySelector('form')?.requestSubmit()
        return
      }

      // Find next input with tabIndex
      const nextTabIndex = currentTabIndex + 1
      const nextInput = document.querySelector(`input[tabIndex="${nextTabIndex}"]`)

      if (nextInput) {
        nextInput.focus()
      }
    }
  }

  const addExpenseItem = () => {
    setExpenseItems(prev => [...prev, { date: '', name: '', amount: '', remark: '' }])
  }

  const removeExpenseItem = (index) => {
    setExpenseItems(prev => prev.filter((_, i) => i !== index))
  }

  const handleExpenseBreakupChange = (index, field, value) => {
    setExpenseItems(prev => prev.map((item, i) =>
      i === index ? { ...item, [field]: value } : item
    ))
  }

  const addPaymentReceivedItem = () => {
    setPaymentReceived(prev => [...prev, { date: '', amount: '', paymentMode: 'Cash', remark: '', receivedBy: '' }])
  }

  const removePaymentReceivedItem = (index) => {
    setPaymentReceived(prev => prev.filter((_, i) => i !== index))
  }

  const handlePaymentReceivedChange = (index, field, value) => {
    setPaymentReceived(prev => prev.map((item, i) =>
      i === index ? { ...item, [field]: value } : item
    ))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    // Ensure vehicle number is 7-10 characters for submission
    if (formData.vehicleNumber && formData.vehicleNumber.length > 10) {
      toast.error('Vehicle number must be 10 characters or less')
      return
    }

    // Validate paid amount doesn't exceed total fee
    if (paidExceedsTotal) {
      toast.error('Paid amount cannot be more than the total fee!')
      return
    }

    const totalReceived = paymentReceived.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0)
    if (totalReceived > parseFloat(formData.totalFee || 0)) {
      toast.error('Total received amount in payment breakdown cannot be greater than the total fee!')
      return
    }

    setIsSubmitting(true)

    // Use quick-uploaded path if available, otherwise upload from form
    let documentPath = uploadedDocumentPath
    if (!documentPath && permitDocumentBase64) {
      try {
        const uploadRes = await axios.post(`${API_URL}/api/upload/cg-permit-document`, {
          imageData: permitDocumentBase64,
          vehicleNumber: formData.vehicleNumber
        }, { withCredentials: true })
        if (uploadRes.data.success) {
          documentPath = uploadRes.data.data.path
        }
      } catch {
        toast.error('Failed to upload document')
        setIsSubmitting(false)
        return
      }
    }

    const dataToSubmit = {
      permitNumber: formData.permitNumber,
      permitHolder: formData.permitHolderName,
      vehicleNumber: formData.vehicleNumber,
      validFrom: formData.validFrom,
      validTo: formData.validTo,
      mobileNumber: formData.mobileNumber,
      partyId: formData.partyId || null,
      totalFee: parseFloat(formData.totalFee) || 0,
      paid: parseFloat(formData.paid) || 0,
      balance: parseFloat(formData.balance) || 0,
      permitDocument: documentPath || undefined
    }

    try {
      const response = await axios.post(`${API_URL}/api/cg-permits`, dataToSubmit, {
        withCredentials: true
      })

      if (response.data.success) {
        const recordId = response.data.data?._id

        const validPayments = paymentReceived.filter(p => p.date && p.amount && parseFloat(p.amount) > 0)
        if (validPayments.length > 0 && recordId) {
          try {
            await replacePaymentsForWork('CG', recordId, validPayments)
          } catch (paymentErr) {
            console.error('Failed to save payment received entries:', paymentErr)
            toast.warn('State Permit saved, but payment breakdown could not be saved.')
          }
        }

        const validExpenses = expenseItems.filter(e => e.date && e.name && e.amount && parseFloat(e.amount) > 0)
        if (recordId) {
          try {
            await replaceExpensesForWork('CG', recordId, validExpenses)
          } catch (expErr) {
            console.error('Failed to save expense entries:', expErr)
            toast.warn('State Permit saved, but expense breakdown could not be saved.')
          }
        }

        toast.success('State Permit added successfully!')

        if (onSubmit) {
          onSubmit()
        }

        onClose()
      }
    } catch (error) {
      console.error('Error adding State Permit:', error)
      toast.error(error.response?.data?.message || 'Failed to add State Permit')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!isOpen) return null

  return (
    <div className='fixed inset-0 bg-black/60 z-[70] flex items-center justify-center p-3 md:p-6'>
      <div className='bg-white rounded-2xl shadow-[0_24px_60px_-20px_rgba(15,23,42,0.45)] ring-1 ring-slate-900/5 w-[720px] max-w-[90vw] max-h-[94vh] overflow-hidden flex flex-col'>
        {/* Header */}
        <div className='relative shrink-0 overflow-hidden bg-gradient-to-r from-indigo-950 via-violet-950 to-violet-900 px-4 py-3 text-white shadow-[0_8px_20px_-12px_rgba(30,27,75,0.85)] md:px-5 md:py-4'>
          <svg aria-hidden='true' viewBox='0 0 160 70' preserveAspectRatio='none' className='pointer-events-none absolute bottom-0 right-0 h-full w-[58%] text-white'>
            <path d='M0 70 C 30 66, 45 40, 72 44 S 118 30, 132 14 S 152 2, 160 0 L160 70 Z' fill='currentColor' fillOpacity='0.05' />
            <path d='M20 70 C 48 68, 66 52, 92 54 S 132 40, 160 22 L160 70 Z' fill='currentColor' fillOpacity='0.07' />
          </svg>
          <div className='relative flex flex-wrap items-center justify-between gap-x-3 gap-y-2'>
            <div className='flex min-w-[200px] flex-1 items-center gap-2.5 md:gap-3.5'>
              <div className='flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/25 md:h-11 md:w-11'>
                <svg className='h-[18px] w-[18px] md:h-6 md:w-6' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' />
                </svg>
              </div>
            <div className='min-w-0'>
              <h2 className='truncate text-[15px] font-bold tracking-tight text-white md:text-xl'>Add New State Permit</h2>
              <p className='mt-0.5 hidden text-xs text-violet-200/80 sm:block md:text-[13px]'>State permit details and fees</p>
            </div>
            </div>
            <div className='ml-auto flex shrink-0 items-center gap-1.5 md:gap-2'>
              <div className='relative overflow-hidden rounded-xl'>
                <button
                  type='button'
                  disabled={uploadingDocument}
                  className='flex items-center gap-1.5 rounded-xl bg-white px-2.5 py-1.5 text-xs font-semibold text-violet-900 shadow-sm transition hover:bg-violet-50 disabled:opacity-60 md:h-10 md:px-4 md:text-sm cursor-pointer'
                >
                  {uploadingDocument ? (
                    <>
                      <svg className='h-4 w-4 animate-spin' fill='none' viewBox='0 0 24 24'>
                        <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4'></circle>
                        <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z'></path>
                      </svg>
                      Uploading
                    </>
                  ) : (
                    <>
                      <svg className='h-4 w-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12'/>
                      </svg>
                      Upload
                    </>
                  )}
                </button>
                <input
                  type='file'
                  accept='image/*,application/pdf'
                  disabled={uploadingDocument}
                  onChange={handleQuickUpload}
                  className='absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed'
                />
              </div>
              <button
                type='button'
                onClick={onClose}
                aria-label='Close'
                className='flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-white/90 ring-1 ring-white/25 transition-all duration-200 hover:bg-white/15 hover:text-white md:h-10 md:w-10'
              >
                <svg className='h-4 w-4 md:h-5 md:w-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M6 18L18 6M6 6l12 12' />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* Form Content */}
        <form onSubmit={handleSubmit} className='flex flex-col flex-1 overflow-hidden'>
          <div className='min-h-0 flex-1 overflow-y-auto p-4 md:p-5 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-violet-300 hover:[&::-webkit-scrollbar-thumb]:bg-violet-400'>
            {/* Essential Fields Section */}
            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-sm font-bold text-violet-800 ring-1 ring-violet-200 md:h-10 md:w-10'>1</span>
                Type A
              </h3>

              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2 mb-3.5'>
                {/* Vehicle Number */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Vehicle Number <span className='text-red-500'>*</span>
                  </label>
                  <div className='relative'>
                    <input
                      type='text'
                      name='vehicleNumber'
                      value={formData.vehicleNumber}
                      onChange={handleChange}
                      onKeyDown={handleInputKeyDown}
                      placeholder='CG04AA1234 or CG04G1234'
                      maxLength='10'
                      tabIndex="1"
                      className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:border-transparent font-mono bg-white ${
                        formData.vehicleNumber && !vehicleValidation.isValid
                          ? 'border-red-500 focus:ring-red-500'
                          : formData.vehicleNumber && vehicleValidation.isValid
                          ? 'border-green-500 focus:ring-violet-800/15'
                          : 'border-gray-300 focus:ring-violet-800/15'
                      }`}
                      autoFocus
                      required
                    />
                    {fetchingVehicle && (
                      <div className='absolute right-3 top-2.5'>
                        <svg className='animate-spin h-5 w-5 text-violet-800' xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'>
                          <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4'></circle>
                          <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z'></path>
                        </svg>
                      </div>
                    )}
                    {!fetchingVehicle && vehicleValidation.isValid && formData.vehicleNumber && !showVehicleDropdown && (
                      <div className='absolute right-3 top-2.5'>
                        <svg className='h-5 w-5 text-green-500' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                          <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M5 13l4 4L19 7' />
                        </svg>
                      </div>
                    )}

                    {/* Dropdown for multiple vehicle matches */}
                    {showVehicleDropdown && vehicleMatches.length > 0 && (
                      <div className='absolute z-50 w-full mt-1 bg-white border border-violet-300 rounded-lg shadow-lg max-h-60 overflow-y-auto'>
                        <div className='p-2 bg-[#f7f3ff] border-b border-violet-200'>
                          <p className='text-xs font-semibold text-violet-800'>
                            {vehicleMatches.length} vehicles found - Use ↑↓ arrows to navigate, Enter to select
                          </p>
                        </div>
                        {vehicleMatches.map((vehicle, index) => (
                          <div
                            key={vehicle._id || index}
                            ref={(el) => (dropdownItemRefs.current[index] = el)}
                            onClick={() => handleVehicleSelect(vehicle)}
                            className={`p-3 cursor-pointer border-b border-gray-100 last:border-b-0 transition ${
                              index === selectedDropdownIndex
                                ? 'bg-violet-100 border-l-4 border-l-violet-800'
                                : 'hover:bg-[#f7f3ff]'
                            }`}
                          >
                            <div className='flex justify-between items-start'>
                              <div>
                                <p className={`font-mono font-bold text-sm ${
                                  index === selectedDropdownIndex ? 'text-violet-800' : 'text-violet-800'
                                }`}>
                                  {vehicle.registrationNumber}
                                </p>
                                <p className='text-xs text-gray-700 mt-1'>
                                  {vehicle.ownerName || 'N/A'}
                                </p>
                                {vehicle.chassisNumber && (
                                  <p className='text-xs text-gray-500 mt-0.5'>
                                    Chassis: {vehicle.chassisNumber}
                                  </p>
                                )}
                              </div>
                              <svg className={`w-5 h-5 ${
                                index === selectedDropdownIndex ? 'text-violet-800' : 'text-violet-400'
                              }`} fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 5l7 7-7 7' />
                              </svg>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {vehicleValidation.message && !fetchingVehicle && !showVehicleDropdown && (
                    <p className={`text-xs mt-1 ${vehicleValidation.isValid ? 'text-green-600' : 'text-red-600'}`}>
                      {vehicleValidation.message}
                    </p>
                  )}
                  {vehicleError && (
                    <p className='text-xs text-amber-600 mt-1'>{vehicleError}</p>
                  )}
                  {!vehicleError && !fetchingVehicle && formData.vehicleNumber && formData.permitHolderName && vehicleValidation.isValid && !showVehicleDropdown && (
                    <p className='text-xs text-green-600 mt-1'>✓ Vehicle found - Owner details auto-filled</p>
                  )}
                </div>

                {/* Permit Number */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Permit Number <span className='text-xs text-gray-500 font-normal'>(Optional)</span>
                  </label>
                  <input
                    type='text'
                    name='permitNumber'
                    value={formData.permitNumber}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='CG001234567'
                    tabIndex="2"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 font-mono uppercase bg-white'
                  />
                </div>

                {/* Permit Holder Name */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Name of Permit Holder <span className='text-red-500'>*</span>
                  </label>
                  <input
                    type='text'
                    name='permitHolderName'
                    value={formData.permitHolderName}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='Rajesh Transport Services'
                    tabIndex="3"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 uppercase bg-white'
                    required
                  />
                </div>

                {/* Mobile Number */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Mobile Number
                  </label>
                  <input
                    type='tel'
                    name='mobileNumber'
                    value={formData.mobileNumber}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='10-digit number'
                    maxLength='10'
                    tabIndex="4"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 bg-white'
                  />
                </div>
              </div>

              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2'>
                {/* Valid From */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Valid From <span className='text-red-500'>*</span>
                  </label>
                  <input
                    type='text'
                    name='validFrom'
                    value={formData.validFrom}
                    onChange={handleChange}
                    onBlur={handleDateBlur}
                    onKeyDown={handleInputKeyDown}
                    placeholder='DD-MM-YYYY (e.g., 24-01-2025)'
                    tabIndex="5"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 bg-white'
                    required
                  />

                </div>

                {/* Valid To (Auto-calculated) */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Valid To (Auto-calculated - 5 Years)
                  </label>
                  <input
                    type='text'
                    name='validTo'
                    value={formData.validTo}
                    onChange={handleChange}
                    onBlur={handleDateBlur}
                    onKeyDown={handleInputKeyDown}
                    placeholder='Will be calculated automatically'
                    tabIndex="6"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 bg-gray-50'
                    readOnly
                  />
                </div>
              </div>
            </div>

            {/* Document Upload Section */}
            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-sm font-bold text-violet-800 ring-1 ring-violet-200 md:h-10 md:w-10'>
                  <svg className='w-3 h-3 md:w-4 md:h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                    <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12' />
                  </svg>
                </span>
                State Permit Document
              </h3>

              <div className='space-y-3'>
                {selectedFile ? (
                  <div className='flex items-center justify-between bg-white rounded-xl border border-slate-200 p-3'>
                    <div className='flex items-center gap-3'>
                      {selectedFile.type === 'application/pdf' ? (
                        <svg className='w-8 h-8 text-red-500' fill='currentColor' viewBox='0 0 24 24'>
                          <path d='M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z' />
                          <path d='M14 2v6h6M16 13H8m0 4h8m-8-8h2' fill='none' stroke='currentColor' />
                        </svg>
                      ) : (
                        <svg className='w-8 h-8 text-green-500' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                          <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z' />
                        </svg>
                      )}
                      <div>
                        <p className='text-sm font-semibold text-gray-800'>{selectedFile.name}</p>
                        <p className='text-xs text-gray-500'>
                          {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                        </p>
                      </div>
                    </div>
                    <button
                      type='button'
                      onClick={handleRemoveFile}
                      className='p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition cursor-pointer'
                    >
                      <svg className='w-5 h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16' />
                      </svg>
                    </button>
                  </div>
                ) : (
                  <label className='flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-violet-300 rounded-xl cursor-pointer bg-[#f7f3ff] hover:bg-violet-100 transition'>
                    <div className='flex flex-col items-center justify-center pt-5 pb-6'>
                      <svg className='w-8 h-8 md:w-10 md:h-10 text-violet-800 mb-2' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12' />
                      </svg>
                      <p className='text-xs md:text-sm text-violet-800 font-semibold'>
                        Click to upload State Permit document
                      </p>
                      <p className='text-xs text-slate-500 mt-1'>
                        Image or PDF (max 12MB)
                      </p>
                    </div>
                    <input
                      type='file'
                      accept='image/*,application/pdf'
                      onChange={handleFileSelect}
                      className='hidden'
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Fees Section */}
            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-sm font-bold text-violet-800 ring-1 ring-violet-200 md:h-10 md:w-10'>2</span>
                Permit Fees
              </h3>

              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-3'>
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Total Fee (₹) <span className='text-red-500'>*</span>
                  </label>
                  <input
                    type='number'
                    name='totalFee'
                    value={formData.totalFee}
                    onChange={handleChange}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={handleInputKeyDown}
                    placeholder=''
                    tabIndex="7"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 font-semibold bg-white'
                    required
                  />
                </div>
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Paid (₹) <span className='text-red-500'>*</span>
                  </label>
                  <input
                    type='number'
                    name='paid'
                    value={formData.paid}
                    onChange={handleChange}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={handleInputKeyDown}
                    placeholder=''
                    tabIndex="8"
                    className={`w-full px-3 py-2 border rounded-lg focus:ring-2 font-semibold ${
                      paidExceedsTotal
                        ? 'border-red-500 focus:ring-red-500 bg-red-50'
                        : 'border-gray-300 focus:ring-violet-800/15 focus:border-transparent bg-white'
                    }`}
                    required
                  />
                  {paidExceedsTotal && (
                    <p className='text-xs mt-1 text-red-600 font-semibold'>
                      Paid amount cannot exceed total fee!
                    </p>
                  )}
                </div>
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Balance (₹) <span className='text-xs text-gray-500'>(Auto)</span>
                  </label>
                  <input
                    type='number'
                    name='balance'
                    value={formData.balance}
                    placeholder=''
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] bg-gray-100 font-semibold cursor-not-allowed'
                    disabled
                    readOnly
                  />
                </div>
              </div>
            </div>

            {/* Additional Details (Collapsible) */}
            <div className='mt-5 border-t border-slate-100 pt-5'>
            <button
              type='button'
              onClick={() => setShowAdditionalDetails(!showAdditionalDetails)}
              className='group flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-violet-200 hover:bg-[#f7f3ff]'
            >
              <span className='text-sm md:text-base font-bold text-slate-800 transition-colors flex items-center gap-2'>
                <svg className='w-4 h-4 text-violet-800' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z' />
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M15 12a3 3 0 11-6 0 3 3 0 016 0z' />
                </svg>
                Additional Detail <span className='text-[10px] md:text-xs font-normal text-slate-500'>(Manage Expense & Payment Details)</span>
              </span>
              <div className='flex items-center gap-2'>
                <span className='text-[10px] text-violet-800 font-semibold bg-violet-100 px-2 py-0.5 rounded-full'>{showAdditionalDetails ? 'Hide' : 'Show'}</span>
                <svg className={'w-5 h-5 text-violet-800 transition-transform duration-200 ' + (showAdditionalDetails ? 'rotate-180' : '')} fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 9l-7 7-7-7' />
                </svg>
              </div>
            </button>

            {showAdditionalDetails && (
              <div className='mt-4 space-y-4'>
                {/* Expense Breakdown Section */}
                <div className='rounded-xl border border-slate-200 bg-white p-4'>
                  <div className='flex flex-col items-start md:flex-row md:justify-between md:items-center gap-3 mb-4'>
                    <h3 className='flex items-center gap-3 text-sm font-bold text-slate-800 md:text-base'>
                      <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-sm font-bold text-violet-800 ring-1 ring-violet-200 md:h-10 md:w-10'>5</span>
                      Expense Breakdown
                    </h3>
                    <button
                      type='button'
                      onClick={addExpenseItem}
                      className='self-end md:self-auto inline-flex h-9 items-center gap-1.5 rounded-xl bg-violet-100 px-3.5 text-xs font-semibold text-violet-800 ring-1 ring-violet-200 transition hover:bg-violet-200 md:text-sm'
                    >
                      <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M12 4v16m8-8H4' />
                      </svg>
                      Add Expense
                    </button>
                  </div>

                  {expenseItems.length === 0 ? (
                    <p className='text-sm text-gray-500 italic'>No expenses added. Click "Add Expense" to record expenses.</p>
                  ) : (
                    <div className='space-y-3'>
                      {expenseItems.map((item, index) => (
                        <div key={index} className='grid grid-cols-1 md:grid-cols-12 gap-3 items-center'>
                          <div className='md:col-span-3'>
                            <input
                              type='date'
                              value={item.date}
                              onChange={(e) => handleExpenseBreakupChange(index, 'date', e.target.value)}
                              className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 text-sm font-semibold'
                            />
                          </div>
                          <div className='md:col-span-3'>
                            <input
                              type='text'
                              placeholder='Expense name (e.g. Commission)'
                              value={item.name}
                              onChange={(e) => handleExpenseBreakupChange(index, 'name', e.target.value)}
                              className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 text-sm font-semibold'
                            />
                          </div>
                          <div className='md:col-span-2'>
                            <div className='relative'>
                              <span className='absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-semibold'>₹</span>
                              <input
                                type='number'
                                placeholder='Amount'
                                value={item.amount}
                                onChange={(e) => handleExpenseBreakupChange(index, 'amount', e.target.value)}
                                min='0'
                                step='1'
                                className='w-full pl-8 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 text-sm font-semibold'
                              />
                            </div>
                          </div>
                          <div className='md:col-span-3'>
                            <input
                              type='text'
                              placeholder='Notes (optional)'
                              value={item.remark || ''}
                              onChange={(e) => handleExpenseBreakupChange(index, 'remark', e.target.value)}
                              className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 text-sm'
                            />
                          </div>
                          <div className='md:col-span-1 flex items-center justify-end'>
                            <button
                              type='button'
                              onClick={() => removeExpenseItem(index)}
                              className='p-2 text-red-500 hover:bg-red-50 rounded-full transition'
                              title='Remove expense'
                            >
                              <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16' />
                              </svg>
                            </button>
                          </div>
                        </div>
                      ))}
                      <div className='flex justify-between items-center bg-slate-50 rounded-xl px-4 py-2.5 border border-slate-200'>
                        <span className='text-sm font-bold text-slate-700'>Total Expense</span>
                        <span className='text-lg font-black text-violet-800'>
                          ₹{expenseItems.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Payment Received Breakdown Section */}
                <div className='rounded-xl border border-slate-200 bg-white p-4'>
                  <div className='flex justify-between items-center mb-3'>
                    <h4 className='text-sm md:text-base font-bold text-gray-800'>Payment Received Breakdown (Optional)</h4>
                    <button
                      type='button'
                      onClick={addPaymentReceivedItem}
                      className='flex h-9 items-center gap-1 rounded-xl bg-violet-100 px-3.5 text-xs font-semibold text-violet-800 ring-1 ring-violet-200 transition hover:bg-violet-200 md:text-sm'
                    >
                      <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M12 4v16m8-8H4' />
                      </svg>
                      Add Payment
                    </button>
                  </div>

                  {paymentReceived.length === 0 ? (
                    <div className='rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-4 text-center'>
                      <p className='text-sm font-medium text-slate-500'>No payments recorded yet. Click "Add Payment" to add payment received details.</p>
                    </div>
                  ) : (
                    <div className='space-y-2'>
                      {paymentReceived.map((item, index) => (
                        <div key={index} className='grid grid-cols-1 md:grid-cols-12 gap-2 bg-white p-2 rounded-lg border border-violet-200'>
                          <div className='md:col-span-3'>
                            <input
                              type='date'
                              value={item.date}
                              onChange={(e) => handlePaymentReceivedChange(index, 'date', e.target.value)}
                              className='w-full px-3 py-2 border border-violet-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 text-sm font-semibold'
                            />
                          </div>
                          <div className='md:col-span-2'>
                            <div className='relative'>
                              <span className='absolute left-3 top-2.5 text-gray-500 font-semibold'>₹</span>
                              <input
                                type='number'
                                placeholder='Amount'
                                value={item.amount}
                                onChange={(e) => handlePaymentReceivedChange(index, 'amount', e.target.value)}
                                min='0'
                                className='w-full pl-8 pr-3 py-2 border border-violet-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 text-sm font-semibold'
                              />
                            </div>
                          </div>
                          <div className='md:col-span-2'>
                            <select
                              value={item.paymentMode}
                              onChange={(e) => handlePaymentReceivedChange(index, 'paymentMode', e.target.value)}
                              className='w-full px-3 py-2 border border-violet-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 text-sm font-semibold bg-white'
                            >
                              <option value='Cash'>Cash</option>
                              <option value='Bank'>Bank</option>
                              <option value='UPI'>UPI</option>
                            </select>
                          </div>
                          <div className='md:col-span-2'>
                            <select
                              value={item.receivedBy}
                              onChange={(e) => handlePaymentReceivedChange(index, 'receivedBy', e.target.value)}
                              className='w-full px-3 py-2 border border-violet-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 text-sm font-semibold bg-white'
                            >
                              <option value='' disabled>Payment Received By</option>
                              {employees?.filter(e => e.isActive !== false).map(emp => (
                                <option key={emp._id} value={emp.name}>{emp.name}</option>
                              ))}
                            </select>
                          </div>
                            <div className='md:col-span-2'>
                              <input
                                type='text'
                                placeholder='Notes (optional)'
                                value={item.remark || ''}
                                onChange={(e) => handlePaymentReceivedChange(index, 'remark', e.target.value)}
                                className='w-full px-3 py-2 border border-violet-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-violet-800/10 focus:border-violet-700 text-sm'
                              />
                            </div>
                          <div className='md:col-span-1 flex items-center justify-center'>
                            <button
                              type='button'
                              onClick={() => removePaymentReceivedItem(index)}
                              className='p-2 text-red-600 hover:bg-red-100 rounded-lg transition'
                              title='Remove this payment'
                            >
                              <svg className='w-5 h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16' />
                              </svg>
                            </button>
                          </div>
                        </div>
                      ))}
                      <div className='flex flex-col items-end w-full'>
                        <div className='flex justify-end items-center bg-violet-100 p-2 rounded-lg border border-violet-300 w-full md:w-auto'>
                          <span className='text-sm font-bold text-gray-800'>Total Received: </span>
                          <span className='text-sm font-bold text-violet-800 ml-2'>
                            ₹{paymentReceived.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0).toLocaleString('en-IN')}
                          </span>
                        </div>
                        {paymentReceived.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0) > (parseFloat(formData.totalFee) || 0) && (
                          <p className='text-xs text-red-600 font-semibold mt-1'>
                            Total received cannot exceed total fee (₹{formData.totalFee || 0})
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
            </div>
          </div>

          {/* Footer Actions */}
          <div className='flex shrink-0 items-center justify-between gap-3 border-t border-slate-200/80 bg-white px-4 py-3 shadow-[0_-8px_20px_-16px_rgba(15,23,42,0.35)] md:px-5'>
            <div className='hidden text-xs text-slate-500 sm:block'>
              <kbd className='rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-600'>Ctrl+Enter</kbd> to submit quickly
            </div>

            <div className='flex w-full gap-2 md:w-auto md:gap-3 sm:ml-auto'>
              <button
                type='button'
                onClick={onClose}
                className='flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 md:h-11 md:flex-none md:px-5 md:text-sm'
              >
                Cancel
              </button>

              <button
                type='submit'
                disabled={isSubmitting}
                className='flex h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-950 via-violet-950 to-violet-900 px-5 text-xs font-bold text-white shadow-[0_8px_18px_-10px_rgba(30,27,75,0.85)] transition hover:-translate-y-px hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-violet-800/25 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 md:h-11 md:flex-none md:px-6 md:text-sm'
              >
                {isSubmitting ? (
                  <>
                    <svg className='animate-spin h-5 w-5 text-white' xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'>
                      <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4'></circle>
                      <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z'></path>
                    </svg>
                    Adding...
                  </>
                ) : (
                  <>
                    <svg className='w-4 h-4 md:w-5 md:h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M5 13l4 4L19 7' />
                    </svg>
                    Add State Permit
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

export default IssueCgPermitModal
