import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { useAuth } from '../../context/AuthContext'
import { enforceVehicleNumberFormat } from '../../utils/vehicleNoCheck'
import { ContactButtons, FollowUpDateTime, Icon, Modal } from '../Leads/LeadUI'
import PartyPicker from '../../components/PartyPicker'
import { BellRing, Briefcase, CalendarCheck, CalendarClock, CalendarDays, CarFront, Check, ChevronDown, Clock, HandCoins, IndianRupee, Info, LoaderCircle, Phone, Plus, Search, User, X } from 'lucide-react'
import { Section, TextField } from '../../components/PopupFormUI'
import {
  API_URL, EMPTY_CALL, EMPTY_PAY_FORM, ICON_PATHS, PAY_STATUSES, PAY_TABS,
  addDays, balanceOf, focusNextOnEnter, followUpLabel, followUpTone, formatDate, formatTime,
  initials, inputCls, isClosedPay, labelCls, payStatusInfo, promiseLabel, rupees, todayISO, toISODate,
} from './paymentUtils'

// Payment Follow-up: who owes how much, when they promised to pay, and every call made to collect it.
const PAGE_SIZE = 10

const AVATAR_COLORS = [
  'bg-blue-100 text-blue-700', 'bg-purple-100 text-purple-700', 'bg-orange-100 text-orange-700',
  'bg-emerald-100 text-emerald-700', 'bg-violet-100 text-violet-700', 'bg-teal-100 text-teal-700',
  'bg-rose-100 text-rose-700', 'bg-lime-100 text-lime-700',
]
const avatarColor = (name = '') => AVATAR_COLORS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % AVATAR_COLORS.length]
const phoneText = (mobile) => (mobile ? `+91 ${mobile.replace(/(\d{5})(\d{5})/, '$1 $2')}` : '')
const amountInput = (v) => v.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1')

const EYE_ICON = 'M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z'

// The latest follow-up logged (what was said and written), shown in the list
const LastCall = ({ item, className = '' }) => {
  const last = item.calls?.[item.calls.length - 1]
  if (!last) return <p className={`text-xs text-slate-400 ${className}`}>No follow-up yet</p>
  return (
    <div className={`min-w-0 ${className}`}>
      <p className='text-xs font-semibold text-slate-700'>
        {last.outcome || 'Follow-up'}
        {last.amountReceived > 0 && <span className='ml-1 text-emerald-700'>+{rupees(last.amountReceived)}</span>}
        <span className='ml-1.5 font-normal text-slate-400'>{formatDate(last.date)}</span>
      </p>
      {last.note && <p className='line-clamp-2 max-w-[260px] text-[11px] text-slate-500' title={last.note}>{last.note}</p>}
      {item.calls.length > 1 && <p className='text-[10px] font-semibold text-blue-600'>{item.calls.length} follow-ups logged</p>}
    </div>
  )
}

const StatusTag = ({ status }) => {
  const st = payStatusInfo(status)
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold ring-1 ring-inset ${st.cls}`}>{st.short || st.label}</span>
}

const Plate = ({ value }) => (value ? (
  <span className='inline-block rounded-md border-2 border-slate-800 bg-amber-300 px-1.5 font-mono text-[11px] font-bold tracking-wider text-slate-900'>{value}</span>
) : null)

// Progress bar of how much of the amount is received
const PaidBar = ({ item }) => {
  const pct = item.amount ? Math.min(100, Math.round(((item.receivedAmount || 0) / item.amount) * 100)) : 0
  return (
    <div className='mt-1 h-1.5 w-full max-w-[140px] overflow-hidden rounded-full bg-slate-100'>
      <div className='h-full rounded-full bg-emerald-500' style={{ width: `${pct}%` }} />
    </div>
  )
}

const DATE_PICKS = [
  { label: 'Today', v: () => todayISO() },
  { label: 'Tomorrow', v: () => addDays(1) },
  { label: '3 days', v: () => addDays(3) },
  { label: '1 week', v: () => addDays(7) },
  { label: '15 days', v: () => addDays(15) },
  { label: '1 month', v: () => addDays(30) },
]
const DatePicks = ({ value, onChange, blue }) => (
  <div className='mt-2 flex flex-wrap gap-1.5'>
    {DATE_PICKS.map((q) => {
      const v = q.v()
      return (
        <button
          key={q.label}
          type='button'
          tabIndex={-1}
          onClick={() => onChange(v)}
          className={blue ? `${blueChip} ${value === v ? blueChipOn : blueChipOff}` : `rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${value === v ? 'bg-violet-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-violet-50 hover:text-violet-700'}`}
        >
          {q.label}
        </button>
      )
    })}
  </div>
)

// ---------- Add / edit popup, laid out like the Add New Insurance popup ----------
const blueChip = 'cursor-pointer rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition'
const blueChipOn = 'bg-[#1d4fd8] text-white shadow-sm'
const blueChipOff = 'bg-[#eef3fb] text-[#1b3a7a] ring-1 ring-inset ring-[#d7e0ef] hover:bg-[#e2ebfb]'
const popupLabel = 'mb-1.5 block text-[13px] font-semibold text-ink md:text-sm'
const popupTextArea = 'min-h-[92px] w-full rounded-xl border border-[#d7e0ef] bg-white px-3.5 py-2.5 text-sm text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04)] outline-none transition placeholder:text-slate-400 hover:border-[#bccbe4] focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
const FOLLOW_DAYS = [['Today', 0], ['Tomorrow', 1], ['3 days', 3], ['1 week', 7], ['2 weeks', 14], ['1 month', 30]]
const FOLLOW_TIMES = [['Any time', ''], ['10 AM', '10:00'], ['12 PM', '12:00'], ['3 PM', '15:00'], ['5 PM', '17:00'], ['7 PM', '19:00']]

const BlueChips = ({ options, value, onChange }) => (
  <div className='mt-2 flex flex-wrap gap-1.5'>
    {options.map(([label, v]) => (
      <button key={label} type='button' tabIndex={-1} onClick={() => onChange(v)} className={`${blueChip} ${value === v ? blueChipOn : blueChipOff}`}>{label}</button>
    ))}
  </div>
)

const InsuranceStylePopup = ({ title, subtitle, onClose, onKeyDown, footer, children }) => {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className='fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-2 sm:p-3 md:p-5' onClick={onClose}>
      <div role='dialog' aria-modal='true' aria-label={title} onClick={(e) => e.stopPropagation()} className='flex max-h-[96vh] w-full max-w-[860px] flex-col overflow-hidden rounded-2xl bg-[#f7faff] shadow-[0_30px_80px_-20px_rgba(30,58,138,0.65)] md:rounded-[20px]'>
        <div className='relative shrink-0 overflow-hidden bg-gradient-to-r from-[#0a2a8c] via-[#1d4fd8] to-[#7c3aed] px-3.5 py-3 text-white sm:px-5 md:px-7 md:py-4'>
          <HandCoins aria-hidden='true' className='pointer-events-none absolute -bottom-7 right-[27%] hidden h-36 w-36 text-white/10 md:block' strokeWidth={1.5} />
          <div className='relative flex items-center gap-3 md:gap-5'>
            <span className='relative flex h-11 w-11 shrink-0 items-center justify-center md:h-[68px] md:w-[68px]'>
              <CalendarClock aria-hidden='true' className='absolute inset-0 h-full w-full fill-[#2f7df6]/60 text-[#7fd4ff] drop-shadow-[0_0_10px_rgba(96,190,255,0.75)]' strokeWidth={1.5} />
            </span>
            <div className='min-w-0 flex-1'>
              <h2 className='truncate text-base font-bold tracking-tight sm:text-xl md:text-[26px] md:leading-8'>{title}</h2>
              <p className='mt-0.5 hidden truncate text-sm text-blue-100 sm:block md:text-[15px]'>{subtitle}</p>
            </div>
            <button type='button' onClick={onClose} aria-label='Close' className='flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/20 ring-1 ring-white/30 transition hover:bg-white/30 md:h-11 md:w-11'>
              <X className='h-5 w-5' />
            </button>
          </div>
        </div>
        <div onKeyDown={onKeyDown} className='min-h-0 flex-1 space-y-4 overflow-y-auto p-3 sm:p-4 md:p-5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#8fb2f3] [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-2'>
          {children}
        </div>
        <div className='flex shrink-0 items-center justify-between gap-3 border-t border-blue-100 bg-gradient-to-r from-[#eaf1ff] to-[#f1ecff] px-3 py-3 sm:px-5'>
          <p className='hidden items-center gap-2 text-[13px] text-[#1b3a7a] md:flex'>
            <Info className='h-4 w-4 shrink-0' /> Make sure all details are correct before saving.
          </p>
          {footer}
        </div>
      </div>
    </div>
  )
}

// Reference design: light-blue page with soft sweeps at the top right, layered blue waves along the bottom and dot grids at the sides
const PageBackdrop = () => (
  <div aria-hidden='true' className='pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-gradient-to-b from-[#f5f8fe] via-[#f1f5fd] to-[#eaf0fb]'>
    {/* top-right sweeps */}
    <svg className='absolute right-0 top-0 h-[300px] w-[70%] min-w-[520px]' viewBox='0 0 1000 300' preserveAspectRatio='none'>
      <path d='M380 0 C 520 120, 700 170, 1000 120 L1000 0 Z' fill='#e3eafa' fillOpacity='0.7' />
      <path d='M560 0 C 640 70, 760 110, 1000 60 L1000 0 Z' fill='#d4e0f8' fillOpacity='0.75' />
      <path d='M700 0 C 760 60, 820 150, 760 300 L840 300 C 900 160, 860 60, 800 0 Z' fill='#c6d6f5' fillOpacity='0.55' />
      <path d='M880 0 C 930 80, 960 150, 1000 170 L1000 0 Z' fill='#b9ccf2' fillOpacity='0.6' />
    </svg>
    {/* left mid sweep */}
    <svg className='absolute left-0 top-[34%] h-[420px] w-[30%] min-w-[260px]' viewBox='0 0 400 420' preserveAspectRatio='none'>
      <path d='M0 0 C 120 90, 260 160, 400 420 L0 420 Z' fill='#e6edfb' fillOpacity='0.65' />
    </svg>
    {/* dot grids */}
    <div className='absolute left-[1.5%] top-[58%] hidden h-[110px] w-[72px] bg-[radial-gradient(#c3d1ee_1.6px,transparent_1.8px)] [background-size:18px_18px] md:block' />
    <div className='absolute right-[1.5%] top-[62%] hidden h-[130px] w-[72px] bg-[radial-gradient(#c3d1ee_1.6px,transparent_1.8px)] [background-size:18px_18px] md:block' />
  </div>
)

// Layered blue waves along the bottom: they stay at the bottom of the screen and sit behind the cards
const BottomWaves = () => (
  <div aria-hidden='true' className='pointer-events-none sticky bottom-0 -z-10 -mt-[130px] h-[130px] w-full sm:-mt-[170px] sm:h-[170px]'>
  <svg className='h-full w-full' viewBox='0 0 1600 230' preserveAspectRatio='none'>
    <path d='M0 60 C 220 70, 380 150, 560 230 L0 230 Z' fill='#d7e2f8' />
    <path d='M0 105 C 180 100, 330 160, 470 230 L0 230 Z' fill='#9db6ea' />
    <path d='M0 150 C 140 140, 270 180, 380 230 L0 230 Z' fill='#2f4fa8' />
    <path d='M0 185 C 110 175, 220 200, 300 230 L0 230 Z' fill='#1e3a8a' />
    <path d='M1600 40 C 1460 60, 1340 150, 1180 230 L1600 230 Z' fill='#d7e2f8' />
    <path d='M1600 80 C 1480 95, 1370 160, 1260 230 L1600 230 Z' fill='#a3bbec' />
    <path d='M1600 120 C 1500 130, 1420 180, 1330 230 L1600 230 Z' fill='#4565c4' />
    <path d='M1600 170 C 1530 175, 1470 205, 1420 230 L1600 230 Z' fill='#2d4ba6' />
  </svg>
  </div>
)

// Calendar with a clock, on a soft blue disc (empty state)
const EmptyCalendarArt = () => (
  <svg aria-hidden='true' viewBox='0 0 300 170' className='h-[104px] w-[184px] sm:h-[116px] sm:w-[206px]'>
    <ellipse cx='150' cy='128' rx='145' ry='34' fill='#dde6f8' fillOpacity='0.75' />
    <ellipse cx='150' cy='128' rx='95' ry='20' fill='#cfdcf5' fillOpacity='0.8' />
    <circle cx='150' cy='78' r='78' fill='#e6edfb' />
    {/* sparkles */}
    <path d='M58 32 l10 10 M48 60 h14' stroke='#1e45a8' strokeWidth='4' strokeLinecap='round' />
    <path d='M242 32 l-10 10 M252 60 h-14' stroke='#1e45a8' strokeWidth='4' strokeLinecap='round' />
    {/* calendar */}
    <rect x='96' y='30' width='100' height='92' rx='12' fill='#ffffff' stroke='#1e45a8' strokeWidth='5' />
    <path d='M96 54 h100' stroke='#1e45a8' strokeWidth='5' />
    <rect x='98.5' y='32.5' width='95' height='19' rx='9' fill='#1e45a8' />
    <rect x='116' y='18' width='8' height='24' rx='4' fill='#12307a' />
    <rect x='168' y='18' width='8' height='24' rx='4' fill='#12307a' />
    {[0, 1, 2].map((r) => [0, 1, 2].map((c) => (
      <rect key={`${r}${c}`} x={110 + c * 24} y={64 + r * 18} width='16' height='11' rx='3' fill={r === 2 && c === 2 ? 'none' : '#1e45a8'} />
    )))}
    {/* clock */}
    <circle cx='190' cy='112' r='28' fill='#12307a' stroke='#e6edfb' strokeWidth='4' />
    <path d='M190 97 v16 l10 8' stroke='#ffffff' strokeWidth='5' strokeLinecap='round' strokeLinejoin='round' fill='none' />
  </svg>
)

const PaymentFollowUp = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth()
  const isStaff = user?.type === 'staff'
  const canAdd = !isStaff || Boolean(user?.permissions?.add)
  const canEdit = !isStaff || Boolean(user?.permissions?.edit)
  const canDelete = !isStaff

  const [bucket, setBucket] = useState('all')
  const [search, setSearch] = useState('')
  const [partyFilter, setPartyFilter] = useState(searchParams.get('party') || '')
  const [items, setItems] = useState([])
  const [counts, setCounts] = useState({})
  const [totals, setTotals] = useState({})
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [parties, setParties] = useState([])

  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(EMPTY_PAY_FORM)
  const [partyPending, setPartyPending] = useState(null)
  const [saving, setSaving] = useState(false)

  const [callItem, setCallItem] = useState(null)
  const [call, setCall] = useState(EMPTY_CALL)
  const [detail, setDetail] = useState(null)

  const fetchItems = useCallback(async () => {
    try {
      setLoading(true)
      const params = { bucket, today: todayISO() }
      if (search) params.search = search
      if (partyFilter) params.partyId = partyFilter
      const res = await axios.get(`${API_URL}/api/payment-follow-ups`, { withCredentials: true, params })
      if (res.data?.success) {
        setItems(res.data.data)
        setCounts(res.data.counts || {})
        setTotals(res.data.totals || {})
      }
    } catch (err) {
      console.error('Error fetching payment follow-ups:', err)
      toast.error('Failed to load payment follow-ups')
    } finally {
      setLoading(false)
    }
  }, [bucket, search, partyFilter])

  useEffect(() => {
    const t = setTimeout(fetchItems, search ? 250 : 0)
    return () => clearTimeout(t)
  }, [fetchItems, search])

  useEffect(() => {
    axios.get(`${API_URL}/api/parties`, { withCredentials: true, params: { all: 'true' } })
      .then((res) => { if (res.data?.success) setParties(res.data.data || []) })
      .catch(() => {})
  }, [])

  useEffect(() => { setPage(1) }, [bucket, search, partyFilter])

  useEffect(() => {
    const open = formOpen || callItem || detail
    document.body.style.overflow = open ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [formOpen, callItem, detail])

  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE))
  const pageItems = useMemo(() => items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [items, page])
  useEffect(() => { if (page > totalPages) setPage(totalPages) }, [page, totalPages])

  const applyUpdated = (updated) => {
    setDetail((prev) => (prev && prev._id === updated._id ? updated : prev))
    fetchItems()
  }

  // ---------- Add / edit ----------
  const loadPartyPending = async (partyId) => {
    setPartyPending(null)
    if (!partyId) return
    try {
      const res = await axios.get(`${API_URL}/api/parties/${partyId}/pending-payments`, { withCredentials: true })
      if (res.data?.success) setPartyPending(res.data.data?.totalPending ?? null)
    } catch { /* the hint is optional */ }
  }

  const openAdd = useCallback((party = null) => {
    setEditingId(null)
    setForm({
      ...EMPTY_PAY_FORM,
      ...(party ? { partyId: party._id, partyName: party.partyName, mobile: party.mobile || '' } : {}),
      nextFollowUpDate: todayISO(),
    })
    setPartyPending(null)
    if (party) loadPartyPending(party._id)
    setFormOpen(true)
  }, [])

  // /payment-follow-up?party=<id>&add=1 opens the add popup for that party (used from the party page)
  useEffect(() => {
    if (searchParams.get('add') !== '1' || !parties.length) return
    const party = parties.find((p) => p._id === searchParams.get('party'))
    if (canAdd) openAdd(party || null)
    const next = new URLSearchParams(searchParams)
    next.delete('add')
    setSearchParams(next, { replace: true })
  }, [searchParams, parties, canAdd, openAdd, setSearchParams])

  const openEdit = (item) => {
    setEditingId(item._id)
    setForm({
      ...EMPTY_PAY_FORM,
      ...Object.fromEntries(Object.keys(EMPTY_PAY_FORM).map((k) => [k, item[k] ?? EMPTY_PAY_FORM[k]])),
      partyId: item.partyId || '',
      amount: String(item.amount ?? ''),
    })
    setPartyPending(null)
    setDetail(null)
    setFormOpen(true)
  }

  const pickParty = (p) => {
    setForm((f) => (p
      ? { ...f, partyId: p._id, partyName: p.partyName, mobile: p.mobile || f.mobile }
      : { ...f, partyId: '', partyName: '' }))
    loadPartyPending(p?._id)
  }

  const handleSave = async () => {
    if (!form.partyId) return toast.error('Please select a party')
    if (!(Number(form.amount) > 0)) return toast.error('Please enter the amount to collect')
    if (form.mobile && !/^\d{10}$/.test(form.mobile)) return toast.error('Mobile number must be 10 digits')
    setSaving(true)
    try {
      const res = editingId
        ? await axios.put(`${API_URL}/api/payment-follow-ups/${editingId}`, form, { withCredentials: true })
        : await axios.post(`${API_URL}/api/payment-follow-ups`, form, { withCredentials: true })
      if (res.data?.success) {
        toast.success(editingId ? 'Payment follow-up updated' : 'Payment follow-up added')
        setFormOpen(false)
        applyUpdated(res.data.data)
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  // ---------- Log a follow-up call ----------
  const openCall = (item) => {
    setDetail(null)
    setCallItem(item)
    setCall({ ...EMPTY_CALL, status: item.status === 'pending' ? 'promised' : item.status, promiseDate: '' })
  }

  const handleCall = async () => {
    const received = Number(call.amountReceived || 0)
    const balance = balanceOf(callItem)
    if (received > balance) return toast.error(`Received amount is more than the balance of ${rupees(balance)}`)
    setSaving(true)
    try {
      const res = await axios.post(
        `${API_URL}/api/payment-follow-ups/${callItem._id}/calls`,
        { ...call, outcome: payStatusInfo(call.status).label, date: todayISO(), today: todayISO() },
        { withCredentials: true }
      )
      if (res.data?.success) {
        const saved = res.data.data
        toast.success(
          saved.status === 'paid' ? 'Payment fully received 🎉'
            : received > 0 ? `${rupees(received)} received · ${rupees(balanceOf(saved))} left`
            : call.nextFollowUpDate ? `Next follow-up: ${formatDate(call.nextFollowUpDate)}${call.nextFollowUpTime ? ` at ${formatTime(call.nextFollowUpTime)}` : ''}`
            : 'Follow-up saved'
        )
        setCallItem(null)
        applyUpdated(saved)
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save follow-up')
    } finally {
      setSaving(false)
    }
  }

  const updateStatus = async (item, status) => {
    if (status === 'paid' && balanceOf(item) > 0 && !window.confirm(`Mark as fully paid? ${rupees(balanceOf(item))} will be recorded as received today.`)) return
    try {
      const res = await axios.patch(`${API_URL}/api/payment-follow-ups/${item._id}/status`, { status, today: todayISO() }, { withCredentials: true })
      if (res.data?.success) {
        toast.success(status === 'paid' ? 'Marked as paid 🎉' : `Status: ${payStatusInfo(status).label}`)
        applyUpdated(res.data.data)
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update status')
    }
  }

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete payment follow-up of "${item.partyName}" for ${rupees(item.amount)}? This cannot be undone.`)) return
    try {
      await axios.delete(`${API_URL}/api/payment-follow-ups/${item._id}`, { withCredentials: true })
      toast.success('Deleted')
      setDetail(null)
      fetchItems()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete')
    }
  }

  const stats = [
    { label: 'Total Pending', value: rupees(totals.pending), note: `${counts.open ?? 0} open payments`, icon: ICON_PATHS.users, card: 'border-[#bccff4] from-[#f2f6fe] to-[#dfe8fb]', iconBg: 'from-[#2a4bb0] to-[#132f7c]', text: 'text-ink', wave: '#a9c1f0' },
    { label: 'Follow-ups Today', value: counts.today ?? 0, note: `${rupees(totals.dueToday)} promised today`, icon: ICON_PATHS.calendar, card: 'border-[#d3c6f5] from-[#f6f3fe] to-[#e9e1fc]', iconBg: 'from-[#8b5cf6] to-[#5b21b6]', text: 'text-[#4c1d95]', wave: '#c9b8fa' },
    { label: 'Payment Overdue', value: rupees(totals.overdue), note: `${counts.payment_overdue ?? 0} parties late · ${counts.overdue ?? 0} calls missed`, icon: ICON_PATHS.clock, card: 'border-[#ace3d9] from-[#effaf8] to-[#d8f2ed]', iconBg: 'from-[#2bb5a0] to-[#0f766e]', text: 'text-ink', wave: '#93dccf', warn: !!counts.payment_overdue },
    { label: 'Collected', value: rupees(totals.received), note: `${counts.paid ?? 0} fully paid`, icon: ICON_PATHS.check, card: 'border-[#ade3c2] from-[#f0faf4] to-[#d6f2e1]', iconBg: 'from-[#1f7a45] to-[#14532d]', text: 'text-ink', wave: '#9fdfb7' },
  ]

  const nextLabel = (item) => (isClosedPay(item.status)
    ? { text: '—', cls: 'text-slate-300' }
    : { text: followUpLabel(item.nextFollowUpDate, item.nextFollowUpTime), cls: followUpTone(item.nextFollowUpDate) })

  const RowActions = ({ item }) => (
    <div className='flex items-center justify-end gap-1' onClick={(e) => e.stopPropagation()}>
      <button type='button' onClick={() => setDetail(item)} className='inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-[#1e45a8]' title='View details and follow-up log'>
        <Icon d={EYE_ICON} className='h-3.5 w-3.5' />View
      </button>
      {canEdit && !isClosedPay(item.status) && (
        <button type='button' onClick={() => openCall(item)} className='rounded-lg bg-gradient-to-r from-[#1e45a8] to-[#12307a] px-2.5 py-1.5 text-xs font-semibold text-white hover:from-[#12307a] hover:to-[#0d2463]'>
          Follow-up
        </button>
      )}
      {item.mobile && (
        <a href={`tel:+91${item.mobile}`} className='flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-blue-50 hover:text-[#1e45a8]' aria-label='Call'>
          <Icon d={ICON_PATHS.phone} />
        </a>
      )}
    </div>
  )

  const selectedParty = parties.find((p) => p._id === partyFilter)

  const addBtn = 'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1f43a6] to-[#12307a] font-semibold text-white shadow-[0_12px_22px_-14px_rgba(18,48,122,0.85)] transition duration-200 hover:-translate-y-px hover:from-[#18399a] hover:to-[#0d2463]'

  return (
    <>
    <div className='relative isolate flex min-h-screen flex-col'>
      <PageBackdrop />
      <main className='mx-auto w-full max-w-[1400px] flex-1 space-y-3.5 px-3 pb-24 pt-4 sm:px-5 sm:pb-28 md:pt-5 lg:px-8'>
        {/* Header: calendar icon, title, subtitle; Add on the right */}
        <section className='flex flex-wrap items-center justify-between gap-3'>
          <div className='flex min-w-0 items-center gap-3 sm:gap-4'>
            <span className='flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-gradient-to-br from-[#2448ad] to-[#0f2a6b] text-white shadow-[0_10px_20px_-12px_rgba(15,42,107,0.8)] sm:h-[52px] sm:w-[52px] sm:rounded-2xl'>
              <CalendarClock className='h-[22px] w-[22px] sm:h-[26px] sm:w-[26px]' strokeWidth={2} />
            </span>
            <div className='min-w-0'>
              <h1 className='text-[20px] font-bold leading-tight tracking-tight text-[#0f1b3d] sm:text-[25px]'>Payment Follow-up</h1>
              <p className={`text-[12.5px] sm:text-[14px] ${counts.overdue ? 'text-orange-600' : 'text-slate-700'}`}>
                {counts.overdue ? `${counts.overdue} follow-up${counts.overdue > 1 ? 's' : ''} overdue — call them first` : 'Track who will pay, how much and when'}
              </p>
            </div>
          </div>
          {canAdd && (
            <button type='button' onClick={() => openAdd(selectedParty || null)} className={`${addBtn} h-10 w-full px-4 text-[13.5px] sm:w-auto`}>
              <Plus className='h-[18px] w-[18px]' strokeWidth={2.4} />
              Add Payment Follow-up
            </button>
          )}
        </section>

        {/* Status tabs */}
        <div role='tablist' aria-label='Payment status' className='-mx-1 flex gap-1.5 overflow-x-auto rounded-full bg-white/50 p-1 pb-2 2xl:gap-2 [&::-webkit-scrollbar]:hidden'>
          {PAY_TABS.map((t) => {
            const active = bucket === t.key
            const n = counts[t.key] ?? 0
            return (
              <button
                key={t.key}
                type='button'
                role='tab'
                aria-selected={active}
                onClick={() => setBucket(t.key)}
                className={`relative inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition duration-150 2xl:h-9 2xl:px-4 ${active ? 'bg-gradient-to-r from-[#1f43a6] to-[#12307a] text-white shadow-[0_10px_20px_-12px_rgba(18,48,122,0.9)]' : 'bg-[#eef2fb] text-[#0f1b3d] hover:bg-[#e3e9f8]'}`}
              >
                {t.label}
                <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold leading-none ${active ? 'bg-white/20 text-white' : t.alert && n ? 'bg-orange-500 text-white' : 'bg-[#dde5f6] text-[#334a7d]'}`}>{n}</span>
                {active && <span aria-hidden='true' className='absolute -bottom-1 left-1/2 h-[3px] w-5 -translate-x-1/2 rounded-full bg-[#7c9ae6]' />}
              </button>
            )
          })}
        </div>

        {/* Search and party filter */}
        <div className='flex flex-col gap-3 sm:flex-row'>
          <label className='relative flex h-10 min-w-0 items-center rounded-xl border border-[#d5dff3] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03),0_8px_20px_-16px_rgba(30,64,175,0.35)] transition focus-within:border-[#1e45a8] focus-within:ring-4 focus-within:ring-[#1e45a8]/10 sm:flex-1'>
            <Search aria-hidden='true' className='pointer-events-none absolute left-3.5 h-[18px] w-[18px] text-slate-600' />
            <input
              type='search'
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder='Search party, mobile, vehicle or purpose'
              aria-label='Search party, mobile, vehicle or purpose'
              className='h-full w-full min-w-0 rounded-xl bg-transparent pl-10 pr-4 text-[13.5px] text-ink placeholder:text-slate-500 focus:outline-none [&::-webkit-search-cancel-button]:hidden'
            />
          </label>
          <label className='relative flex h-10 items-center sm:w-[240px]'>
            <span className='sr-only'>Party</span>
            <select
              value={partyFilter}
              onChange={(e) => {
                setPartyFilter(e.target.value)
                const next = new URLSearchParams(searchParams)
                if (e.target.value) next.set('party', e.target.value)
                else next.delete('party')
                setSearchParams(next, { replace: true })
              }}
              className='h-full w-full cursor-pointer appearance-none rounded-xl border border-[#d5dff3] bg-white pl-3.5 pr-10 text-[13.5px] font-medium text-[#0f1b3d] shadow-[0_1px_2px_rgba(15,23,42,0.03),0_8px_20px_-16px_rgba(30,64,175,0.35)] outline-none transition focus:border-[#1e45a8] focus:ring-4 focus:ring-[#1e45a8]/10'
            >
              <option value=''>All parties</option>
              {parties.map((p) => <option key={p._id} value={p._id}>{p.partyName}</option>)}
            </select>
            <ChevronDown aria-hidden='true' className='pointer-events-none absolute right-3.5 h-[18px] w-[18px] text-[#0f1b3d]' />
          </label>
        </div>

        {/* Summary cards */}
        <section className='grid grid-cols-1 gap-3 min-[520px]:grid-cols-2 lg:grid-cols-4 lg:gap-4'>
          {stats.map((s) => (
            <div key={s.label} className={`relative flex min-h-[80px] items-center gap-3 overflow-hidden rounded-2xl border bg-gradient-to-br px-3.5 py-2.5 2xl:gap-3.5 2xl:px-4 shadow-[0_14px_28px_-22px_rgba(30,64,175,0.55)] ${s.card}`}>
              <svg aria-hidden='true' viewBox='0 0 200 90' preserveAspectRatio='none' className='pointer-events-none absolute bottom-0 right-0 h-[70%] w-[62%]'>
                <path d='M0 90 C 60 86, 90 50, 130 46 S 180 24, 200 0 L200 90 Z' fill={s.wave} fillOpacity='0.55' />
              </svg>
              <span className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-white shadow-[0_8px_16px_-10px_rgba(15,23,42,0.7)] 2xl:h-11 2xl:w-11 ${s.iconBg}`}>
                <Icon d={s.icon} className='h-5 w-5 2xl:h-6 2xl:w-6' strokeWidth={2.4} />
              </span>
              <span className='relative min-w-0'>
                <span className={`block truncate text-[20px] font-bold leading-none tracking-tight ${s.text}`}>{s.value}</span>
                <span className={`mt-1 block text-[13.5px] font-semibold leading-snug 2xl:text-[14px] ${s.text}`}>{s.label}</span>
                <span className={`mt-0.5 block truncate text-[11.5px] 2xl:text-[12px] ${s.warn ? 'font-semibold text-rose-600' : 'text-slate-600'}`}>{s.note}</span>
              </span>
            </div>
          ))}
        </section>

        {/* List */}
        <section className={items.length || loading ? 'md:overflow-hidden md:rounded-2xl md:border md:border-[#d5dff3] md:bg-white md:shadow-[0_1px_2px_rgba(15,23,42,0.04),0_14px_30px_-20px_rgba(30,64,175,0.35)]' : ''}>
          {loading && items.length === 0 ? (
            <div className='flex flex-col items-center gap-3 rounded-2xl bg-white py-20 ring-1 ring-slate-200 md:ring-0'>
              <div className='h-9 w-9 animate-spin rounded-full border-4 border-[#1e45a8] border-r-transparent' />
              <p className='text-sm text-slate-400'>Loading…</p>
            </div>
          ) : items.length === 0 ? (
            <div className='flex flex-col items-center px-4 pt-2 text-center'>
              <EmptyCalendarArt />
              <p className='mt-2 text-[18px] font-bold tracking-tight text-[#0f1b3d] sm:text-[21px]'>{search || partyFilter ? 'Nothing matches this search' : bucket === 'all' ? 'No payment follow-ups yet' : 'Nothing in this tab'}</p>
              <p className='mt-0.5 text-[13.5px] text-slate-700 sm:text-[14.5px]'>Add a party's pending payment and the due date they will pay.</p>
              {canAdd && (
                <button type='button' onClick={() => openAdd(selectedParty || null)} className={`${addBtn} mt-4 h-10 px-6 text-[14px] sm:h-11 sm:px-7 sm:text-[14.5px]`}>
                  <Plus className='h-[18px] w-[18px]' strokeWidth={2.4} />
                  Add Payment Follow-up
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className='hidden md:block'>
                <table className='w-full text-left'>
                  <thead>
                    <tr className='bg-[#eef2f8] text-xs font-semibold uppercase tracking-wide text-slate-500'>
                      <th className='py-3 pl-6 pr-3'>Party</th>
                      <th className='px-3 py-3'>Amount</th>
                      <th className='px-3 py-3'>Will Pay On</th>
                      <th className='px-3 py-3'>Status</th>
                      <th className='px-3 py-3'>Last Follow-up</th>
                      <th className='px-3 py-3'>Next Follow-up</th>
                      <th className='px-4 py-3' />
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-slate-100'>
                    {pageItems.map((item) => {
                      const promise = promiseLabel(item)
                      const next = nextLabel(item)
                      return (
                        <tr key={item._id} onClick={() => setDetail(item)} className='cursor-pointer transition hover:bg-[#f3faf8]'>
                          <td className='py-3.5 pl-6 pr-3'>
                            <div className='flex items-center gap-3'>
                              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${avatarColor(item.partyName)}`}>{initials(item.partyName)}</div>
                              <div className='min-w-0'>
                                <p className='max-w-[220px] truncate text-sm font-semibold text-slate-800'>{item.partyName}</p>
                                <p className='text-xs text-slate-500'>{phoneText(item.mobile) || '—'}</p>
                                {(item.purpose || item.vehicleNumber) && (
                                  <div className='mt-1 flex flex-wrap items-center gap-1.5'>
                                    <Plate value={item.vehicleNumber} />
                                    {item.purpose && <span className='max-w-[200px] truncate text-[11px] text-slate-500'>{item.purpose}</span>}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className='px-3 py-3.5'>
                            <p className='text-sm font-bold text-slate-800'>{rupees(balanceOf(item))} <span className='text-xs font-medium text-slate-400'>due</span></p>
                            {item.receivedAmount > 0 && <p className='text-[11px] text-slate-500'>{rupees(item.receivedAmount)} of {rupees(item.amount)} received</p>}
                            {item.receivedAmount > 0 && <PaidBar item={item} />}
                          </td>
                          <td className={`whitespace-nowrap px-3 py-3.5 text-xs font-semibold ${promise.cls}`}>{promise.text}</td>
                          <td className='px-3 py-3.5'><StatusTag status={item.status} /></td>
                          <td className='px-3 py-3.5'><LastCall item={item} /></td>
                          <td className={`whitespace-nowrap px-3 py-3.5 text-xs font-semibold ${next.cls}`}>{next.text}</td>
                          <td className='px-4 py-3.5'><RowActions item={item} /></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <ul className='space-y-3 md:hidden'>
                {pageItems.map((item) => {
                  const promise = promiseLabel(item)
                  const next = nextLabel(item)
                  return (
                    <li key={item._id} className='rounded-xl border border-slate-200 bg-white shadow-sm'>
                      <button type='button' onClick={() => setDetail(item)} className='block w-full rounded-t-xl p-3.5 text-left active:bg-slate-50'>
                        <span className='flex items-start justify-between gap-2'>
                          <span className='min-w-0'>
                            <span className='block truncate text-[15px] font-semibold text-slate-900'>{item.partyName}</span>
                            <span className='block text-xs text-slate-500'>{phoneText(item.mobile)}</span>
                          </span>
                          <span className='text-right'>
                            <span className='block text-base font-bold text-slate-900'>{rupees(balanceOf(item))}</span>
                            <StatusTag status={item.status} />
                          </span>
                        </span>
                        {(item.purpose || item.vehicleNumber) && (
                          <span className='mt-1.5 flex flex-wrap items-center gap-1.5'>
                            <Plate value={item.vehicleNumber} />
                            {item.purpose && <span className='text-[11px] text-slate-500'>{item.purpose}</span>}
                          </span>
                        )}
                        <span className={`mt-1.5 block text-xs font-semibold ${promise.cls}`}>Will pay: {promise.text}</span>
                        <span className='mt-2 block rounded-lg bg-slate-50 px-2.5 py-1.5'><LastCall item={item} /></span>
                      </button>
                      <div className='flex items-center justify-between gap-2 rounded-b-xl border-t border-slate-100 bg-slate-50/60 py-1.5 pl-3.5 pr-1.5'>
                        <span className={`min-w-0 truncate text-xs font-semibold ${next.cls}`}>{isClosedPay(item.status) ? 'Closed' : `Call: ${next.text}`}</span>
                        <RowActions item={item} />
                      </div>
                    </li>
                  )
                })}
              </ul>

              {/* Pagination */}
              <div className='mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white px-4 py-3 ring-1 ring-slate-200 md:mt-0 md:rounded-none md:rounded-b-2xl md:border-t md:border-slate-100 md:bg-gray-50 md:px-6 md:ring-0'>
                <p className='text-xs text-slate-500'>
                  Showing <span className='font-semibold text-slate-700'>{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, items.length)}</span> of <span className='font-semibold text-slate-700'>{items.length}</span>
                </p>
                {totalPages > 1 && (
                  <div className='flex items-center gap-1.5'>
                    <button type='button' disabled={page === 1} onClick={() => setPage((p) => p - 1)} className='rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40'>Prev</button>
                    <span className='px-2 text-sm font-semibold text-slate-700'>{page} / {totalPages}</span>
                    <button type='button' disabled={page === totalPages} onClick={() => setPage((p) => p + 1)} className='rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-40'>Next</button>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </main>
      <BottomWaves />
    </div>

      {/* ---------- Add / edit ---------- */}
      {formOpen && (
        <InsuranceStylePopup
          title={editingId ? 'Edit Payment Follow-up' : 'Add Payment Follow-up'}
          subtitle={form.partyName ? `For ${form.partyName}` : 'Who owes how much, and when they will pay'}
          onClose={() => setFormOpen(false)}
          onKeyDown={focusNextOnEnter(handleSave)}
          footer={
            <div className='flex w-full gap-2.5 md:w-auto'>
              <button type='button' onClick={() => setFormOpen(false)} className='h-11 flex-1 cursor-pointer rounded-full border border-slate-200 bg-white px-7 text-sm font-bold text-ink shadow-sm transition hover:bg-slate-50 md:flex-none'>Cancel</button>
              <button type='button' onClick={handleSave} disabled={saving} className='flex h-11 flex-[1.5] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-[#1546c0] to-[#5b21d6] px-6 text-sm font-bold text-white shadow-[0_10px_22px_-10px_rgba(67,56,202,0.8)] transition hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60 md:flex-none'>
                {saving ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Check className='h-4 w-4' strokeWidth={3} />}
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save'}
              </button>
            </div>
          }
        >
          <Section tone='blue' icon={User} title='Party & Amount' subtitle='Who owes the money, and how much'>
            <div className='sm:col-span-2'>
              <label className={popupLabel}>Party <span className='text-red-500'>*</span></label>
              <PartyPicker parties={parties} value={form.partyId ? { partyId: form.partyId, partyName: form.partyName } : null} onPick={pickParty} />
              {partyPending > 0 && (
                <button
                  type='button'
                  tabIndex={-1}
                  onClick={() => setForm((f) => ({ ...f, amount: String(partyPending) }))}
                  className='mt-1.5 cursor-pointer text-xs font-semibold text-[#1d4fd8] hover:underline'
                >
                  Party balance in software: {rupees(partyPending)} — use this amount
                </button>
              )}
            </div>
            <TextField name='pf-amount' label='Amount to Collect (₹)' required icon={IndianRupee} value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: amountInput(e.target.value) }))} placeholder='e.g. 5000' inputMode='decimal' enterKeyHint='next' inputClass='font-semibold' />
            <TextField name='pf-mobile' label='Mobile Number' icon={Phone} type='tel' value={form.mobile} onChange={(e) => setForm((f) => ({ ...f, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) }))} placeholder='10-digit number' inputMode='numeric' enterKeyHint='next' />
          </Section>

          <Section tone='green' icon={CalendarCheck} title='Payment Details' subtitle='When they will pay, and for which work'>
            <TextField
              name='pf-promise'
              label='Party Will Pay On'
              icon={CalendarDays}
              type='date'
              value={form.promiseDate}
              onChange={(e) => setForm((f) => ({ ...f, promiseDate: e.target.value }))}
              enterKeyHint='next'
              className='sm:col-span-2'
              below={<DatePicks blue value={form.promiseDate} onChange={(v) => setForm((f) => ({ ...f, promiseDate: v, nextFollowUpDate: f.nextFollowUpDate && f.nextFollowUpDate !== todayISO() ? f.nextFollowUpDate : v }))} />}
            />
            <TextField name='pf-vehicle' label='Vehicle No.' note='optional' icon={CarFront} value={form.vehicleNumber} onChange={(e) => setForm((f) => ({ ...f, vehicleNumber: enforceVehicleNumberFormat(f.vehicleNumber, e.target.value) }))} placeholder='CG04AB1234' enterKeyHint='next' autoComplete='off' inputClass='font-semibold uppercase tracking-wide placeholder:font-normal placeholder:normal-case placeholder:tracking-normal' />
            <TextField name='pf-purpose' label='For (work)' icon={Briefcase} value={form.purpose} onChange={(e) => setForm((f) => ({ ...f, purpose: e.target.value }))} placeholder='e.g. Fitness + Tax' enterKeyHint='next' />
          </Section>

          <Section tone='violet' icon={BellRing} title={editingId ? 'Next Follow-up' : 'First Follow-up'} subtitle='When to call the party next, and anything to remember'>
            <TextField
              name='pf-next-date'
              label='Follow-up Date'
              icon={CalendarClock}
              type='date'
              value={form.nextFollowUpDate}
              onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, nextFollowUpDate: v, nextFollowUpTime: v ? f.nextFollowUpTime : '' })) }}
              enterKeyHint='next'
              below={<BlueChips options={FOLLOW_DAYS.map(([l, d]) => [l, d ? addDays(d) : todayISO()])} value={form.nextFollowUpDate} onChange={(v) => setForm((f) => ({ ...f, nextFollowUpDate: v, nextFollowUpTime: v ? f.nextFollowUpTime : '' }))} />}
            />
            <TextField
              name='pf-next-time'
              label='Follow-up Time'
              icon={Clock}
              type='time'
              value={form.nextFollowUpTime}
              onChange={(e) => setForm((f) => ({ ...f, nextFollowUpTime: e.target.value }))}
              disabled={!form.nextFollowUpDate}
              enterKeyHint='next'
              below={form.nextFollowUpDate && <BlueChips options={FOLLOW_TIMES} value={form.nextFollowUpTime} onChange={(v) => setForm((f) => ({ ...f, nextFollowUpTime: v }))} />}
            />
            <div className='sm:col-span-2'>
              <label htmlFor='pf-notes' className={popupLabel}>Notes</label>
              <textarea id='pf-notes' className={popupTextArea} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder='Anything to remember about this payment' />
            </div>
          </Section>
        </InsuranceStylePopup>
      )}

      {/* ---------- Log follow-up ---------- */}
      {callItem && (
        <Modal
          title={`Follow-up · ${callItem.partyName}`}
          onClose={() => setCallItem(null)}
          onKeyDown={focusNextOnEnter(handleCall)}
          footer={
            <div className='flex gap-2'>
              <button type='button' onClick={() => setCallItem(null)} className='flex-1 rounded-xl bg-stone-100 py-2.5 text-sm font-bold text-stone-600 hover:bg-stone-200'>Cancel</button>
              <button type='button' onClick={handleCall} disabled={saving} className='flex-1 rounded-xl bg-violet-600 py-2.5 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50'>
                {saving ? 'Saving...' : 'Save Follow-up'}
              </button>
            </div>
          }
        >
          <div className='space-y-4'>
            <div className='grid grid-cols-3 gap-2 text-center'>
              {[['Total', callItem.amount, 'text-slate-800'], ['Received', callItem.receivedAmount, 'text-emerald-700'], ['Balance', balanceOf(callItem), 'text-rose-700']].map(([k, v, cls]) => (
                <div key={k} className='rounded-xl bg-stone-50 px-2 py-2'>
                  <p className='text-[10px] font-bold uppercase tracking-wider text-stone-400'>{k}</p>
                  <p className={`text-sm font-bold ${cls}`}>{rupees(v)}</p>
                </div>
              ))}
            </div>
            {callItem.mobile && <div className='flex gap-2'><ContactButtons lead={callItem} size='lg' /></div>}
            <div>
              <label className={labelCls}>What did the party say?</label>
              <div className='flex flex-wrap gap-1.5'>
                {PAY_STATUSES.filter((s) => s.value !== 'pending').map((s) => (
                  <button
                    key={s.value}
                    type='button'
                    tabIndex={-1}
                    onClick={() => setCall((c) => ({ ...c, status: s.value, amountReceived: s.value === 'paid' ? String(balanceOf(callItem)) : c.amountReceived }))}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold ring-1 ring-inset transition-all ${call.status === s.value ? `${s.cls} ring-2` : 'bg-white text-stone-500 ring-stone-200 hover:ring-stone-300'}`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className={labelCls}>Amount Received Now (₹)</label>
              <input className={inputCls} value={call.amountReceived} onChange={(e) => setCall((c) => ({ ...c, amountReceived: amountInput(e.target.value) }))} placeholder='0 if nothing received' inputMode='decimal' enterKeyHint='next' />
            </div>
            <div>
              <label className={labelCls}>Note</label>
              <textarea className={`${inputCls} min-h-[70px]`} value={call.note} onChange={(e) => setCall((c) => ({ ...c, note: e.target.value }))} placeholder='e.g. Will send 2000 by UPI on Friday, rest next month' />
            </div>
            {!isClosedPay(call.status) && Number(call.amountReceived || 0) < balanceOf(callItem) && (
              <>
                <div>
                  <label className={labelCls}>New Promised Date {callItem.promiseDate ? `(was ${formatDate(callItem.promiseDate)})` : ''}</label>
                  <input type='date' className={inputCls} value={call.promiseDate} onChange={(e) => setCall((c) => ({ ...c, promiseDate: e.target.value }))} enterKeyHint='next' />
                  <DatePicks value={call.promiseDate} onChange={(v) => setCall((c) => ({ ...c, promiseDate: v, nextFollowUpDate: c.nextFollowUpDate || v }))} />
                </div>
                <div>
                  <FollowUpDateTime
                    label='Next Follow-up (date & time)'
                    date={call.nextFollowUpDate}
                    time={call.nextFollowUpTime}
                    onDate={(v) => setCall((c) => ({ ...c, nextFollowUpDate: v, nextFollowUpTime: v ? c.nextFollowUpTime : '' }))}
                    onTime={(v) => setCall((c) => ({ ...c, nextFollowUpTime: v }))}
                  />
                  <p className='mt-1.5 text-[11px] text-stone-400'>Leave empty if no further follow-up is planned.</p>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}

      {/* ---------- Details ---------- */}
      {detail && (
        <Modal title='Payment Details' onClose={() => setDetail(null)}>
          <div className='space-y-4'>
            <div className='flex items-start justify-between gap-3'>
              <div className='min-w-0'>
                <h3 className='truncate text-lg font-black text-stone-900'>{detail.partyName}</h3>
                <div className='mt-1 flex flex-wrap items-center gap-1.5'>
                  <StatusTag status={detail.status} />
                  <Plate value={detail.vehicleNumber} />
                </div>
                <p className='mt-1.5 text-[11px] text-stone-400'>Added {formatDate(toISODate(new Date(detail.createdAt)))}{detail.purpose ? ` · ${detail.purpose}` : ''}</p>
              </div>
              {canEdit && (
                <button type='button' onClick={() => openEdit(detail)} className='flex shrink-0 items-center gap-1 rounded-lg bg-stone-100 px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-violet-50 hover:text-violet-700'>
                  <Icon d={ICON_PATHS.edit} className='h-3.5 w-3.5' />Edit
                </button>
              )}
            </div>

            {detail.mobile && <div className='flex gap-2'><ContactButtons lead={detail} size='lg' /></div>}

            <div className='grid grid-cols-3 gap-2 text-center'>
              {[['Total', detail.amount, 'text-slate-800'], ['Received', detail.receivedAmount, 'text-emerald-700'], ['Balance', balanceOf(detail), 'text-rose-700']].map(([k, v, cls]) => (
                <div key={k} className='rounded-xl bg-stone-50 px-2 py-2'>
                  <p className='text-[10px] font-bold uppercase tracking-wider text-stone-400'>{k}</p>
                  <p className={`text-sm font-bold ${cls}`}>{rupees(v)}</p>
                </div>
              ))}
            </div>

            <div className='grid grid-cols-2 gap-2 text-sm'>
              {[
                ['Will Pay On', detail.promiseDate ? formatDate(detail.promiseDate) : ''],
                ['Next Follow-up', !isClosedPay(detail.status) && detail.nextFollowUpDate ? `${formatDate(detail.nextFollowUpDate)}${detail.nextFollowUpTime ? `, ${formatTime(detail.nextFollowUpTime)}` : ''}` : ''],
              ].map(([k, v]) => (
                <div key={k} className='rounded-xl bg-stone-50 px-3 py-2'>
                  <p className='text-[10px] font-bold uppercase tracking-wider text-stone-400'>{k}</p>
                  <p className='truncate font-semibold text-stone-800'>{v || '—'}</p>
                </div>
              ))}
            </div>

            {detail.notes && <div className='rounded-xl bg-amber-50/60 px-3 py-2 text-sm text-stone-700 ring-1 ring-inset ring-amber-100'>{detail.notes}</div>}

            {canEdit && (
              <div className='rounded-2xl bg-stone-50 p-3 ring-1 ring-inset ring-stone-100'>
                <p className='mb-2 text-[11px] font-bold uppercase tracking-wider text-stone-500'>Status</p>
                <div className='flex flex-wrap gap-1.5'>
                  {PAY_STATUSES.map((s) => {
                    const current = detail.status === s.value
                    return (
                      <button
                        key={s.value}
                        type='button'
                        disabled={current}
                        onClick={() => updateStatus(detail, s.value)}
                        className={`rounded-full px-3 py-1.5 text-xs font-bold ring-1 ring-inset transition-all ${current ? `${s.cls} cursor-default ring-2` : 'bg-white text-stone-500 ring-stone-200 hover:text-stone-800 hover:ring-stone-300'}`}
                      >
                        {current && '✓ '}{s.short || s.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {canEdit && !isClosedPay(detail.status) && (
              <button type='button' onClick={() => openCall(detail)} className='w-full rounded-xl bg-stone-900 py-2.5 text-sm font-bold text-white hover:bg-violet-700'>
                Log Follow-up / Payment
              </button>
            )}

            <div>
              <p className='mb-2 text-[11px] font-bold uppercase tracking-wider text-stone-400'>Follow-up History ({detail.calls?.length || 0})</p>
              {detail.calls?.length ? (
                <ol className='relative space-y-3 border-l-2 border-stone-100 pl-4'>
                  {[...detail.calls].reverse().map((c) => (
                    <li key={c._id} className='relative'>
                      <span className={`absolute -left-[23px] top-1 h-3 w-3 rounded-full border-2 border-white ${c.amountReceived > 0 ? 'bg-emerald-500' : 'bg-violet-500'}`} />
                      <div className='flex items-center justify-between gap-2'>
                        <p className='text-xs font-black text-stone-800'>
                          {c.outcome || 'Follow-up'}
                          {c.amountReceived > 0 && <span className='ml-1.5 text-emerald-700'>+{rupees(c.amountReceived)}</span>}
                        </p>
                        <p className='text-[10px] font-semibold text-stone-400'>{formatDate(c.date)}</p>
                      </div>
                      {c.note && <p className='mt-0.5 text-xs text-stone-600'>{c.note}</p>}
                      {c.promiseDate && <p className='mt-0.5 text-[10px] font-semibold text-stone-500'>Will pay on: {formatDate(c.promiseDate)}</p>}
                      {c.nextFollowUpDate && <p className='mt-0.5 text-[10px] font-semibold text-violet-600'>Next: {formatDate(c.nextFollowUpDate)}{c.nextFollowUpTime ? `, ${formatTime(c.nextFollowUpTime)}` : ''}</p>}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className='text-xs text-stone-400'>No follow-ups logged yet.</p>
              )}
            </div>

            {canDelete && (
              <button type='button' onClick={() => handleDelete(detail)} className='w-full rounded-xl py-2 text-xs font-bold text-stone-400 hover:bg-rose-50 hover:text-rose-600'>
                Delete
              </button>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}

export default PaymentFollowUp
