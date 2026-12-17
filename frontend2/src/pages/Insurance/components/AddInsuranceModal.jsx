import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { matchProductType } from '../productTypes'
import axios from 'axios'
import { toast } from 'react-toastify'
import { useAuth } from '../../../context/AuthContext'
import { getTodayDate as utilGetTodayDate, handleSmartDateInput } from '../../../utils/dateFormatter'
import { validateVehicleNumberRealtime } from '../../../utils/vehicleNoCheck'
import { handlePaymentCalculation } from '../../../utils/paymentValidation'
import { pdfToImages } from '../../../utils/pdfToImages'
import AddAgentModal from './AddAgentModal'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

const AddInsuranceModal = ({ isOpen, onClose, onSubmit, initialData = null, isEditMode = false, prefilledVehicleNumber = '', prefilledOwnerName = '', prefilledMobileNumber = '' }) => {
  // Helper function to get today's date in DD-MM-YYYY format
  const getTodayDate = () => {
    return utilGetTodayDate()
  }

  const { user } = useAuth()

  const [createRC, setCreateRC] = useState(user?.features?.autoCreateRC === true)

  const [formData, setFormData] = useState({
    vehicleNumber: prefilledVehicleNumber,
    policyNumber: '',
    policyHolderName: prefilledOwnerName,
    mobileNumber: prefilledMobileNumber,
    agentName: '',
    agentContact: '',
    agentId: '',
    issueDate: '',
    validFrom: '',
    validTo: '',
    thirdPartyValidFrom: '',
    thirdPartyValidTo: '',
    totalFee: '0',
    paid: '0',
    balance: '0',
    insuranceCompany: '',
    productType: '',
    customProductType: '',
    insuranceDocument: '',
    commission: '0',
    commissionBasis: '',
    commissionPercent: '',
    profit: '0',
    odPremium: '0',
    tpPremium: '0',
    netPremium: '0',
    premium: '0',
    // RC fields extracted from insurance document
    chassisNumber: '',
    engineNumber: '',
    makerName: '',
    makerModel: '',
    manufactureYear: '',
    cubicCapacity: '',
    seatingCapacity: '',
    bodyType: '',
    address: ''
  })

  const [fetchingVehicle, setFetchingVehicle] = useState(false)
  const [autoSendPolicyPdf, setAutoSendPolicyPdf] = useState(false)
  const [vehicleError, setVehicleError] = useState('')
  const [vehicleValidation, setVehicleValidation] = useState({ isValid: false, message: '' })
  const [paidExceedsTotal, setPaidExceedsTotal] = useState(false)
  const [isManualValidTo, setIsManualValidTo] = useState(false)

  // Insurance document upload states
  const [insuranceDocPreview, setInsuranceDocPreview] = useState(null)
  const [uploadingInsuranceDoc, setUploadingInsuranceDoc] = useState(false)
  const [isExtractingInsurance, setIsExtractingInsurance] = useState(false)

  // Vehicle search dropdown states
  const [vehicleMatches, setVehicleMatches] = useState([])
  const [showVehicleDropdown, setShowVehicleDropdown] = useState(false)
  const [selectedDropdownIndex, setSelectedDropdownIndex] = useState(0)
  const dropdownItemRefs = useRef([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [activeInsuranceCheck, setActiveInsuranceCheck] = useState(null) // { loading, exists, policyNumber, validTo } | null
  const [policyNumberCheck, setPolicyNumberCheck] = useState(null) // { loading, exists, productType, policyHolderName, validFrom, validTo } | null
  const isOcrUpdate = useRef(false)

  // Broker/Agent dropdown states
  const [agents, setAgents] = useState([])
  const [agentsLoading, setAgentsLoading] = useState(false)
  const [showAddAgentModal, setShowAddAgentModal] = useState(false)

  // Fetch agents for the broker/agent dropdown
  const fetchAgents = async () => {
    setAgentsLoading(true)
    try {
      const res = await axios.get(`${API_URL}/api/agents?all=true`, { withCredentials: true })
      if (res.data.success) setAgents(res.data.data)
    } catch (e) {
      console.error('Error fetching agents:', e)
    } finally {
      setAgentsLoading(false)
    }
  }

  // Fetch agents when modal opens and after adding a new agent
  useEffect(() => {
    if (isOpen) {
      fetchAgents()
      // Fetch WhatsApp settings to check if autoSendInsurancePolicy is enabled by default
      axios.get(`${API_URL}/api/whatsapp-settings`, { withCredentials: true })
        .then(res => {
          if (res.data?.autoSendInsurancePolicy) {
            setAutoSendPolicyPdf(true)
          } else {
            setAutoSendPolicyPdf(false)
          }
        })
        .catch(err => console.error('Error fetching WhatsApp settings in modal:', err))
    }
  }, [isOpen])

  // Preselect agent for edit mode (by agentId) or legacy records (by agentName match)
  useEffect(() => {
    if (!initialData || !isOpen || agents.length === 0) return
    if (initialData.agentId) return
    if (!initialData.agentName) return
    const match = agents.find(a => a.name?.toLowerCase() === initialData.agentName.toLowerCase())
    if (match) {
      setFormData(prev => ({ ...prev, agentId: match._id }))
    }
  }, [initialData, isOpen, agents])

  // Pre-fill form when initialData is provided (for edit/renewal) or reset on open
  useEffect(() => {
    if (initialData && isOpen) {
      const vehicleNum = initialData.vehicleNumber || ''
      setFormData({
        vehicleNumber: vehicleNum,
        policyNumber: initialData.policyNumber || '',
        policyHolderName: initialData.policyHolderName || '',
        issueDate: initialData.issueDate || '',
        validFrom: initialData.validFrom || '',
        validTo: initialData.validTo || '',
        thirdPartyValidFrom: initialData.thirdPartyValidFrom || '',
        thirdPartyValidTo: initialData.thirdPartyValidTo || '',
        totalFee: initialData.totalFee?.toString() || '',
        paid: initialData.paid?.toString() || '',
        balance: initialData.balance?.toString() || '',
        vehicleType: initialData.vehicleType || '',
        insuranceCompany: initialData.insuranceCompany || '',
        productType: initialData.productType || '',
        customProductType: '',
        policyType: initialData.policyType || '',
        mobileNumber: initialData.mobileNumber || '',
        agentName: initialData.agentName || '',
        agentContact: initialData.agentContact || '',
        agentId: initialData.agentId || '',
        insuranceDocument: initialData.insuranceDocument || '',
        commission: initialData.commission?.toString() || '0',
        commissionBasis: initialData.commissionBasis || '',
        commissionPercent: initialData.commissionPercent?.toString() || '',
        profit: initialData.profit?.toString() || '0',
        odPremium: initialData.odPremium?.toString() || '0',
        tpPremium: initialData.tpPremium?.toString() || '0',
        netPremium: initialData.netPremium?.toString() || '0',
        premium: initialData.premium?.toString() || '0',
        address: ''
      })

      // Set insurance document preview if exists
      if (initialData.insuranceDocument) {
        setInsuranceDocPreview(`${API_URL}${initialData.insuranceDocument}`)
      } else {
        setInsuranceDocPreview(null)
      }

      // Validate pre-filled vehicle number
      if (vehicleNum) {
        const validation = validateVehicleNumberRealtime(vehicleNum)
        setVehicleValidation(validation)
      }
    } else if (!isOpen) {
      // Reset form when modal closes
      setFormData({
        vehicleNumber: prefilledVehicleNumber,
        policyNumber: '',
        policyHolderName: prefilledOwnerName,
        mobileNumber: prefilledMobileNumber,
        agentName: '',
        agentContact: '',
        agentId: '',
        issueDate: '',
        validFrom: '',
        validTo: '',
        thirdPartyValidFrom: '',
        thirdPartyValidTo: '',
        totalFee: '0',
        paid: '0',
        balance: '0',
        insuranceCompany: '',
        productType: '',
        customProductType: '',
        insuranceDocument: '',
        commission: '0',
        commissionBasis: '',
        commissionPercent: '',
        profit: '0',
        odPremium: '0',
        tpPremium: '0',
        netPremium: '0',
        premium: '0',
        address: '',
        chassisNumber: '',
        engineNumber: '',
        makerName: '',
        makerModel: '',
        manufactureYear: '',
        cubicCapacity: '',
        seatingCapacity: '',
        bodyType: ''
      })
      setFetchingVehicle(false)
      setVehicleValidation({ isValid: false, message: '' })
      setInsuranceDocPreview(null)
      setIsManualValidTo(false)
      setActiveInsuranceCheck(null)
      setPolicyNumberCheck(null)
      setCreateRC(user?.features?.autoCreateRC === true)
    }
  }, [initialData, isOpen, prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber, user])

  // Set prefilled values when modal opens (for quick add from vehicle registration)
  useEffect(() => {
    if (isOpen && !initialData && (prefilledVehicleNumber || prefilledOwnerName || prefilledMobileNumber)) {
      setFormData(prev => ({
        ...prev,
        vehicleNumber: prefilledVehicleNumber,
        policyHolderName: prefilledOwnerName,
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
            setSelectedDropdownIndex(0)
            setVehicleError('')
          } else {
            // Single match found - auto-fill vehicle number, mobile number, and owner name
            const vehicleData = response.data.data
            setFormData(prev => ({
              ...prev,
              vehicleNumber: vehicleData.registrationNumber,
              mobileNumber: vehicleData.mobileNumber || prev.mobileNumber,
              policyHolderName: vehicleData.ownerName || prev.policyHolderName
            }))
            // Validate the auto-filled vehicle number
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
      } finally {
        setFetchingVehicle(false)
      }
    }

    // Debounce the API call - wait 500ms after user stops typing
    const timeoutId = setTimeout(() => {
      if (formData.vehicleNumber) {
        fetchVehicleDetails()
      }
    }, 500)

    return () => clearTimeout(timeoutId)
  }, [formData.vehicleNumber])

  // Calculate valid to date (1 year from valid from)
  useEffect(() => {
    if (isOcrUpdate.current || isManualValidTo) return; // Prevent overwriting if populated via OCR or manual edit
    if (formData.validFrom) {
      // Parse DD-MM-YYYY format
      const parts = formData.validFrom.trim().split('-')
      if (parts.length === 3) {
        const day = parseInt(parts[0], 10)
        const month = parseInt(parts[1], 10) - 1 // Month is 0-indexed
        const year = parseInt(parts[2], 10)

        // Check if date is valid
        if (!isNaN(day) && !isNaN(month) && !isNaN(year) && year > 1900) {
          const validFromDate = new Date(year, month, day)

          // Check if the date object is valid
          if (!isNaN(validFromDate.getTime())) {
            // Verify the date object has the same day/month/year we set
            if (validFromDate.getDate() === day &&
                validFromDate.getMonth() === month &&
                validFromDate.getFullYear() === year) {

              const validToDate = new Date(validFromDate)
              validToDate.setFullYear(validToDate.getFullYear() + 1)
              // Subtract 1 day
              validToDate.setDate(validToDate.getDate() - 1)

              // Format date to DD-MM-YYYY
              const newDay = String(validToDate.getDate()).padStart(2, '0')
              const newMonth = String(validToDate.getMonth() + 1).padStart(2, '0')
              const newYear = validToDate.getFullYear()
              const formattedValidTo = `${newDay}-${newMonth}-${newYear}`

              // Only update if different to avoid infinite loop
              if (formData.validTo !== formattedValidTo) {
                setFormData(prev => ({
                  ...prev,
                  validTo: formattedValidTo
                }))
              }
            }
          }
        }
      }
    }
  }, [formData.validFrom, formData.validTo])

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
      mobileNumber: vehicle.mobileNumber || prev.mobileNumber,
      policyHolderName: vehicle.ownerName || prev.policyHolderName
    }))
    setShowVehicleDropdown(false)
    setVehicleMatches([])
    setVehicleError('')
    setSelectedDropdownIndex(0)

    // Validate the selected vehicle number
    const validation = validateVehicleNumberRealtime(vehicle.registrationNumber)
    setVehicleValidation(validation)
  }

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Handle dropdown navigation
      if (showVehicleDropdown && vehicleMatches.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          setSelectedDropdownIndex(prev => (prev + 1) % vehicleMatches.length)
        } else if (e.key === 'ArrowUp') {
          e.preventDefault()
          setSelectedDropdownIndex(prev => (prev - 1 + vehicleMatches.length) % vehicleMatches.length)
        } else if (e.key === 'Enter') {
          e.preventDefault()
          handleVehicleSelect(vehicleMatches[selectedDropdownIndex])
        } else if (e.key === 'Escape') {
          e.preventDefault()
          setShowVehicleDropdown(false)
          setVehicleMatches([])
        }
        return
      }

      // Ctrl+Enter to submit
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        document.querySelector('form')?.requestSubmit()
      }
      // Escape to close
      if (e.key === 'Escape') {
        onClose()
      }
    }

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      return () => document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose, showVehicleDropdown, vehicleMatches, selectedDropdownIndex])

  // Auto-calculate agent commission from basis + percent
  useEffect(() => {
    if (!formData.commissionBasis) return
    const pct = parseFloat(formData.commissionPercent) || 0
    const basisFieldMap = { od: 'odPremium', tp: 'tpPremium', net: 'netPremium', gross: 'premium' }
    const base = parseFloat(formData[basisFieldMap[formData.commissionBasis]]) || 0
    const amount = Math.round(base * pct / 100 * 100) / 100
    setFormData(prev => (prev.commission === String(amount) ? prev : { ...prev, commission: String(amount) }))
  }, [formData.odPremium, formData.tpPremium, formData.netPremium, formData.premium, formData.commissionBasis, formData.commissionPercent])

  // Check if vehicle already has active insurance
  useEffect(() => {
    if (isEditMode) return

    const vehicleNum = formData.vehicleNumber.trim()
    if (vehicleNum.length < 4) {
      setActiveInsuranceCheck(null)
      return
    }

    setActiveInsuranceCheck({ loading: true })

    const timeoutId = setTimeout(async () => {
      try {
        const res = await axios.get(`${API_URL}/api/insurance/check-vehicle/${encodeURIComponent(vehicleNum)}`, {
          withCredentials: true
        })
        if (res.data.success) {
          setActiveInsuranceCheck(res.data.data.hasActiveInsurance
            ? { loading: false, exists: true, policyNumber: res.data.data.policyNumber, validTo: res.data.data.validTo, insuranceCompany: res.data.data.insuranceCompany }
            : { loading: false, exists: false }
          )
        } else {
          setActiveInsuranceCheck(null)
        }
      } catch {
        setActiveInsuranceCheck(null)
      }
    }, 500)

    return () => clearTimeout(timeoutId)
  }, [formData.vehicleNumber, isEditMode])

  // Check if policy number already exists (for non-motor / no vehicle number scenarios)
  useEffect(() => {
    if (isEditMode) return

    const policyNum = formData.policyNumber.trim()
    if (policyNum.length < 4) {
      setPolicyNumberCheck(null)
      return
    }

    setPolicyNumberCheck({ loading: true })

    const timeoutId = setTimeout(async () => {
      try {
        const res = await axios.get(`${API_URL}/api/insurance/policy/${encodeURIComponent(policyNum)}`, {
          withCredentials: true
        })
        if (res.data.success && res.data.data) {
          const d = res.data.data
          setPolicyNumberCheck({
            loading: false,
            exists: true,
            productType: d.productType || '',
            policyHolderName: d.policyHolderName || '',
            validFrom: d.validFrom || '',
            validTo: d.validTo || '',
          })
        } else {
          setPolicyNumberCheck({ loading: false, exists: false })
        }
      } catch (err) {
        // 404 means policy not found — that's fine
        if (err.response?.status === 404) {
          setPolicyNumberCheck({ loading: false, exists: false })
        } else {
          setPolicyNumberCheck(null)
        }
      }
    }, 500)

    return () => clearTimeout(timeoutId)
  }, [formData.policyNumber, isEditMode])

  const handleChange = (e) => {
    const { name, value } = e.target

    // Handle numeric fields to remove leading zeros
    if (name === 'odPremium' || name === 'tpPremium' || name === 'netPremium' || name === 'premium' || name === 'commission' || name === 'commissionPercent' || name === 'profit') {
      let finalValue = value
      if (value.length > 0) {
        if (formData[name] === '0') {
          finalValue = value.replace(/^0+/, '') || '0'
        }
      }
      
      // Auto-populate totalFee and paid when premium (Gross Premium) changes
      if (name === 'premium') {
        setFormData(prev => {
          // If totalFee is currently equal to the old premium or is '0' or '', auto-sync totalFee and paid
          const shouldSync = prev.totalFee === '0' || prev.totalFee === '' || prev.totalFee === prev.premium;
          
          if (shouldSync) {
            const paymentResult = handlePaymentCalculation('totalFee', finalValue, {
              ...prev,
              totalFee: finalValue,
              paid: prev.paid === prev.totalFee ? finalValue : prev.paid
            });
            setPaidExceedsTotal(paymentResult.paidExceedsTotal);
            return {
              ...prev,
              premium: finalValue,
              totalFee: finalValue,
              paid: prev.paid === prev.totalFee ? finalValue : paymentResult.paid,
              balance: paymentResult.balance
            };
          }
          
          return {
            ...prev,
            premium: finalValue
          };
        });
        return;
      }

      setFormData(prev => ({
        ...prev,
        [name]: finalValue
      }))
      return
    }

    // Handle vehicle number - convert to uppercase and validate only (no enforcement)
    if (name === 'vehicleNumber') {
      // Convert to uppercase only (preserves spaces like KA23 8968)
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

    // Auto-uppercase for policy number
    if (name === 'policyNumber') {
      setFormData(prev => ({
        ...prev,
        [name]: value.toUpperCase()
      }))
      return
    }

    // Issue Date from calendar picker (YYYY-MM-DD → DD-MM-YYYY)
    if (name === 'issueDate') {
      if (!value) {
        setFormData(prev => ({ ...prev, issueDate: '' }))
      } else {
        const [yyyy, mm, dd] = value.split('-')
        setFormData(prev => ({ ...prev, issueDate: `${dd}-${mm}-${yyyy}` }))
      }
      return
    }

    // Auto-format date fields with automatic dash insertion
    if (name === 'validFrom' || name === 'validTo' || name === 'thirdPartyValidFrom' || name === 'thirdPartyValidTo') {
      if (name === 'validTo') setIsManualValidTo(true)
      const formatted = handleSmartDateInput(value, formData[name] || '')

      // If smart formatting returns a value, use it
      if (formatted !== null) {
        setFormData(prev => ({
          ...prev,
          [name]: formatted
        }))
      } else {
        // If smart formatting rejects (e.g. invalid first digit),
        // still allow the user to type/delete so the field isn't "locked"
        setFormData(prev => ({
          ...prev,
          [name]: value
        }))
      }
      return
    }

    // Handle product type - clear custom if switching away from "Other"
    if (name === 'productType') {
      setFormData(prev => ({
        ...prev,
        productType: value,
        customProductType: value !== 'Other' ? '' : prev.customProductType
      }))
      return
    }

    setFormData(prev => ({
      ...prev,
      [name]: value
    }))
  }

  const INSURANCE_COMPANIES = [
    'ACKO', 'BAJAJ GENERAL INSURANCE', 'BHARTI AXA', 'CHOLAMANDALAM MS',
    'EDELWEISS', 'FUTURE GENERALI', 'GO DIGIT', 'HDFC ERGO',
    'ICICI LOMBARD', 'IFFCO TOKIO', 'INDUSIND', 'KOTAK MAHINDRA',
    'KSHEMA', 'LIBERTY GENERAL INSURANCE', 'MAGMA GENERAL INSURANCE', 'NATIONAL INSURANCE',
    'NAVI INSURANCE', 'NEW INDIA ASSURANCE', 'ORIENTAL INSURANCE', 'RAHEJA QBE',
    'RELIANCE GENERAL INSURANCE', 'ROYAL SUNDARAM', 'SBI GENERAL INSURANCE', 'SHRIRAM GENERAL INSURANCE',
    'TATA AIG GENERAL INSURANCE', 'UNITED INDIA INSURANCE', 'UNIVERSAL SOMPO', 'ZUNO', 'ZURICH KOTAK'
  ]

  const matchInsuranceCompany = (extractedText) => {
    if (!extractedText) return ''
    const upper = extractedText.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim()

    // Priority map: unique brand keywords that unambiguously identify a company
    // Checked FIRST before any fuzzy matching to prevent false positives (e.g. IFFCO matching BAJAJ GENERAL INSURANCE)
    const PRIORITY_KEYWORDS = [
      { keywords: ['IFFCO', 'TOKIO'], company: 'IFFCO TOKIO' },
      { keywords: ['HDFC', 'ERGO'], company: 'HDFC ERGO' },
      { keywords: ['ICICI', 'LOMBARD'], company: 'ICICI LOMBARD' },
      { keywords: ['TATA', 'AIG'], company: 'TATA AIG GENERAL INSURANCE' },
      { keywords: ['BAJAJ'], company: 'BAJAJ GENERAL INSURANCE' },
      { keywords: ['BHARTI', 'AXA'], company: 'BHARTI AXA' },
      { keywords: ['CHOLAMANDALAM'], company: 'CHOLAMANDALAM MS' },
      { keywords: ['FUTURE', 'GENERALI'], company: 'FUTURE GENERALI' },
      { keywords: ['GO DIGIT', 'GODIGIT', 'DIGIT'], company: 'GO DIGIT' },
      { keywords: ['NATIONAL INSURANCE', 'NATIONAL INS'], company: 'NATIONAL INSURANCE' },
      { keywords: ['NEW INDIA'], company: 'NEW INDIA ASSURANCE' },
      { keywords: ['ORIENTAL'], company: 'ORIENTAL INSURANCE' },
      { keywords: ['UNITED INDIA'], company: 'UNITED INDIA INSURANCE' },
      { keywords: ['SBI GENERAL', 'SBI GEN'], company: 'SBI GENERAL INSURANCE' },
      { keywords: ['SHRIRAM'], company: 'SHRIRAM GENERAL INSURANCE' },
      { keywords: ['ROYAL SUNDARAM', 'SUNDARAM'], company: 'ROYAL SUNDARAM' },
      { keywords: ['RELIANCE GENERAL', 'RELIANCE GEN'], company: 'RELIANCE GENERAL INSURANCE' },
      { keywords: ['UNIVERSAL SOMPO', 'SOMPO'], company: 'UNIVERSAL SOMPO' },
      { keywords: ['KOTAK MAHINDRA', 'KOTAK'], company: 'KOTAK MAHINDRA' },
      { keywords: ['ZURICH KOTAK'], company: 'ZURICH KOTAK' },
      { keywords: ['LIBERTY'], company: 'LIBERTY GENERAL INSURANCE' },
      { keywords: ['MAGMA'], company: 'MAGMA GENERAL INSURANCE' },
      { keywords: ['INDUSIND'], company: 'INDUSIND' },
      { keywords: ['EDELWEISS'], company: 'EDELWEISS' },
      { keywords: ['NAVI'], company: 'NAVI INSURANCE' },
      { keywords: ['KSHEMA'], company: 'KSHEMA' },
      { keywords: ['RAHEJA', 'QBE'], company: 'RAHEJA QBE' },
      { keywords: ['ZUNO'], company: 'ZUNO' },
      { keywords: ['ACKO'], company: 'ACKO' },
    ]

    // Check priority map first — any single keyword hit is enough for specific brands
    for (const { keywords, company } of PRIORITY_KEYWORDS) {
      if (keywords.every(kw => upper.includes(kw)) || keywords.some(kw => upper.includes(kw) && kw.length >= 5)) {
        return company
      }
    }

    // Fallback Check 1: extracted text contains a full list company name exactly
    for (const company of INSURANCE_COMPANIES) {
      if (upper.includes(company)) return company
    }

    // Fallback Check 2: company name contains the short extracted form
    if (upper.length >= 5) {
      for (const company of INSURANCE_COMPANIES) {
        if (company.includes(upper)) return company
      }
    }

    return upper
  }


  const normalizeAIExtractedDate = (dateStr) => {
    if (!dateStr) return '';
    
    // If it's already in DD-MM-YYYY format, return it
    if (/^\d{2}-\d{2}-\d{4}$/.test(dateStr)) return dateStr;
    
    // Replace / or . with -
    let normalized = dateStr.replace(/[\/\.]/g, '-');
    
    // Handle DD-MM-YYYY if it was DD/MM/YYYY
    if (/^\d{2}-\d{2}-\d{4}$/.test(normalized)) return normalized;

    // Try standard parsing
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}-${month}-${year}`;
    }
    return dateStr;
  };

  // AI Extraction logic
  const processExtraction = async (base64String, originalFile = null) => {
    setIsExtractingInsurance(true)
    const updateToast = toast.info('Analyzing insurance document, please wait...', { autoClose: false, isLoading: true })

    try {
      const response = await axios.post(
        `${API_URL}/api/ocr/insurance`,
        { imageBase64: base64String },
        { withCredentials: true }
      )

      if (response.data.success && response.data.data) {
        const resultData = response.data.data
        
        isOcrUpdate.current = true; // Block auto-calculate effect

        setFormData(prev => {
          const updated = { ...prev }
          
          if (resultData.vehicleNumber) {
            updated.vehicleNumber = resultData.vehicleNumber.toUpperCase()
            // Validate the vehicle number
            const validation = validateVehicleNumberRealtime(updated.vehicleNumber)
            setVehicleValidation(validation)
          }
          
          if (resultData.policyNumber) {
            updated.policyNumber = resultData.policyNumber.toUpperCase()
          }
          
          if (resultData.policyHolderName) {
            updated.policyHolderName = resultData.policyHolderName.toUpperCase()
          }

          if (resultData.validFrom) {
            const normalized = normalizeAIExtractedDate(resultData.validFrom);
            const formatted = handleSmartDateInput(normalized, '');
            if (formatted) updated.validFrom = formatted;
          }

          if (resultData.validTo) {
            const normalized = normalizeAIExtractedDate(resultData.validTo);
            const formatted = handleSmartDateInput(normalized, '');
            if (formatted) updated.validTo = formatted;
          }

          if (resultData.issueDate) {
            const normalized = normalizeAIExtractedDate(resultData.issueDate);
            const formatted = handleSmartDateInput(normalized, '');
            if (formatted) updated.issueDate = formatted;
          }

          if (resultData.thirdPartyValidFrom) {
            const normalized = normalizeAIExtractedDate(resultData.thirdPartyValidFrom);
            const formatted = handleSmartDateInput(normalized, '');
            if (formatted) updated.thirdPartyValidFrom = formatted;
          }

          if (resultData.thirdPartyValidTo) {
            const normalized = normalizeAIExtractedDate(resultData.thirdPartyValidTo);
            const formatted = handleSmartDateInput(normalized, '');
            if (formatted) updated.thirdPartyValidTo = formatted;
          }

          if (resultData.insuranceCompany) {
            updated.insuranceCompany = matchInsuranceCompany(resultData.insuranceCompany)
          }

          // RC fields extracted from insurance document
          if (resultData.chassisNumber) updated.chassisNumber = resultData.chassisNumber.toUpperCase()
          if (resultData.engineNumber) updated.engineNumber = resultData.engineNumber.toUpperCase()
          if (resultData.makerName) updated.makerName = resultData.makerName.toUpperCase()
          if (resultData.makerModel) updated.makerModel = resultData.makerModel.toUpperCase()
          if (resultData.manufactureYear) updated.manufactureYear = resultData.manufactureYear
          if (resultData.cubicCapacity) updated.cubicCapacity = resultData.cubicCapacity
          if (resultData.seatingCapacity) updated.seatingCapacity = resultData.seatingCapacity
          if (resultData.bodyType) updated.bodyType = resultData.bodyType.toUpperCase()
          if (resultData.address) updated.address = resultData.address.toUpperCase()

          if (resultData.odPremium) updated.odPremium = String(resultData.odPremium).replace(/[^0-9.]/g, '')
          if (resultData.tpPremium) updated.tpPremium = String(resultData.tpPremium).replace(/[^0-9.]/g, '')
          if (resultData.netPremium) updated.netPremium = String(resultData.netPremium).replace(/[^0-9.]/g, '')
          if (resultData.totalPremium) {
            const numericPremium = resultData.totalPremium.replace(/[^0-9.]/g, '')
            if (numericPremium) {
              updated.totalFee = numericPremium
              updated.paid = numericPremium
              updated.premium = numericPremium
            }
          }

          if (resultData.productType) {
            const matched = matchProductType(resultData.productType)
            if (matched) updated.productType = matched
          }
          // Fallback: infer productType from bodyType if still not set
          if (!updated.productType && updated.bodyType) {
            updated.productType = matchProductType(updated.bodyType)
          }
          
          return updated
        })

        // Release the block after rendering
        setTimeout(() => { isOcrUpdate.current = false; }, 500);

        toast.dismiss(updateToast)
        toast.success('Insurance Details Extracted Successfully!', { position: 'top-right', autoClose: 3000 })
      } else {
        console.error('OCR extraction failed - response:', response.data)
        toast.dismiss(updateToast)
        toast.error('Failed to extract data from document.', { position: 'top-right', autoClose: 3000 })
      }
    } catch (err) {
      toast.dismiss(updateToast)
      // Specific error for scanned/image-only PDFs (HTTP 422)
      if (err.response?.status === 422 && err.response?.data?.isScannedPdf && originalFile) {
        const fallbackToast = toast.info('Scanned PDF detected. Converting to images for visual analysis...', { autoClose: false, isLoading: true });
        try {
          // Convert up to 2 pages to images. Use scale=1.2 to keep tokens under 8000 TPM limit.
          const pageImages = await pdfToImages(originalFile, 2, 1.2, 0.7);
          
          if (pageImages && pageImages.length > 0) {
            toast.update(fallbackToast, { render: 'Analyzing scanned document with Vision AI...', isLoading: true });
            
            const visionResponse = await axios.post(
              `${API_URL}/api/ocr/insurance`,
              { imageBase64: pageImages[0], backImageBase64: pageImages[1] || null },
              { withCredentials: true }
            );

            if (visionResponse.data.success && visionResponse.data.data) {
              const resultData = visionResponse.data.data;
              isOcrUpdate.current = true;
              
              setFormData(prev => {
                const updated = { ...prev };
                if (resultData.vehicleNumber) {
                  updated.vehicleNumber = resultData.vehicleNumber.toUpperCase();
                  setVehicleValidation(validateVehicleNumberRealtime(updated.vehicleNumber));
                }
                if (resultData.policyNumber) updated.policyNumber = resultData.policyNumber.toUpperCase();
                if (resultData.policyHolderName) updated.policyHolderName = resultData.policyHolderName.toUpperCase();
                if (resultData.validFrom) {
                  const formatted = handleSmartDateInput(normalizeAIExtractedDate(resultData.validFrom), '');
                  if (formatted) updated.validFrom = formatted;
                }
                if (resultData.validTo) {
                  const formatted = handleSmartDateInput(normalizeAIExtractedDate(resultData.validTo), '');
                  if (formatted) updated.validTo = formatted;
                }
                if (resultData.issueDate) {
                  const formatted = handleSmartDateInput(normalizeAIExtractedDate(resultData.issueDate), '');
                  if (formatted) updated.issueDate = formatted;
                }
                if (resultData.thirdPartyValidFrom) {
                  const formatted = handleSmartDateInput(normalizeAIExtractedDate(resultData.thirdPartyValidFrom), '');
                  if (formatted) updated.thirdPartyValidFrom = formatted;
                }
                if (resultData.thirdPartyValidTo) {
                  const formatted = handleSmartDateInput(normalizeAIExtractedDate(resultData.thirdPartyValidTo), '');
                  if (formatted) updated.thirdPartyValidTo = formatted;
                }
                if (resultData.insuranceCompany) updated.insuranceCompany = matchInsuranceCompany(resultData.insuranceCompany);
                if (resultData.chassisNumber) updated.chassisNumber = resultData.chassisNumber.toUpperCase();
                if (resultData.engineNumber) updated.engineNumber = resultData.engineNumber.toUpperCase();
                if (resultData.makerName) updated.makerName = resultData.makerName.toUpperCase();
                if (resultData.makerModel) updated.makerModel = resultData.makerModel.toUpperCase();
                if (resultData.manufactureYear) updated.manufactureYear = resultData.manufactureYear;
                if (resultData.cubicCapacity) updated.cubicCapacity = resultData.cubicCapacity;
                if (resultData.seatingCapacity) updated.seatingCapacity = resultData.seatingCapacity;
                if (resultData.bodyType) updated.bodyType = resultData.bodyType.toUpperCase();
                if (resultData.address) updated.address = resultData.address.toUpperCase();
                if (resultData.odPremium) updated.odPremium = String(resultData.odPremium).replace(/[^0-9.]/g, '')
                if (resultData.tpPremium) updated.tpPremium = String(resultData.tpPremium).replace(/[^0-9.]/g, '')
                if (resultData.netPremium) updated.netPremium = String(resultData.netPremium).replace(/[^0-9.]/g, '')
                if (resultData.totalPremium) {
                  const numericPremium = resultData.totalPremium.replace(/[^0-9.]/g, '');
                  if (numericPremium) {
                    updated.totalFee = numericPremium;
                    updated.paid = numericPremium;
                    updated.premium = numericPremium;
                  }
                }
                if (resultData.productType) {
                  const matched = matchProductType(resultData.productType);
                  if (matched) updated.productType = matched;
                }
                // Fallback: infer productType from bodyType if still not set
                if (!updated.productType && updated.bodyType) {
                  updated.productType = matchProductType(updated.bodyType);
                }
                return updated;
              });

              setTimeout(() => { isOcrUpdate.current = false; }, 500);
              toast.dismiss(fallbackToast);
              toast.success('Insurance Details Extracted Successfully via Vision!', { position: 'top-right', autoClose: 3000 });
              return; // Success!
            }
          }
        } catch (visionErr) {
          console.error('Vision fallback failed:', visionErr);
        }
        
        toast.dismiss(fallbackToast);
        toast.error('Could not analyze the scanned PDF. Please fill details manually.', { position: 'top-right', autoClose: 4000 });
      } else {
        console.error('OCR extraction error:', {
          message: err.message,
          response: err.response?.data,
          status: err.response?.status
        })
        toast.error('Error during OCR processing. Please fill details manually.', { position: 'top-right', autoClose: 3000 })
      }
    } finally {
      setIsExtractingInsurance(false)
    }
  }


  // Handle insurance document upload
  const handleInsuranceDocUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    const isImage = file.type.startsWith('image/')
    const isPDF = file.type === 'application/pdf'

    if (!isImage && !isPDF) {
      toast.error('Please select a valid image or PDF file', { position: 'top-right', autoClose: 3000 })
      return
    }

    if (file.size > 12 * 1024 * 1024) {
      toast.error('File size should be less than 12MB', { position: 'top-right', autoClose: 3000 })
      return
    }

    setUploadingInsuranceDoc(true)

    try {
      const reader = new FileReader()
      reader.onloadend = async () => {
        try {
          const base64String = reader.result
          
          // Trigger OCR extraction
          await processExtraction(base64String, file)

          // If vehicle number is not set, we might need it for the path, 
          // but we can try to use what was extracted or just upload.
          // The current upload endpoint uses vehicleNumber for folder naming.
          
          const response = await axios.post(
            `${API_URL}/api/upload/insurance-document`,
            {
              imageData: base64String,
              insuranceId: initialData?._id || null,
              vehicleNumber: formData.vehicleNumber || 'EXTRACTED'
            },
            { withCredentials: true }
          )

          if (response.data.success) {
            setFormData(prev => ({ ...prev, insuranceDocument: response.data.data.path }))
            setInsuranceDocPreview(`${API_URL}${response.data.data.path}`)
            setUploadingInsuranceDoc(false)
            toast.success(`Insurance document uploaded successfully!`, { position: 'top-right', autoClose: 2000 })
          }
        } catch (uploadError) {
          setUploadingInsuranceDoc(false)
          toast.error('Failed to upload insurance document', { position: 'top-right', autoClose: 3000 })
        }
      }
      reader.readAsDataURL(file)
    } catch (error) {
      setUploadingInsuranceDoc(false)
      toast.error('Error processing insurance document', { position: 'top-right', autoClose: 3000 })
    }
  }

  // Handle manual insurance document upload (no OCR extraction)
  const handleInsuranceManualUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    const isImage = file.type.startsWith('image/')
    const isPDF = file.type === 'application/pdf'

    if (!isImage && !isPDF) {
      toast.error('Please select a valid image or PDF file', { position: 'top-right', autoClose: 3000 })
      return
    }

    if (file.size > 12 * 1024 * 1024) {
      toast.error('File size should be less than 12MB', { position: 'top-right', autoClose: 3000 })
      return
    }

    setUploadingInsuranceDoc(true)

    try {
      const reader = new FileReader()
      reader.onloadend = async () => {
        try {
          const base64String = reader.result

          const response = await axios.post(
            `${API_URL}/api/upload/insurance-document`,
            {
              imageData: base64String,
              insuranceId: initialData?._id || null,
              vehicleNumber: formData.vehicleNumber || 'EXTRACTED'
            },
            { withCredentials: true }
          )

          if (response.data.success) {
            setFormData(prev => ({ ...prev, insuranceDocument: response.data.data.path }))
            setInsuranceDocPreview(`${API_URL}${response.data.data.path}`)
            setUploadingInsuranceDoc(false)
            toast.success(`Insurance document uploaded successfully!`, { position: 'top-right', autoClose: 2000 })
          }
        } catch (uploadError) {
          setUploadingInsuranceDoc(false)
          toast.error('Failed to upload insurance document', { position: 'top-right', autoClose: 3000 })
        }
      }
      reader.readAsDataURL(file)
    } catch (error) {
      setUploadingInsuranceDoc(false)
      toast.error('Error processing insurance document', { position: 'top-right', autoClose: 3000 })
    }
  }

  // Remove insurance document
  const handleRemoveInsuranceDoc = () => {
    setInsuranceDocPreview(null)
    setFormData(prev => ({
      ...prev,
      insuranceDocument: ''
    }))
    toast.info('Insurance document removed', { position: 'top-right', autoClose: 2000 })
  }

  // Handle Enter key to navigate to next field instead of submitting
  const handleInputKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()

      // Get current tabIndex
      const currentTabIndex = parseInt(e.target.getAttribute('tabIndex'))

      // If we're on the last field (commission % = tabIndex 21), submit the form
      if (currentTabIndex === 21) {
        document.querySelector('form')?.requestSubmit()
        return
      }

      // Find next input with tabIndex
      const nextTabIndex = currentTabIndex + 1
      const nextInput = document.querySelector(`input[tabIndex="${nextTabIndex}"], select[tabIndex="${nextTabIndex}"]`)

      if (nextInput) {
        nextInput.focus()
      }
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    // Validate paid amount doesn't exceed total fee
    if (paidExceedsTotal) {
      toast.error('Paid amount cannot be more than the total fee!')
      return
    }

    // Block if active vehicle insurance already exists
    if (!isEditMode && activeInsuranceCheck?.exists) {
      toast.error(
        `Cannot save — vehicle already has an active insurance policy (Policy: ${activeInsuranceCheck.policyNumber || 'N/A'}).`,
        { autoClose: 5000 }
      )
      return
    }

    // Block if the same policy number already exists
    if (!isEditMode && policyNumberCheck?.exists) {
      toast.error(
        `Cannot save — Policy Number already exists for ${policyNumberCheck.policyHolderName || 'another policyholder'} (${policyNumberCheck.productType || 'Insurance'}, valid ${policyNumberCheck.validFrom || '—'} to ${policyNumberCheck.validTo || '—'}).`,
        { autoClose: 6000 }
      )
      return
    }

    // Prepare data for submission
    const submitData = {
      vehicleNumber: formData.vehicleNumber,
      policyNumber: formData.policyNumber,
      policyHolderName: formData.policyHolderName,
      mobileNumber: formData.mobileNumber,
      agentId: formData.agentId || '',
      issueDate: formData.issueDate || '',
      validFrom: formData.validFrom,
      validTo: formData.validTo,
      thirdPartyValidFrom: formData.thirdPartyValidFrom || '',
      thirdPartyValidTo: formData.thirdPartyValidTo || '',
      totalFee: parseFloat(formData.totalFee) || 0,
      paid: parseFloat(formData.paid) || 0,
      balance: parseFloat(formData.balance) || 0,
      insuranceCompany: formData.insuranceCompany || '',
      productType: formData.productType === 'Other' ? (formData.customProductType || 'Other') : formData.productType,
      insuranceDocument: formData.insuranceDocument || '',
      commission: parseFloat(formData.commission) || 0,
      commissionBasis: formData.commissionBasis || '',
      commissionPercent: parseFloat(formData.commissionPercent) || 0,
      profit: parseFloat(formData.profit) || 0,
      odPremium: parseFloat(formData.odPremium) || 0,
      tpPremium: parseFloat(formData.tpPremium) || 0,
      netPremium: parseFloat(formData.netPremium) || 0,
      premium: parseFloat(formData.premium) || 0,
      status: 'Active',
      createRC,
      autoSendPolicyPdf,
      // RC details extracted from insurance document (used for auto-creating vehicle record)
      rcDetails: {
        chassisNumber: formData.chassisNumber || '',
        engineNumber: formData.engineNumber || '',
        makerName: formData.makerName || '',
        makerModel: formData.makerModel || '',
        manufactureYear: formData.manufactureYear ? Number(formData.manufactureYear) : null,
        cubicCapacity: formData.cubicCapacity ? Number(formData.cubicCapacity) : null,
        seatingCapacity: formData.seatingCapacity ? Number(formData.seatingCapacity) : null,
        bodyType: formData.bodyType || '',
        address: formData.address || ''
      }
    }

    setIsSubmitting(true)
    try {
      const endpoint = isEditMode ? `${API_URL}/api/insurance/${initialData._id}` : `${API_URL}/api/insurance`
      const method = isEditMode ? 'put' : 'post'
      
      const response = await axios[method](endpoint, submitData, {
        withCredentials: true
      })

      if (response.data.success) {
        toast.success(isEditMode ? 'Insurance record updated successfully!' : 'Insurance record added successfully!')

        // If vehicle was auto-created, inform the user
        if (!isEditMode && response.data.vehicleAutoCreated) {
          toast.info('âœ… Vehicle record also auto-created in Vahan from insurance data.', { autoClose: 5000 })
        }

        // Call onSubmit callback to notify parent (for refresh)
        if (onSubmit) {
          onSubmit(submitData)
        }

        // Close modal
        onClose()
      }
    } catch (error) {
      console.error(`Error ${isEditMode ? 'updating' : 'adding'} insurance:`, error)
      toast.error(error.response?.data?.message || `Failed to ${isEditMode ? 'update' : 'add'} insurance record`)
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!isOpen) return null

  // Rendered on the page body so the app's top bar and bottom menu can't cover it on phones
  return createPortal(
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
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z' />
                </svg>
              </div>
            <div className='min-w-0'>
              <h2 className='truncate text-[15px] font-bold tracking-tight md:text-xl'>
                {isEditMode ? 'Edit Insurance' : 'Add New Insurance'}
              </h2>
              <p className='mt-0.5 hidden text-xs text-white/75 sm:block md:text-[13px]'>
                {isEditMode ? 'Update vehicle insurance record' : 'Vehicle insurance record (1 year validity)'}
              </p>
            </div>
            </div>

            <div className='ml-auto flex shrink-0 items-center gap-1.5 md:gap-2'>
              {/* AI Upload Quick Button */}
              {!isEditMode && (
                <div className='relative overflow-hidden rounded-xl'>
                  <button
                    type='button'
                    disabled={isExtractingInsurance || uploadingInsuranceDoc}
                    className='flex items-center gap-1.5 rounded-xl bg-white px-2.5 py-1.5 text-xs font-semibold text-[#14666b] shadow-sm transition hover:bg-[#e3f5ef] disabled:opacity-60 md:h-10 md:px-4 md:text-sm'
                  >
                    {isExtractingInsurance ? (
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
                    disabled={isExtractingInsurance || uploadingInsuranceDoc}
                    onChange={handleInsuranceDocUpload}
                    className='absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed'
                  />
                </div>
              )}
              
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
            {/* Section 1: Vehicle & Policy Details */}
            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>1</span>
                Vehicle & Policy Details
              </h3>

              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2'>
                {/* Issue Date */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Issue Date
                  </label>
                  <input
                    type='date'
                    name='issueDate'
                    value={(() => {
                      const d = formData.issueDate
                      if (!d || d.length !== 10) return ''
                      const [dd, mm, yyyy] = d.split('-')
                      return yyyy && mm && dd ? `${yyyy}-${mm}-${dd}` : ''
                    })()}
                    onChange={handleChange}
                    tabIndex="1"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                  />
                  <p className='text-[10px] text-gray-400 mt-1'>When document was issued</p>
                </div>

                {/* Vehicle Number */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Vehicle Number
                  </label>
                  <div className='relative'>
                    <input
                      type='text'
                      name='vehicleNumber'
                      value={formData.vehicleNumber}
                      onChange={handleChange}
                      onKeyDown={handleInputKeyDown}
                      placeholder='CG04AA1234 or 4793'
                      maxLength='10'
                      tabIndex="2"
                      className={`w-full px-3 py-2 pr-10 border rounded-lg focus:ring-2 focus:border-transparent font-mono bg-white ${
                        formData.vehicleNumber && !vehicleValidation.isValid
                          ? 'border-red-500 focus:ring-red-500'
                          : formData.vehicleNumber && vehicleValidation.isValid
                          ? 'border-green-500 focus:ring-[#14666b]/15'
                          : 'border-gray-300 focus:ring-[#14666b]/15'
                      }`}
                      autoFocus
                    />
                    {/* Loading spinner */}
                    {fetchingVehicle && (
                      <div className='absolute right-3 top-2.5'>
                        <svg className='animate-spin h-5 w-5 text-[#14666b]' fill='none' viewBox='0 0 24 24'>
                          <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4'></circle>
                          <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z'></path>
                        </svg>
                      </div>
                    )}
                    {/* Success checkmark */}
                    {!fetchingVehicle && vehicleValidation.isValid && formData.vehicleNumber && !showVehicleDropdown && (
                      <div className='absolute right-3 top-2.5'>
                        <svg className='h-5 w-5 text-green-500' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                          <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M5 13l4 4L19 7' />
                        </svg>
                      </div>
                    )}

                    {/* Dropdown for multiple matches */}
                    {showVehicleDropdown && vehicleMatches.length > 0 && (
                      <div className='absolute z-50 w-full mt-1 bg-white border border-[#9fd8cb] rounded-lg shadow-xl max-h-60 overflow-y-auto'>
                        <div className='p-2 bg-[#eef8f5] border-b border-[#c9ede1] text-xs font-semibold text-[#0f5559] flex items-center gap-2'>
                          <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                            <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z' />
                          </svg>
                          {vehicleMatches.length} vehicle{vehicleMatches.length !== 1 ? 's' : ''} found - Use â†‘â†“ to navigate, Enter to select
                        </div>
                        {vehicleMatches.map((vehicle, index) => (
                          <div
                            key={vehicle._id}
                            ref={(el) => (dropdownItemRefs.current[index] = el)}
                            onClick={() => handleVehicleSelect(vehicle)}
                            className={`p-3 cursor-pointer border-b border-gray-100 hover:bg-[#eef8f5] transition ${
                              index === selectedDropdownIndex ? 'bg-[#e3f5ef] border-l-4 border-l-[#14666b]' : ''
                            }`}
                          >
                            <div className='font-mono font-bold text-[#14666b]'>{vehicle.registrationNumber}</div>
                            <div className='text-xs text-gray-600 mt-1'>
                              Owner: {vehicle.ownerName || 'N/A'}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Error message */}
                  {vehicleError && !fetchingVehicle && (
                    <p className='text-xs mt-1 text-red-600'>
                      {vehicleError}
                    </p>
                  )}

                  {/* Validation message */}
                  {vehicleValidation.message && !vehicleError && (
                    <p className={`text-xs mt-1 ${vehicleValidation.isValid ? 'text-green-600' : 'text-red-600'}`}>
                      {vehicleValidation.message}
                    </p>
                  )}

                  {/* Active insurance warning */}
                  {activeInsuranceCheck?.loading && formData.vehicleNumber.trim().length >= 4 && (
                    <div className='mt-2 flex items-center gap-1.5 text-amber-700 bg-amber-50 border border-amber-300 rounded-md px-2.5 py-1.5'>
                      <svg className='w-3.5 h-3.5 animate-spin' fill='none' viewBox='0 0 24 24'>
                        <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4' />
                        <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z' />
                      </svg>
                      <span className='text-xs font-medium'>Checking active insurance...</span>
                    </div>
                  )}
                  {activeInsuranceCheck?.exists && (
                    <div className='mt-2 flex items-start gap-1.5 bg-red-50 border border-red-300 rounded-md px-2.5 py-2'>
                      <svg className='w-4 h-4 mt-0.5 shrink-0 text-red-500' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z' />
                      </svg>
                      <div className='text-xs'>
                        <span className='font-semibold text-red-700'>Insurance is Active Already</span>
                        <br />
                        <span className='text-red-600'>
                          Policy: {activeInsuranceCheck.policyNumber || 'N/A'}
                          {activeInsuranceCheck.insuranceCompany ? ` Â· ${activeInsuranceCheck.insuranceCompany}` : ''}
                          {activeInsuranceCheck.validTo ? ` Â· Valid till ${activeInsuranceCheck.validTo}` : ''}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Policy Number */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Policy Number
                  </label>
                  <input
                    type='text'
                    name='policyNumber'
                    value={formData.policyNumber}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='INS001234567'
                    tabIndex="2"
                    className={`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:border-transparent font-mono bg-white ${
                      policyNumberCheck?.exists
                        ? 'border-red-500 focus:ring-red-500'
                        : 'border-gray-300 focus:ring-[#14666b]/15'
                    }`}
                  />

                  {/* Policy number checking spinner */}
                  {policyNumberCheck?.loading && formData.policyNumber.trim().length >= 4 && (
                    <div className='mt-2 flex items-center gap-1.5 text-amber-700 bg-amber-50 border border-amber-300 rounded-md px-2.5 py-1.5'>
                      <svg className='w-3.5 h-3.5 animate-spin' fill='none' viewBox='0 0 24 24'>
                        <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4' />
                        <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z' />
                      </svg>
                      <span className='text-xs font-medium'>Checking policy number…</span>
                    </div>
                  )}

                  {/* Policy number duplicate alert */}
                  {policyNumberCheck?.exists && (
                    <div className='mt-2 flex items-start gap-1.5 bg-red-50 border border-red-300 rounded-md px-2.5 py-2'>
                      <svg className='w-4 h-4 mt-0.5 shrink-0 text-red-500' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z' />
                      </svg>
                      <div className='text-xs'>
                        <span className='font-semibold text-red-700'>Policy Number already exists.</span>
                        <ul className='mt-1 space-y-0.5 text-red-600'>
                          {policyNumberCheck.productType && (
                            <li>Insurance Type: <span className='font-medium'>{policyNumberCheck.productType}</span></li>
                          )}
                          {policyNumberCheck.policyHolderName && (
                            <li>Policyholder: <span className='font-medium'>{policyNumberCheck.policyHolderName}</span></li>
                          )}
                          {(policyNumberCheck.validFrom || policyNumberCheck.validTo) && (
                            <li>
                              Policy Validity:{' '}
                              <span className='font-medium'>
                                {policyNumberCheck.validFrom || '—'} to {policyNumberCheck.validTo || '—'}
                              </span>
                            </li>
                          )}
                        </ul>
                      </div>
                    </div>
                  )}
                </div>

                {/* Policy Holder Name */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Policy Holder Name
                  </label>
                  <input
                    type='text'
                    name='policyHolderName'
                    value={formData.policyHolderName}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='Enter policy holder name'
                    tabIndex="3"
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

                {/* Product Type */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Product Type
                  </label>
                  <select
                    name='productType'
                    value={formData.productType}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    tabIndex="6"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                  >
                    <option value=''>-- Select Product --</option>
                    <option value='GCV'>GCV</option>
                    <option value='GCV-3W'>GCV-3W</option>
                    <option value='Pvt. Car'>Pvt. Car</option>
                    <option value='Taxi'>Taxi</option>
                    <option value='Two Wheeler'>Two Wheeler</option>
                    <option value='Mis-D'>Mis-D</option>
                    <option value='PCV'>PCV</option>
                    <option value='PCV-3W'>PCV-3W</option>
                    <option value='Health'>Health</option>
                    <option value='Hyva'>Hyva</option>
                    <option value='Life'>Life</option>
                    <option value='Fire'>Fire</option>
                    <option value='Burglary'>Burglary</option>
                    <option value='WC'>WC</option>
                    <option value='CPM'>CPM</option>
                    <option value='Travel'>Travel</option>
                    <option value='Marine'>Marine</option>
                    <option value='GPA'>GPA</option>
                    <option value='GMC'>GMC</option>
                    <option value='Other'>Other</option>
                  </select>
                  {formData.productType === 'Other' && (
                    <input
                      type='text'
                      name='customProductType'
                      value={formData.customProductType || ''}
                      onChange={handleChange}
                      placeholder='Type custom product'
                      className='w-full mt-2 px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                    />
                  )}
                </div>

                {/* Insurance Company */}
                <div className='sm:col-span-2'>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Insurance Company
                  </label>
                  <select
                    name='insuranceCompany'
                    value={formData.insuranceCompany}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    tabIndex="7"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                  >
                    <option value=''>-- Select Insurance Company --</option>
                    <option value='ACKO'>Acko</option>
                    <option value='BAJAJ GENERAL INSURANCE'>Bajaj General Insurance</option>
                    <option value='BHARTI AXA'>Bharti AXA</option>
                    <option value='CHOLAMANDALAM MS'>Cholamandalam MS</option>
                    <option value='EDELWEISS'>Edelweiss</option>
                    <option value='FUTURE GENERALI'>Future Generali</option>
                    <option value='GO DIGIT'>Go Digit</option>
                    <option value='HDFC ERGO'>HDFC ERGO</option>
                    <option value='ICICI LOMBARD'>ICICI Lombard</option>
                    <option value='IFFCO TOKIO'>IFFCO Tokio</option>
                    <option value='INDUSIND'>IndusInd General Insurance</option>
                    <option value='KOTAK MAHINDRA'>Kotak Mahindra</option>
                    <option value='KSHEMA'>Kshema</option>
                    <option value='LIBERTY GENERAL INSURANCE'>Liberty General Insurance</option>
                    <option value='MAGMA GENERAL INSURANCE'>Magma General Insurance</option>
                    <option value='NATIONAL INSURANCE'>National Insurance</option>
                    <option value='NAVI INSURANCE'>Navi Insurance</option>
                    <option value='NEW INDIA ASSURANCE'>New India Assurance</option>
                    <option value='ORIENTAL INSURANCE'>Oriental Insurance</option>
                    <option value='RAHEJA QBE'>Raheja QBE</option>
                    <option value='RELIANCE GENERAL INSURANCE'>Reliance General Insurance</option>
                    <option value='ROYAL SUNDARAM'>Royal Sundaram</option>
                    <option value='SBI GENERAL INSURANCE'>SBI General Insurance</option>
                    <option value='SHRIRAM GENERAL INSURANCE'>Shriram General Insurance</option>
                    <option value='TATA AIG GENERAL INSURANCE'>Tata AIG General Insurance</option>
                    <option value='UNITED INDIA INSURANCE'>United India Insurance</option>
                    <option value='UNIVERSAL SOMPO'>Universal Sompo</option>
                    <option value='ZUNO'>Zuno</option>
                    <option value='ZURICH KOTAK'>Zurich Kotak</option>
                  </select>
                </div>

                {/* Owner's Address */}
                <div className='sm:col-span-2'>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Owner's Address
                  </label>
                  <input
                    type='text'
                    name='address'
                    value={formData.address}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder="Enter owner's address (extracted automatically from PDF)"
                    tabIndex="8"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white uppercase'
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Validity Period */}
            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>2</span>
                Validity Period
              </h3>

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
                    onKeyDown={handleInputKeyDown}
                    placeholder='DD-MM-YYYY'
                    tabIndex="9"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                    required
                  />
                  <p className='text-xs text-gray-500 mt-1'>Type 2-digit year (24) to auto-expand to 2024</p>
                </div>

                {/* Valid To (Auto-calculated) */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Valid To <span className='text-xs text-[#14666b]'>(Auto-calculated)</span>
                  </label>
                  <input
                    type='text'
                    name='validTo'
                    value={formData.validTo}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='DD-MM-YYYY'
                    tabIndex="10"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                  />
                  <p className='text-xs text-gray-500 mt-1'>Auto-calculated: 1 year from Valid From date minus 1 day</p>
                </div>

                {/* Third Party Valid From */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Third Party Valid From
                  </label>
                  <input
                    type='text'
                    name='thirdPartyValidFrom'
                    value={formData.thirdPartyValidFrom}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='DD-MM-YYYY'
                    tabIndex="11"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                  />
                </div>

                {/* Third Party Valid To */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Third Party Valid To
                  </label>
                  <input
                    type='text'
                    name='thirdPartyValidTo'
                    value={formData.thirdPartyValidTo}
                    onChange={handleChange}
                    onKeyDown={handleInputKeyDown}
                    placeholder='DD-MM-YYYY'
                    tabIndex="12"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Premium Breakdown */}
            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>3</span>
                Premium Breakdown
              </h3>
              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2'>
                {/* OD Premium */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>OD Premium (₹)</label>
                  <div className='relative'>
                    <span className='absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-semibold text-sm'>₹</span>
                    <input
                      type='number'
                      name='odPremium'
                      value={formData.odPremium}
                      onChange={handleChange}
                      onKeyDown={handleInputKeyDown}
                      placeholder='0'
                      min='0'
                      step='any'
                      tabIndex="13"
                      className='w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white font-semibold'
                    />
                  </div>
                </div>
                {/* TP Premium */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>TP Premium (₹)</label>
                  <div className='relative'>
                    <span className='absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-semibold text-sm'>₹</span>
                    <input
                      type='number'
                      name='tpPremium'
                      value={formData.tpPremium}
                      onChange={handleChange}
                      onKeyDown={handleInputKeyDown}
                      placeholder='0'
                      min='0'
                      step='any'
                      tabIndex="14"
                      className='w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white font-semibold'
                    />
                  </div>
                </div>
                {/* Net Premium */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Net Premium (₹)</label>
                  <div className='relative'>
                    <span className='absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-semibold text-sm'>₹</span>
                    <input
                      type='number'
                      name='netPremium'
                      value={formData.netPremium}
                      onChange={handleChange}
                      onKeyDown={handleInputKeyDown}
                      placeholder='0'
                      min='0'
                      step='any'
                      tabIndex="15"
                      className='w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white font-semibold'
                    />
                  </div>
                </div>
                {/* Gross Premium */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Gross Premium (₹)
                    <span className='ml-1 text-xs text-[#14666b] font-normal'>Total incl. GST</span>
                  </label>
                  <div className='relative'>
                    <span className='absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-semibold text-sm'>₹</span>
                    <input
                      type='number'
                      name='premium'
                      value={formData.premium}
                      onChange={handleChange}
                      onKeyDown={handleInputKeyDown}
                      placeholder='0'
                      min='0'
                      step='any'
                      tabIndex="16"
                      className='w-full pl-7 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white font-semibold'
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Section 4: Payment Information */}
            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>4</span>
                Payment Information
              </h3>

              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2'>
                {/* Total Fee */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Total Premium (₹) <span className='text-red-500'>*</span>
                  </label>
                  <input
                    type='number'
                    name='totalFee'
                    value={formData.totalFee}
                    onChange={handleChange}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={handleInputKeyDown}
                    placeholder=''
                    tabIndex="17"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] font-semibold bg-white'
                    required
                  />
                </div>

                {/* Paid */}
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
                    tabIndex="18"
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
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] bg-[#eef8f5] font-semibold text-slate-700'
                  />
                </div>

                {/* Profit */}
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Profit (₹)
                  </label>
                  <input
                    type='number'
                    name='profit'
                    value={formData.profit}
                    onChange={handleChange}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={handleInputKeyDown}
                    placeholder='0'
                    tabIndex="19"
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] font-semibold bg-white'
                  />
                </div>
              </div>

              {/* Payment Status Indicator */}
              {parseFloat(formData.balance) > 0 && parseFloat(formData.paid) > 0 && (
                <div className='mt-3 bg-amber-50 border-l-4 border-amber-500 p-2 md:p-3 rounded'>
                  <p className='text-xs md:text-sm font-semibold text-amber-700 flex items-center gap-1'>
                    <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z' />
                    </svg>
                    Partial Payment - Balance: ₹{formData.balance}
                  </p>
                </div>
              )}
              {parseFloat(formData.balance) === 0 && parseFloat(formData.totalFee) > 0 && (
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

            {/* Section 4: Broker/Agent Details */}
            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>5</span>
                Broker/Agent Details (Optional)
              </h3>

              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2'>
                {/* Broker/Agent Select */}
                <div className='sm:col-span-2'>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                    Broker/Agent
                  </label>
                  <div className='flex items-center gap-2'>
                    <select
                      name='agentId'
                      value={formData.agentId}
                      onChange={handleChange}
                      className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                    >
                      <option value=''>-- Select Broker/Agent --</option>
                      {agents.map((agent) => (
                        <option key={agent._id} value={agent._id}>
                          {agent.name}{agent.contact ? ` — ${agent.contact}` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type='button'
                      onClick={() => setShowAddAgentModal(true)}
                      title='Add new broker/agent'
                      className='flex-shrink-0 w-10 h-10 flex items-center justify-center rounded-[11px] bg-[#14666b] text-white text-xl font-bold hover:bg-[#0f5559] transition cursor-pointer'
                    >
                      +
                    </button>
                  </div>
                  {agentsLoading && (
                    <p className='text-xs mt-1 text-gray-400'>Loading agents...</p>
                  )}
                  {!agentsLoading && agents.length === 0 && (
                    <p className='text-xs mt-1 text-slate-500'>No agents yet. Click + to add one.</p>
                  )}
                </div>
              </div>

              <div className='mt-4 md:mt-5'>
                <label className='block text-xs md:text-sm font-semibold text-gray-700 mb-2'>
                  Agent Commission (Optional)
                </label>
                <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-3'>
                  {/* Agent Commission Basis */}
                  <div>
                    <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                      Commission Basis
                    </label>
                    <select
                      name='commissionBasis'
                      value={formData.commissionBasis}
                      onChange={handleChange}
                      tabIndex="20"
                      className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                    >
                      <option value=''>-- Basis --</option>
                      <option value='od'>OD Premium</option>
                      <option value='tp'>TP Premium</option>
                      <option value='net'>Net Premium</option>
                      <option value='gross'>Gross Premium</option>
                    </select>
                  </div>

                  {/* Agent Commission Percent */}
                  <div>
                    <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                      Commission (%)
                    </label>
                    <input
                      type='number'
                      name='commissionPercent'
                      value={formData.commissionPercent}
                      onChange={handleChange}
                      onFocus={(e) => e.target.select()}
                      onKeyDown={handleInputKeyDown}
                      placeholder='e.g. 10'
                      tabIndex="21"
                      className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] font-semibold bg-white'
                    />
                  </div>

                  {/* Agent Commission (Auto-calculated) */}
                  <div>
                    <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>
                      Agent Commission (₹) <span className='text-xs text-gray-500'>(Auto)</span>
                    </label>
                    <input
                      type='number'
                      name='commission'
                      value={formData.commission}
                      readOnly
                      tabIndex="22"
                      className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] bg-[#eef8f5] font-semibold text-slate-700'
                    />
                  </div>
                </div>
              </div>

              <div className='mt-3 bg-amber-100 border-l-4 border-amber-500 p-2 md:p-3 rounded'>
                <p className='text-xs md:text-sm text-amber-700 flex items-center gap-1'>
                  <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                    <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z' />
                  </svg>
                  Broker/Agent who facilitated this insurance policy
                </p>
              </div>
            </div>

            {/* Section 5: Insurance Document Upload */}
            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>6</span>
                Insurance Document
              </h3>

              {!insuranceDocPreview ? (
                <>
                  <input
                    type='file'
                    accept='image/*,application/pdf'
                    onChange={handleInsuranceManualUpload}
                    disabled={uploadingInsuranceDoc}
                    className='hidden'
                    id='insuranceDocInput'
                  />
                  <label
                    htmlFor='insuranceDocInput'
                    className={`flex flex-col items-center justify-center w-full h-32 md:h-40 border-2 border-dashed rounded-lg cursor-pointer transition-all duration-200 ${
                      uploadingInsuranceDoc
                        ? 'border-gray-300 bg-gray-50 cursor-not-allowed'
                        : 'border-[#9fd8cb] bg-white hover:bg-[#eef8f5] hover:border-[#5fa9a6]'
                    }`}
                  >
                    {uploadingInsuranceDoc ? (
                      <div className='flex flex-col items-center'>
                        <svg className='animate-spin h-8 w-8 text-[#14666b] mb-2' fill='none' viewBox='0 0 24 24'>
                          <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4' />
                          <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z' />
                        </svg>
                        <p className='text-sm text-gray-600 font-semibold'>Uploading...</p>
                      </div>
                    ) : (
                      <>
                        <svg className='w-10 h-10 md:w-12 md:h-12 text-[#5fa9a6] mb-2' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                          <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12' />
                        </svg>
                        <p className='text-xs md:text-sm text-gray-600 font-semibold mb-1'>Manual Upload</p>
                        <p className='text-[10px] md:text-xs text-gray-500'>Image or PDF — no auto-fill</p>
                        <p className='text-[10px] text-[#14666b] font-semibold mt-1'>Max 12MB</p>
                      </>
                    )}
                  </label>
                </>
              ) : (
                <div className='relative'>
                  {insuranceDocPreview.startsWith('data:application/pdf') || insuranceDocPreview.includes('.pdf') ? (
                    <div className='w-full h-32 md:h-40 flex flex-col items-center justify-center bg-white rounded-lg border-2 border-[#9fd8cb]'>
                      <svg className='w-12 h-12 md:w-16 md:h-16 text-red-500 mb-2' fill='currentColor' viewBox='0 0 20 20'>
                        <path fillRule='evenodd' d='M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z' clipRule='evenodd' />
                      </svg>
                      <p className='text-xs md:text-sm font-semibold text-gray-600'>Insurance PDF</p>
                      <a
                        href={insuranceDocPreview}
                        target='_blank'
                        rel='noopener noreferrer'
                        className='text-xs text-[#14666b] hover:underline mt-1'
                      >
                        View PDF
                      </a>
                    </div>
                  ) : (
                    <img
                      src={insuranceDocPreview}
                      alt='Insurance Document Preview'
                      className='w-full h-32 md:h-40 object-contain bg-white rounded-lg border-2 border-[#9fd8cb]'
                    />
                  )}
                  <button
                    type='button'
                    onClick={handleRemoveInsuranceDoc}
                    className='absolute -top-2 -right-2 bg-red-500 text-white p-2 rounded-full hover:bg-red-600 transition-all shadow-lg'
                    title='Delete insurance document'
                  >
                    <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16' />
                    </svg>
                  </button>
                </div>
              )}

              {/* Create RC Checkbox — only show for new insurance, not edit */}
              {!isEditMode && (
                <div className='mt-4 space-y-3'>
                  <div className='flex items-start gap-3 p-3 bg-white rounded-lg border border-gray-200'>
                    <input
                      type='checkbox'
                      id='createRC'
                      checked={createRC}
                      onChange={(e) => setCreateRC(e.target.checked)}
                      className='mt-0.5 w-4 h-4 rounded border-gray-300 text-[#14666b] focus:ring-[#14666b]/15 cursor-pointer'
                    />
                    <label htmlFor='createRC' className='cursor-pointer'>
                      <p className='text-sm font-semibold text-gray-800'>Create RC (Vehicle Registration) record</p>
                      <p className='text-xs text-gray-500'>Auto-create a vehicle registration record from insurance RC details if vehicle does not exist</p>
                    </label>
                  </div>

                  <div className='flex items-start gap-3 p-3 bg-white rounded-xl border border-[#c9ede1] bg-[#eef8f5]'>
                    <input
                      type='checkbox'
                      id='autoSendPolicyPdf'
                      checked={autoSendPolicyPdf}
                      onChange={(e) => setAutoSendPolicyPdf(e.target.checked)}
                      className='mt-0.5 w-4 h-4 rounded border-gray-300 text-emerald-600 focus:ring-[#14666b]/15 cursor-pointer'
                    />
                    <label htmlFor='autoSendPolicyPdf' className='cursor-pointer'>
                      <p className='text-sm font-semibold text-[#0f5559] flex items-center gap-1.5'>
                        <span>📱 Send WhatsApp Policy & PDF Document to Client</span>
                      </p>
                      <p className='text-xs text-gray-600'>Sends 1-time policy details and attached PDF to client's WhatsApp number. Keeps record in DB so repeat messages are blocked.</p>
                    </label>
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
                    {isEditMode ? 'Updating...' : 'Adding...'}
                  </>
                ) : (
                  <>
                    <svg className='w-4 h-4 md:w-5 md:h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M5 13l4 4L19 7' />
                    </svg>
                    {isEditMode ? 'Update Insurance' : 'Add Insurance'}
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Add Broker/Agent Modal */}
        <AddAgentModal
          isOpen={showAddAgentModal}
          onClose={() => setShowAddAgentModal(false)}
          onSuccess={(newAgent) => {
            setFormData(prev => ({ ...prev, agentId: newAgent._id }))
            fetchAgents()
          }}
        />
      </div>
    </div>,
    document.body
  )
}

export default AddInsuranceModal
