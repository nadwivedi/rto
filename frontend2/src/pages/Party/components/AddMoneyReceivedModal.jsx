import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { CalendarDays, Check, HandCoins, IndianRupee, LoaderCircle, MessageSquareText, User, X } from 'lucide-react'
import { TextField } from '../../../components/PopupFormUI'
import SearchPicker from '../../../components/SearchPicker'
import PaymentModePicker from '../../../components/PaymentModePicker'

// Gets today's date as YYYY-MM-DD for the native date input default value
const getTodayISO = () => {
  const today = new Date()
  const y = today.getFullYear()
  const m = String(today.getMonth() + 1).padStart(2, '0')
  const d = String(today.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

const AddMoneyReceivedModal = ({ isOpen, onClose, onSuccess }) => {
  const [parties, setParties] = useState([])
  const [loadingParties, setLoadingParties] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formData, setFormData] = useState({
    partyId: '',
    amount: '',
    moneyReceivedDate: getTodayISO(),
    paymentMode: 'Cash',
    remark: ''
  })

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose, saving])

  useEffect(() => {
    if (!isOpen) return
    const fetchData = async () => {
      try {
        setLoadingParties(true)
        const partiesRes = await axios.get(`${API_URL}/api/parties`, { params: { all: true }, withCredentials: true })
        if (partiesRes.data.success) setParties(partiesRes.data.data || [])
      } catch (error) {
        console.error('Error fetching parties:', error)
        toast.error('Unable to load parties')
      } finally {
        setLoadingParties(false)
      }
    }
    fetchData()
  }, [isOpen])

  const handleChange = (event) => {
    const { name, value } = event.target
    setFormData(current => ({ ...current, [name]: value }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    if (!formData.partyId) {
      toast.error('Please select a party')
      return
    }

    const amount = Number(formData.amount)
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Please enter a valid amount')
      return
    }

    if (!formData.moneyReceivedDate) {
      toast.error('Please select a date')
      return
    }

    try {
      setSaving(true)
      const [yr, mo, dy] = formData.moneyReceivedDate.split('-')
      const dateForBackend = `${dy}-${mo}-${yr}`

      const response = await axios.post(
        `${API_URL}/api/parties/money-received`,
        {
          partyId: formData.partyId,
          paymentMode: formData.paymentMode,
          amount,
          moneyReceivedDate: dateForBackend,
          remark: formData.remark || undefined
        },
        { withCredentials: true }
      )

      if (response.data.success) {
        toast.success('Money received entry added successfully')
        onSuccess?.()
        onClose()
      } else {
        toast.error(response.data.message || 'Failed to add money received entry')
      }
    } catch (error) {
      const message = error.response?.data?.message || 'Failed to add money received entry'
      toast.error(message)
      console.error('Error adding money received:', error)
    } finally {
      setSaving(false)
    }
  }

  if (!isOpen) return null

  const partyOptions = parties.map((p) => ({ value: p._id, title: p.partyName, sub: p.mobile }))

  // Rendered on the page body so the app's top bar and bottom menu can't cover it on phones
  return createPortal(
    <div className='fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-2 sm:p-4'>
      <div role='dialog' aria-modal='true' aria-label='Add Money Received' className='flex max-h-[96vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_30px_80px_-20px_rgba(30,58,138,0.65)]'>
        {/* Header */}
        <div className='relative shrink-0 overflow-hidden bg-gradient-to-r from-[#0a2a8c] via-[#1d4fd8] to-[#7c3aed] px-4 py-3.5 text-white sm:px-6 sm:py-4'>
          <HandCoins aria-hidden='true' className='pointer-events-none absolute -bottom-6 right-20 hidden h-28 w-28 text-white/10 sm:block' strokeWidth={1.5} />
          <div className='relative flex items-center gap-3 sm:gap-4'>
            <span className='flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/30 sm:h-12 sm:w-12'>
              <HandCoins className='h-6 w-6' />
            </span>
            <div className='min-w-0 flex-1'>
              <h2 className='truncate text-lg font-bold tracking-tight sm:text-[22px]'>Add Money Received</h2>
              <p className='mt-0.5 text-xs text-blue-100 sm:text-sm'>Record a payment from a party</p>
            </div>
            <button type='button' onClick={onClose} disabled={saving} aria-label='Close' className='flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/20 ring-1 ring-white/30 transition hover:bg-white/30 sm:h-10 sm:w-10'>
              <X className='h-5 w-5' />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className='flex min-h-0 flex-1 flex-col'>
          <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6'>
            {/* Amount: the main thing, so it is the biggest box */}
            <div>
              <label htmlFor='popup-amount' className='mb-1.5 block text-sm font-semibold text-ink'>Amount received <span className='text-red-500'>*</span></label>
              <div className='flex h-16 items-center rounded-2xl border border-emerald-300 bg-emerald-50/60 px-4 transition focus-within:border-emerald-500 focus-within:ring-4 focus-within:ring-emerald-500/10'>
                <IndianRupee aria-hidden='true' className='h-7 w-7 shrink-0 text-emerald-700' strokeWidth={2.4} />
                <input
                  id='popup-amount'
                  type='number'
                  name='amount'
                  value={formData.amount}
                  onChange={handleChange}
                  onWheel={(e) => e.currentTarget.blur()}
                  min='1'
                  step='1'
                  placeholder='0'
                  disabled={saving}
                  autoFocus
                  required
                  className='h-full w-full min-w-0 bg-transparent pl-2 text-3xl font-bold tracking-tight text-emerald-800 outline-none placeholder:text-emerald-800/25'
                />
              </div>
            </div>

            <SearchPicker
              label='Received from (Party)'
              name='partyId'
              icon={User}
              options={partyOptions}
              value={formData.partyId}
              onChange={(partyId) => setFormData((current) => ({ ...current, partyId }))}
              disabled={loadingParties || saving}
              placeholder={loadingParties ? 'Loading parties…' : 'Search party name or mobile'}
              emptyText='No parties yet. Add one from the Party page first.'
              required
            />

            <PaymentModePicker
              value={formData.paymentMode}
              onChange={(paymentMode) => setFormData((current) => ({ ...current, paymentMode }))}
              disabled={saving}
              required
            />

            <TextField label='Date' name='moneyReceivedDate' icon={CalendarDays} type='date' value={formData.moneyReceivedDate} onChange={handleChange} disabled={saving} required />

            <TextField
              label='Remark'
              note='(Optional)'
              name='remark'
              icon={MessageSquareText}
              value={formData.remark}
              onChange={handleChange}
              disabled={saving}
              placeholder='Cheque no., UTR, or any note'
            />
          </div>

          <div className='flex shrink-0 gap-2.5 border-t border-blue-100 bg-gradient-to-r from-[#eaf1ff] to-[#f1ecff] px-4 py-3 sm:justify-end sm:px-6'>
            <button type='button' onClick={onClose} disabled={saving} className='h-11 flex-1 cursor-pointer rounded-full border border-slate-200 bg-white px-7 text-sm font-bold text-ink shadow-sm transition hover:bg-slate-50 disabled:opacity-60 sm:flex-none'>Cancel</button>
            <button
              type='submit'
              disabled={saving || loadingParties}
              className='flex h-11 flex-[1.5] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-[#1546c0] to-[#5b21d6] px-7 text-sm font-bold text-white shadow-[0_10px_22px_-10px_rgba(67,56,202,0.8)] transition hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none'
            >
              {saving ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Check className='h-4 w-4' strokeWidth={3} />}
              {saving ? 'Saving…' : 'Save Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  )
}

export default AddMoneyReceivedModal
