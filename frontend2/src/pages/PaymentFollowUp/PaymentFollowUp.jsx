import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { useAuth } from '../../context/AuthContext'
import { enforceVehicleNumberFormat } from '../../utils/vehicleNoCheck'
import { ContactButtons, FollowUpDateTime, Icon, Modal } from '../Leads/LeadUI'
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
const DatePicks = ({ value, onChange }) => (
  <div className='mt-2 flex flex-wrap gap-1.5'>
    {DATE_PICKS.map((q) => {
      const v = q.v()
      return (
        <button
          key={q.label}
          type='button'
          tabIndex={-1}
          onClick={() => onChange(v)}
          className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${value === v ? 'bg-violet-600 text-white' : 'bg-stone-100 text-stone-600 hover:bg-violet-50 hover:text-violet-700'}`}
        >
          {q.label}
        </button>
      )
    })}
  </div>
)

// Search-as-you-type party picker
const PartyPicker = ({ parties, value, onPick, autoFocus }) => {
  const [query, setQuery] = useState(value?.partyName || '')
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)

  useEffect(() => { setQuery(value?.partyName || '') }, [value?.partyId, value?.partyName])
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = q
      ? parties.filter((p) => p.partyName.toLowerCase().includes(q) || (p.mobile || '').includes(q))
      : parties
    return list.slice(0, 30)
  }, [parties, query])

  return (
    <div className='relative' ref={boxRef}>
      <input
        className={inputCls}
        value={query}
        autoFocus={autoFocus}
        placeholder={parties.length ? 'Search party by name or mobile' : 'No parties yet – add one in Party'}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
          if (value?.partyId) onPick(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && open && matches.length && !value?.partyId) {
            e.preventDefault()
            e.stopPropagation()
            onPick(matches[0])
            setOpen(false)
          }
        }}
        enterKeyHint='next'
      />
      {value?.partyId && <span className='pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-emerald-600'><Icon d={ICON_PATHS.check} /></span>}
      {open && !value?.partyId && (
        <ul className='absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-stone-200 bg-white py-1 shadow-xl'>
          {matches.length === 0 ? (
            <li className='px-3 py-2 text-xs text-stone-400'>No party found</li>
          ) : matches.map((p) => (
            <li key={p._id}>
              <button
                type='button'
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { onPick(p); setOpen(false) }}
                className='flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-violet-50'
              >
                <span className='truncate font-semibold text-stone-800'>{p.partyName}</span>
                <span className='shrink-0 text-xs text-stone-400'>{p.mobile}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const PaymentFollowUp = () => {
  const navigate = useNavigate()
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
    { label: 'Total Pending', value: rupees(totals.pending), note: `${counts.open ?? 0} open payments`, icon: ICON_PATHS.users, tone: 'from-blue-50 to-sky-50 border-blue-200', iconCls: 'bg-blue-600', valueCls: 'text-blue-700' },
    { label: 'Follow-ups Today', value: counts.today ?? 0, note: `${rupees(totals.dueToday)} promised today`, icon: ICON_PATHS.calendar, tone: 'from-violet-50 to-purple-50 border-violet-200', iconCls: 'bg-violet-600', valueCls: 'text-violet-700' },
    { label: 'Payment Overdue', value: rupees(totals.overdue), note: `${counts.payment_overdue ?? 0} parties late · ${counts.overdue ?? 0} calls missed`, icon: ICON_PATHS.clock, tone: 'from-rose-50 to-orange-50 border-rose-200', iconCls: 'bg-rose-500', valueCls: 'text-rose-700', warn: !!counts.payment_overdue },
    { label: 'Collected', value: rupees(totals.received), note: `${counts.paid ?? 0} fully paid`, icon: ICON_PATHS.check, tone: 'from-emerald-50 to-teal-50 border-emerald-200', iconCls: 'bg-emerald-600', valueCls: 'text-emerald-700' },
  ]

  const nextLabel = (item) => (isClosedPay(item.status)
    ? { text: '—', cls: 'text-slate-300' }
    : { text: followUpLabel(item.nextFollowUpDate, item.nextFollowUpTime), cls: followUpTone(item.nextFollowUpDate) })

  const RowActions = ({ item }) => (
    <div className='flex items-center justify-end gap-1' onClick={(e) => e.stopPropagation()}>
      <button type='button' onClick={() => setDetail(item)} className='inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700' title='View details and follow-up log'>
        <Icon d={EYE_ICON} className='h-3.5 w-3.5' />View
      </button>
      {canEdit && !isClosedPay(item.status) && (
        <button type='button' onClick={() => openCall(item)} className='rounded-lg bg-violet-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-700'>
          Follow-up
        </button>
      )}
      {item.mobile && (
        <a href={`tel:+91${item.mobile}`} className='flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-blue-50 hover:text-blue-700' aria-label='Call'>
          <Icon d={ICON_PATHS.phone} />
        </a>
      )}
    </div>
  )

  const selectedParty = parties.find((p) => p._id === partyFilter)

  return (
    <div className='min-h-screen bg-slate-50' style={{ fontFamily: "'Poppins', sans-serif" }}>
      <main className='w-full space-y-4 px-3 pt-4 pb-10 md:space-y-5 lg:px-8 lg:pt-6'>
        {/* Header */}
        <section className='overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200'>
          <div className='bg-gradient-to-r from-[#1f2a3c] via-[#27374f] to-[#314866] px-4 pt-4 text-white md:px-6'>
            <div className='flex flex-wrap items-start justify-between gap-3'>
              <div className='flex items-start gap-3'>
                <button type='button' onClick={() => navigate('/')} className='mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 transition hover:bg-white/20' aria-label='Back to Home'>
                  <Icon d={ICON_PATHS.back} className='h-5 w-5' />
                </button>
                <div>
                  <h1 className='text-lg font-bold md:text-2xl'>Payment Follow-up</h1>
                  <p className='text-xs text-slate-300 md:text-sm'>
                    {counts.overdue ? `${counts.overdue} follow-up${counts.overdue > 1 ? 's' : ''} overdue — call them first` : 'Track who will pay, how much and when'}
                  </p>
                </div>
              </div>
              {canAdd && (
                <button type='button' onClick={() => openAdd(selectedParty || null)} className='inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-900 shadow-md transition hover:bg-blue-50'>
                  <Icon d={ICON_PATHS.plus} strokeWidth={2.5} />
                  Add Payment Follow-up
                </button>
              )}
            </div>

            <div className='-mx-1 mt-4 flex gap-1 overflow-x-auto px-1 [&::-webkit-scrollbar]:hidden'>
              {PAY_TABS.map((t) => {
                const active = bucket === t.key
                const n = counts[t.key] ?? 0
                return (
                  <button
                    key={t.key}
                    type='button'
                    onClick={() => setBucket(t.key)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-t-lg px-3 py-1.5 text-xs font-semibold transition md:gap-1.5 md:px-4 md:py-2 md:text-sm ${active ? 'bg-white text-slate-900' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}
                  >
                    {t.label}
                    <span className={`rounded-full px-1.5 text-[10px] md:text-[11px] ${active ? 'bg-slate-100 text-slate-600' : t.alert && n ? 'bg-orange-500 text-white' : 'bg-white/15 text-slate-200'}`}>{n}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className='p-3 md:p-5'>
            <div className='flex flex-col gap-2 rounded-xl border-2 border-blue-200 bg-gradient-to-r from-blue-50 to-sky-50 p-3 sm:flex-row'>
              <label className='relative block flex-1'>
                <span className='pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-slate-400'>
                  <Icon d={ICON_PATHS.search} className='h-5 w-5' />
                </span>
                <input
                  type='search'
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder='Search party, mobile, vehicle or purpose'
                  className='w-full rounded-lg border border-slate-300 bg-white py-3 pl-11 pr-3 text-[15px] font-medium text-slate-800 outline-none transition placeholder:text-sm placeholder:font-normal placeholder:text-slate-400 focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10'
                />
              </label>
              <select
                value={partyFilter}
                onChange={(e) => {
                  setPartyFilter(e.target.value)
                  const next = new URLSearchParams(searchParams)
                  if (e.target.value) next.set('party', e.target.value)
                  else next.delete('party')
                  setSearchParams(next, { replace: true })
                }}
                className='rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm text-slate-800 outline-none focus:border-blue-600 sm:w-64'
              >
                <option value=''>All parties</option>
                {parties.map((p) => <option key={p._id} value={p._id}>{p.partyName}</option>)}
              </select>
            </div>
          </div>
        </section>

        {/* Stats */}
        <section className='grid grid-cols-2 gap-2.5 md:gap-4 lg:grid-cols-4'>
          {stats.map((s) => (
            <div key={s.label} className={`rounded-xl border-2 bg-gradient-to-r p-3 md:p-4 ${s.tone}`}>
              <div className='flex items-center gap-3'>
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white md:h-11 md:w-11 ${s.iconCls}`}>
                  <Icon d={s.icon} className='h-5 w-5' strokeWidth={2.2} />
                </span>
                <div className='min-w-0'>
                  <p className={`truncate text-lg font-bold leading-none md:text-2xl ${s.valueCls}`}>{s.value}</p>
                  <p className='mt-1 truncate text-xs font-semibold text-slate-700 md:text-sm'>{s.label}</p>
                  <p className={`truncate text-[11px] font-medium ${s.warn ? 'text-rose-600' : 'text-slate-500'}`}>{s.note}</p>
                </div>
              </div>
            </div>
          ))}
        </section>

        {/* List */}
        <section className='md:rounded-2xl md:bg-white md:shadow-sm md:ring-1 md:ring-slate-200'>
          {loading && items.length === 0 ? (
            <div className='flex flex-col items-center gap-3 rounded-2xl bg-white py-20 ring-1 ring-slate-200 md:ring-0'>
              <div className='h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-r-transparent' />
              <p className='text-sm text-slate-400'>Loading…</p>
            </div>
          ) : items.length === 0 ? (
            <div className='flex flex-col items-center gap-2 rounded-2xl bg-white px-6 py-20 text-center ring-1 ring-slate-200 md:ring-0'>
              <span className='flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-2xl'>₹</span>
              <p className='font-semibold text-slate-800'>{search || partyFilter ? 'Nothing matches this search' : bucket === 'all' ? 'No payment follow-ups yet' : 'Nothing in this tab'}</p>
              <p className='text-sm text-slate-500'>Add a party's pending payment and the date they will pay.</p>
              {canAdd && (
                <button type='button' onClick={() => openAdd(selectedParty || null)} className='mt-2 rounded-lg bg-gradient-to-r from-blue-700 to-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-md'>
                  + Add Payment Follow-up
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className='hidden md:block'>
                <table className='w-full text-left'>
                  <thead>
                    <tr className='bg-gradient-to-r from-slate-50 to-blue-50 text-xs font-semibold uppercase tracking-wide text-slate-500 [&>th:first-child]:rounded-tl-2xl [&>th:last-child]:rounded-tr-2xl'>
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
                        <tr key={item._id} onClick={() => setDetail(item)} className='cursor-pointer transition hover:bg-blue-50/40'>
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

      {/* ---------- Add / edit ---------- */}
      {formOpen && (
        <Modal
          title={editingId ? 'Edit Payment Follow-up' : 'Add Payment Follow-up'}
          onClose={() => setFormOpen(false)}
          onKeyDown={focusNextOnEnter(handleSave)}
          footer={
            <div className='flex gap-2'>
              <button type='button' onClick={() => setFormOpen(false)} className='flex-1 rounded-xl bg-stone-100 py-2.5 text-sm font-bold text-stone-600 hover:bg-stone-200'>Cancel</button>
              <button type='button' onClick={handleSave} disabled={saving} className='flex-1 rounded-xl bg-violet-600 py-2.5 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50'>
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save'}
              </button>
            </div>
          }
        >
          <div className='space-y-3.5'>
            <div>
              <label className={labelCls}>Party *</label>
              <PartyPicker parties={parties} value={form.partyId ? { partyId: form.partyId, partyName: form.partyName } : null} onPick={pickParty} autoFocus={!editingId} />
              {partyPending > 0 && (
                <button
                  type='button'
                  tabIndex={-1}
                  onClick={() => setForm((f) => ({ ...f, amount: String(partyPending) }))}
                  className='mt-1.5 text-[11px] font-semibold text-violet-700 hover:underline'
                >
                  Party balance in software: {rupees(partyPending)} — use this amount
                </button>
              )}
            </div>
            <div className='grid grid-cols-2 gap-3'>
              <div>
                <label className={labelCls}>Amount to Collect (₹) *</label>
                <input className={inputCls} value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: amountInput(e.target.value) }))} placeholder='e.g. 5000' inputMode='decimal' enterKeyHint='next' />
              </div>
              <div>
                <label className={labelCls}>Mobile</label>
                <input className={inputCls} value={form.mobile} onChange={(e) => setForm((f) => ({ ...f, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) }))} placeholder='10-digit number' inputMode='numeric' enterKeyHint='next' />
              </div>
            </div>
            <div>
              <label className={labelCls}>Party Will Pay On</label>
              <input type='date' className={inputCls} value={form.promiseDate} onChange={(e) => setForm((f) => ({ ...f, promiseDate: e.target.value }))} enterKeyHint='next' />
              <DatePicks value={form.promiseDate} onChange={(v) => setForm((f) => ({ ...f, promiseDate: v, nextFollowUpDate: f.nextFollowUpDate && f.nextFollowUpDate !== todayISO() ? f.nextFollowUpDate : v }))} />
            </div>
            <div className='grid grid-cols-2 gap-3'>
              <div>
                <label className={labelCls}>Vehicle No.</label>
                <input className={`${inputCls} uppercase`} value={form.vehicleNumber} onChange={(e) => setForm((f) => ({ ...f, vehicleNumber: enforceVehicleNumberFormat(f.vehicleNumber, e.target.value) }))} placeholder='Optional' enterKeyHint='next' />
              </div>
              <div>
                <label className={labelCls}>For (work)</label>
                <input className={inputCls} value={form.purpose} onChange={(e) => setForm((f) => ({ ...f, purpose: e.target.value }))} placeholder='e.g. Fitness + Tax' enterKeyHint='next' />
              </div>
            </div>
            <FollowUpDateTime
              label={editingId ? 'Next Follow-up (date & time)' : 'First Follow-up (date & time)'}
              date={form.nextFollowUpDate}
              time={form.nextFollowUpTime}
              onDate={(v) => setForm((f) => ({ ...f, nextFollowUpDate: v, nextFollowUpTime: v ? f.nextFollowUpTime : '' }))}
              onTime={(v) => setForm((f) => ({ ...f, nextFollowUpTime: v }))}
            />
            <div>
              <label className={labelCls}>Notes</label>
              <textarea className={`${inputCls} min-h-[70px]`} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder='Anything to remember about this payment' />
            </div>
          </div>
        </Modal>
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
    </div>
  )
}

export default PaymentFollowUp
