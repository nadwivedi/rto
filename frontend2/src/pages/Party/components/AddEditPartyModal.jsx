import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Check, LoaderCircle, Mail, MapPin, Phone, UserRound, UserRoundPlus, UserRoundPen, Users, X } from 'lucide-react'
import { TextField } from '../../../components/PopupFormUI'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

const AddEditPartyModal = ({ isOpen, onClose, onSuccess, editData }) => {
  const [formData, setFormData] = useState({
    partyName: '',
    sonWifeDaughterOf: '',
    mobile: '',
    email: '',
    address: ''
  })
  const [loading, setLoading] = useState(false)
  const [parties, setParties] = useState([])
  const [showPartySuggestions, setShowPartySuggestions] = useState(false)
  const [highlightedPartyIndex, setHighlightedPartyIndex] = useState(-1)

  // Refs for Enter key navigation
  const partyNameRef = useRef(null)
  const swdRef = useRef(null)
  const mobileRef = useRef(null)
  const emailRef = useRef(null)
  const addressRef = useRef(null)
  const saveButtonRef = useRef(null)

  // Fetch existing parties (for add-mode name suggestions) when modal opens
  useEffect(() => {
    if (isOpen && !editData) {
      const fetchParties = async () => {
        try {
          const response = await axios.get(`${API_URL}/api/parties?all=true`, { withCredentials: true })
          if (response.data.success) {
            setParties(response.data.data)
          }
        } catch (err) {
          console.error('Error fetching parties:', err)
        }
      }
      fetchParties()
    }
  }, [isOpen, editData])

  const filteredParties = formData.partyName.trim()
    ? parties.filter(party => party.partyName.toUpperCase().includes(formData.partyName.trim().toUpperCase()))
    : []

  const handlePartySuggestionSelect = (party) => {
    setFormData({
      partyName: party.partyName || '',
      sonWifeDaughterOf: party.sonWifeDaughterOf || '',
      mobile: party.mobile || '',
      email: party.email || '',
      address: party.address || ''
    })
    setShowPartySuggestions(false)
    setHighlightedPartyIndex(-1)
  }

  useEffect(() => {
    if (editData) {
      setFormData({
        partyName: editData.partyName || '',
        sonWifeDaughterOf: editData.sonWifeDaughterOf || '',
        mobile: editData.mobile || '',
        email: editData.email || '',
        address: editData.address || ''
      })
    } else {
      setFormData({
        partyName: '',
        sonWifeDaughterOf: '',
        mobile: '',
        email: '',
        address: ''
      })
    }
  }, [editData])

  // Auto-focus on party name when modal opens
  useEffect(() => {
    if (isOpen && partyNameRef.current) {
      setTimeout(() => {
        partyNameRef.current.focus()
      }, 100)
    }
  }, [isOpen])

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target
    setFormData(prev => ({
      ...prev,
      // Mobile keeps digits only, at most 10
      [name]: type === 'checkbox' ? checked : name === 'mobile' ? value.replace(/\D/g, '').slice(0, 10) : value
    }))
  }

  const handleKeyDown = (e, nextRef) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (nextRef && nextRef.current) {
        nextRef.current.focus()
      }
    }
  }

  const handlePartyNameKeyDown = (e, nextRef) => {
    if (!editData && showPartySuggestions && filteredParties.length > 0) {
      const visibleParties = filteredParties.slice(0, 8)
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setHighlightedPartyIndex(prev => (prev + 1) % visibleParties.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setHighlightedPartyIndex(prev => (prev - 1 + visibleParties.length) % visibleParties.length)
        return
      }
      if (e.key === 'Enter' && highlightedPartyIndex >= 0) {
        e.preventDefault()
        handlePartySuggestionSelect(visibleParties[highlightedPartyIndex])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setShowPartySuggestions(false)
        setHighlightedPartyIndex(-1)
        return
      }
    }
    handleKeyDown(e, nextRef)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()

    if (!formData.partyName.trim()) {
      toast.error('Party name is required', { position: 'top-right', autoClose: 3000 })
      return
    }

    if (!editData && !formData.mobile.trim()) {
      toast.error('Mobile number is required', { position: 'top-right', autoClose: 3000 })
      return
    }

    setLoading(true)
    try {
      let response
      if (editData) {
        response = await axios.put(`${API_URL}/api/parties/${editData._id}`, formData, { withCredentials: true })
      } else {
        response = await axios.post(`${API_URL}/api/parties`, formData, { withCredentials: true })
      }

      if (response.data.success) {
        toast.success(editData ? 'Party updated successfully!' : 'Party added successfully!', { position: 'top-right', autoClose: 3000 })
        onSuccess(response.data.data)
        onClose()
      } else {
        toast.error(response.data.message || 'Failed to save party', { position: 'top-right', autoClose: 3000 })
      }
    } catch (error) {
      const errorMessage = error.response?.data?.message || 'Error saving party. Please try again.'
      toast.error(errorMessage, { position: 'top-right', autoClose: 3000 })
      console.error('Error:', error)
    } finally {
      setLoading(false)
    }
  }

  // Escape closes the popup, unless it is closing the name suggestions or a save is running
  useEffect(() => {
    if (!isOpen) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !loading) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, loading, onClose])

  if (!isOpen) return null

  const HeaderIcon = editData ? UserRoundPen : UserRoundPlus
  const visibleSuggestions = filteredParties.slice(0, 8)
  const mobileInvalid = formData.mobile.length > 0 && formData.mobile.length !== 10

  // Rendered on the page body so the app's top bar and bottom menu can't cover it; z-[90] keeps it above the order form
  return createPortal(
    <div className='fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-2 sm:p-4'>
      <div role='dialog' aria-modal='true' aria-label={editData ? 'Edit Party' : 'Add New Party'} className='flex max-h-[96vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_30px_80px_-20px_rgba(30,58,138,0.65)]'>
        {/* Header */}
        <div className='relative shrink-0 overflow-hidden bg-gradient-to-r from-[#0a2a8c] via-[#1d4fd8] to-[#7c3aed] px-4 py-3.5 text-white sm:px-6 sm:py-4'>
          <Users aria-hidden='true' className='pointer-events-none absolute -bottom-6 right-20 hidden h-28 w-28 text-white/10 sm:block' strokeWidth={1.5} />
          <div className='relative flex items-center gap-3 sm:gap-4'>
            <span className='flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/30 sm:h-12 sm:w-12'>
              <HeaderIcon className='h-6 w-6' />
            </span>
            <div className='min-w-0 flex-1'>
              <h2 className='truncate text-lg font-bold tracking-tight sm:text-[22px]'>{editData ? 'Edit Party' : 'Add New Party'}</h2>
              <p className='mt-0.5 text-xs text-blue-100 sm:text-sm'>{editData ? 'Update the party details' : 'A customer or company you do work for'}</p>
            </div>
            <button type='button' onClick={onClose} disabled={loading} aria-label='Close' className='flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/20 ring-1 ring-white/30 transition hover:bg-white/30 sm:h-10 sm:w-10'>
              <X className='h-5 w-5' />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className='flex min-h-0 flex-1 flex-col'>
          <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6'>
            {/* Name, with existing parties of a similar name listed under it */}
            <TextField
              label='Party Name'
              name='partyName'
              icon={UserRound}
              required
              ref={partyNameRef}
              value={formData.partyName}
              onChange={(e) => {
                handleChange(e)
                if (!editData) {
                  setShowPartySuggestions(true)
                  setHighlightedPartyIndex(-1)
                }
              }}
              onFocus={() => { if (!editData) setShowPartySuggestions(true) }}
              onBlur={() => setTimeout(() => setShowPartySuggestions(false), 150)}
              onKeyDown={(e) => handlePartyNameKeyDown(e, swdRef)}
              placeholder='Party or company name'
              autoComplete='off'
              inputClass='font-semibold uppercase placeholder:font-normal placeholder:normal-case'
              overlay={!editData && showPartySuggestions && visibleSuggestions.length > 0 && (
                <div className='absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-xl border border-amber-200 bg-white shadow-[0_18px_40px_-12px_rgba(15,23,42,0.35)]'>
                  <p className='border-b border-amber-100 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800'>A party with a similar name already exists. Pick it to fill its details.</p>
                  <div className='max-h-48 overflow-y-auto p-1.5'>
                    {visibleSuggestions.map((party, idx) => (
                      <button
                        type='button'
                        key={party._id}
                        onMouseEnter={() => setHighlightedPartyIndex(idx)}
                        onMouseDown={(e) => {
                          e.preventDefault()
                          handlePartySuggestionSelect(party)
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left ${idx === highlightedPartyIndex ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
                      >
                        <span className='truncate text-sm font-semibold text-ink'>{party.partyName}</span>
                        {party.mobile && <span className='shrink-0 font-mono text-xs text-slate-500'>{party.mobile}</span>}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            />

            <TextField
              label='S/o, W/o, D/o'
              note='(Optional)'
              name='sonWifeDaughterOf'
              icon={UserRound}
              ref={swdRef}
              value={formData.sonWifeDaughterOf}
              onChange={handleChange}
              onKeyDown={(e) => handleKeyDown(e, mobileRef)}
              placeholder='Father or husband name'
              inputClass='uppercase placeholder:normal-case'
            />

            <div className='grid grid-cols-1 gap-4 sm:grid-cols-2'>
              <TextField
                label='Mobile'
                name='mobile'
                icon={Phone}
                required={!editData}
                ref={mobileRef}
                type='tel'
                inputMode='numeric'
                value={formData.mobile}
                onChange={handleChange}
                onKeyDown={(e) => handleKeyDown(e, emailRef)}
                placeholder='10-digit mobile'
                invalid={mobileInvalid}
                hint={mobileInvalid ? `${formData.mobile.length} of 10 digits` : ''}
                inputClass='font-mono font-semibold tracking-wide placeholder:font-sans placeholder:font-normal placeholder:tracking-normal'
              />
              <TextField
                label='Email'
                note='(Optional)'
                name='email'
                icon={Mail}
                ref={emailRef}
                type='email'
                value={formData.email}
                onChange={handleChange}
                onKeyDown={(e) => handleKeyDown(e, addressRef)}
                placeholder='name@example.com'
              />
            </div>

            {/* Address: a taller box in the same style as the fields above */}
            <div>
              <label htmlFor='popup-address' className='mb-1.5 block text-[13px] font-semibold text-ink md:text-sm'>
                Address <span className='ml-1 text-xs font-medium text-slate-500'>(Optional)</span>
              </label>
              <div className='flex items-stretch overflow-hidden rounded-xl border border-[#d7e0ef] bg-[#eef3fb] shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-[#bccbe4] focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/10'>
                <span className='flex w-11 shrink-0 justify-center pt-3 text-[#1b3a7a]'>
                  <MapPin aria-hidden='true' className='h-[18px] w-[18px]' strokeWidth={2.2} />
                </span>
                <textarea
                  id='popup-address'
                  name='address'
                  ref={addressRef}
                  value={formData.address}
                  onChange={handleChange}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      saveButtonRef.current?.focus()
                    }
                  }}
                  rows='2'
                  placeholder='House, street, city'
                  className='min-h-[72px] w-full min-w-0 resize-none rounded-l-xl border-0 bg-white px-3.5 py-2.5 text-sm uppercase text-ink outline-none placeholder:normal-case placeholder:text-slate-400'
                />
              </div>
            </div>
          </div>

          <div className='flex shrink-0 gap-2.5 border-t border-blue-100 bg-gradient-to-r from-[#eaf1ff] to-[#f1ecff] px-4 py-3 sm:justify-end sm:px-6'>
            <button type='button' onClick={onClose} disabled={loading} className='h-11 flex-1 cursor-pointer rounded-full border border-slate-200 bg-white px-7 text-sm font-bold text-ink shadow-sm transition hover:bg-slate-50 disabled:opacity-60 sm:flex-none'>Cancel</button>
            <button
              type='submit'
              ref={saveButtonRef}
              disabled={loading}
              className='flex h-11 flex-[1.5] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-[#1546c0] to-[#5b21d6] px-7 text-sm font-bold text-white shadow-[0_10px_22px_-10px_rgba(67,56,202,0.8)] transition hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none'
            >
              {loading ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Check className='h-4 w-4' strokeWidth={3} />}
              {loading ? 'Saving…' : editData ? 'Update Party' : 'Save Party'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  )
}

export default AddEditPartyModal
