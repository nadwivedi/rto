import { useState, useEffect, useRef } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { validateVehicleNumberRealtime } from '../../../utils/vehicleNoCheck'
import { handlePaymentCalculation } from '../../../utils/paymentValidation'
import { replacePaymentsForWork } from '../../../utils/paymentReceivedApi'
import { replaceExpensesForWork } from '../../../utils/expenseBreakdownApi'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8080'

const AddSpeedGovernorModal = ({ isOpen, onClose, onSubmit, prefilledVehicleNumber = '', prefilledOwnerName = '', prefilledMobileNumber = '' }) => {
  const [formData, setFormData] = useState({
    date: '',
    vehicleNumber: prefilledVehicleNumber,
    ownerName: prefilledOwnerName,
    mobileNumber: prefilledMobileNumber,
    totalFee: '',
    paid: '',
    balance: '',
    remark: ''
  })
  const [vehicleValidation, setVehicleValidation] = useState({ isValid: false, message: '' })
  const [paidExceedsTotal, setPaidExceedsTotal] = useState(false)
  const [fetchingVehicle, setFetchingVehicle] = useState(false)
  const [vehicleError, setVehicleError] = useState('')
  const [vehicleMatches, setVehicleMatches] = useState([])
  const [showVehicleDropdown, setShowVehicleDropdown] = useState(false)
  const [selectedDropdownIndex, setSelectedDropdownIndex] = useState(0)
  const dropdownItemRefs = useRef([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [paymentReceived, setPaymentReceived] = useState([{ date: '', amount: '', paymentMode: 'Cash', remark: '', receivedBy: '' }])
  const [expenseItems, setExpenseItems] = useState([{ date: '', name: '', amount: '', remark: '' }])
  const [showAdditionalDetails, setShowAdditionalDetails] = useState(false)
  const [employees, setEmployees] = useState([])

  useEffect(() => {
    if (!isOpen) {
      setFormData({
        date: '',
        vehicleNumber: prefilledVehicleNumber,
        ownerName: prefilledOwnerName,
        mobileNumber: prefilledMobileNumber,
        totalFee: '',
        paid: '',
        balance: '',
        remark: ''
      })
      setPaidExceedsTotal(false)
      setVehicleValidation({ isValid: false, message: '' })
      setFetchingVehicle(false)
      setVehicleError('')
      setVehicleMatches([])
      setShowVehicleDropdown(false)
      setSelectedDropdownIndex(0)
      setPaymentReceived([{ date: '', amount: '', paymentMode: 'Cash', remark: '' }])
      setExpenseItems([{ date: '', name: '', amount: '', remark: '' }])
      setShowAdditionalDetails(false)
    }
  }, [isOpen, prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber])

  useEffect(() => {
    if (isOpen && (prefilledVehicleNumber || prefilledOwnerName || prefilledMobileNumber)) {
      setFormData(prev => ({
        ...prev,
        vehicleNumber: prefilledVehicleNumber,
        ownerName: prefilledOwnerName,
        mobileNumber: prefilledMobileNumber
      }));
      if (prefilledVehicleNumber) {
        setVehicleValidation({ isValid: true, message: 'Vehicle number prefilled' });
      }
    }
  }, [isOpen, prefilledVehicleNumber, prefilledOwnerName, prefilledMobileNumber])

  useEffect(() => {
    const fetchVehicleDetails = async () => {
      const searchInput = formData.vehicleNumber.trim()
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
        const response = await axios.get(`${API_URL}/api/vehicle-registrations/search/${searchInput}`, { withCredentials: true })

        if (response.data.success) {
          if (response.data.multiple) {
            setVehicleMatches(response.data.data)
            setShowVehicleDropdown(true)
            setSelectedDropdownIndex(0)
            setVehicleError('')
          } else {
            const vehicleData = response.data.data
            setFormData(prev => ({
              ...prev,
              vehicleNumber: vehicleData.registrationNumber,
              ownerName: vehicleData.ownerName || prev.ownerName,
              mobileNumber: vehicleData.mobileNumber || prev.mobileNumber
            }))
            const validation = validateVehicleNumberRealtime(vehicleData.registrationNumber)
            setVehicleValidation(validation)
            setVehicleError('')
            setVehicleMatches([])
            setShowVehicleDropdown(false)
          }
        }
      } catch (error) {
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

    const timeoutId = setTimeout(() => {
      if (formData.vehicleNumber) {
        fetchVehicleDetails()
      }
    }, 500)

    return () => clearTimeout(timeoutId)
  }, [formData.vehicleNumber])

  useEffect(() => {
    if (showVehicleDropdown && dropdownItemRefs.current[selectedDropdownIndex]) {
      dropdownItemRefs.current[selectedDropdownIndex]?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest'
      })
    }
  }, [selectedDropdownIndex, showVehicleDropdown])

  const handleVehicleSelect = (vehicle) => {
    setFormData(prev => ({
      ...prev,
      vehicleNumber: vehicle.registrationNumber,
      ownerName: vehicle.ownerName || prev.ownerName,
      mobileNumber: vehicle.mobileNumber || prev.mobileNumber
    }))
    setShowVehicleDropdown(false)
    setVehicleMatches([])
    setVehicleError('')
    setSelectedDropdownIndex(0)

    const validation = validateVehicleNumberRealtime(vehicle.registrationNumber)
    setVehicleValidation(validation)
  }

  useEffect(() => {
    const handleKeyDown = (e) => {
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

      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        document.querySelector('form')?.requestSubmit()
      }
      if (e.key === 'Escape') {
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

    if (name === 'vehicleNumber') {
      const upperValue = value.toUpperCase()
      const validation = validateVehicleNumberRealtime(upperValue)
      setVehicleValidation(validation)
      setFormData(prev => ({ ...prev, [name]: upperValue }))
      return
    }

    if (name === 'totalFee' || name === 'paid') {
      setFormData(prev => {
        const paymentResult = handlePaymentCalculation(name, value, prev)
        setPaidExceedsTotal(paymentResult.paidExceedsTotal)
        return {
          ...prev,
          [name]: name === 'paid' ? paymentResult.paid : value,
          totalFee: name === 'totalFee' ? value : prev.totalFee,
          paid: name === 'paid' ? paymentResult.paid : prev.paid,
          balance: paymentResult.balance
        }
      })
      return
    }

    setFormData(prev => ({ ...prev, [name]: value }))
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

    if (formData.vehicleNumber && formData.vehicleNumber.length > 10) {
      toast.error('Vehicle number must be 10 characters or less')
      return
    }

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
    try {
      const dataToSubmit = {
        date: formData.date || undefined,
        vehicleNumber: formData.vehicleNumber,
        ownerName: formData.ownerName,
        mobileNumber: formData.mobileNumber,
        totalFee: parseFloat(formData.totalFee) || 0,
        paid: parseFloat(formData.paid) || 0,
        balance: parseFloat(formData.balance) || 0,
        remark: formData.remark,
      }

      const response = await axios.post(`${API_URL}/api/speed-governor`, dataToSubmit, {
        withCredentials: true
      })

      if (response.data.success) {
        const recordId = response.data.data?._id

        const validPayments = paymentReceived.filter(p => p.date && p.amount && parseFloat(p.amount) > 0)
        if (validPayments.length > 0 && recordId) {
          try {
            await replacePaymentsForWork('SPEED_GOVERNOR', recordId, validPayments)
          } catch (paymentErr) {
            console.error('Failed to save payment received entries:', paymentErr)
            toast.warn('Speed Governor saved, but payment breakdown could not be saved.')
          }
        }

        const validExpenses = expenseItems.filter(e => e.date && e.name && e.amount && parseFloat(e.amount) > 0)
        if (recordId) {
          try {
            await replaceExpensesForWork('SPEED_GOVERNOR', recordId, validExpenses)
          } catch (expErr) {
            console.error('Failed to save expense entries:', expErr)
            toast.warn('Speed Governor saved, but expense breakdown could not be saved.')
          }
        }

        toast.success('Speed Governor record added successfully!')
        if (onSubmit) onSubmit()
        onClose()
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to add record')
    } finally {
      setIsSubmitting(false)
    }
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
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M12 14l4-4M3.34 19a10 10 0 1117.32 0' />
                </svg>
              </div>
            <div className='min-w-0'>
              <h2 className='truncate text-[15px] font-bold tracking-tight md:text-xl'>Add Speed Governor</h2>
              <p className='mt-0.5 hidden text-xs text-white/75 sm:block md:text-[13px]'>Add speed governor work record</p>
            </div>
            </div>
            <button type='button' onClick={onClose} aria-label='Close' className='ml-auto flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-white/90 ring-1 ring-white/25 transition-all duration-200 hover:bg-white/20 hover:text-white md:h-10 md:w-10'>
              <svg className='h-4 w-4 md:h-5 md:w-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M6 18L18 6M6 6l12 12' />
              </svg>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className='flex flex-col flex-1 overflow-hidden'>
          <div className='min-h-0 flex-1 overflow-y-auto p-4 md:p-5 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#9fd8cb] hover:[&::-webkit-scrollbar-thumb]:bg-[#5fa9a6]'>
            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>1</span>
                Work Details
              </h3>

              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2'>
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Date of Work</label>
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
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                  />
                </div>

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
                      placeholder='CG04AA1234 or 4793'
                      maxLength='10'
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

                    {showVehicleDropdown && vehicleMatches.length > 0 && (
                      <div className='absolute z-50 w-full mt-1 bg-white border border-[#c9ede1] rounded-lg shadow-lg max-h-60 overflow-y-auto'>
                        {vehicleMatches.map((vehicle, index) => (
                          <div
                            key={vehicle._id}
                            ref={(el) => (dropdownItemRefs.current[index] = el)}
                            onClick={() => handleVehicleSelect(vehicle)}
                            className={`px-4 py-3 cursor-pointer transition-colors ${
                              index === selectedDropdownIndex
                                ? 'bg-[#e3f5ef] border-l-4 border-[#14666b]'
                                : 'hover:bg-[#eef8f5] border-l-4 border-transparent'
                            }`}
                          >
                            <div className='flex items-center justify-between'>
                              <div>
                                <p className='font-mono font-bold text-gray-900'>{vehicle.registrationNumber}</p>
                                <p className='text-sm text-gray-600'>{vehicle.ownerName}</p>
                              </div>
                              {index === selectedDropdownIndex && (
                                <svg className='w-5 h-5 text-[#14666b]' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 5l7 7-7 7' />
                                </svg>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {vehicleValidation.message && !fetchingVehicle && (
                    <p className={`text-xs mt-1 ${vehicleValidation.isValid ? 'text-green-600' : 'text-red-600'}`}>
                      {vehicleValidation.message}
                    </p>
                  )}
                  {vehicleError && <p className='text-xs text-amber-600 mt-1'>{vehicleError}</p>}
                </div>

                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Owner Name</label>
                  <input
                    type='text'
                    name='ownerName'
                    value={formData.ownerName}
                    onChange={handleChange}
                    placeholder='Enter owner name'
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                  />
                </div>

                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Mobile Number</label>
                  <input
                    type='tel'
                    name='mobileNumber'
                    value={formData.mobileNumber}
                    onChange={handleChange}
                    placeholder='10-digit number'
                    maxLength='10'
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white'
                  />
                </div>
              </div>
            </div>

            <div className='mb-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>2</span>
                Payment Information
              </h3>

              <div className='grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-3'>
                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Total Fee (₹) <span className='text-red-500'>*</span></label>
                  <input
                    type='number'
                    name='totalFee'
                    value={formData.totalFee}
                    onChange={handleChange}
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] font-semibold bg-white'
                    required
                  />
                </div>

                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Paid (₹) <span className='text-red-500'>*</span></label>
                  <input
                    type='number'
                    name='paid'
                    value={formData.paid}
                    onChange={handleChange}
                    className={`w-full px-3 py-2 border rounded-lg focus:ring-2 font-semibold ${
                      paidExceedsTotal
                        ? 'border-red-500 focus:ring-red-500 bg-red-50'
                        : 'border-gray-300 focus:ring-[#14666b]/15 focus:border-transparent bg-white'
                    }`}
                    required
                  />
                  {paidExceedsTotal && (
                    <p className='text-xs mt-1 text-red-600 font-semibold'>Paid amount cannot exceed total fee!</p>
                  )}
                </div>

                <div>
                  <label className='block text-xs md:text-[13px] font-semibold text-slate-600 mb-1.5'>Balance (₹) <span className='text-xs text-gray-500'>(Auto)</span></label>
                  <input
                    type='number'
                    name='balance'
                    value={formData.balance}
                    readOnly
                    className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] bg-[#eef8f5] font-semibold text-gray-700'
                  />
                </div>
              </div>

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

            <div className='rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] md:p-5'>
              <h3 className='-mx-4 -mt-4 mb-4 flex items-center gap-3 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-800 md:-mx-5 md:-mt-5 md:px-5 md:py-3.5 md:text-[17px]'>
                <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e3f5ef] text-sm font-bold text-[#14666b] ring-1 ring-[#c9ede1] md:h-10 md:w-10'>3</span>
                Remark
              </h3>
              <textarea
                name='remark'
                value={formData.remark}
                onChange={handleChange}
                placeholder='Enter any remarks or notes...'
                rows={3}
                className='w-full px-3.5 py-2.5 border border-slate-200 rounded-[11px] focus:outline-none focus:ring-4 focus:ring-[#14666b]/10 focus:border-[#14666b] bg-white resize-none'
              />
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

          <div className='flex shrink-0 flex-col items-center justify-between gap-3 border-t border-slate-200/80 bg-white px-4 py-3 shadow-[0_-8px_20px_-16px_rgba(15,23,42,0.35)] md:flex-row md:px-5'>
            <div className='hidden text-xs text-slate-500 sm:block'>
              <kbd className='rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-600'>Ctrl+Enter</kbd> to submit quickly
            </div>
            <div className='flex w-full gap-2 md:w-auto md:gap-3'>
              <button type='button' onClick={onClose} className='flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 md:h-11 md:flex-none md:px-5 md:text-sm'>
                Cancel
              </button>
              <button type='submit' disabled={isSubmitting} className='flex h-9 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#14666b] px-5 text-xs font-bold text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition hover:-translate-y-px hover:bg-[#0f5559] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#14666b]/20 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 md:h-11 md:flex-none md:px-6 md:text-sm'>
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
                    Add Record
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

export default AddSpeedGovernorModal
