import { useState, useEffect, useRef } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { handleDateBlur as utilHandleDateBlur, handleSmartDateInput, normalizeAIExtractedDate } from '../../../utils/dateFormatter'
import { validateVehicleNumberRealtime } from '../../../utils/vehicleNoCheck'
import { handlePaymentCalculation } from '../../../utils/paymentValidation'
import DocumentScannerPreview from '../../../components/DocumentScannerPreview'
import { pdfToImages } from '../../../utils/pdfToImages'
import { replacePaymentsForWork } from '../../../utils/paymentReceivedApi'
import { replaceExpensesForWork } from '../../../utils/expenseBreakdownApi'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

const AddTaxModal = ({ isOpen, onClose, onSubmit, prefilledVehicleNumber = '', prefilledOwnerName = '', prefilledMobileNumber = '' }) => {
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
  const [scanningFile, setScanningFile] = useState(null)
  const [isExtractingTax, setIsExtractingTax] = useState(false)
  const [roadTaxDocument, setRoadTaxDocument] = useState('')
  const [docPreview, setDocPreview] = useState(null)
  const [uploadingDoc, setUploadingDoc] = useState(false)
  const [paymentReceived, setPaymentReceived] = useState([{ date: '', amount: '', paymentMode: 'Cash', remark: '', receivedBy: '' }])
  const [expenseItems, setExpenseItems] = useState([{ date: '', name: '', amount: '', remark: '' }])
  const [showAdditionalDetails, setShowAdditionalDetails] = useState(false)
  const [employees, setEmployees] = useState([])

  const [formData, setFormData] = useState({
    date: '',
    receiptNo: '',
    vehicleNumber: prefilledVehicleNumber,
    ownerName: prefilledOwnerName,
    mobileNumber: prefilledMobileNumber,
    partyId: '',
    totalAmount: '0',
    paidAmount: '0',
    balance: '0',
    taxAmount: '',
    taxFrom: '',
    taxTo: ''
  })
  const [taxPeriod, setTaxPeriod] = useState('Q1') // Q1=3mo, Q2=6mo, Q3=9mo, Q4=12mo

  // Validate date and check if it's valid
  const isValidDate = (day, month, year) => {
    // Basic range checks
    if (day < 1 || day > 31) return false
    if (month < 1 || month > 12) return false
    if (year < 1900 || year > 2100) return false

    // Check days in month
    const daysInMonth = new Date(year, month, 0).getDate()
    return day <= daysInMonth
  }

  // Reset form when modal closes or when prefilled values change
  useEffect(() => {
    if (!isOpen) {
      setFormData({
        date: '',
        receiptNo: '',
        vehicleNumber: prefilledVehicleNumber,
        ownerName: prefilledOwnerName,
        mobileNumber: prefilledMobileNumber,
        partyId: '',
        totalAmount: '0',
        paidAmount: '0',
        balance: '0',
        taxAmount: '',
        taxFrom: '',
        taxTo: ''
      })
      setTaxPeriod('Q1') // Reset to Q1
      setDateError({ taxFrom: '', taxTo: '' })
      setVehicleError('')
      setFetchingVehicle(false)
      setVehicleMatches([])
      setShowVehicleDropdown(false)
      setSelectedDropdownIndex(0)
      setScanningFile(null)
      setIsExtractingTax(false)
      setRoadTaxDocument('')
      setDocPreview(null)
    }
  }, [isOpen, prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber])

  // Set prefilled values when modal opens
  useEffect(() => {
    if (isOpen && (prefilledVehicleNumber || prefilledOwnerName || prefilledMobileNumber)) {
      setFormData(prev => ({
        ...prev,
        vehicleNumber: prefilledVehicleNumber,
        ownerName: prefilledOwnerName,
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
        return
      }

      setFetchingVehicle(true)
      setVehicleError('')

      try {
        const response = await axios.get(`${API_URL}/api/vehicle-registrations/search/${searchInput}`,{withCredentials:true})

        if (response.data.success) {
          // Check if multiple vehicles found
          if (response.data.multiple) {
            // Show dropdown with multiple matches
            setVehicleMatches(response.data.data)
            setShowVehicleDropdown(true)
            setSelectedDropdownIndex(0) // Reset to first item
            setVehicleError('')
          } else {
            // Single match found - auto-fill including full vehicle number, owner name, mobile number, and partyId
            const vehicleData = response.data.data
            setFormData(prev => ({
              ...prev,
              vehicleNumber: vehicleData.registrationNumber, // Replace partial input with full number
              ownerName: vehicleData.ownerName || prev.ownerName,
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
  const handleVehicleSelect = (vehicle) => {
    setFormData(prev => ({
      ...prev,
      vehicleNumber: vehicle.registrationNumber,
      ownerName: vehicle.ownerName || prev.ownerName,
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
  }

  // Calculate tax to date based on selected quarter period
  useEffect(() => {
    if (formData.taxFrom) {
      // Parse DD-MM-YYYY or DD/MM/YYYY format
      const parts = formData.taxFrom.split(/[/-]/)
      if (parts.length === 3) {
        const day = parseInt(parts[0], 10)
        const month = parseInt(parts[1], 10) - 1 // Month is 0-indexed
        const year = parseInt(parts[2], 10)

        // Check if date is valid
        if (!isNaN(day) && !isNaN(month) && !isNaN(year) && year > 1900) {
          const taxFromDate = new Date(year, month, day)

          // Check if the date object is valid
          if (!isNaN(taxFromDate.getTime())) {
            const taxToDate = new Date(taxFromDate)

            // Calculate based on selected quarter
            const monthsToAdd = {
              'Q1': 3,
              'Q2': 6,
              'Q3': 9,
              'Q4': 12
            }

            taxToDate.setMonth(taxToDate.getMonth() + monthsToAdd[taxPeriod])
            // Subtract 1 day
            taxToDate.setDate(taxToDate.getDate() - 1)

            // Format date to DD-MM-YYYY
            const newDay = String(taxToDate.getDate()).padStart(2, '0')
            const newMonth = String(taxToDate.getMonth() + 1).padStart(2, '0')
            const newYear = taxToDate.getFullYear()

            setFormData(prev => ({
              ...prev,
              taxTo: `${newDay}-${newMonth}-${newYear}`
            }))
          }
        }
      }
    }
  }, [formData.taxFrom, taxPeriod])

  // Auto-calculate balance when total amount or paid amount changes
  useEffect(() => {
    const total = parseFloat(formData.totalAmount) || 0
    let paid = parseFloat(formData.paidAmount) || 0

    // Cap paid amount at total if it exceeds
    if (paid > total && total > 0) {
      paid = total
      setPaidExceedsTotal(false)
      setFormData(prev => ({
        ...prev,
        paidAmount: paid.toString(),
        balance: '0'
      }))
    } else {
      const calculatedBalance = total - paid
      setPaidExceedsTotal(false)
      setFormData(prev => ({
        ...prev,
        balance: calculatedBalance.toString()
      }))
    }
  }, [formData.totalAmount, formData.paidAmount])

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

    // Remove dashes from receipt number to store as uppercase
    if (name === 'receiptNo') {
      const cleanedValue = value.replace(/-/g, '').toUpperCase()
      setFormData(prev => ({
        ...prev,
        [name]: cleanedValue
      }))
      return
    }

    // Handle payment fields with leading zero removal
    if (name === 'totalAmount' || name === 'paidAmount') {
      // Remove leading zero when user starts typing
      let finalValue = value
      if (value.length > 0) {
        if (name === 'totalAmount' && formData.totalAmount === '0') {
          finalValue = value.replace(/^0+/, '') || '0'
        } else if (name === 'paidAmount' && formData.paidAmount === '0') {
          finalValue = value.replace(/^0+/, '') || '0'
        }
      }

      setFormData(prev => ({
        ...prev,
        [name]: finalValue
      }))
      return
    }

    // Handle taxAmount field (optional, no special zero handling)
    if (name === 'taxAmount') {
      setFormData(prev => ({
        ...prev,
        [name]: value
      }))
      return
    }

    // Handle date fields with smart validation and formatting
    if (name === 'taxFrom' || name === 'taxTo') {
      const formatted = handleSmartDateInput(value, formData[name] || '')
      if (formatted !== null) {
        setFormData(prev => ({
          ...prev,
          [name]: formatted
        }))
      }
      return
    }

    // Convert owner name to uppercase
    const uppercaseFields = ['ownerName']
    const finalValue = uppercaseFields.includes(name) ? value.toUpperCase() : value

    setFormData(prev => ({
      ...prev,
      [name]: finalValue
    }))
  }

  const handleDateBlur = (e) => {
    const { name, value } = e.target

    // Only format date fields
    if (name === 'taxFrom' || name === 'taxTo') {
      if (!value.trim()) {
        setDateError(prev => ({ ...prev, [name]: '' }))
        return
      }

      const parts = value.split(/[/-]/)

      // Only format if we have a complete date with 3 parts
      if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
        let day = parseInt(parts[0], 10)
        let month = parseInt(parts[1], 10)
        let year = parseInt(parts[2], 10)

        // Auto-expand 2-digit year to 4-digit (only when exactly 2 digits)
        if (parts[2].length === 2 && /^\d{2}$/.test(parts[2])) {
          // Convert 2-digit year to 4-digit (00-50 → 2000-2050, 51-99 → 1951-1999)
          year = year <= 50 ? 2000 + year : 1900 + year
        }

        // Validate the date
        if (!isValidDate(day, month, year)) {
          setDateError(prev => ({
            ...prev,
            [name]: `Invalid date. ${month === 2 ? 'February' : month === 4 || month === 6 || month === 9 || month === 11 ? 'This month' : 'This month'} ${
              month === 2 ? 'has max 28/29 days' : month === 4 || month === 6 || month === 9 || month === 11 ? 'has max 30 days' : 'has max 31 days'
            }`
          }))
          // Clear the invalid date
          setFormData(prev => ({
            ...prev,
            [name]: ''
          }))
          return
        }

        // Clear error if date is valid
        setDateError(prev => ({ ...prev, [name]: '' }))

        // Normalize to DD-MM-YYYY format (if year is 4 digits or was expanded)
        if (year.toString().length === 4) {
          const formattedDay = String(day).padStart(2, '0')
          const formattedMonth = String(month).padStart(2, '0')
          const formattedValue = `${formattedDay}-${formattedMonth}-${year}`
          setFormData(prev => ({
            ...prev,
            [name]: formattedValue
          }))
        }
      } else {
        setDateError(prev => ({ ...prev, [name]: 'Please enter date in DD-MM-YYYY or DD/MM/YYYY format' }))
      }
    }
  }

  // Handle Enter key to navigate to next field instead of submitting
  const handleInputKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()

      // Get current tabIndex
      const currentTabIndex = parseInt(e.target.getAttribute('tabIndex'))

      // If we're on the last field (taxAmount = tabIndex 10), submit the form
      if (currentTabIndex === 10) {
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

  const handleTaxExtractionUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type === 'application/pdf') {
       // Direct upload to backend for parsing
       e.target.value = '';
       await processExtraction(file);
    } else if (file.type.startsWith('image/')) {
       // Send to scanner preview
       setScanningFile(file);
       e.target.value = '';
    } else {
       toast.error('Please upload an image or PDF file for extraction.', { position: 'top-right', autoClose: 3000 });
       return;
    }
  }

  const handleScannerConfirm = async (processedImageFile) => {
    setScanningFile(null);
    await processExtraction(processedImageFile);
  }

  const processExtraction = async (fileToProcess) => {
    setIsExtractingTax(true);
    const updateToast = toast.info('Analyzing document, please wait...', { autoClose: false, isLoading: true });

    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        try {
          const base64String = reader.result;
          const response = await axios.post(
            `${API_URL}/api/ocr/tax`,
            { imageBase64: base64String },
            { withCredentials: true }
          );

          if (response.data.success && response.data.data) {
            const resultData = response.data.data;
            
            // Map the result properties to formData safely
            setFormData(prev => {
              const updated = { ...prev };
              Object.keys(resultData).forEach(key => {
                if (resultData[key] && Object.prototype.hasOwnProperty.call(updated, key)) {
                  if (key === 'taxFrom' || key === 'taxTo') {
                      const normalizedStr = normalizeAIExtractedDate(resultData[key]);
                      const formatted = handleSmartDateInput(normalizedStr, '');
                      if (formatted) updated[key] = formatted;
                  } else {
                      updated[key] = resultData[key].toUpperCase();
                  }
                }
              });

              // Trigger vehicle validation if registrationNumber changes
              if (resultData.vehicleNumber) {
                 const validation = validateVehicleNumberRealtime(resultData.vehicleNumber);
                 setVehicleValidation(validation);
              }
              
              return updated;
            });
            
            toast.dismiss(updateToast);
            toast.success('Tax Details Extracted Successfully!', { position: 'top-right', autoClose: 3000 });

          } else {
            toast.dismiss(updateToast);
            toast.error('Failed to extract data correctly.', { position: 'top-right', autoClose: 3000 });
          }
        } catch (err) {
            console.error(err);

            // Handle scanned/image-only PDFs (HTTP 422)
            if (err.response?.status === 422 && err.response?.data?.isScannedPdf && fileToProcess?.type === 'application/pdf') {
              toast.dismiss(updateToast);
              const fallbackToast = toast.info('Scanned PDF detected. Converting to images for visual analysis...', { autoClose: false, isLoading: true });
              try {
                const pageImages = await pdfToImages(fileToProcess, 2, 1.2, 0.7);

                if (pageImages && pageImages.length > 0) {
                  toast.update(fallbackToast, { render: 'Analyzing scanned document with Vision AI...', isLoading: true });

                  const visionResponse = await axios.post(
                    `${API_URL}/api/ocr/tax`,
                    { imageBase64: pageImages[0] },
                    { withCredentials: true }
                  );

                  if (visionResponse.data.success && visionResponse.data.data) {
                    const resultData = visionResponse.data.data;

                    setFormData(prev => {
                      const updated = { ...prev };
                      Object.keys(resultData).forEach(key => {
                        if (resultData[key] && Object.prototype.hasOwnProperty.call(updated, key)) {
                          if (key === 'taxFrom' || key === 'taxTo') {
                            const normalizedStr = normalizeAIExtractedDate(resultData[key]);
                            const formatted = handleSmartDateInput(normalizedStr, '');
                            if (formatted) updated[key] = formatted;
                          } else {
                            updated[key] = resultData[key].toUpperCase();
                          }
                        }
                      });

                      if (resultData.vehicleNumber) {
                        const validation = validateVehicleNumberRealtime(resultData.vehicleNumber);
                        setVehicleValidation(validation);
                      }

                      return updated;
                    });

                    toast.dismiss(fallbackToast);
                    toast.success('Tax Details Extracted Successfully!', { position: 'top-right', autoClose: 3000 });
                    return; // Success!
                  }
                }
              } catch (visionErr) {
                console.error('Vision fallback error:', visionErr);
              }

              toast.dismiss(fallbackToast);
              toast.error('Could not analyze the scanned PDF. Please fill details manually.', { position: 'top-right', autoClose: 4000 });
            } else {
              toast.dismiss(updateToast);
              toast.error('Server error during OCR processing.', { position: 'top-right', autoClose: 3000 });
            }
        } finally {
            setIsExtractingTax(false);
        }
      };
      
      reader.readAsDataURL(fileToProcess);

    } catch (err) {
      toast.dismiss(updateToast);
      toast.error('Error reading the file.', { position: 'top-right', autoClose: 3000 });
      setIsExtractingTax(false);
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
        const response = await axios.post(`${API_URL}/api/upload/road-tax-document`,
          { imageData: base64Data, vehicleNumber: formData.vehicleNumber },
          { withCredentials: true }
        )
        if (response.data.success) {
          setRoadTaxDocument(response.data.data.path)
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
    setRoadTaxDocument('')
    setDocPreview(null)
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

    // Validate payment breakdown doesn't exceed total amount
    const totalReceived = paymentReceived.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0)
    if (totalReceived > parseFloat(formData.totalAmount || 0)) {
      toast.error('Total received amount in payment breakdown cannot be greater than the total amount!')
      return
    }

    const dataToSubmit = {
      date: formData.date || undefined,
      receiptNo: formData.receiptNo,
      vehicleNumber: formData.vehicleNumber,
      ownerName: formData.ownerName,
      mobileNumber: formData.mobileNumber,
      taxFrom: formData.taxFrom,
      taxTo: formData.taxTo,
      totalAmount: parseFloat(formData.totalAmount),
      paidAmount: parseFloat(formData.paidAmount),
      balanceAmount: parseFloat(formData.balance),
      taxAmount: formData.taxAmount ? parseFloat(formData.taxAmount) : undefined,
      roadTaxDocument: roadTaxDocument || undefined
    }

    // Make API call
    setIsSubmitting(true)
    try {
      const response = await axios.post(`${API_URL}/api/tax`, dataToSubmit, {
        withCredentials: true
      })

      if (response.data.success) {
        const recordId = response.data.data?._id

        const validPayments = paymentReceived.filter(p => p.date && p.amount && parseFloat(p.amount) > 0)
        if (validPayments.length > 0 && recordId) {
          try {
            await replacePaymentsForWork('TAX', recordId, validPayments)
          } catch (paymentErr) {
            console.error('Failed to save payment received entries:', paymentErr)
            toast.warn('Tax record saved, but payment breakdown could not be saved.')
          }
        }

        const validExpenses = expenseItems.filter(e => e.date && e.name && e.amount && parseFloat(e.amount) > 0)
        if (recordId) {
          try {
            await replaceExpensesForWork('TAX', recordId, validExpenses)
          } catch (expErr) {
            console.error('Failed to save expense entries:', expErr)
            toast.warn('Tax record saved, but expense breakdown could not be saved.')
          }
        }

        toast.success('Tax record added successfully!')

        if (onSubmit) {
          onSubmit()
        }

        onClose()
      }
    } catch (error) {
      console.error('Error adding tax:', error)
      toast.error(error.response?.data?.message || 'Failed to add tax record')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!isOpen) return null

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
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z' />
                </svg>
              </div>
            <div className='min-w-0'>
              <h2 className='truncate text-[15px] font-bold tracking-tight md:text-xl'>
                Add New Road Tax Record
              </h2>
              <p className='mt-0.5 hidden text-xs text-white/75 sm:block md:text-[13px]'>
                Quarterly vehicle tax payment record (3 months)
              </p>
            </div>
            </div>
            <div className='ml-auto flex shrink-0 items-center gap-1.5 md:gap-2'>
              <div className='relative overflow-hidden rounded-xl'>
                <button
                  type='button'
                  disabled={isExtractingTax}
                  className='flex max-w-full items-center gap-1.5 rounded-xl bg-white px-2.5 py-1.5 text-xs font-semibold text-[#14666b] shadow-sm transition hover:bg-[#e3f5ef] disabled:opacity-60 md:h-10 md:px-4 md:text-sm'
                >
                  {isExtractingTax ? (
                    <>
                      <svg className='h-4 w-4 animate-spin' fill='none' viewBox='0 0 24 24'>
                        <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4'></circle>
                        <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z'></path>
                      </svg>
                      Extracting
                    </>
                  ) : (
                    <>
                      <svg className='h-4 w-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12'/>
                      </svg>
                      AI Upload
                    </>
                  )}
                </button>
                <input
                  type='file'
                  accept='image/*, application/pdf'
                  disabled={isExtractingTax}
                  onChange={handleTaxExtractionUpload}
                  className='absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed'
                />
              </div>
              <button
                type='button'
                onClick={onClose}
                aria-label='Close'
                className='flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-white/90 ring-1 ring-white/25 transition-all duration-200 hover:bg-white/20 hover:text-white md:h-10 md:w-10'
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
          <div className='min-h-0 flex-1 overflow-y-auto p-4 md:p-5 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#9fd8cb] hover:[&::-webkit-scrollbar-thumb]:bg-[#5fa9a6]'>
            {/* Section 1: Vehicle & Receipt Details */}
            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>1</span>
                Vehicle & Receipt Details
              </h3>

              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2'>
                {/* Date of Work */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Date of Work
                  </label>
                  <input
                    type='date'
                    name='date'
                    value={formData.date ? formData.date.split('-').reverse().join('-') : ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) { setFormData(p => ({ ...p, date: '' })); return; }
                      const [y, m, d] = val.split('-');
                      setFormData(p => ({ ...p, date: `${d}-${m}-${y}` }));
                    }}
                    tabIndex="1"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                  />
                </div>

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
                      placeholder='CG04AA1234'
                      maxLength='10'
                      tabIndex="2"
                      className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:border-transparent font-mono bg-white ${
                        formData.vehicleNumber && !vehicleValidation.isValid
                          ? 'border-red-500 focus:ring-red-500'
                          : formData.vehicleNumber && vehicleValidation.isValid
                          ? 'border-green-500 focus:ring-[#14666b]/15'
                          : 'border-gray-300 focus:ring-[#14666b]/15'
                      }`}
                      required
                      autoFocus
                    />
                    {fetchingVehicle && (
                      <div className='absolute right-3 top-2.5'>
                        <svg className='animate-spin h-5 w-5 text-[#14666b]' xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24'>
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
                      <div className='absolute z-50 w-full mt-1 bg-white border border-[#9fd8cb] rounded-lg shadow-lg max-h-60 overflow-y-auto'>
                        <div className='p-2 bg-[#eef8f5] border-b border-[#c9ede1]'>
                          <p className='text-xs font-semibold text-[#14666b]'>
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
                                ? 'bg-[#e3f5ef] border-l-4 border-l-[#14666b]'
                                : 'hover:bg-[#eef8f5]'
                            }`}
                          >
                            <div className='flex justify-between items-start'>
                              <div>
                                <p className={`font-mono font-bold text-sm ${
                                  index === selectedDropdownIndex ? 'text-[#0f5559]' : 'text-[#14666b]'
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
                                index === selectedDropdownIndex ? 'text-[#14666b]' : 'text-[#5fa9a6]'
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
                  {!vehicleError && !fetchingVehicle && formData.vehicleNumber && formData.ownerName && vehicleValidation.isValid && !showVehicleDropdown && (
                    <p className='text-xs text-green-600 mt-1'>✓ Vehicle found - Owner name auto-filled</p>
                  )}
                 
                </div>

                {/* Receipt Number */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Receipt Number
                  </label>
                  <input
                    type='text'
                    name='receiptNo'
                    value={formData.receiptNo}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='RCP001'
                    tabIndex="3"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] font-mono uppercase bg-white'
                  />
                </div>

                {/* Owner Name */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Owner Name
                  </label>
                  <input
                    type='text'
                    name='ownerName'
                    value={formData.ownerName}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='Enter owner name'
                    tabIndex="4"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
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
                    tabIndex="5"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Payment Information */}
            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>2</span>
                Payment Information
              </h3>

              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-3'>
                {/* Total Amount */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Total Amount (₹) <span className='text-red-500'>*</span>
                  </label>
                  <input
                    type='number'
                    name='totalAmount'
                    value={formData.totalAmount}
                    onChange={handleChange}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={handleInputKeyDown}
                    placeholder=''
                    tabIndex="6"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] font-semibold bg-white'
                    required
                  />
                </div>

                {/* Paid Amount */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Paid Amount (₹) <span className='text-red-500'>*</span>
                  </label>
                  <input
                    type='number'
                    name='paidAmount'
                    value={formData.paidAmount}
                    onChange={handleChange}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={handleInputKeyDown}
                    placeholder=''
                    tabIndex="7"
                    className={`w-full px-3 py-2 border rounded-lg focus:ring-2 font-semibold ${
                      paidExceedsTotal
                        ? 'border-red-500 focus:ring-red-500 bg-red-50'
                        : 'border-gray-300 focus:ring-[#14666b]/15 focus:border-transparent bg-white'
                    }`}
                    required
                  />
                  {paidExceedsTotal && (
                    <p className='text-xs mt-1 text-red-600 font-semibold'>
                      Paid amount cannot exceed total fee!
                    </p>
                  )}
                </div>

                {/* Balance (Auto-calculated) */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Balance (₹) <span className='text-xs text-gray-500'>(Auto)</span>
                  </label>
                  <input
                    type='number'
                    name='balance'
                    value={formData.balance}
                    readOnly
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] bg-emerald-50 font-semibold text-gray-700'
                  />
                </div>
              </div>

              {/* Payment Status Indicator */}
              {parseFloat(formData.balance) > 0 && parseFloat(formData.paidAmount) > 0 && (
                <div className='mt-3 bg-amber-50 border-l-4 border-amber-500 p-2 md:p-3 rounded'>
                  <p className='text-xs md:text-sm font-semibold text-amber-700 flex items-center gap-1'>
                    <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z' />
                    </svg>
                    Partial Payment - Balance: ₹{formData.balance}
                  </p>
                </div>
              )}
              {parseFloat(formData.balance) === 0 && parseFloat(formData.totalAmount) > 0 && (
                <div className='mt-3 bg-green-50 border-l-4 border-green-500 p-2 md:p-3 rounded'>
                  <p className='text-xs md:text-sm font-semibold text-green-700 flex items-center gap-1'>
                    <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z' />
                    </svg>
                    Fully Paid
                  </p>
                </div>
              )}
            </div>

            {/* Section 3: Tax Period */}
            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>3</span>
                Tax Period
              </h3>

              {/* Quarter Selection */}
              <div className='mb-4'>
                <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                  Select Tax Period <span className='text-red-500'>*</span>
                </label>
                <div className='grid grid-cols-4 gap-2'>
                  <button
                    type='button'
                    onClick={() => setTaxPeriod('Q1')}
                    className={`px-3 py-2 rounded-lg font-semibold text-sm transition-all cursor-pointer ${
                      taxPeriod === 'Q1'
                        ? 'bg-[#14666b] text-white shadow-lg ring-2 ring-[#9fd8cb]'
                        : 'bg-white text-slate-700 border border-slate-200 hover:border-[#9fd8cb]'
                    }`}
                  >
                    Q1
                    <span className='block text-[10px] font-normal mt-0.5'>3 Months</span>
                  </button>
                  <button
                    type='button'
                    onClick={() => setTaxPeriod('Q2')}
                    className={`px-3 py-2 rounded-lg font-semibold text-sm transition-all cursor-pointer ${
                      taxPeriod === 'Q2'
                        ? 'bg-[#14666b] text-white shadow-lg ring-2 ring-[#9fd8cb]'
                        : 'bg-white text-slate-700 border border-slate-200 hover:border-[#9fd8cb]'
                    }`}
                  >
                    Q2
                    <span className='block text-[10px] font-normal mt-0.5'>6 Months</span>
                  </button>
                  <button
                    type='button'
                    onClick={() => setTaxPeriod('Q3')}
                    className={`px-3 py-2 rounded-lg font-semibold text-sm transition-all cursor-pointer ${
                      taxPeriod === 'Q3'
                        ? 'bg-[#14666b] text-white shadow-lg ring-2 ring-[#9fd8cb]'
                        : 'bg-white text-slate-700 border border-slate-200 hover:border-[#9fd8cb]'
                    }`}
                  >
                    Q3
                    <span className='block text-[10px] font-normal mt-0.5'>9 Months</span>
                  </button>
                  <button
                    type='button'
                    onClick={() => setTaxPeriod('Q4')}
                    className={`px-3 py-2 rounded-lg font-semibold text-sm transition-all cursor-pointer ${
                      taxPeriod === 'Q4'
                        ? 'bg-[#14666b] text-white shadow-lg ring-2 ring-[#9fd8cb]'
                        : 'bg-white text-slate-700 border border-slate-200 hover:border-[#9fd8cb]'
                    }`}
                  >
                    Q4
                    <span className='block text-[10px] font-normal mt-0.5'>12 Months</span>
                  </button>
                </div>
              </div>

              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-3'>
                {/* Tax From */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Tax From <span className='text-red-500'>*</span>
                  </label>
                  <input
                    type='text'
                    name='taxFrom'
                    value={formData.taxFrom}
                    onChange={handleChange}
                    onBlur={handleDateBlur}
                    onKeyDown={handleInputKeyDown}
                    placeholder='DD-MM-YYYY'
                    tabIndex="8"
                    className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] ${
                      dateError.taxFrom ? 'border-red-500 bg-red-50' : 'border-gray-300 bg-white'
                    }`}
                    required
                  />
                  {dateError.taxFrom && (
                    <p className='text-xs text-red-600 mt-1 flex items-center gap-1'>
                      <svg className='w-3 h-3' fill='currentColor' viewBox='0 0 20 20'>
                        <path fillRule='evenodd' d='M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z' clipRule='evenodd' />
                      </svg>
                      {dateError.taxFrom}
                    </p>
                  )}
                </div>

                {/* Tax To (Auto-calculated) */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Tax To <span className='text-xs text-[#14666b]'>(Auto-calculated)</span>
                  </label>
                  <input
                    type='text'
                    name='taxTo'
                    value={formData.taxTo}
                    onChange={handleChange}
                    onBlur={handleDateBlur}
                    onKeyDown={handleInputKeyDown}
                    placeholder='DD-MM-YYYY'
                    tabIndex="9"
                    className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white ${
                      dateError.taxTo ? 'border-red-500 bg-red-50' : 'border-gray-300'
                    }`}
                  />
                  {dateError.taxTo && (
                    <p className='text-xs text-red-600 mt-1 flex items-center gap-1'>
                      <svg className='w-3 h-3' fill='currentColor' viewBox='0 0 20 20'>
                        <path fillRule='evenodd' d='M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z' clipRule='evenodd' />
                      </svg>
                      {dateError.taxTo}
                    </p>
                  )}
                </div>

                {/* Tax Amount (Optional) */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Tax Amount (₹) <span className='text-xs text-gray-500'>(Optional)</span>
                  </label>
                  <input
                    type='number'
                    name='taxAmount'
                    value={formData.taxAmount}
                    onChange={handleChange}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={handleInputKeyDown}
                    placeholder=''
                    tabIndex="10"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] font-semibold bg-white'
                  />
                </div>
              </div>
            </div>

            {/* Section 4: Document Upload */}
            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>4</span>
                Document Upload
              </h3>
              <div className='text-xs md:text-sm'>
                {!roadTaxDocument ? (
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
                  <div className='mt-3 max-h-48 overflow-hidden rounded-lg border border-[#c9ede1]'>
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
            {/* Additional Details (Collapsible) */}
            <div className='mt-5 border-t border-slate-100 pt-5'>
            <button
              type='button'
              onClick={() => setShowAdditionalDetails(!showAdditionalDetails)}
              className='group flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-[#c9ede1] hover:bg-[#f7fcfb]'
            >
              <span className='text-sm md:text-base font-bold text-slate-800 transition-colors flex items-center gap-2'>
                <svg className='w-4 h-4 text-[#14666b]' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z' />
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M15 12a3 3 0 11-6 0 3 3 0 016 0z' />
                </svg>
                Additional Detail <span className='text-[10px] md:text-xs font-normal text-slate-500'>(Manage Expense & Payment Details)</span>
              </span>
              <div className='flex items-center gap-2'>
                <span className='text-[10px] text-[#14666b] font-semibold bg-[#e3f5ef] px-2 py-0.5 rounded-full'>{showAdditionalDetails ? 'Hide' : 'Show'}</span>
                <svg className={'w-5 h-5 text-[#14666b] transition-transform duration-200 ' + (showAdditionalDetails ? 'rotate-180' : '')} fill='none' stroke='currentColor' viewBox='0 0 24 24'>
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
                      <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>5</span>
                      Expense Breakdown
                    </h3>
                    <button
                      type='button'
                      onClick={addExpenseItem}
                      className='self-end md:self-auto inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#e3f5ef] px-3.5 text-xs font-semibold text-[#14666b] ring-1 ring-[#c9ede1] transition hover:bg-[#c9ede1] md:text-sm'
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
                              className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold'
                            />
                          </div>
                          <div className='md:col-span-3'>
                            <input
                              type='text'
                              placeholder='Expense name (e.g. Commission)'
                              value={item.name}
                              onChange={(e) => handleExpenseBreakupChange(index, 'name', e.target.value)}
                              className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold'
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
                                className='w-full pl-8 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold'
                              />
                            </div>
                          </div>
                          <div className='md:col-span-3'>
                            <input
                              type='text'
                              placeholder='Notes (optional)'
                              value={item.remark || ''}
                              onChange={(e) => handleExpenseBreakupChange(index, 'remark', e.target.value)}
                              className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm'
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
                        <span className='text-lg font-black text-[#0f5559]'>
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
                      className='flex h-9 items-center gap-1 rounded-xl bg-[#e3f5ef] px-3.5 text-xs font-semibold text-[#14666b] ring-1 ring-[#c9ede1] transition hover:bg-[#c9ede1] md:text-sm'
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
                        <div key={index} className='grid grid-cols-1 md:grid-cols-12 gap-2 bg-white p-2 rounded-lg border border-[#c9ede1]'>
                          <div className='md:col-span-3'>
                            <input
                              type='date'
                              value={item.date}
                              onChange={(e) => handlePaymentReceivedChange(index, 'date', e.target.value)}
                              className='w-full px-3 py-2 border border-[#9fd8cb] rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold'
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
                                className='w-full pl-8 pr-3 py-2 border border-[#9fd8cb] rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold'
                              />
                            </div>
                          </div>
                          <div className='md:col-span-2'>
                            <select
                              value={item.paymentMode}
                              onChange={(e) => handlePaymentReceivedChange(index, 'paymentMode', e.target.value)}
                              className='w-full px-3 py-2 border border-[#9fd8cb] rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold bg-white'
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
                                className='w-full px-3 py-2 border border-[#9fd8cb] rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm font-semibold bg-white'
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
                              className='w-full px-3 py-2 border border-[#9fd8cb] rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] text-sm'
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
                        <div className='flex justify-end items-center bg-[#e3f5ef] p-2 rounded-lg border border-[#9fd8cb] w-full md:w-auto'>
                          <span className='text-sm font-bold text-gray-800'>Total Received: </span>
                          <span className='text-sm font-bold text-[#14666b] ml-2'>
                            ₹{paymentReceived.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0).toLocaleString('en-IN')}
                          </span>
                        </div>
                        {paymentReceived.reduce((sum, item) => sum + (parseFloat(item.amount) || 0), 0) > (parseFloat(formData.totalAmount) || 0) && (
                          <p className='text-xs text-red-600 font-semibold mt-1'>
                            Total received cannot exceed total amount (₹{formData.totalAmount || 0})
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
          <div className='flex shrink-0 flex-col items-center justify-between gap-3 border-t border-slate-200/80 bg-white px-4 py-3 shadow-[0_-8px_20px_-16px_rgba(15,23,42,0.35)] md:flex-row md:px-5'>
            <div className='hidden text-xs text-slate-500 sm:block'>
              <kbd className='rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-600'>Ctrl+Enter</kbd> to submit quickly
            </div>

            <div className='flex w-full gap-2 md:w-auto md:gap-3'>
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
                className='flex h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#14666b] px-5 text-xs font-bold text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition hover:-translate-y-px hover:bg-[#0f5559] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#14666b]/20 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 md:h-11 md:flex-none md:px-6 md:text-sm'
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
                    Add Tax Record
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
      {scanningFile && (
        <DocumentScannerPreview
          file={scanningFile}
          onCancel={() => setScanningFile(null)}
          onConfirm={handleScannerConfirm}
        />
      )}
    </div>
  )
}

export default AddTaxModal
