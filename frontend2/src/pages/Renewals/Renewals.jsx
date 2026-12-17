import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import {
  AlarmClock, AlertTriangle, ArrowUpRight, CalendarDays, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  Clock, FileText, MessageCircle, Phone, RotateCcw, Target, UserPlus, X, XCircle,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { canSee, navSections } from '../../layout/navConfig'
import PageTopBar from '../../layout/PageTopBar'
import { PageWaves, NavbarBand } from '../../components/Waves'
import RowActionsMenu from '../../components/RowActionsMenu'
import { formatVehicleNumber } from '../../utils/vehicleNoCheck'
import { API_URL, LOST_REASONS, formatDate, todayISO } from '../Leads/leadUtils'

const PAGE_SIZE = 10
const navItemFor = (path) => navSections.flatMap((s) => s.items).find((i) => i.path === path)
const RenewalsIcon = navItemFor('/renewals').icon

// Keep the keys in sync with backend/utils/renewals.js. `path` is the page the document is renewed on.
const DOC_TYPES = [
  { key: 'insurance', label: 'Insurance', path: '/insurance' },
  { key: 'fitness', label: 'Fitness', path: '/fitness' },
  { key: 'tax', label: 'Road Tax', path: '/tax' },
  { key: 'greenTax', label: 'Green Tax', path: '/green-tax' },
  { key: 'puc', label: 'PUC', path: '/puc' },
  { key: 'gps', label: 'GPS', path: '/gps' },
  { key: 'nationalPermitA', label: 'National Permit (Part A)', path: '/national-permit' },
  { key: 'nationalPermitB', label: 'National Permit (Part B)', path: '/national-permit' },
  { key: 'cgPermit', label: 'State Permit', path: '/state-permit' },
  { key: 'busPermit', label: 'Bus Permit', path: '/bus-permit' },
  { key: 'temporaryPermit', label: 'Temporary Permit', path: '/temporary-permit' },
  { key: 'temporaryPermitOtherState', label: 'Temp Permit (Other State)', path: '/temporary-permit-other-state' },
  { key: 'rcRenewal', label: 'RC Renewal', path: '/registration-renewal' },
  // Leads only say "Permit", not which one
  { key: 'permit', label: 'Permit (from leads)', path: '/leads' },
]
const TYPE_BY_KEY = Object.fromEntries(DOC_TYPES.map((t) => [t.key, t]))
const docName = (row) => (row.type === 'permit' ? 'Permit' : TYPE_BY_KEY[row.type].label)

// `period` words the time filter, since each status is about a different date
const STATUSES = [
  { key: 'soon', label: 'Coming Soon', icon: Clock, color: '#b45309', soft: '#fdf1dc', wave: '#f9e2b8', period: 'Expiring in next', empty: 'No renewals coming up in this period' },
  { key: 'overdue', label: 'Overdue', icon: AlertTriangle, color: '#be123c', soft: '#fde8ec', wave: '#f9cfd8', period: 'Expired in last', empty: 'No overdue renewals in this period' },
  { key: 'renewed', label: 'Renewed', icon: CheckCircle2, color: '#047857', soft: '#e3f5ec', wave: '#c8ecd8', period: 'Renewed in last', empty: 'Nothing renewed in this period' },
  { key: 'lost', label: 'Lost', icon: XCircle, color: '#475569', soft: '#eef1f5', wave: '#dde3ea', period: 'Lost in last', empty: 'No lost renewals in this period' },
  { key: 'opportunity', label: 'Opportunity', icon: Target, color: '#6d28d9', soft: '#eeeafb', wave: '#ddd5f6', period: 'Expiry within', empty: 'No opportunities in this period' },
]
const STATUS_BY_KEY = Object.fromEntries(STATUSES.map((s) => [s.key, s]))
const PERIODS = [7, 15, 30, 60, 90, 180, 365]

const daysText = (days) => {
  if (days === null) return '—'
  if (days === 0) return 'Expires today'
  const n = Math.abs(days)
  return days < 0 ? `Expired ${n} day${n === 1 ? '' : 's'} ago` : `${n} day${n === 1 ? '' : 's'} left`
}
const daysTone = (days) => {
  if (days === null) return 'text-slate-400'
  if (days <= 7) return 'text-rose-600'
  return days <= 30 ? 'text-amber-600' : 'text-emerald-600'
}

// Ready-made reminder for the WhatsApp button
const whatsappLink = (row) => {
  let text = `Hello${row.name ? ` ${row.name}` : ''},\n`
  if (row.status === 'soon' || row.status === 'overdue' || row.status === 'opportunity') {
    const vehicle = row.vehicleNumber ? ` of your vehicle ${formatVehicleNumber(row.vehicleNumber)}` : ''
    const when = row.expiryDate ? `${row.daysLeft < 0 ? 'expired' : 'expires'} on ${formatDate(row.expiryDate)}` : 'is due for renewal'
    text += `The ${docName(row)}${vehicle} ${when}. Please contact us to renew it.`
  }
  return `https://wa.me/91${row.mobile}?text=${encodeURIComponent(text)}`
}

const FilterSelect = ({ icon, label, value, onChange, children }) => {
  const Icon = icon
  return (
    <label className='relative flex w-full items-center sm:w-auto'>
      <Icon aria-hidden='true' className='pointer-events-none absolute left-3 h-4 w-4 text-slate-500' />
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className='h-10 w-full cursor-pointer appearance-none rounded-[11px] border border-slate-200 bg-white pl-9 pr-9 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:border-slate-300 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15'
      >
        {children}
      </select>
      <ChevronDown aria-hidden='true' className='pointer-events-none absolute right-3 h-4 w-4 text-slate-500' />
    </label>
  )
}

const roundBtn = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition'
const RowButtons = ({ row, actions }) => (
  <div className='flex shrink-0 items-center justify-end gap-1.5'>
    {row.mobile && (
      <>
        <a href={`tel:+91${row.mobile}`} title='Call' aria-label='Call' className={`${roundBtn} text-blue-700 hover:border-blue-200 hover:bg-blue-50`}>
          <Phone className='h-4 w-4' />
        </a>
        <a href={whatsappLink(row)} target='_blank' rel='noopener noreferrer' title='WhatsApp' aria-label='WhatsApp' className={`${roundBtn} text-emerald-600 hover:border-emerald-200 hover:bg-emerald-50`}>
          <MessageCircle className='h-4 w-4' />
        </a>
      </>
    )}
    {actions.length > 0 && <RowActionsMenu size='h-9 w-9' actions={actions} />}
  </div>
)

const DocLabel = ({ row }) => {
  const Icon = navItemFor(TYPE_BY_KEY[row.type].path)?.icon || FileText
  return (
    <span className='inline-flex items-center gap-2 text-sm font-medium text-slate-700'>
      <Icon className='h-4 w-4 shrink-0 text-[#14666b]' />
      {docName(row)}
    </span>
  )
}

// Days left, the new expiry, why it was lost, or where the opportunity came from
const StatusNote = ({ row }) => {
  let main = daysText(row.daysLeft)
  let tone = daysTone(row.daysLeft)
  let sub = ''
  if (row.status === 'renewed') {
    main = row.renewedTo ? `Valid to ${formatDate(row.renewedTo)}` : 'Renewed'
    tone = 'text-emerald-700'
    sub = row.renewedOn && `Renewed on ${formatDate(row.renewedOn)}`
  } else if (row.status === 'lost') {
    main = row.lostReason || 'No reason given'
    tone = 'text-slate-700'
    sub = row.lostOn && `Lost on ${formatDate(row.lostOn)}`
  } else if (row.status === 'opportunity') {
    sub = row.source === 'lead' ? 'Open lead' : 'RC search'
  }
  return (
    <>
      <p className={`text-sm font-semibold ${tone}`}>{main}</p>
      {sub && <p className='text-xs text-slate-500'>{sub}</p>}
    </>
  )
}

const LostModal = ({ row, saving, onClose, onConfirm }) => {
  const [reason, setReason] = useState('')
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className='fixed inset-0 z-[65] flex items-center justify-center bg-black/60 p-3' onClick={onClose}>
      <div role='dialog' aria-modal='true' aria-label='Mark renewal as lost' onClick={(e) => e.stopPropagation()} className='popup-surface w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl'>
        <div className='flex items-start justify-between gap-3 bg-gradient-to-r from-[#14666b] to-[#0f5559] p-4 text-white'>
          <div className='min-w-0'>
            <h2 className='text-lg font-bold'>Mark as lost</h2>
            <p className='truncate text-sm text-teal-50/90'>{[row.name, formatVehicleNumber(row.vehicleNumber), docName(row)].filter(Boolean).join(' · ')}</p>
          </div>
          <button type='button' onClick={onClose} aria-label='Close' className='cursor-pointer rounded-lg p-1.5 hover:bg-white/20'><X className='h-5 w-5' /></button>
        </div>
        <div className='p-4'>
          <p className='mb-2 text-sm font-semibold text-slate-700'>Why was it lost?</p>
          <div className='flex flex-wrap gap-2'>
            {LOST_REASONS.map((r) => (
              <button
                key={r}
                type='button'
                aria-pressed={reason === r}
                onClick={() => setReason(reason === r ? '' : r)}
                className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${reason === r ? 'border-[#14666b] bg-[#14666b] text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
        <div className='flex justify-end gap-2 border-t border-slate-100 bg-slate-50 p-3'>
          <button type='button' onClick={onClose} className='h-10 cursor-pointer rounded-[11px] px-4 text-[13px] font-medium text-slate-600 hover:bg-slate-100'>Cancel</button>
          <button type='button' disabled={saving} onClick={() => onConfirm(reason)} className='h-10 cursor-pointer rounded-[11px] bg-rose-600 px-5 text-[13px] font-medium text-white hover:bg-rose-700 disabled:opacity-50'>Mark as lost</button>
        </div>
      </div>
    </div>
  )
}

// Every vehicle document by renewal state: coming soon, overdue, renewed, lost, and opportunities.
const Renewals = () => {
  const navigate = useNavigate()
  const { user } = useAuth()
  const isStaff = user?.type === 'staff'
  const canAdd = !isStaff || Boolean(user?.permissions?.add)
  const canEdit = !isStaff || Boolean(user?.permissions?.edit)
  const canLeads = canSee({ path: '/leads' }, user)

  const [status, setStatus] = useState('soon')
  const [type, setType] = useState('all')
  const [days, setDays] = useState('30')
  const [searchText, setSearchText] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [lostRow, setLostRow] = useState(null)
  const [saving, setSaving] = useState(false)
  const requestRef = useRef(0)

  // A staff login only sees the documents of the sections it may open
  const visibleTypes = DOC_TYPES.filter((t) => canSee({ path: t.path }, user))
  const types = type === 'all' ? visibleTypes.map((t) => t.key).join(',') : type

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchText.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [searchText])

  const load = useCallback(async () => {
    // Only the latest request may fill the page
    const request = ++requestRef.current
    setLoading(true)
    setFailed(false)
    try {
      const res = await axios.get(`${API_URL}/api/renewals`, {
        withCredentials: true,
        params: { status, types, days, search, page, limit: PAGE_SIZE, today: todayISO() },
      })
      if (request === requestRef.current) setResult({ ...res.data, status })
    } catch {
      if (request === requestRef.current) setFailed(true)
    } finally {
      if (request === requestRef.current) setLoading(false)
    }
  }, [status, types, days, search, page])
  useEffect(() => { load() }, [load])

  const closeLost = useCallback(() => setLostRow(null), [])
  // Every filter change starts again from the first page
  const change = (setter) => (value) => { setter(value); setPage(1) }
  const resetFilters = () => { setType('all'); setDays('30'); setSearchText(''); setSearch(''); setPage(1) }

  const post = async (url, body, message) => {
    if (saving) return
    setSaving(true)
    try {
      await axios.post(`${API_URL}${url}`, body, { withCredentials: true })
      toast.success(message)
      setLostRow(null)
      load()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Something went wrong')
    } finally {
      setSaving(false)
    }
  }
  const addLead = (row) => post('/api/leads', {
    name: row.name || row.vehicleNumber,
    mobile: row.mobile,
    vehicleNumber: row.vehicleNumber,
    leadType: row.leadType,
    expiryDate: row.expiryDate,
    priority: row.daysLeft <= 30 ? 'hot' : row.daysLeft <= 90 ? 'warm' : 'cold',
    source: 'RC Search',
  }, 'Added to Leads')

  const actionsFor = (row) => {
    // A lead is changed in Lead Management, so it stays the one place for its status
    if (row.source === 'lead') {
      return canLeads ? [{ key: 'lead', label: 'Open Leads', icon: ArrowUpRight, onClick: () => navigate('/leads') }] : []
    }
    const { path, label } = TYPE_BY_KEY[row.type]
    return [
      row.source === 'record' && { key: 'open', label: `Open ${navItemFor(path)?.name || label}`, icon: ArrowUpRight, onClick: () => navigate(path) },
      row.status === 'opportunity' && canAdd && canLeads && { key: 'add', label: 'Add to Leads', icon: UserPlus, onClick: () => addLead(row) },
      ['soon', 'overdue', 'opportunity'].includes(row.status) && canEdit && { key: 'lost', label: 'Mark as lost', icon: XCircle, danger: true, onClick: () => setLostRow(row) },
      row.status === 'lost' && canEdit && { key: 'reopen', label: 'Reopen', icon: RotateCcw, onClick: () => post('/api/renewals/reopen', { key: row.key }, 'Renewal reopened') },
    ].filter(Boolean)
  }

  const counts = result?.counts || {}
  // Rows of the previous tab are not shown under the new one while it loads
  const shown = result?.status === status ? result : null
  const rows = shown?.data || []
  const { pages = 1, total = 0, page: current = 1 } = shown?.pagination || {}
  const active = STATUS_BY_KEY[status]
  const filtering = Boolean(search) || type !== 'all' || days !== '30'
  const pagerBtn = 'flex h-10 min-w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40'

  return (
    <>
      <div className='relative isolate min-h-screen bg-canvas'>
        <PageWaves palette='teal' />
        <NavbarBand palette='teal' compact />
        <main className='mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8'>
          <PageTopBar
            current='Renewals'
            scope='renewals'
            boxedMenu
            badge='count'
            divider
            className='mb-5'
            search={{ value: searchText, onChange: setSearchText, placeholder: 'Search by vehicle, name or mobile...' }}
          />

          <div className='mb-5 flex items-center gap-4'>
            <span className='flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#14666b] to-[#0f5559] text-white shadow-[0_8px_14px_rgba(20,102,107,0.3)]'>
              <RenewalsIcon className='h-7 w-7' strokeWidth={2.2} />
            </span>
            <div className='min-w-0'>
              <h1 className='text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]'>Renewals</h1>
              <p className='mt-0.5 text-sm text-slate-600 sm:text-[17px]'>What is due, what came back, what was lost, and new business to win</p>
            </div>
          </div>

          {/* Status cards: these are the tabs of the list below */}
          <div className='mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5'>
            {STATUSES.map((s) => {
              const CardIcon = s.icon
              const on = s.key === status
              return (
                <button
                  key={s.key}
                  type='button'
                  aria-pressed={on}
                  onClick={() => change(setStatus)(s.key)}
                  style={on ? { borderColor: s.color, boxShadow: `0 0 0 1px ${s.color}33, 0 10px 26px -16px rgba(30,41,90,0.3)` } : undefined}
                  className='relative flex min-h-[80px] cursor-pointer items-center gap-3 overflow-hidden rounded-2xl border border-slate-200/80 bg-white px-3.5 py-3 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_26px_-18px_rgba(30,41,90,0.3)] transition duration-200 hover:-translate-y-0.5'
                >
                  <svg aria-hidden='true' viewBox='0 0 160 70' preserveAspectRatio='none' className='pointer-events-none absolute bottom-0 right-0 h-[62%] w-[58%]'>
                    <path d='M0 70 C 30 66, 45 40, 72 44 S 118 30, 132 14 S 152 2, 160 0 L160 70 Z' fill={s.wave} fillOpacity='0.55' />
                  </svg>
                  <span className='relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl sm:h-11 sm:w-11' style={{ backgroundColor: s.soft, color: s.color }}>
                    <CardIcon className='h-5 w-5' strokeWidth={2.2} />
                  </span>
                  <span className='relative min-w-0'>
                    <span className='block truncate text-[13px] font-semibold text-ink sm:text-sm'>{s.label}</span>
                    <span className='mt-1 block text-2xl font-bold leading-none tracking-tight text-ink'>{result ? (counts[s.key] ?? 0).toLocaleString('en-IN') : '…'}</span>
                  </span>
                </button>
              )
            })}
          </div>

          <section className='overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl'>
            <div className='flex flex-wrap items-center gap-2.5 border-b border-slate-100 px-4 py-3.5 sm:px-5'>
              <h2 className='mr-auto text-base font-bold text-ink'>{active.label}</h2>
              {filtering && (
                <button type='button' onClick={resetFilters} className='cursor-pointer px-2 text-[13px] font-semibold text-rose-600 hover:underline'>Reset</button>
              )}
              <FilterSelect icon={FileText} label='Document' value={type} onChange={change(setType)}>
                <option value='all'>All documents</option>
                {visibleTypes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
              </FilterSelect>
              <FilterSelect icon={CalendarDays} label='Period' value={days} onChange={change(setDays)}>
                {PERIODS.map((d) => <option key={d} value={d}>{active.period} {d === 365 ? '1 year' : `${d} days`}</option>)}
                <option value='any'>Any time</option>
              </FilterSelect>
            </div>

            {failed ? (
              <div className='flex flex-col items-center gap-3 px-6 py-20 text-center'>
                <p className='font-semibold text-ink'>Could not load renewals</p>
                <button type='button' onClick={load} className='h-10 cursor-pointer rounded-[11px] bg-[#14666b] px-5 text-[13px] font-medium text-white hover:bg-[#0f5559]'>Try again</button>
              </div>
            ) : loading && rows.length === 0 ? (
              <div className='flex flex-col items-center gap-3 py-20'>
                <div className='h-9 w-9 animate-spin rounded-full border-4 border-[#14666b] border-r-transparent' />
                <p className='text-sm text-slate-400'>Loading renewals…</p>
              </div>
            ) : rows.length === 0 ? (
              <div className='flex flex-col items-center gap-2 px-6 py-20 text-center'>
                <span className='flex h-14 w-14 items-center justify-center rounded-full' style={{ backgroundColor: active.soft, color: active.color }}>
                  <AlarmClock className='h-7 w-7' />
                </span>
                <p className='font-semibold text-ink'>{active.empty}</p>
                <p className='text-sm text-slate-500'>Try a longer period or a different filter.</p>
              </div>
            ) : (
              <div className={`transition-opacity ${loading ? 'opacity-60' : ''}`}>
                {/* Desktop table */}
                <div className='hidden overflow-x-auto lg:block'>
                  <table className='w-full text-left'>
                    <thead>
                      <tr className='bg-[#eef2f8] text-xs font-bold uppercase tracking-wide text-ink'>
                        <th className='whitespace-nowrap py-4 pl-6 pr-3'>Customer</th>
                        <th className='whitespace-nowrap px-3 py-4'>Vehicle</th>
                        <th className='whitespace-nowrap px-3 py-4'>Document</th>
                        <th className='whitespace-nowrap px-3 py-4'>{status === 'renewed' ? 'Old expiry' : 'Expiry date'}</th>
                        <th className='whitespace-nowrap px-3 py-4'>{status === 'lost' ? 'Reason' : 'Status'}</th>
                        <th className='py-4 pl-3 pr-6 text-right'>Actions</th>
                      </tr>
                    </thead>
                    <tbody className='divide-y divide-slate-100'>
                      {rows.map((row) => (
                        <tr key={row.key} className='transition-colors hover:bg-[#f6f9fd]'>
                          <td className='py-3.5 pl-6 pr-3'>
                            <p className='max-w-[240px] truncate text-sm font-bold text-ink' title={row.name}>{row.name || '—'}</p>
                            <p className='text-xs text-slate-500'>{row.mobile || 'No mobile number'}</p>
                          </td>
                          <td className='whitespace-nowrap px-3 py-3.5 text-sm font-semibold tracking-wide text-slate-700'>{formatVehicleNumber(row.vehicleNumber) || '—'}</td>
                          <td className='whitespace-nowrap px-3 py-3.5'><DocLabel row={row} /></td>
                          <td className='whitespace-nowrap px-3 py-3.5 text-sm text-slate-700'>{formatDate(row.expiryDate) || '—'}</td>
                          <td className='whitespace-nowrap px-3 py-3.5'><StatusNote row={row} /></td>
                          <td className='py-3.5 pl-3 pr-6'><RowButtons row={row} actions={actionsFor(row)} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile cards */}
                <ul className='space-y-3 p-3 lg:hidden'>
                  {rows.map((row) => (
                    <li key={row.key} className='rounded-xl border border-slate-200 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]'>
                      <div className='flex items-start justify-between gap-3'>
                        <div className='min-w-0'>
                          <p className='truncate text-[15px] font-semibold text-ink'>{row.name || '—'}</p>
                          <p className='text-xs font-semibold tracking-wide text-slate-600'>{formatVehicleNumber(row.vehicleNumber) || '—'}</p>
                        </div>
                        <div className='shrink-0 text-right'><StatusNote row={row} /></div>
                      </div>
                      <div className='mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5'>
                        <div className='min-w-0'>
                          <DocLabel row={row} />
                          <p className='text-xs text-slate-500'>{status === 'renewed' ? 'Old expiry' : 'Expiry'}: {formatDate(row.expiryDate) || '—'}</p>
                        </div>
                        <RowButtons row={row} actions={actionsFor(row)} />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {!failed && rows.length > 0 && (
            <div className='mt-4 flex flex-wrap items-center justify-between gap-3'>
              <p className='text-sm text-slate-600'>Showing {(current - 1) * PAGE_SIZE + 1} to {(current - 1) * PAGE_SIZE + rows.length} of {total}</p>
              {pages > 1 && (
                <nav aria-label='Pagination' className='flex items-center gap-2'>
                  <button type='button' disabled={current === 1} onClick={() => setPage(current - 1)} aria-label='Previous page' className={pagerBtn}><ChevronLeft className='h-4 w-4' /></button>
                  <span className='px-1 text-sm font-semibold text-ink'>Page {current} of {pages}</span>
                  <button type='button' disabled={current === pages} onClick={() => setPage(current + 1)} aria-label='Next page' className={pagerBtn}><ChevronRight className='h-4 w-4' /></button>
                </nav>
              )}
            </div>
          )}
        </main>
      </div>
      {/* Outside the page layer so the sidebar can't cover it */}
      {lostRow && (
        <LostModal
          row={lostRow}
          saving={saving}
          onClose={closeLost}
          onConfirm={(reason) => post('/api/renewals/lost', { key: lostRow.key, reason, today: todayISO() }, 'Marked as lost')}
        />
      )}
    </>
  )
}

export default Renewals
