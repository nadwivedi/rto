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
import {
  BriefcaseBusiness, CalendarCheck, CalendarDays, CarFront, Check, CircleCheck, CloudUpload, FileText, Handshake,
  IndianRupee, Info, Landmark, Layers, LoaderCircle, Percent, Phone, Plus, ReceiptIndianRupee, Shield, ShieldCheck,
  Trash2, TrendingUp, TriangleAlert, Upload, User, Wallet, X,
} from 'lucide-react'
import AddAgentModal from './AddAgentModal'
import { CheckOption, MoneyField, Notice, Section, SelectField, TextField } from '../../../components/PopupFormUI'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

const PRODUCT_OPTIONS = [
  'GCV', 'GCV-3W', 'Pvt. Car', 'Taxi', 'Two Wheeler', 'Mis-D', 'PCV', 'PCV-3W', 'Health', 'Hyva',
  'Life', 'Fire', 'Burglary', 'WC', 'CPM', 'Travel', 'Marine', 'GPA', 'GMC', 'Other',
]
// [saved value, name shown]
const COMPANY_OPTIONS = [
  ['ACKO', 'Acko'], ['BAJAJ GENERAL INSURANCE', 'Bajaj General Insurance'], ['BHARTI AXA', 'Bharti AXA'],
  ['CHOLAMANDALAM MS', 'Cholamandalam MS'], ['EDELWEISS', 'Edelweiss'], ['FUTURE GENERALI', 'Future Generali'],
  ['GO DIGIT', 'Go Digit'], ['HDFC ERGO', 'HDFC ERGO'], ['ICICI LOMBARD', 'ICICI Lombard'],
  ['IFFCO TOKIO', 'IFFCO Tokio'], ['INDUSIND', 'IndusInd General Insurance'], ['KOTAK MAHINDRA', 'Kotak Mahindra'],
  ['KSHEMA', 'Kshema'], ['LIBERTY GENERAL INSURANCE', 'Liberty General Insurance'], ['MAGMA GENERAL INSURANCE', 'Magma General Insurance'],
  ['NATIONAL INSURANCE', 'National Insurance'], ['NAVI INSURANCE', 'Navi Insurance'], ['NEW INDIA ASSURANCE', 'New India Assurance'],
  ['ORIENTAL INSURANCE', 'Oriental Insurance'], ['RAHEJA QBE', 'Raheja QBE'], ['RELIANCE GENERAL INSURANCE', 'Reliance General Insurance'],
  ['ROYAL SUNDARAM', 'Royal Sundaram'], ['SBI GENERAL INSURANCE', 'SBI General Insurance'], ['SHRIRAM GENERAL INSURANCE', 'Shriram General Insurance'],
  ['TATA AIG GENERAL INSURANCE', 'Tata AIG General Insurance'], ['UNITED INDIA INSURANCE', 'United India Insurance'], ['UNIVERSAL SOMPO', 'Universal Sompo'],
  ['ZUNO', 'Zuno'], ['ZURICH KOTAK', 'Zurich Kotak'],
]
const COMMISSION_BASIS = [['od', 'OD Premium'], ['tp', 'TP Premium'], ['net', 'Net Premium'], ['gross', 'Total Premium']]

// Both commissions can be typed as a percent or as rupees; the other one follows
const BASIS_FIELD = { od: 'odPremium', tp: 'tpPremium', net: 'netPremium', gross: 'premium' }
const COMMISSIONS = [
  { percent: 'ourCommissionPercent', amount: 'ourCommission' },
  { percent: 'commissionPercent', amount: 'commission' },
]
const commissionBaseOf = (data) => parseFloat(data[BASIS_FIELD[data.commissionBasis]]) || 0
const round2 = (n) => Math.round(n * 100) / 100
const amountFromPercent = (base, percent) => round2(base * (parseFloat(percent) || 0) / 100)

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
    ourCommission: '0',
    ourCommissionPercent: '',
    commission: '0',
    commissionBasis: 'net',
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
  // Set at once (state waits for the next render), so two quick submits can't save the policy twice
  const submittingRef = useRef(false)
  // Which side of each commission was typed last ('percent' unless 'amount'): the other side follows it
  const commissionTyped = useRef({})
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
      // A saved amount that its percent doesn't give was typed in rupees, so it must stay as it is
      const savedBase = commissionBaseOf({ ...initialData, commissionBasis: initialData.commissionBasis || 'net' })
      COMMISSIONS.forEach(({ percent, amount }) => {
        commissionTyped.current[amount] = amountFromPercent(savedBase, initialData[percent]) === (Number(initialData[amount]) || 0) ? 'percent' : 'amount'
      })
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
        commissionBasis: initialData.commissionBasis || 'net',
        ourCommission: initialData.ourCommission?.toString() || '0',
        ourCommissionPercent: initialData.ourCommissionPercent?.toString() || '',
        commissionPercent: initialData.commissionPercent?.toString() || '',
        profit: initialData.profit?.toString() || '0',
        odPremium: initialData.odPremium?.toString() || '0',
        tpPremium: initialData.tpPremium?.toString() || '0',
        netPremium: initialData.netPremium?.toString() || '0',
        premium: (initialData.premium || initialData.totalFee || 0).toString(),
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
      commissionTyped.current = {}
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
        ourCommission: '0',
        ourCommissionPercent: '',
        commission: '0',
        commissionBasis: 'net',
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

  // When the premium (or what the commission is on) changes, refresh the side that was not typed
  const commissionBase = commissionBaseOf(formData)
  useEffect(() => {
    setFormData(prev => {
      const base = commissionBaseOf(prev)
      const next = { ...prev }
      COMMISSIONS.forEach(({ percent, amount }) => {
        if (commissionTyped.current[amount] !== 'amount') next[amount] = String(amountFromPercent(base, prev[percent]))
        else if (base) next[percent] = String(round2((parseFloat(prev[amount]) || 0) / base * 100))
      })
      return next
    })
  }, [commissionBase])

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

    // Commission typed as a percent fills the amount, and the other way round
    const commission = COMMISSIONS.find((c) => c.percent === name || c.amount === name)
    if (commission) {
      const typed = value.replace(/^0+(?=\d)/, '')
      const byPercent = name === commission.percent
      commissionTyped.current[commission.amount] = byPercent ? 'percent' : 'amount'
      setFormData(prev => {
        const base = commissionBaseOf(prev)
        if (byPercent) return { ...prev, [name]: typed, [commission.amount]: String(amountFromPercent(base, typed)) }
        return { ...prev, [name]: typed, [commission.percent]: base ? String(round2((parseFloat(typed) || 0) / base * 100)) : '' }
      })
      return
    }

    // Handle numeric fields to remove leading zeros
    if (name === 'odPremium' || name === 'tpPremium' || name === 'netPremium' || name === 'profit') {
      let finalValue = value
      if (value.length > 0) {
        if (formData[name] === '0') {
          finalValue = value.replace(/^0+/, '') || '0'
        }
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

      if (name === 'totalFee') {
        setPaidExceedsTotal(false)
        setFormData(prev => {
          const same = (field) => (parseFloat(prev[field]) || 0) === (parseFloat(prev.totalFee) || 0)
          // A fully paid policy stays fully paid until a different paid amount is typed
          const paid = same('paid') ? finalValue : prev.paid
          return {
            ...prev,
            totalFee: finalValue,
            paid,
            balance: handlePaymentCalculation('totalFee', finalValue, { ...prev, paid }).balance,
            // Gross premium is the same amount, except on imported policies where the total is after a discount
            premium: same('premium') || !parseFloat(prev.premium) ? finalValue : prev.premium
          }
        })
        return
      }

      setFormData(prev => {
        const paymentResult = handlePaymentCalculation(name, finalValue, prev)

        // Reset validation flag since paid is now capped
        setPaidExceedsTotal(paymentResult.paidExceedsTotal)

        return {
          ...prev,
          paid: paymentResult.paid,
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
    // Ctrl+Enter submits from anywhere; the popup's own shortcut handles it
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()

      // Get current tabIndex
      const currentTabIndex = parseInt(e.target.getAttribute('tabIndex'))

      // If we're on the last field (agent commission ₹ = tabIndex 23), submit the form
      if (currentTabIndex === 23) {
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
    if (submittingRef.current) return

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
      ourCommission: parseFloat(formData.ourCommission) || 0,
      ourCommissionPercent: parseFloat(formData.ourCommissionPercent) || 0,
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

    submittingRef.current = true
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
          toast.info('Vehicle record also auto-created in Vahan from insurance data.', { autoClose: 5000 })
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
      submittingRef.current = false
      setIsSubmitting(false)
    }
  }

  if (!isOpen) return null

  const vehicleTyped = formData.vehicleNumber.trim().length >= 4
  const balance = parseFloat(formData.balance) || 0
  const discounted = parseFloat(formData.premium) > (parseFloat(formData.totalFee) || 0)
  const docBusy = isExtractingInsurance || uploadingInsuranceDoc
  // Shared by every field that Enter moves on from. The order of tabIndex is the order Enter follows.
  const field = (name, tabIndex) => ({ name, tabIndex, value: formData[name], onChange: handleChange, onKeyDown: handleInputKeyDown })

  // Rendered on the page body so the app's top bar and bottom menu can't cover it on phones
  return createPortal(
    <div className='fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-2 sm:p-3 md:p-5'>
      <div role='dialog' aria-modal='true' aria-label={isEditMode ? 'Edit Insurance' : 'Add New Insurance'} className='flex max-h-[96vh] w-full max-w-[860px] flex-col overflow-hidden rounded-2xl bg-[#f7faff] shadow-[0_30px_80px_-20px_rgba(30,58,138,0.65)] md:rounded-[20px]'>
        {/* Header */}
        <div className='relative shrink-0 overflow-hidden bg-gradient-to-r from-[#0a2a8c] via-[#1d4fd8] to-[#7c3aed] px-3.5 py-3 text-white sm:px-5 md:px-7 md:py-4'>
          <CarFront aria-hidden='true' className='pointer-events-none absolute -bottom-7 right-[27%] hidden h-36 w-36 text-white/10 md:block' strokeWidth={1.5} />
          <div className='relative flex items-center gap-3 md:gap-5'>
            <span className='relative flex h-11 w-11 shrink-0 items-center justify-center md:h-[68px] md:w-[68px]'>
              <Shield aria-hidden='true' className='absolute inset-0 h-full w-full fill-[#2f7df6]/60 text-[#7fd4ff] drop-shadow-[0_0_10px_rgba(96,190,255,0.75)]' strokeWidth={1.5} />
              <CarFront className='relative h-5 w-5 md:h-8 md:w-8' strokeWidth={2.2} />
            </span>
            <div className='min-w-0 flex-1'>
              <h2 className='truncate text-base font-bold tracking-tight sm:text-xl md:text-[26px] md:leading-8'>{isEditMode ? 'Edit Insurance' : 'Add New Insurance'}</h2>
              <p className='mt-0.5 hidden text-sm text-blue-100 sm:block md:text-[15px]'>{isEditMode ? 'Update this insurance record' : 'Keep your vehicle legally protected'}</p>
            </div>
            {!isEditMode && (
              <label
                title='Upload the policy and let AI fill in the details'
                className={`flex h-9 shrink-0 items-center gap-2 rounded-full bg-white px-3.5 text-xs font-bold text-[#0a2a8c] shadow-lg shadow-blue-950/20 transition focus-within:ring-4 focus-within:ring-white/40 md:h-11 md:px-5 md:text-[15px] ${docBusy ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:bg-blue-50'}`}
              >
                {isExtractingInsurance ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Upload className='h-4 w-4' strokeWidth={2.4} />}
                {isExtractingInsurance ? 'Reading…' : 'AI Upload'}
                <input type='file' accept='image/*, application/pdf' disabled={docBusy} onChange={handleInsuranceDocUpload} className='sr-only' />
              </label>
            )}
            <button type='button' onClick={onClose} aria-label='Close' className='flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/20 ring-1 ring-white/30 transition hover:bg-white/30 md:h-11 md:w-11'>
              <X className='h-5 w-5' />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className='flex min-h-0 flex-1 flex-col'>
          <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-3 sm:p-4 md:p-5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#8fb2f3] [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-2'>
            <Section tone='blue' icon={CarFront} title='Owner & Vehicle Details' subtitle='Whose vehicle this policy is for'>
              <TextField
                {...field('vehicleNumber', 1)}
                label='Vehicle Number'
                icon={CarFront}
                placeholder='CG04AA1234 or 4793'
                maxLength='10'
                autoFocus
                autoComplete='off'
                inputClass='font-semibold tracking-wide placeholder:font-normal placeholder:tracking-normal'
                invalid={Boolean(formData.vehicleNumber) && !vehicleValidation.isValid}
                valid={Boolean(formData.vehicleNumber) && vehicleValidation.isValid}
                trailing={fetchingVehicle
                  ? <LoaderCircle className='h-5 w-5 animate-spin text-blue-600' />
                  : vehicleValidation.isValid && formData.vehicleNumber && !showVehicleDropdown && <Check className='h-5 w-5 text-emerald-500' />}
                overlay={showVehicleDropdown && vehicleMatches.length > 0 && (
                  <div className='absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-blue-200 bg-white shadow-xl'>
                    <p className='sticky top-0 border-b border-blue-100 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800'>
                      {vehicleMatches.length} vehicle{vehicleMatches.length !== 1 ? 's' : ''} found · ↑↓ to move, Enter to select
                    </p>
                    {vehicleMatches.map((vehicle, index) => (
                      <div
                        key={vehicle._id}
                        ref={(el) => { dropdownItemRefs.current[index] = el }}
                        onClick={() => handleVehicleSelect(vehicle)}
                        className={`cursor-pointer border-b border-slate-100 px-3 py-2.5 transition last:border-0 hover:bg-blue-50 ${index === selectedDropdownIndex ? 'bg-blue-50' : ''}`}
                      >
                        <p className='text-sm font-bold tracking-wide text-blue-800'>{vehicle.registrationNumber}</p>
                        <p className='text-xs text-slate-600'>Owner: {vehicle.ownerName || 'N/A'}</p>
                      </div>
                    ))}
                  </div>
                )}
                below={(
                  <>
                    {vehicleError && !fetchingVehicle && <p className='mt-1 text-xs text-red-600'>{vehicleError}</p>}
                    {vehicleValidation.message && !vehicleError && (
                      <p className={`mt-1 text-xs ${vehicleValidation.isValid ? 'text-emerald-600' : 'text-red-600'}`}>{vehicleValidation.message}</p>
                    )}
                    {activeInsuranceCheck?.loading && vehicleTyped && <Notice tone='warning' icon={LoaderCircle}>Checking active insurance…</Notice>}
                    {activeInsuranceCheck?.exists && (
                      <Notice tone='danger' icon={TriangleAlert}>
                        <p className='font-semibold'>Insurance is already active</p>
                        <p>
                          {[
                            `Policy: ${activeInsuranceCheck.policyNumber || 'N/A'}`,
                            activeInsuranceCheck.insuranceCompany,
                            activeInsuranceCheck.validTo && `Valid till ${activeInsuranceCheck.validTo}`,
                          ].filter(Boolean).join(' · ')}
                        </p>
                      </Notice>
                    )}
                  </>
                )}
              />
              <TextField {...field('mobileNumber', 2)} label='Mobile Number' icon={Phone} type='tel' placeholder='10-digit number' maxLength='10' />
              <TextField {...field('policyHolderName', 3)} label='Owner / Policy Holder Name' icon={User} placeholder='Enter owner or policy holder name' className='sm:col-span-2' />
            </Section>

            <Section tone='green' icon={ShieldCheck} title='Insurance Details' subtitle='Policy, company and validity'>
              <TextField
                {...field('policyNumber', 4)}
                label='Policy Number'
                icon={FileText}
                placeholder='INS001234567'
                invalid={policyNumberCheck?.exists}
                below={(
                  <>
                    {policyNumberCheck?.loading && formData.policyNumber.trim().length >= 4 && <Notice tone='warning' icon={LoaderCircle}>Checking policy number…</Notice>}
                    {policyNumberCheck?.exists && (
                      <Notice tone='danger' icon={TriangleAlert}>
                        <p className='font-semibold'>Policy number already exists</p>
                        {policyNumberCheck.productType && <p>Insurance type: {policyNumberCheck.productType}</p>}
                        {policyNumberCheck.policyHolderName && <p>Policy holder: {policyNumberCheck.policyHolderName}</p>}
                        {(policyNumberCheck.validFrom || policyNumberCheck.validTo) && <p>Valid: {policyNumberCheck.validFrom || '—'} to {policyNumberCheck.validTo || '—'}</p>}
                      </Notice>
                    )}
                  </>
                )}
              />
              <TextField
                {...field('issueDate', 5)}
                label='Issue Date'
                icon={CalendarDays}
                type='date'
                value={/^\d{2}-\d{2}-\d{4}$/.test(formData.issueDate) ? formData.issueDate.split('-').reverse().join('-') : ''}
              />
              <SelectField
                {...field('productType', 6)}
                label='Product Type'
                icon={BriefcaseBusiness}
                placeholder='-- Select Product --'
                options={PRODUCT_OPTIONS}
                below={formData.productType === 'Other' && (
                  <input
                    type='text'
                    name='customProductType'
                    aria-label='Custom product type'
                    value={formData.customProductType || ''}
                    onChange={handleChange}
                    placeholder='Type custom product'
                    className='mt-2 h-11 w-full rounded-xl border border-[#d7e0ef] bg-white px-3.5 text-sm text-ink outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
                  />
                )}
              />
              <SelectField {...field('insuranceCompany', 7)} label='Insurance Company' icon={Landmark} placeholder='-- Select Insurance Company --' options={COMPANY_OPTIONS} />
              <TextField {...field('validFrom', 8)} label='Valid From' icon={CalendarDays} placeholder='DD-MM-YYYY' hint='Type a 2-digit year (24) and it becomes 2024' required />
              <TextField {...field('validTo', 9)} label='Valid To' note='(Auto)' icon={CalendarCheck} placeholder='DD-MM-YYYY' hint='Set to 1 year from Valid From; you can change it' />
              <TextField {...field('thirdPartyValidFrom', 10)} label='Third Party Valid From' icon={CalendarDays} placeholder='DD-MM-YYYY' />
              <TextField {...field('thirdPartyValidTo', 11)} label='Third Party Valid To' icon={CalendarCheck} placeholder='DD-MM-YYYY' />
            </Section>

            <Section tone='cyan' icon={ReceiptIndianRupee} title='Premium Breakdown' subtitle='Premium amounts from the policy'>
              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:col-span-2 sm:grid-cols-3'>
                <MoneyField {...field('odPremium', 12)} label='OD Premium' icon={IndianRupee} min='0' step='any' />
                <MoneyField {...field('tpPremium', 13)} label='TP Premium' icon={IndianRupee} min='0' step='any' />
                <MoneyField {...field('netPremium', 14)} label='Net Premium' icon={IndianRupee} min='0' step='any' />
              </div>
            </Section>

            <Section tone='violet' icon={Wallet} title='Payment Information' subtitle='What the customer pays and what is due'>
              <MoneyField {...field('totalFee', 15)} label='Total Premium' note='incl. GST' icon={IndianRupee} required hint={discounted ? `Policy premium is ₹${formData.premium} before discount` : ''} />
              <MoneyField
                {...field('paid', 16)}
                label='Paid'
                icon={IndianRupee}
                required
                invalid={paidExceedsTotal}
                below={paidExceedsTotal && <p className='mt-1 text-xs font-semibold text-red-600'>Paid amount cannot exceed total premium</p>}
              />
              <MoneyField label='Balance' note='(Auto)' name='balance' value={formData.balance} icon={IndianRupee} readOnly />
              <MoneyField {...field('profit', 17)} label='Profit' icon={TrendingUp} />
              {balance > 0 && parseFloat(formData.paid) > 0 && (
                <Notice tone='warning' icon={TriangleAlert} className='sm:col-span-2'><span className='font-semibold'>Partial payment · Balance ₹{formData.balance}</span></Notice>
              )}
              {balance === 0 && parseFloat(formData.totalFee) > 0 && (
                <Notice tone='success' icon={CircleCheck} className='sm:col-span-2'><span className='font-semibold'>Fully paid</span></Notice>
              )}
            </Section>

            <Section tone='rose' icon={Handshake} title='Commission & Broker / Agent' subtitle='Type the % or the ₹ amount; the other fills in'>
              <div className='flex items-start gap-2'>
                <SelectField
                  {...field('agentId', 18)}
                  label='Broker / Agent'
                  icon={User}
                  placeholder='-- Select Broker / Agent --'
                  options={agents.map((agent) => [agent._id, `${agent.name}${agent.contact ? ` — ${agent.contact}` : ''}`])}
                  hint={agentsLoading ? 'Loading agents…' : agents.length === 0 ? 'No agents yet. Press + to add one.' : ''}
                  className='min-w-0 flex-1'
                />
                <button type='button' onClick={() => setShowAddAgentModal(true)} title='Add new broker/agent' aria-label='Add new broker/agent' className='mt-[26px] flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#1d4fd8] text-white transition hover:bg-[#1740b5]'>
                  <Plus className='h-5 w-5' strokeWidth={2.5} />
                </button>
              </div>
              <SelectField
                {...field('commissionBasis', 19)}
                label='Commission % is on'
                icon={Layers}
                placeholder='-- Select --'
                options={COMMISSION_BASIS}
                hint={commissionBase ? '' : 'Enter this premium above to work out the %'}
              />
              <div className='grid grid-cols-2 gap-x-3 gap-y-3.5 sm:col-span-2 sm:gap-x-6'>
                <MoneyField {...field('ourCommissionPercent', 20)} label='Our Commission (%)' icon={Percent} min='0' step='any' />
                <MoneyField {...field('ourCommission', 21)} label='Our Commission (₹)' icon={IndianRupee} min='0' step='any' />
                <MoneyField {...field('commissionPercent', 22)} label='Agent Commission (%)' icon={Percent} min='0' step='any' />
                <MoneyField {...field('commission', 23)} label='Agent Commission (₹)' icon={IndianRupee} min='0' step='any' />
              </div>
            </Section>

            <Section tone='blue' icon={FileText} title='Insurance Document' subtitle='Attach the policy copy'>
              <div className='sm:col-span-2'>
                {!insuranceDocPreview ? (
                  <label className={`flex h-32 w-full flex-col items-center justify-center rounded-xl border-2 border-dashed text-center transition focus-within:ring-4 focus-within:ring-blue-500/10 ${docBusy ? 'cursor-not-allowed border-slate-300 bg-slate-50' : 'cursor-pointer border-blue-300 bg-blue-50/40 hover:border-blue-500 hover:bg-blue-50'}`}>
                    <input type='file' accept='image/*,application/pdf' onChange={handleInsuranceManualUpload} disabled={docBusy} className='sr-only' />
                    {uploadingInsuranceDoc ? <LoaderCircle className='h-8 w-8 animate-spin text-blue-600' /> : <CloudUpload className='h-9 w-9 text-blue-500' strokeWidth={1.8} />}
                    <span className='mt-1.5 text-sm font-semibold text-ink'>{uploadingInsuranceDoc ? 'Uploading…' : 'Click to attach a file'}</span>
                    {!uploadingInsuranceDoc && <span className='mt-0.5 text-xs text-slate-500'>Image or PDF, up to 12MB. Does not fill the form.</span>}
                  </label>
                ) : (
                  <div className='flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50/40 p-3'>
                    {insuranceDocPreview.startsWith('data:application/pdf') || insuranceDocPreview.includes('.pdf') ? (
                      <span className='flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600'><FileText className='h-8 w-8' /></span>
                    ) : (
                      <img src={insuranceDocPreview} alt='Insurance document' className='h-16 w-16 shrink-0 rounded-lg border border-slate-200 bg-white object-cover' />
                    )}
                    <div className='min-w-0 flex-1'>
                      <p className='text-sm font-semibold text-ink'>Document attached</p>
                      <a href={insuranceDocPreview} target='_blank' rel='noopener noreferrer' className='text-xs font-semibold text-blue-700 hover:underline'>View document</a>
                    </div>
                    <button type='button' onClick={handleRemoveInsuranceDoc} title='Remove document' aria-label='Remove document' className='flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-red-600 transition hover:bg-red-50'>
                      <Trash2 className='h-5 w-5' />
                    </button>
                  </div>
                )}
              </div>
              {!isEditMode && (
                <div className='space-y-2.5 sm:col-span-2'>
                  <CheckOption id='createRC' checked={createRC} onChange={setCreateRC} title='Create RC (Vehicle Registration) record' text='Adds the vehicle from the policy details if it is not saved yet' />
                  <CheckOption id='autoSendPolicyPdf' checked={autoSendPolicyPdf} onChange={setAutoSendPolicyPdf} title='Send policy and PDF to the customer on WhatsApp' text='Sent one time only; repeat messages are blocked' />
                </div>
              )}
            </Section>
          </div>

          {/* Footer */}
          <div className='flex shrink-0 items-center justify-between gap-3 border-t border-blue-100 bg-gradient-to-r from-[#eaf1ff] to-[#f1ecff] px-3 py-3 sm:px-5'>
            <p className='hidden items-center gap-2 text-[13px] text-[#1b3a7a] md:flex'>
              <Info className='h-4 w-4 shrink-0' /> Make sure all details are correct before submitting.
            </p>
            <div className='flex w-full gap-2.5 md:w-auto'>
              <button type='button' onClick={onClose} className='h-11 flex-1 cursor-pointer rounded-full border border-slate-200 bg-white px-7 text-sm font-bold text-ink shadow-sm transition hover:bg-slate-50 md:flex-none'>Cancel</button>
              <button
                type='submit'
                disabled={isSubmitting}
                title='Ctrl+Enter'
                className='flex h-11 flex-[1.5] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-[#1546c0] to-[#5b21d6] px-6 text-sm font-bold text-white shadow-[0_10px_22px_-10px_rgba(67,56,202,0.8)] transition hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60 md:flex-none'
              >
                {isSubmitting ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Check className='h-4 w-4' strokeWidth={3} />}
                {isEditMode ? (isSubmitting ? 'Updating…' : 'Update Insurance') : (isSubmitting ? 'Adding…' : 'Add Insurance')}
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
