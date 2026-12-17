import { useState, useEffect, useRef } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { validateVehicleNumberRealtime, cleanVehicleNumber } from '../../../utils/vehicleNoCheck'
import { handlePaymentCalculation } from '../../../utils/paymentValidation'
import { handleSmartDateInput } from '../../../utils/dateFormatter'
import { replacePaymentsForWork } from '../../../utils/paymentReceivedApi'
import { replaceExpensesForWork } from '../../../utils/expenseBreakdownApi'
import { scanPermitDocument, isPermitFile } from '../../../utils/permitAiScan'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

const IssueNewPermitModal = ({ isOpen, onClose, onSubmit, prefilledVehicleNumber = '', prefilledOwnerName = '', prefilledMobileNumber = '' }) => {
  const [fetchingVehicle, setFetchingVehicle] = useState(false)
  const [vehicleError, setVehicleError] = useState('')
  const [vehicleValidation, setVehicleValidation] = useState({ isValid: false, message: '' })
  const [paidExceedsTotal, setPaidExceedsTotal] = useState(false)
  const [vehicleMatches, setVehicleMatches] = useState([])
  const [showVehicleDropdown, setShowVehicleDropdown] = useState(false)
  const [selectedDropdownIndex, setSelectedDropdownIndex] = useState(0)
  const dropdownItemRefs = useRef([])
  const [existingPermitStatus, setExistingPermitStatus] = useState(null)
  const [permitCheckError, setPermitCheckError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [paymentReceived, setPaymentReceived] = useState([{ date: '', amount: '', paymentMode: 'Cash', remark: '', receivedBy: '' }])
  const [expenseItems, setExpenseItems] = useState([{ date: '', name: '', amount: '', remark: '' }])
  const [showAdditionalDetails, setShowAdditionalDetails] = useState(false)

  // Part A document upload state
  const [partASelectedFile, setPartASelectedFile] = useState(null)
  const [partADocumentBase64, setPartADocumentBase64] = useState('')
  const [uploadedPartAPath, setUploadedPartAPath] = useState('')

  // Part B document upload state
  const [partBSelectedFile, setPartBSelectedFile] = useState(null)
  const [partBDocumentBase64, setPartBDocumentBase64] = useState('')
  const [uploadedPartBPath, setUploadedPartBPath] = useState('')
  const [employees, setEmployees] = useState([])
  // AI scan: the part being read, and what was read from each part's document. A scanned part keeps
  // its own dates (not the auto-calculated 5 years / 1 year) and is not replaced by an older active permit.
  const [scanningPart, setScanningPart] = useState(null)
  const scanned = useRef({ A: null, B: null })
  useEffect(() => {
    if (!isOpen) scanned.current = { A: null, B: null }
  }, [isOpen])

  // Helper function to format date as DD-MM-YYYY
  const formatDate = (date) => {
    const day = String(date.getDate()).padStart(2, '0')
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const year = date.getFullYear()
    return `${day}-${month}-${year}`
  }

  // Helper function to calculate date 1 year from now
  const getOneYearFromNow = () => {
    const today = new Date()
    const oneYearLater = new Date(today)
    oneYearLater.setFullYear(oneYearLater.getFullYear() + 1)
    oneYearLater.setDate(oneYearLater.getDate() - 1) // Minus 1 day
    return formatDate(oneYearLater)
  }

  const [formData, setFormData] = useState({
    // Required fields
    permitNumber: '',
    permitHolderName: prefilledOwnerName,
    validFrom: '',
    validTo: '',

    // Contact
    mobileNumber: prefilledMobileNumber,
    partyId: '',

    // Vehicle details
    vehicleNumber: prefilledVehicleNumber,

    // Type B Authorization details
    authorizationNumber: '',
    typeBValidFrom: '', // Empty - user will input
    typeBValidTo: '', // Empty - will be auto-calculated from typeBValidFrom

    // Fees
    totalFee: '0',
    paid: '0',
    balance: '0',

    // Notes
    notes: ''
  })

  // Set prefilled values when modal opens
  useEffect(() => {
    if (isOpen && (prefilledVehicleNumber || prefilledOwnerName || prefilledMobileNumber)) {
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
  }, [isOpen, prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber])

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
        setExistingPermitStatus(null)
        setPermitCheckError('')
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
              mobileNumber: vehicleData.mobileNumber || prev.mobileNumber,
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

  // Check for existing permits when vehicle number is complete (9 or 10 characters)
  useEffect(() => {
    const checkExistingPermit = async () => {
      const vehicleNumber = formData.vehicleNumber.trim()

      // Only check if vehicle number is 9 or 10 characters and valid
      if ((vehicleNumber.length !== 9 && vehicleNumber.length !== 10) || !vehicleValidation.isValid) {
        setExistingPermitStatus(null)
        setPermitCheckError('')
        return
      }

      try {
        const response = await axios.get(`${API_URL}/api/national-permits/check-existing/${vehicleNumber}`, {
          withCredentials: true
        })

        if (response.data.success) {
          const permitStatus = response.data.data
          setExistingPermitStatus(permitStatus)

          // If there's an active Part A, prefill Part A data
          if (permitStatus.hasActivePartA && permitStatus.activePartA && !scanned.current.A) {
            const partA = permitStatus.activePartA
            setFormData(prev => ({
              ...prev,
              permitNumber: partA.permitNumber || prev.permitNumber,
              permitHolderName: partA.permitHolder || prev.permitHolderName,
              mobileNumber: partA.mobileNumber || prev.mobileNumber,
              validFrom: partA.validFrom || prev.validFrom,
              validTo: partA.validTo || prev.validTo
            }))
          }

          // If there's an active Part B, prefill Part B data
          if (permitStatus.hasActivePartB && permitStatus.activePartB && !scanned.current.B) {
            const partB = permitStatus.activePartB
            setFormData(prev => ({
              ...prev,
              authorizationNumber: partB.partBNumber || prev.authorizationNumber,
              typeBValidFrom: partB.validFrom || prev.typeBValidFrom,
              typeBValidTo: partB.validTo || prev.typeBValidTo
            }))
          }

          setPermitCheckError('')
        }
      } catch (error) {
        console.error('Error checking existing permit:', error)
        setPermitCheckError('Error checking existing permit')
        setExistingPermitStatus(null)
      }
    }

    // Debounce the check - wait 300ms after vehicle number is complete
    const timeoutId = setTimeout(() => {
      if ((formData.vehicleNumber.length >= 7 && formData.vehicleNumber.length <= 10) && vehicleValidation.isValid) {
        checkExistingPermit()
      }
    }, 300)

    return () => clearTimeout(timeoutId)
  }, [formData.vehicleNumber, vehicleValidation.isValid])

  // Auto-scroll to selected dropdown item
  useEffect(() => {
    if (showVehicleDropdown && dropdownItemRefs.current[selectedDropdownIndex]) {
      dropdownItemRefs.current[selectedDropdownIndex]?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest'
      })
    }
  }, [selectedDropdownIndex, showVehicleDropdown])

  // Handle vehicle selection from dropdown
  const handleVehicleSelect = async (vehicle) => {
    setFormData(prev => ({
      ...prev,
      vehicleNumber: vehicle.registrationNumber,
      permitHolderName: vehicle.ownerName || prev.permitHolderName,
      mobileNumber: vehicle.mobileNumber || prev.mobileNumber,
      partyId: vehicle.partyId?._id || vehicle.partyId || ''
    }))
    setShowVehicleDropdown(false)
    setVehicleMatches([])
    setVehicleError('')
    setSelectedDropdownIndex(0)

    // Validate the selected vehicle number
    const validation = validateVehicleNumberRealtime(vehicle.registrationNumber)
    setVehicleValidation(validation)

    // Check for existing permits for this vehicle
    if (validation.isValid && (vehicle.registrationNumber.length >= 7 && vehicle.registrationNumber.length <= 10)) {
      try {
        const response = await axios.get(`${API_URL}/api/national-permits/check-existing/${vehicle.registrationNumber}`, {
          withCredentials: true
        })

        if (response.data.success) {
          const permitStatus = response.data.data
          setExistingPermitStatus(permitStatus)

          // If there's an active Part A, prefill Part A data
          if (permitStatus.hasActivePartA && permitStatus.activePartA && !scanned.current.A) {
            const partA = permitStatus.activePartA
            setFormData(prev => ({
              ...prev,
              permitNumber: partA.permitNumber || prev.permitNumber,
              permitHolderName: partA.permitHolder || prev.permitHolderName,
              mobileNumber: partA.mobileNumber || prev.mobileNumber,
              validFrom: partA.validFrom || prev.validFrom,
              validTo: partA.validTo || prev.validTo
            }))
          }

          // If there's an active Part B, prefill Part B data
          if (permitStatus.hasActivePartB && permitStatus.activePartB && !scanned.current.B) {
            const partB = permitStatus.activePartB
            setFormData(prev => ({
              ...prev,
              authorizationNumber: partB.partBNumber || prev.authorizationNumber,
              typeBValidFrom: partB.validFrom || prev.typeBValidFrom,
              typeBValidTo: partB.validTo || prev.typeBValidTo
            }))
          }

          setPermitCheckError('')
        }
      } catch (error) {
        console.error('Error checking existing permit:', error)
        setPermitCheckError('Error checking existing permit')
        setExistingPermitStatus(null)
      }
    }
  }

  // Calculate valid to date (5 years minus 1 day from valid from) for Type A
  useEffect(() => {
    if (scanned.current.A?.validFrom && scanned.current.A.validFrom === formData.validFrom && scanned.current.A.validTo) return // keep the date printed on the permit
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
            const calculatedDate = formatDate(validToDate)

            setFormData(prev => ({
              ...prev,
              validTo: calculatedDate
            }))
          }
        }
      }
    }
  }, [formData.validFrom])

  // Calculate Type B valid to date (1 year from Type B valid from)
  useEffect(() => {
    if (scanned.current.B?.validFrom && scanned.current.B.validFrom === formData.typeBValidFrom && scanned.current.B.validTo) return // keep the date printed on the authorisation
    if (formData.typeBValidFrom) {
      // Parse DD-MM-YYYY or DD/MM/YYYY format
      const parts = formData.typeBValidFrom.split(/[/-]/)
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
            validToDate.setFullYear(validToDate.getFullYear() + 1)
            // Subtract 1 day (1 year minus 1 day)
            validToDate.setDate(validToDate.getDate() - 1)

            // Format date to DD-MM-YYYY
            const calculatedDate = formatDate(validToDate)

            setFormData(prev => ({
              ...prev,
              typeBValidTo: calculatedDate
            }))
          }
        }
      }
    }
  }, [formData.typeBValidFrom])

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

    // Auto-uppercase for permit numbers (Type A and Type B)
    if (name === 'permitNumber' || name === 'authorizationNumber') {
      setFormData(prev => ({
        ...prev,
        [name]: value.toUpperCase()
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

    // Auto-format date fields with smart date input
    if (name === 'validFrom' || name === 'validTo' || name === 'typeBValidFrom' || name === 'typeBValidTo') {
      const formatted = handleSmartDateInput(value, formData[name] || '')
      if (formatted !== null) {
        setFormData(prev => ({
          ...prev,
          [name]: formatted
        }))
      }
      return
    }

    // For other fields, just store the value as-is
    setFormData(prev => ({
      ...prev,
      [name]: value
    }))
  }

  const handlePartASelect = (e) => {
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
    setPartASelectedFile(file)
    setUploadedPartAPath('')
    const reader = new FileReader()
    reader.onloadend = () => setPartADocumentBase64(reader.result)
    reader.readAsDataURL(file)
  }

  const handlePartBSelect = (e) => {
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
    setPartBSelectedFile(file)
    setUploadedPartBPath('')
    const reader = new FileReader()
    reader.onloadend = () => setPartBDocumentBase64(reader.result)
    reader.readAsDataURL(file)
  }

  const handleRemovePartA = () => {
    setPartASelectedFile(null)
    setPartADocumentBase64('')
    setUploadedPartAPath('')
  }

  const handleRemovePartB = () => {
    setPartBSelectedFile(null)
    setPartBDocumentBase64('')
    setUploadedPartBPath('')
  }

  // Attach a part's document: upload it under the vehicle number, or keep it in the form (saved with the permit)
  const attachPartDocument = async (part, file, vehicleNumber) => {
    const setSelected = part === 'A' ? setPartASelectedFile : setPartBSelectedFile
    const setBase64 = part === 'A' ? setPartADocumentBase64 : setPartBDocumentBase64
    const setPath = part === 'A' ? setUploadedPartAPath : setUploadedPartBPath
    const base64 = await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(reader.result)
      reader.onerror = reject
      reader.readAsDataURL(file)
    })
    setSelected(file)
    if (vehicleNumber) {
      try {
        const res = await axios.post(`${API_URL}/api/upload/np-part-${part.toLowerCase()}-document`, {
          imageData: base64,
          vehicleNumber
        }, { withCredentials: true })
        if (res.data.success) {
          setBase64('')
          setPath(res.data.data.path)
          return
        }
      } catch {
        // keep it in the form instead; it is saved with the permit
      }
    }
    setPath('')
    setBase64(base64)
  }

  // AI scan of a Part A or Part B document: fills permit / authorisation number, vehicle number,
  // permit holder and validity, then attaches the document to that part
  const handleAiScan = async (chosenPart, e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!isPermitFile(file)) {
      toast.error('Please upload an image or PDF file')
      return
    }
    if (file.size > 12 * 1024 * 1024) {
      toast.error('File size must be less than 12MB')
      return
    }

    setScanningPart(chosenPart)
    const loading = toast.info(`Reading Part ${chosenPart} with AI...`, { autoClose: false, isLoading: true })
    let found = null
    try {
      found = await scanPermitDocument(file, chosenPart)
    } catch (err) {
      console.error('Permit AI scan failed:', err)
    }
    toast.dismiss(loading)

    // The document says which part it is; fill that part even if the other button was used
    const part = found?.documentPart === 'A' || found?.documentPart === 'B' ? found.documentPart : chosenPart
    if (found && part !== chosenPart) toast.info(`This document is Part ${part}, so it was filled in Part ${part}.`)

    const formVehicle = cleanVehicleNumber(formData.vehicleNumber || '')
    const formVehicleSet = validateVehicleNumberRealtime(formVehicle).isValid
    const docVehicle = found?.vehicleNumber || ''
    const useDocVehicle = !!docVehicle && !formVehicleSet
    if (docVehicle && formVehicleSet && docVehicle !== formVehicle) {
      toast.warning(`This permit is for ${docVehicle}, but the form has ${formVehicle}. Please check the vehicle number.`, { autoClose: 8000 })
    }

    const gotData = found && (found.permitNumber || found.authorizationNumber || found.validFrom || found.validTo || docVehicle)
    if (gotData) {
      if (part === 'A') {
        scanned.current.A = { validFrom: found.validFrom, validTo: found.validTo }
        setFormData(prev => ({
          ...prev,
          ...(useDocVehicle && { vehicleNumber: docVehicle }),
          permitNumber: found.permitNumber || prev.permitNumber,
          permitHolderName: found.permitHolderName || prev.permitHolderName,
          validFrom: found.validFrom || prev.validFrom,
          validTo: found.validTo || prev.validTo
        }))
      } else {
        scanned.current.B = { validFrom: found.validFrom, validTo: found.validTo }
        setFormData(prev => ({
          ...prev,
          ...(useDocVehicle && { vehicleNumber: docVehicle }),
          authorizationNumber: found.authorizationNumber || prev.authorizationNumber,
          permitNumber: prev.permitNumber || found.permitNumber,
          permitHolderName: prev.permitHolderName || found.permitHolderName,
          typeBValidFrom: found.validFrom || prev.typeBValidFrom,
          typeBValidTo: found.validTo || prev.typeBValidTo
        }))
      }
      if (useDocVehicle) setVehicleValidation(validateVehicleNumberRealtime(docVehicle))
      const number = part === 'A' ? found.permitNumber : (found.authorizationNumber || found.permitNumber)
      toast.success(`Part ${part} read${number ? `: ${number}` : ''}${found.validTo ? `, valid till ${found.validTo}` : ''}. Please check the details.`)
    } else {
      toast.error(`Could not read the Part ${part} details. The document is attached; please fill the details.`)
    }

    try {
      await attachPartDocument(part, file, useDocVehicle ? docVehicle : (formVehicleSet ? formVehicle : ''))
    } catch {
      toast.error(`Could not attach the Part ${part} document`)
    } finally {
      setScanningPart(null)
    }
  }

  // Handle Enter key to navigate to next field instead of submitting
  const handleInputKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()

      // Get current tabIndex
      const currentTabIndex = parseInt(e.target.getAttribute('tabIndex'))

      // If we're on the last field (paid = tabIndex 11), submit the form
      if (currentTabIndex === 11) {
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
      toast.error('Vehicle number must be 10 characters or less', {
        position: 'top-right',
        autoClose: 3000
      })
      return
    }

    // Check if both Part A and Part B are active - don't allow creating new permit
    if (existingPermitStatus && existingPermitStatus.hasActivePermit) {
      toast.error(existingPermitStatus.message || 'This vehicle already has an active national permit. You cannot create another permit until one of the parts expires or is expiring soon.', {
        position: 'top-right',
        autoClose: 5000
      })
      return
    }

    // Validate paid amount doesn't exceed total fee
    if (paidExceedsTotal) {
      toast.error('Paid amount cannot be more than the total fee!', {
        position: 'top-right',
        autoClose: 3000
      })
      return
    }

    const totalReceived = paymentReceived.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0)
    if (totalReceived > parseFloat(formData.totalFee || 0)) {
      toast.error('Total received amount in payment breakdown cannot be greater than the total fee!')
      return
    }

    // Check that at least one of Part A or Part B is filled
    const hasPartA = formData.permitNumber.trim() || formData.permitHolderName.trim() || formData.validFrom.trim()
    const hasPartB = formData.authorizationNumber.trim() || formData.typeBValidFrom.trim()
    if (!hasPartA && !hasPartB) {
      toast.error('Either Part A or Part B must be filled!', {
        position: 'top-right',
        autoClose: 3000
      })
      return
    }

    const dataToSubmit = {
      permitNumber: formData.permitNumber,
      permitHolder: formData.permitHolderName,
      vehicleNumber: formData.vehicleNumber,
      partAValidFrom: formData.validFrom,
      partAValidTo: formData.validTo,
      mobileNumber: formData.mobileNumber,
      partyId: formData.partyId || null,
      partBNumber: formData.authorizationNumber,
      partBValidFrom: formData.typeBValidFrom,
      partBValidTo: formData.typeBValidTo,
      totalFee: parseFloat(formData.totalFee) || 0,
      paid: parseFloat(formData.paid) || 0,
      balance: parseFloat(formData.balance) || 0,
      notes: formData.notes,
      partADocument: uploadedPartAPath || partADocumentBase64 || '',
      partBDocument: uploadedPartBPath || partBDocumentBase64 || ''
    }

    setIsSubmitting(true)
    try {
      const response = await axios.post(`${API_URL}/api/national-permits`, dataToSubmit, {
        withCredentials: true
      })

      if (response.data.success) {
        const recordId = response.data.data?._id

        const validPayments = paymentReceived.filter(p => p.date && p.amount && parseFloat(p.amount) > 0)
        if (validPayments.length > 0 && recordId) {
          try {
            await replacePaymentsForWork('NP', recordId, validPayments)
          } catch (paymentErr) {
            console.error('Failed to save payment received entries:', paymentErr)
            toast.warn('National Permit saved, but payment breakdown could not be saved.')
          }
        }

        const validExpenses = expenseItems.filter(e => e.date && e.name && e.amount && parseFloat(e.amount) > 0)
        if (recordId) {
          try {
            await replaceExpensesForWork('NP', recordId, validExpenses)
          } catch (expErr) {
            console.error('Failed to save expense entries:', expErr)
            toast.warn('National Permit saved, but expense breakdown could not be saved.')
          }
        }

        toast.success('National Permit added successfully!')

        if (onSubmit) {
          onSubmit()
        }

        onClose()
        setPartASelectedFile(null)
        setPartADocumentBase64('')
        setUploadedPartAPath('')
        setPartBSelectedFile(null)
        setPartBDocumentBase64('')
        setUploadedPartBPath('')
      }
    } catch (error) {
      console.error('Error adding National Permit:', error)
      toast.error(error.response?.data?.message || 'Failed to add National Permit')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!isOpen) return null

  return (
    <div className='fixed inset-0 bg-black/60 z-[70] flex items-center justify-center p-3 md:p-6'>
      <div className='bg-white rounded-2xl shadow-[0_24px_60px_-20px_rgba(15,23,42,0.45)] ring-1 ring-slate-900/5 w-[720px] max-w-[90vw] max-h-[94vh] overflow-hidden flex flex-col'>
        {/* Header */}
        <div className='relative shrink-0 overflow-hidden bg-gradient-to-r from-[#0b1b3f] via-indigo-950 to-violet-900 px-4 py-3 text-white shadow-[0_8px_20px_-12px_rgba(30,27,75,0.85)] md:px-5 md:py-4'>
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
              <h2 className='truncate text-[15px] font-bold tracking-tight text-white md:text-xl'>Add New National Permit</h2>
              <p className='mt-0.5 hidden text-xs text-violet-200/80 sm:block md:text-[13px]'>Part A and Part B permit details</p>
            </div>
            </div>
            <div className='ml-auto flex shrink-0 items-center gap-1.5 md:gap-2'>
              {/* Part A Upload Button */}
              <div className='relative overflow-hidden rounded-xl'>
                <button
                  type='button'
                  disabled={!!scanningPart}
                  className='flex items-center gap-1.5 rounded-xl bg-white px-2.5 py-1.5 text-xs font-semibold text-violet-900 shadow-sm transition hover:bg-violet-50 disabled:opacity-60 md:h-10 md:px-4 md:text-sm cursor-pointer'
                  title='Upload Part A: AI reads the permit number, vehicle number and validity'
                >
                  {scanningPart === 'A' ? (
                    <>
                      <svg className='h-4 w-4 animate-spin' fill='none' viewBox='0 0 24 24'>
                        <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4'></circle>
                        <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z'></path>
                      </svg>
                      <span className='hidden md:inline'>Part A</span>
                    </>
                  ) : (
                    <>
                      <svg className='h-4 w-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456z'/>
                      </svg>
                      <span className='hidden md:inline'>AI Part A</span>
                    </>
                  )}
                </button>
                <input
                  type='file'
                  accept='image/*,application/pdf'
                  disabled={!!scanningPart}
                  onChange={(e) => handleAiScan('A', e)}
                  className='absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed'
                />
              </div>
              {/* Part B Upload Button */}
              <div className='relative overflow-hidden rounded-xl'>
                <button
                  type='button'
                  disabled={!!scanningPart}
                  className='flex items-center gap-1.5 rounded-xl bg-white px-2.5 py-1.5 text-xs font-semibold text-violet-900 shadow-sm transition hover:bg-violet-50 disabled:opacity-60 md:h-10 md:px-4 md:text-sm cursor-pointer'
                  title='Upload Part B: AI reads the permit number, vehicle number and validity'
                >
                  {scanningPart === 'B' ? (
                    <>
                      <svg className='h-4 w-4 animate-spin' fill='none' viewBox='0 0 24 24'>
                        <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4'></circle>
                        <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z'></path>
                      </svg>
                      <span className='hidden md:inline'>Part B</span>
                    </>
                  ) : (
                    <>
                      <svg className='h-4 w-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456z'/>
                      </svg>
                      <span className='hidden md:inline'>AI Part B</span>
                    </>
                  )}
                </button>
                <input
                  type='file'
                  accept='image/*,application/pdf'
                  disabled={!!scanningPart}
                  onChange={(e) => handleAiScan('B', e)}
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
            {/* Vehicle & Contact Info Section */}
            <div className='mb-4 rounded-2xl border border-blue-300 bg-linear-to-br/srgb from-blue-100 via-blue-50 to-indigo-200 p-4 shadow-[0_4px_14px_-6px_rgba(37,99,235,0.3)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 rounded-t-2xl border-b border-blue-300 bg-linear-to-r/srgb from-blue-200 to-indigo-200 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-linear-to-br/srgb from-blue-600 to-indigo-700 text-sm font-bold text-white shadow-md shadow-blue-700/25 ring-1 ring-blue-300 md:h-10 md:w-10'>1</span>
                Vehicle & Contact Information
              </h3>

              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2'>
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
                      placeholder='CG04AA1234 or AA4793 or 4793'
                      maxLength='10'
                      tabIndex="1"
                      className={`w-full px-3.5 py-2.5 border rounded-[11px] bg-white focus:ring-4 focus:border-transparent font-mono ${
                        formData.vehicleNumber && !vehicleValidation.isValid
                          ? 'border-red-500 focus:ring-red-500'
                          : formData.vehicleNumber && vehicleValidation.isValid
                          ? 'border-green-500 focus:ring-blue-600/15'
                          : 'border-blue-200 focus:ring-blue-600/15'
                      }`}
                      autoFocus
                      required
                    />
                    {fetchingVehicle && (
                      <div className='absolute right-3 top-2.5'>
                        <svg className='animate-spin h-5 w-5 text-blue-700' xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'>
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
                          <p className='text-xs font-semibold text-blue-700'>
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
                                ? 'bg-violet-100 border-l-4 border-l-violet-600'
                                : 'hover:bg-[#f7f3ff]'
                            }`}
                          >
                            <div className='flex justify-between items-start'>
                              <div>
                                <p className={`font-mono font-bold text-sm ${
                                  index === selectedDropdownIndex ? 'text-blue-800' : 'text-blue-700'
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
                                index === selectedDropdownIndex ? 'text-blue-700' : 'text-violet-400'
                              }`} fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 5l7 7-7 7' />
                              </svg>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <p className='text-xs text-gray-500 mt-1'>

                  </p>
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
                    tabIndex="2"
                    className='w-full px-3.5 py-2.5 border border-blue-200 rounded-[11px] bg-white focus:outline-none focus:ring-4 focus:ring-blue-600/10 focus:border-blue-500'
                  />
                </div>

                {/* Existing Permit Status Info */}
                {existingPermitStatus && vehicleValidation.isValid && formData.vehicleNumber.length >= 7 && formData.vehicleNumber.length <= 10 && (
                  <div className='sm:col-span-2'>
                    {existingPermitStatus.hasActivePermit ? (
                      <div className='bg-red-100 border border-red-300 rounded-lg p-3'>
                        <div className='flex items-start gap-2'>
                          <svg className='w-5 h-5 text-red-600 mt-0.5 flex-shrink-0' fill='currentColor' viewBox='0 0 20 20'>
                            <path fillRule='evenodd' d='M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z' clipRule='evenodd' />
                          </svg>
                          <div>
                            <p className='text-sm font-bold text-red-800'>Active Permit Exists</p>
                            <p className='text-xs text-red-700 mt-1'>{existingPermitStatus.message}</p>
                          </div>
                        </div>
                      </div>
                    ) : existingPermitStatus.hasActivePartA && !existingPermitStatus.hasActivePartB ? (
                      <div className='bg-blue-100 border border-blue-300 rounded-lg p-3'>
                        <div className='flex items-start gap-2'>
                          <svg className='w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0' fill='currentColor' viewBox='0 0 20 20'>
                            <path fillRule='evenodd' d='M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z' clipRule='evenodd' />
                          </svg>
                          <div>
                            <p className='text-sm font-bold text-blue-800'>Part A is Active</p>
                            <p className='text-xs text-blue-700 mt-1'>{existingPermitStatus.message}</p>
                            <p className='text-xs text-blue-600 mt-1'>✓ Part A data has been auto-filled. Please add Part B details below.</p>
                          </div>
                        </div>
                      </div>
                    ) : existingPermitStatus.hasActivePartB && !existingPermitStatus.hasActivePartA ? (
                      <div className='bg-purple-100 border border-purple-300 rounded-lg p-3'>
                        <div className='flex items-start gap-2'>
                          <svg className='w-5 h-5 text-purple-600 mt-0.5 flex-shrink-0' fill='currentColor' viewBox='0 0 20 20'>
                            <path fillRule='evenodd' d='M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z' clipRule='evenodd' />
                          </svg>
                          <div>
                            <p className='text-sm font-bold text-purple-800'>Part B is Active</p>
                            <p className='text-xs text-purple-700 mt-1'>{existingPermitStatus.message}</p>
                            <p className='text-xs text-purple-600 mt-1'>✓ Part B data has been auto-filled. Please add Part A details above.</p>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className='bg-green-100 border border-green-300 rounded-lg p-3'>
                        <div className='flex items-start gap-2'>
                          <svg className='w-5 h-5 text-green-600 mt-0.5 flex-shrink-0' fill='currentColor' viewBox='0 0 20 20'>
                            <path fillRule='evenodd' d='M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z' clipRule='evenodd' />
                          </svg>
                          <div>
                            <p className='text-sm font-bold text-green-800'>Ready to Create</p>
                            <p className='text-xs text-green-700 mt-1'>{existingPermitStatus.message}</p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Part A Section */}

            <div className='mb-4 rounded-2xl border border-violet-300 bg-linear-to-br/srgb from-violet-100 via-violet-50 to-purple-200 p-4 shadow-[0_4px_14px_-6px_rgba(124,58,237,0.3)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 rounded-t-2xl border-b border-violet-300 bg-linear-to-r/srgb from-violet-200 to-purple-200 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-linear-to-br/srgb from-violet-600 to-purple-700 text-sm font-bold text-white shadow-md shadow-violet-700/25 ring-1 ring-violet-300 md:h-10 md:w-10'>2</span>
                Part A - Permit Details (5 Years Validity) <span className='text-xs font-normal text-gray-500'>(Optional if Part B filled)</span>
              </h3>

              {/* Show old Part A details if not active */}
              {existingPermitStatus && existingPermitStatus.oldPartADetails && (
                <div className='mb-4 bg-amber-50 border border-amber-300 rounded-lg p-4 shadow-sm'>
                  <div className='flex items-center gap-2 mb-3'>
                    <svg className='w-5 h-5 text-amber-600' fill='currentColor' viewBox='0 0 20 20'>
                      <path fillRule='evenodd' d='M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z' clipRule='evenodd' />
                    </svg>
                    <p className='text-sm font-bold text-amber-800'>
                      Previous Part A
                      <span className={`ml-2 px-2 py-0.5 rounded text-xs ${
                        existingPermitStatus.oldPartADetails.status === 'expired'
                          ? 'bg-red-100 text-red-700 border border-red-300'
                          : 'bg-violet-100 text-violet-700 border border-violet-300'
                      }`}>
                        {existingPermitStatus.oldPartADetails.status === 'expired' ? 'Expired' : 'Expiring Soon'}
                      </span>
                    </p>
                  </div>
                  <div className='grid grid-cols-1 md:grid-cols-2 gap-3 bg-white rounded-md p-3 border border-amber-200'>
                    <div className='flex flex-col'>
                      <span className='text-xs text-gray-500 font-medium mb-1'>Permit Number</span>
                      <span className='text-sm font-semibold text-gray-800'>{existingPermitStatus.oldPartADetails.permitNumber}</span>
                    </div>
                    <div className='flex flex-col'>
                      <span className='text-xs text-gray-500 font-medium mb-1'>Permit Holder</span>
                      <span className='text-sm font-semibold text-gray-800'>{existingPermitStatus.oldPartADetails.permitHolder}</span>
                    </div>
                    <div className='flex flex-col'>
                      <span className='text-xs text-gray-500 font-medium mb-1'>Valid From</span>
                      <span className='text-sm font-semibold text-green-600'>{existingPermitStatus.oldPartADetails.validFrom}</span>
                    </div>
                    <div className='flex flex-col'>
                      <span className='text-xs text-gray-500 font-medium mb-1'>Valid To</span>
                      <span className={`text-sm font-semibold ${
                        existingPermitStatus.oldPartADetails.status === 'expired' ? 'text-red-600' : 'text-violet-700'
                      }`}>
                        {existingPermitStatus.oldPartADetails.validTo}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2'>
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
                    placeholder='Enter Type A Permit Number'
                    tabIndex="3"
                    className='w-full px-3.5 py-2.5 border border-violet-200 rounded-[11px] bg-white focus:outline-none focus:ring-4 focus:ring-violet-600/10 focus:border-violet-500 font-mono'
                  />
                </div>

                {/* Permit Holder Name */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Name of Permit Holder
                  </label>
                  <input
                    type='text'
                    name='permitHolderName'
                    value={formData.permitHolderName}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='Rajesh Transport Services'
                    tabIndex="4"
                    className='w-full px-3.5 py-2.5 border border-violet-200 rounded-[11px] bg-white focus:outline-none focus:ring-4 focus:ring-violet-600/10 focus:border-violet-500'
                  />
                </div>

                {/* Valid From */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Valid From
                  </label>
                  <input
                    type='text'
                    name='validFrom'
                    value={formData.validFrom}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='Type: 240125 or 24012025'
                    tabIndex="5"
                    className='w-full px-3.5 py-2.5 border border-violet-200 rounded-[11px] bg-white focus:outline-none focus:ring-4 focus:ring-violet-600/10 focus:border-violet-500'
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
                    onKeyDown={handleInputKeyDown}
                    placeholder='Will be calculated automatically'
                    tabIndex="6"
                    className='w-full px-3.5 py-2.5 border border-violet-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-violet-600/10 focus:border-violet-500 bg-violet-100/60'
                  />
                </div>
              </div>
            </div>

            {/* Part B Authorization Section */}

            <div className='mb-4 rounded-2xl border border-teal-300 bg-linear-to-br/srgb from-teal-100 via-teal-50 to-emerald-200 p-4 shadow-[0_4px_14px_-6px_rgba(13,148,136,0.3)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 rounded-t-2xl border-b border-teal-300 bg-linear-to-r/srgb from-teal-200 to-emerald-200 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-linear-to-br/srgb from-teal-600 to-emerald-700 text-sm font-bold text-white shadow-md shadow-teal-700/25 ring-1 ring-teal-300 md:h-10 md:w-10'>3</span>
                <span className='text-sm md:text-base'>Part B - Authorization (1 Year Validity)</span> <span className='text-xs font-normal text-gray-500'>(Optional if Part A filled)</span>
              </h3>

              {/* Show old Part B details if not active */}
              {existingPermitStatus && existingPermitStatus.oldPartBDetails && (
                <div className='mb-4 bg-amber-50 border border-amber-300 rounded-lg p-3'>
                  <p className='text-xs font-bold text-amber-800 mb-2'>Previous Part B ({existingPermitStatus.oldPartBDetails.status}):</p>
                  <div className='grid grid-cols-3 gap-2 text-xs text-amber-700'>
                    <div><strong>Auth No:</strong> {existingPermitStatus.oldPartBDetails.authNumber}</div>
                    <div><strong>Valid From:</strong> {existingPermitStatus.oldPartBDetails.validFrom}</div>
                    <div><strong>Valid To:</strong> {existingPermitStatus.oldPartBDetails.validTo}</div>
                  </div>
                </div>
              )}

              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-3'>
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Authorization Number
                  </label>
                  <input
                    type='text'
                    name='authorizationNumber'
                    value={formData.authorizationNumber}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='Enter National Permit Authorization No.'
                    tabIndex="7"
                    className='w-full px-3.5 py-2.5 border border-teal-200 rounded-[11px] bg-white focus:outline-none focus:ring-4 focus:ring-teal-600/10 focus:border-teal-500 font-semibold'
                  />
                </div>

                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Valid From
                  </label>
                  <input
                    type='text'
                    name='typeBValidFrom'
                    value={formData.typeBValidFrom}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='Type: 240125 or 24012025'
                    tabIndex="8"
                    className='w-full px-3.5 py-2.5 border border-teal-200 rounded-[11px] bg-white focus:outline-none focus:ring-4 focus:ring-teal-600/10 focus:border-teal-500'
                  />
                </div>

                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Valid To
                    <span className='ml-2 text-xs font-normal text-green-600'>(Auto: 1 Year from Valid From)</span>
                  </label>
                  <input
                    type='text'
                    name='typeBValidTo'
                    value={formData.typeBValidTo}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='Will be calculated automatically'
                    tabIndex="9"
                    className='w-full px-3.5 py-2.5 border border-teal-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-teal-600/10 focus:border-teal-500 bg-emerald-100/60'
                  />
                </div>
              </div>
            </div>

            {/* Fees Section */}
            <div className='mb-4 rounded-2xl border border-amber-300 bg-linear-to-br/srgb from-amber-100 via-amber-50 to-orange-200 p-4 shadow-[0_4px_14px_-6px_rgba(217,119,6,0.3)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 rounded-t-2xl border-b border-amber-300 bg-linear-to-r/srgb from-amber-200 to-orange-200 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-linear-to-br/srgb from-amber-600 to-orange-700 text-sm font-bold text-white shadow-md shadow-amber-700/25 ring-1 ring-amber-300 md:h-10 md:w-10'>4</span>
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
                    tabIndex="10"
                    className='w-full px-3.5 py-2.5 border border-amber-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-amber-600/10 focus:border-amber-500 font-semibold'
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
                    tabIndex="11"
                    className={`w-full px-3 py-2 border rounded-lg focus:ring-2 font-semibold ${
                      paidExceedsTotal
                        ? 'border-red-500 focus:ring-red-500 bg-red-50'
                        : 'border-gray-300 focus:ring-violet-600/15 focus:border-transparent'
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
                    Balance (₹) <span className='text-red-500'>*</span>
                  </label>
                  <input
                    type='number'
                    name='balance'
                    value={formData.balance}
                    onChange={handleChange}
                    placeholder=''
                    className='w-full px-3.5 py-2.5 border border-amber-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-amber-600/10 focus:border-amber-500 font-semibold'
                    required
                  />
                </div>
              </div>
            </div>

            {/* Document Uploads */}
            <div className='mb-4 rounded-2xl border border-rose-300 bg-linear-to-br/srgb from-rose-100 via-rose-50 to-pink-200 p-4 shadow-[0_4px_14px_-6px_rgba(225,29,72,0.3)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 rounded-t-2xl border-b border-rose-300 bg-linear-to-r/srgb from-rose-200 to-pink-200 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-linear-to-br/srgb from-rose-600 to-pink-700 text-sm font-bold text-white shadow-md shadow-rose-700/25 ring-1 ring-rose-300 md:h-10 md:w-10'>
                  <svg className='w-3 h-3 md:w-4 md:h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                    <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12' />
                  </svg>
                </span>
                Document Uploads
              </h3>
              <div className='grid grid-cols-1 gap-4 sm:grid-cols-2'>
                {/* Part A Document Upload */}
                <div>
                  <h4 className='text-xs font-bold mb-2 uppercase text-violet-700'>Part A Document</h4>
                  {(partASelectedFile || uploadedPartAPath) ? (
                    <div className='bg-white rounded-xl border border-slate-200 p-3'>
                      {(uploadedPartAPath || partADocumentBase64) && !partASelectedFile?.type?.startsWith('image/') && partASelectedFile?.type !== 'application/pdf' ? null : (
                        <>
                          {(partADocumentBase64 || (uploadedPartAPath && partASelectedFile?.type?.startsWith('image/'))) && (
                            <div className='mb-2'>
                              <img
                                src={uploadedPartAPath ? `${API_URL}${uploadedPartAPath}` : partADocumentBase64}
                                alt='Part A preview'
                                className='w-full h-32 object-contain rounded border border-blue-200 bg-blue-50'
                              />
                            </div>
                          )}
                          {partASelectedFile?.type === 'application/pdf' && (
                            <div className='flex items-center gap-3 mb-2'>
                              <svg className='w-8 h-8 text-red-500' fill='currentColor' viewBox='0 0 24 24'>
                                <path d='M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z' />
                                <path d='M14 2v6h6M16 13H8m0 4h8m-8-8h2' fill='none' stroke='currentColor' />
                              </svg>
                              <span className='text-sm font-semibold text-gray-700 truncate'>{partASelectedFile?.name || 'Part A Document'}</span>
                            </div>
                          )}
                          {uploadedPartAPath && !partASelectedFile && (
                            <p className='text-xs text-green-600 font-semibold mb-2'>✓ Document uploaded</p>
                          )}
                        </>
                      )}
                      <button
                        type='button'
                        onClick={handleRemovePartA}
                        className='text-xs text-red-500 hover:text-red-700 font-semibold cursor-pointer'
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <div className='relative'>
                      <label className='flex flex-col items-center justify-center w-full h-28 border-2 border-dashed border-violet-300 rounded-xl cursor-pointer bg-gradient-to-br from-pink-50 to-violet-50 hover:from-pink-100 hover:to-violet-100 transition'>
                        <div className='flex flex-col items-center justify-center py-3'>
                          <svg className='w-6 h-6 md:w-8 md:h-8 text-violet-600 mb-1' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                            <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12' />
                          </svg>
                          <p className='text-xs text-violet-600 font-semibold'>Click to upload</p>
                          <p className='text-xs text-slate-500 mt-0.5'>Image or PDF (max 12MB)</p>
                        </div>
                        <input
                          type='file'
                          accept='image/*,application/pdf'
                          onChange={handlePartASelect}
                          className='hidden'
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* Part B Document Upload */}
                <div>
                  <h4 className='text-xs font-bold mb-2 uppercase text-teal-700'>Part B Document</h4>
                  {(partBSelectedFile || uploadedPartBPath) ? (
                    <div className='bg-white rounded-xl border border-slate-200 p-3'>
                      {(uploadedPartBPath || partBDocumentBase64) && !partBSelectedFile?.type?.startsWith('image/') && partBSelectedFile?.type !== 'application/pdf' ? null : (
                        <>
                          {(partBDocumentBase64 || (uploadedPartBPath && partBSelectedFile?.type?.startsWith('image/'))) && (
                            <div className='mb-2'>
                              <img
                                src={uploadedPartBPath ? `${API_URL}${uploadedPartBPath}` : partBDocumentBase64}
                                alt='Part B preview'
                                className='w-full h-32 object-contain rounded border border-purple-200 bg-purple-50'
                              />
                            </div>
                          )}
                          {partBSelectedFile?.type === 'application/pdf' && (
                            <div className='flex items-center gap-3 mb-2'>
                              <svg className='w-8 h-8 text-red-500' fill='currentColor' viewBox='0 0 24 24'>
                                <path d='M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z' />
                                <path d='M14 2v6h6M16 13H8m0 4h8m-8-8h2' fill='none' stroke='currentColor' />
                              </svg>
                              <span className='text-sm font-semibold text-gray-700 truncate'>{partBSelectedFile?.name || 'Part B Document'}</span>
                            </div>
                          )}
                          {uploadedPartBPath && !partBSelectedFile && (
                            <p className='text-xs text-green-600 font-semibold mb-2'>✓ Document uploaded</p>
                          )}
                        </>
                      )}
                      <button
                        type='button'
                        onClick={handleRemovePartB}
                        className='text-xs text-red-500 hover:text-red-700 font-semibold cursor-pointer'
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <div className='relative'>
                      <label className='flex flex-col items-center justify-center w-full h-28 border-2 border-dashed border-teal-300 rounded-xl cursor-pointer bg-gradient-to-br from-emerald-50 to-teal-50 hover:from-emerald-100 hover:to-teal-100 transition'>
                        <div className='flex flex-col items-center justify-center py-3'>
                          <svg className='w-6 h-6 md:w-8 md:h-8 text-teal-600 mb-1' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                            <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12' />
                          </svg>
                          <p className='text-xs text-teal-700 font-semibold'>Click to upload</p>
                          <p className='text-xs text-slate-500 mt-0.5'>Image or PDF (max 12MB)</p>
                        </div>
                        <input
                          type='file'
                          accept='image/*,application/pdf'
                          onChange={handlePartBSelect}
                          className='hidden'
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            </div>
            {/* Additional Details (Collapsible) */}
            <div className='mt-5 border-t border-slate-100 pt-5'>
            <button
              type='button'
              onClick={() => setShowAdditionalDetails(!showAdditionalDetails)}
              className='group flex w-full items-center justify-between rounded-xl border border-indigo-300 bg-linear-to-r/srgb from-indigo-100 via-indigo-50 to-violet-200 p-3 shadow-[0_4px_14px_-6px_rgba(79,70,229,0.3)] transition hover:from-indigo-200 hover:to-violet-200'
            >
              <span className='text-sm md:text-base font-bold text-slate-800 transition-colors flex items-center gap-2'>
                <svg className='w-4 h-4 text-indigo-700' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z' />
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M15 12a3 3 0 11-6 0 3 3 0 016 0z' />
                </svg>
                Additional Detail <span className='text-[10px] md:text-xs font-normal text-slate-500'>(Manage Expense & Payment Details)</span>
              </span>
              <div className='flex items-center gap-2'>
                <span className='text-[10px] text-white font-semibold bg-indigo-600 px-2 py-0.5 rounded-full'>{showAdditionalDetails ? 'Hide' : 'Show'}</span>
                <svg className={'w-5 h-5 text-indigo-700 transition-transform duration-200 ' + (showAdditionalDetails ? 'rotate-180' : '')} fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 9l-7 7-7-7' />
                </svg>
              </div>
            </button>

            {showAdditionalDetails && (
              <div className='mt-4 space-y-4'>
                {/* Expense Breakdown Section */}
                <div className='rounded-2xl border border-cyan-300 bg-linear-to-br/srgb from-cyan-100 via-cyan-50 to-sky-200 p-4 shadow-[0_4px_14px_-6px_rgba(8,145,178,0.3)]'>
                  <div className='flex flex-col items-start md:flex-row md:justify-between md:items-center gap-3 mb-4'>
                    <h3 className='flex items-center gap-3 text-sm font-bold text-slate-800 md:text-base'>
                      <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-linear-to-br/srgb from-cyan-600 to-sky-700 text-sm font-bold text-white shadow-md shadow-cyan-700/25 ring-1 ring-cyan-300 md:h-10 md:w-10'>5</span>
                      Expense Breakdown
                    </h3>
                    <button
                      type='button'
                      onClick={addExpenseItem}
                      className='self-end md:self-auto inline-flex h-9 items-center gap-1.5 rounded-xl bg-cyan-600 px-3.5 text-xs font-semibold text-white shadow-sm ring-1 ring-cyan-700/20 transition hover:bg-cyan-700 md:text-sm'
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
                              className='w-full px-3.5 py-2.5 border border-cyan-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-cyan-600/10 focus:border-cyan-500 text-sm font-semibold'
                            />
                          </div>
                          <div className='md:col-span-3'>
                            <input
                              type='text'
                              placeholder='Expense name (e.g. Commission)'
                              value={item.name}
                              onChange={(e) => handleExpenseBreakupChange(index, 'name', e.target.value)}
                              className='w-full px-3.5 py-2.5 border border-cyan-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-cyan-600/10 focus:border-cyan-500 text-sm font-semibold'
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
                                className='w-full pl-8 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-cyan-600/10 focus:border-cyan-500 text-sm font-semibold'
                              />
                            </div>
                          </div>
                          <div className='md:col-span-3'>
                            <input
                              type='text'
                              placeholder='Notes (optional)'
                              value={item.remark || ''}
                              onChange={(e) => handleExpenseBreakupChange(index, 'remark', e.target.value)}
                              className='w-full px-3.5 py-2.5 border border-cyan-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-cyan-600/10 focus:border-cyan-500 text-sm'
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
                        <span className='text-lg font-black text-cyan-800'>
                          ₹{expenseItems.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Payment Received Breakdown Section */}
                <div className='rounded-2xl border border-slate-300 bg-linear-to-br/srgb from-slate-100 via-slate-50 to-indigo-200 p-4 shadow-[0_4px_14px_-6px_rgba(71,85,105,0.3)]'>
                  <div className='flex justify-between items-center mb-3'>
                    <h4 className='text-sm md:text-base font-bold text-gray-800'>Payment Received Breakdown (Optional)</h4>
                    <button
                      type='button'
                      onClick={addPaymentReceivedItem}
                      className='flex h-9 items-center gap-1 rounded-xl bg-slate-600 px-3.5 text-xs font-semibold text-white shadow-sm ring-1 ring-slate-700/20 transition hover:bg-slate-700 md:text-sm'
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
                        <div key={index} className='grid grid-cols-1 md:grid-cols-12 gap-2 bg-white p-2 rounded-lg border border-slate-200'>
                          <div className='md:col-span-3'>
                            <input
                              type='date'
                              value={item.date}
                              onChange={(e) => handlePaymentReceivedChange(index, 'date', e.target.value)}
                              className='w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-4 focus:ring-slate-600/10 focus:border-slate-500 text-sm font-semibold'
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
                                className='w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-4 focus:ring-slate-600/10 focus:border-slate-500 text-sm font-semibold'
                              />
                            </div>
                          </div>
                          <div className='md:col-span-2'>
                            <select
                              value={item.paymentMode}
                              onChange={(e) => handlePaymentReceivedChange(index, 'paymentMode', e.target.value)}
                              className='w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-4 focus:ring-slate-600/10 focus:border-slate-500 text-sm font-semibold'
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
                              className='w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-4 focus:ring-slate-600/10 focus:border-slate-500 text-sm font-semibold'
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
                                className='w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-4 focus:ring-slate-600/10 focus:border-slate-500 text-sm'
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
                        <div className='flex justify-end items-center bg-slate-100 p-2 rounded-lg border border-slate-300 w-full md:w-auto'>
                          <span className='text-sm font-bold text-gray-800'>Total Received: </span>
                          <span className='text-sm font-bold text-slate-700 ml-2'>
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

          {/* Footer Actions - Fixed at Bottom */}
          <div className='flex shrink-0 items-center justify-between gap-3 border-t border-slate-200/80 bg-white px-4 py-3 shadow-[0_-8px_20px_-16px_rgba(15,23,42,0.35)] md:px-5'>
            <div className='hidden items-center gap-2 rounded-xl border border-emerald-100 bg-gradient-to-r from-emerald-50 to-teal-50/70 px-3 py-2 text-xs font-medium text-emerald-800 sm:flex'>
              <span><span className='font-bold text-red-500'>*</span> Required fields</span>
              <span className='text-emerald-300'>|</span>
              <span><kbd className='rounded-md border border-emerald-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-emerald-700'>Ctrl+Enter</kbd> to submit</span>
            </div>

            <div className='flex w-full gap-2 md:w-auto md:gap-3 sm:ml-auto'>
              <button
                type='button'
                onClick={onClose}
                className='flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-slate-300 hover:bg-slate-100 md:h-11 md:flex-none md:px-5 md:text-sm'
              >
                Cancel
              </button>

              <button
                type='submit'
                disabled={isSubmitting}
                className='flex h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-950 via-violet-950 to-violet-900 px-5 text-xs font-bold text-white shadow-[0_8px_18px_-10px_rgba(30,27,75,0.85)] transition hover:-translate-y-px hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-violet-600/20 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 md:h-11 md:flex-none md:px-6 md:text-sm'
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
                    Add Permit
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

export default IssueNewPermitModal
