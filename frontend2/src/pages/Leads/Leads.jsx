import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import useLeads from './useLeads'
import { DocAlerts, Icon, LeadModals } from './LeadUI'
import {
  API_URL, BUCKETS, ICON_PATHS, LEAD_STATUSES, LEAD_TYPES, SOURCES,
  followUpLabel, followUpTone, initials, isClosedStatus, statusInfo,
} from './leadUtils'
import { PageWaves } from '../../components/Waves'
import { usePageAlerts } from '../../layout/notificationsContext'
import { navSections } from '../../layout/navConfig'
import RowActionsMenu from '../../components/RowActionsMenu'
import { AlarmClock, CalendarDays, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock, Eye, ListFilter, MessageSquarePlus, Pencil, Plus, Search, Trash2, UserPlus, Users } from 'lucide-react'

// The sidebar's own Leads icon, used in the heading
const LeadsIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/leads').icon

// Lead Management: header with tabs + search, stat cards, leads table with checkboxes + pagination, filters popup.
const PAGE_SIZE = 10
// Tallest the row menu gets (5 items); used to decide whether it opens up or down
const ROW_MENU_HEIGHT = 200

const AVATAR_COLORS = [
  'bg-blue-100 text-blue-700', 'bg-purple-100 text-purple-700', 'bg-orange-100 text-orange-700',
  'bg-emerald-100 text-emerald-700', 'bg-violet-100 text-violet-700', 'bg-teal-100 text-teal-700',
  'bg-rose-100 text-rose-700', 'bg-lime-100 text-lime-700',
]
const avatarColor = (name = '') => AVATAR_COLORS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % AVATAR_COLORS.length]

const SOURCE_STYLES = {
  'Walk-in': 'bg-sky-50 text-sky-700',
  Referral: 'bg-emerald-50 text-emerald-700',
  'Phone Call': 'bg-orange-50 text-orange-700',
  WhatsApp: 'bg-green-50 text-green-700',
  'Social Media': 'bg-pink-50 text-pink-700',
  'Existing Customer': 'bg-blue-50 text-blue-700',
  'RC Search': 'bg-indigo-50 text-indigo-700',
  Other: 'bg-slate-100 text-slate-600',
}

// Status pills in this layout are soft rounded rectangles without the dot.
const StatusTag = ({ status }) => {
  const st = statusInfo(status)
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold ring-1 ring-inset ${st.cls}`}>{st.short}</span>
}

const formatCreated = (value) => {
  if (!value) return { date: '—', time: '' }
  const d = new Date(value)
  return {
    date: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    time: d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase(),
  }
}

// Local start/end of a YYYY-MM-DD day as ISO timestamps for the created-date filter.
const dayBoundary = (iso, end = false) => {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  return (end ? new Date(y, m - 1, d, 23, 59, 59, 999) : new Date(y, m - 1, d)).toISOString()
}

const LEAD_TEMPS = [
  { value: '', label: 'All Leads', active: 'bg-[#14666b] text-white border-[#14666b]' },
  { value: 'hot', label: '🔥 Hot', active: 'bg-rose-50 text-rose-700 border-rose-400' },
  { value: 'warm', label: '☀️ Warm', active: 'bg-amber-50 text-amber-700 border-amber-400' },
  { value: 'cold', label: '❄️ Cold', active: 'bg-sky-50 text-sky-700 border-sky-400' },
]
const tempChip = (isActive, activeCls) =>
  `whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${isActive ? activeCls : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'}`

const EMPTY_DRAFT = { type: '', status: '', source: '', priority: '', dateFrom: '', dateTo: '', search: '' }

const panelLabel = 'mb-1.5 block text-xs font-semibold text-slate-700'
const panelInput = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/15'

const PanelSelect = ({ value, onChange, children }) => (
  <div className='relative'>
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`${panelInput} appearance-none pr-9 cursor-pointer`}>
      {children}
    </select>
    <svg className='pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 9l-7 7-7-7' />
    </svg>
  </div>
)

const Plate = ({ value, small = false }) => (
  <span className={`inline-block rounded-md border-2 border-slate-800 bg-amber-300 font-mono font-bold text-slate-900 ${small ? 'px-1.5 text-[11px] tracking-wider' : 'px-1.5 py-0.5 text-[11px] tracking-widest'}`}>
    {value}
  </span>
)

const Leads = () => {
  const L = useLeads({ initialBucket: 'all' })
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(() => new Set())
  const [menuFor, setMenuFor] = useState(null)
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [showFilters, setShowFilters] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const menuRef = useRef(null)

  const { leads, counts } = L
  // Selecting rows is only useful to someone who can change or delete them
  const canBulk = L.canEdit || L.canDelete
  const totalPages = Math.max(1, Math.ceil(leads.length / PAGE_SIZE))
  const pageLeads = useMemo(() => leads.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [leads, page])

  // Back to page 1 and clear selection whenever the result set changes.
  useEffect(() => { setPage(1); setSelected(new Set()) }, [L.bucket, L.search, L.filters])
  useEffect(() => { if (page > totalPages) setPage(totalPages) }, [page, totalPages])

  // The row menu floats above the page (fixed), so it closes on outside click, scroll or resize.
  useEffect(() => {
    if (!menuFor) return
    const close = (e) => {
      // The 3-dot button toggles the menu itself
      if (e.target.closest?.('[data-lead-menu-btn]')) return
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuFor(null)
    }
    const dismiss = () => setMenuFor(null)
    document.addEventListener('mousedown', close)
    window.addEventListener('scroll', dismiss, true)
    window.addEventListener('resize', dismiss)
    return () => {
      document.removeEventListener('mousedown', close)
      window.removeEventListener('scroll', dismiss, true)
      window.removeEventListener('resize', dismiss)
    }
  }, [menuFor])

  // Open the menu next to its 3-dot button; it opens upward when there is no room below.
  const toggleMenu = (e, key, lead) => {
    if (menuFor?.key === key) {
      setMenuFor(null)
      return
    }
    const rect = e.currentTarget.getBoundingClientRect()
    const viewW = document.documentElement.clientWidth
    const viewH = document.documentElement.clientHeight
    const openUp = rect.bottom + ROW_MENU_HEIGHT > viewH && rect.top > viewH - rect.bottom
    setMenuFor({
      key,
      lead,
      style: {
        right: Math.max(8, viewW - rect.right),
        ...(openUp ? { bottom: viewH - rect.top + 4 } : { top: rect.bottom + 4 }),
      },
    })
  }

  useEffect(() => {
    if (!showFilters) return
    const onKey = (e) => { if (e.key === 'Escape') setShowFilters(false) }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [showFilters])

  // Filters applied from the panel (search has its own box, so it isn't counted here).
  const panelFilterCount = ['type', 'status', 'source', 'priority'].filter((k) => L.filters[k]).length
    + (L.filters.createdFrom || L.filters.createdTo ? 1 : 0)

  const applyPanel = () => {
    L.applyFilters({
      type: draft.type,
      status: draft.status,
      source: draft.source,
      priority: draft.priority,
      createdFrom: dayBoundary(draft.dateFrom),
      createdTo: dayBoundary(draft.dateTo, true),
    })
    setShowFilters(false)
  }
  const resetPanel = () => {
    setDraft((d) => ({ ...EMPTY_DRAFT, search: d.search }))
    L.applyFilters({})
  }

  const allOnPageSelected = pageLeads.length > 0 && pageLeads.every((l) => selected.has(l._id))
  const toggleAll = () => setSelected((prev) => {
    const next = new Set(prev)
    if (allOnPageSelected) pageLeads.forEach((l) => next.delete(l._id))
    else pageLeads.forEach((l) => next.add(l._id))
    return next
  })
  const toggleOne = (id) => setSelected((prev) => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  const bulkStatus = async (status) => {
    if (!status || !selected.size) return
    setBulkBusy(true)
    try {
      await Promise.all([...selected].map((id) => axios.patch(`${API_URL}/api/leads/${id}/status`, { status }, { withCredentials: true })))
      toast.success(`${selected.size} lead${selected.size > 1 ? 's' : ''} set to ${statusInfo(status).short}`)
      setSelected(new Set())
      L.fetchLeads()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update some leads')
      L.fetchLeads()
    } finally {
      setBulkBusy(false)
    }
  }
  const bulkDelete = async () => {
    if (!selected.size || !window.confirm(`Delete ${selected.size} selected lead(s)? This cannot be undone.`)) return
    setBulkBusy(true)
    try {
      await Promise.all([...selected].map((id) => axios.delete(`${API_URL}/api/leads/${id}`, { withCredentials: true })))
      toast.success('Leads deleted')
      setSelected(new Set())
      L.fetchLeads()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete some leads')
      L.fetchLeads()
    } finally {
      setBulkBusy(false)
    }
  }

  const closed = (counts.converted ?? 0) + (counts.lost ?? 0)
  const winRate = closed ? Math.round(((counts.converted ?? 0) / closed) * 100) : 0
  const inProgress = Math.max(0, (counts.open ?? 0) - (counts.new ?? 0))
  const stats = [
    { label: 'Total Leads', value: counts.all ?? 0, note: `${counts.open ?? 0} open`, icon: ICON_PATHS.users },
    { label: 'New Leads', value: counts.new ?? 0, note: `${counts.today ?? 0} follow-ups today`, icon: ICON_PATHS.plus },
    { label: 'In Progress', value: inProgress, note: counts.overdue ? `${counts.overdue} overdue` : 'None overdue', icon: ICON_PATHS.clock, warn: !!counts.overdue },
    { label: 'Converted', value: counts.converted ?? 0, note: `${winRate}% win rate`, icon: ICON_PATHS.check },
  ]

  // Page numbers with ellipsis, e.g. 1 2 3 4 5 … 25
  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1)
    const set = new Set([1, totalPages, page - 1, page, page + 1])
    if (page <= 4) [2, 3, 4, 5].forEach((n) => set.add(n))
    if (page >= totalPages - 3) [totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1].forEach((n) => set.add(n))
    const nums = [...set].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b)
    return nums.flatMap((n, i) => (i > 0 && n - nums[i - 1] > 1 ? ['…', n] : [n]))
  }, [page, totalPages])

  const filtersPanel = (
    <div
      className='popup-surface flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl md:rounded-2xl'
      onClick={(e) => e.stopPropagation()}
      role='dialog'
      aria-modal='true'
      aria-label='Filter leads'
    >
      <div className='flex flex-shrink-0 items-center justify-between bg-gradient-to-r from-[#14666b] to-[#0f5559] p-3 text-white md:p-4'>
        <div>
          <h2 className='text-lg font-bold md:text-xl'>Filter Leads</h2>
          <p className='text-xs text-teal-50/90 md:text-sm'>Narrow down who to follow up with</p>
        </div>
        <button type='button' onClick={() => setShowFilters(false)} className='rounded-lg p-1.5 text-white transition hover:bg-white/20 md:p-2' aria-label='Close filters'>
          <Icon d={ICON_PATHS.close} className='h-5 w-5 md:h-6 md:w-6' />
        </button>
      </div>

      <div className='flex-1 space-y-4 overflow-y-auto p-3 md:p-6'>
        <section className='rounded-xl border border-slate-200 bg-gradient-to-r from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef] p-3 md:p-5'>
          <h3 className='mb-3 flex items-center gap-2 text-base font-bold text-ink'>
            <span className='flex h-6 w-6 items-center justify-center rounded-full bg-[#14666b] text-xs text-white md:h-7 md:w-7'>1</span>
            Lead
          </h3>
          <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
            <div>
              <label className={panelLabel}>Lead For</label>
              <PanelSelect value={draft.type} onChange={(v) => setDraft((d) => ({ ...d, type: v }))}>
                <option value=''>All types</option>
                {LEAD_TYPES.map((t) => <option key={t.value} value={t.value}>{t.value}</option>)}
              </PanelSelect>
            </div>
            <div>
              <label className={panelLabel}>Status</label>
              <PanelSelect value={draft.status} onChange={(v) => setDraft((d) => ({ ...d, status: v }))}>
                <option value=''>All statuses</option>
                {LEAD_STATUSES.map((st) => <option key={st.value} value={st.value}>{st.label}</option>)}
              </PanelSelect>
            </div>
            <div className='sm:col-span-2'>
              <label className={panelLabel}>Source</label>
              <PanelSelect value={draft.source} onChange={(v) => setDraft((d) => ({ ...d, source: v }))}>
                <option value=''>All sources</option>
                {SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
              </PanelSelect>
            </div>
          </div>
        </section>

        <section className='rounded-xl border border-slate-200 bg-gradient-to-r from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef] p-3 md:p-5'>
          <h3 className='mb-3 flex items-center gap-2 text-base font-bold text-ink'>
            <span className='flex h-6 w-6 items-center justify-center rounded-full bg-[#14666b] text-xs text-white md:h-7 md:w-7'>2</span>
            Lead Type &amp; Date
          </h3>
          <label className={panelLabel}>Lead Type</label>
          <div className='mb-4 flex flex-wrap gap-2'>
            {LEAD_TEMPS.map((t) => (
              <button key={t.value || 'all'} type='button' onClick={() => setDraft((d) => ({ ...d, priority: t.value }))} className={tempChip(draft.priority === t.value, t.active)}>
                {t.label}
              </button>
            ))}
          </div>
          <label className={panelLabel}>Created Date</label>
          <div className='grid grid-cols-2 gap-2'>
            <input type='date' value={draft.dateFrom} max={draft.dateTo || undefined} onChange={(e) => setDraft((d) => ({ ...d, dateFrom: e.target.value }))} className={panelInput} title='From' />
            <input type='date' value={draft.dateTo} min={draft.dateFrom || undefined} onChange={(e) => setDraft((d) => ({ ...d, dateTo: e.target.value }))} className={panelInput} title='To' />
          </div>
        </section>
      </div>

      <div className='flex flex-shrink-0 items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 p-3 md:p-4'>
        <button type='button' onClick={resetPanel} className='rounded-lg px-4 py-2 text-sm font-semibold text-rose-600 transition hover:bg-rose-50'>
          Reset
        </button>
        <button type='button' onClick={applyPanel} className='h-10 rounded-[11px] bg-[#14666b] px-6 text-[13px] font-medium text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition hover:bg-[#0f5559] md:px-8'>
          Apply Filters
        </button>
      </div>
    </div>
  )

  const RowMenu = ({ lead, ctx }) => {
    const key = `${ctx}:${lead._id}`
    return (
      <button
        type='button'
        data-lead-menu-btn
        onClick={(e) => { e.stopPropagation(); toggleMenu(e, key, lead) }}
        className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border bg-white shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-slate-300 hover:bg-slate-50 hover:text-ink ${menuFor?.key === key ? 'border-slate-300 bg-slate-50 text-ink' : 'border-slate-200 text-slate-500'}`}
        aria-label='Actions'
        aria-haspopup='menu'
        aria-expanded={menuFor?.key === key}
      >
        <svg className='h-5 w-5' fill='currentColor' viewBox='0 0 24 24'><circle cx='12' cy='5' r='1.8' /><circle cx='12' cy='12' r='1.8' /><circle cx='12' cy='19' r='1.8' /></svg>
      </button>
    )
  }

  const menuLead = menuFor?.lead
  const menuItems = menuLead ? [
    { label: 'View details', run: () => L.setDetailLead(menuLead) },
    L.canEdit && !isClosedStatus(menuLead.status) && { label: 'Log follow-up', run: () => L.openFollowUp(menuLead) },
    L.canEdit && { label: 'Edit lead', run: () => L.openEdit(menuLead) },
    L.canEdit && !isClosedStatus(menuLead.status) && { label: 'Mark converted', run: () => L.updateStatus(menuLead, 'converted') },
    L.canDelete && { label: 'Delete', run: () => L.handleDelete(menuLead), danger: true },
  ].filter(Boolean) : []

  const phoneText = (mobile) => (mobile ? `+91 ${mobile.replace(/(\d{5})(\d{5})/, '$1 $2')}` : '')

  // Follow-up views (the old tab row), chosen from the dropdown next to the heading
  const VIEWS = [{ key: 'all', label: 'All Leads' }, ...BUCKETS.map((b) => ({ key: b.key, label: b.long || b.label }))]
  const currentView = VIEWS.find((v) => v.key === L.bucket) || VIEWS[0]

  // Fitness-style cards: each has its own colour; the ones tied to a tab filter the table
  const statCards = [
    { ...stats[0], icon: Users, bucket: 'all', color: '#115e59', soft: '#e3f5ef', wave: '#c9ede1' },
    { ...stats[1], icon: UserPlus, bucket: 'new', color: '#1e40af', soft: '#e6effb', wave: '#cfe0f6' },
    { ...stats[2], icon: Clock, bucket: null, color: '#6d28d9', soft: '#eeeafb', wave: '#ddd5f6' },
    { ...stats[3], icon: CheckCircle2, bucket: 'converted', color: '#047857', soft: '#e3f5ec', wave: '#c8ecd8' },
  ]

  // The row menu in the table: the same actions as before (view has its own eye button)
  const rowActions = (lead) => [
    L.canEdit && !isClosedStatus(lead.status) && { key: 'follow', label: 'Log follow-up', icon: MessageSquarePlus, onClick: () => L.openFollowUp(lead) },
    L.canEdit && { key: 'edit', label: 'Edit lead', icon: Pencil, onClick: () => L.openEdit(lead) },
    L.canEdit && !isClosedStatus(lead.status) && { key: 'convert', label: 'Mark converted', icon: CheckCircle2, onClick: () => L.updateStatus(lead, 'converted') },
    L.canDelete && { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => L.handleDelete(lead), danger: true },
  ].filter(Boolean)

  const pagerBtn = 'flex h-10 min-w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40'

  // Bell alerts, shown by the sidebar's Notifications button
  const pageAlerts = [
    counts.overdue > 0 && { id: `lead-overdue-${counts.overdue}`, icon: AlarmClock, tone: 'danger', title: `${counts.overdue} follow-up${counts.overdue > 1 ? 's' : ''} overdue`, text: 'Call them first', onClick: () => L.setBucket('overdue') },
    counts.today > 0 && { id: `lead-today-${counts.today}`, icon: CalendarDays, title: `${counts.today} follow-up${counts.today > 1 ? 's' : ''} today`, text: 'Due today', onClick: () => L.setBucket('today') },
  ].filter(Boolean)
  usePageAlerts(pageAlerts, 'leads', 'count')

  return (
    <>
    <div className='relative isolate min-h-screen bg-canvas'>
      {/* Waves and navbar band: same teal as Fitness Records */}
      <PageWaves palette='teal' />
      <main className='mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8'>
        {/* Page heading, with Add New Lead on the right */}
        <div className='mb-5 flex flex-wrap items-center justify-between gap-4'>
          <div className='flex min-w-0 items-center gap-4'>
            <span className='relative flex h-[60px] w-[60px] shrink-0 items-center justify-center sm:h-16 sm:w-16'>
              <svg viewBox='0 0 64 64' aria-hidden='true' className='absolute inset-0 h-full w-full drop-shadow-[0_8px_14px_rgba(20,102,107,0.3)]'>
                <defs>
                  <linearGradient id='leadsHex' x1='0' y1='0' x2='1' y2='1'>
                    <stop offset='0' stopColor='#14666b' />
                    <stop offset='1' stopColor='#0f5559' />
                  </linearGradient>
                </defs>
                <path d='M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z' fill='url(#leadsHex)' />
              </svg>
              <LeadsIcon className='relative h-7 w-7 text-white sm:h-8 sm:w-8' strokeWidth={2.2} />
            </span>
            <div className='min-w-0'>
              <h1 className='text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]'>Lead Management</h1>
              <p className={`mt-0.5 text-sm sm:text-[17px] ${counts.overdue ? 'text-orange-600' : 'text-slate-600'}`}>
                {counts.overdue ? `${counts.overdue} follow-up${counts.overdue > 1 ? 's' : ''} overdue — call them first` : 'Track, follow up and convert your RTO leads'}
              </p>
            </div>
          </div>
          <label className='relative flex h-11 shrink-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-white/90 pl-3.5 pr-3 text-[15px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-10px_rgba(30,64,175,0.3)] transition hover:border-blue-200'>
            <CalendarDays aria-hidden='true' className='h-[18px] w-[18px] text-slate-700' />
            <span>{currentView.label}</span>
            <span className='rounded-full bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-600'>{counts[currentView.key] ?? 0}</span>
            <ChevronDown aria-hidden='true' className='h-4 w-4 text-slate-600' />
            <select
              aria-label='Follow-up view'
              value={L.bucket}
              onChange={(e) => L.setBucket(e.target.value)}
              className='absolute inset-0 cursor-pointer opacity-0'
            >
              {VIEWS.map((v) => <option key={v.key} value={v.key}>{v.label} ({counts[v.key] ?? 0})</option>)}
            </select>
          </label>
        </div>

        {/* Summary cards: Fitness card design. Click one to show that tab (click again for all) */}
        <div className='mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4'>
          {statCards.map((c) => {
            const CardIcon = c.icon
            const active = !!c.bucket && c.bucket !== 'all' && L.bucket === c.bucket
            const Tag = c.bucket ? 'button' : 'div'
            return (
              <Tag
                key={c.label}
                {...(c.bucket ? { type: 'button', 'aria-pressed': active, onClick: () => L.setBucket(active ? 'all' : c.bucket) } : {})}
                style={active ? { borderColor: c.color, boxShadow: `0 0 0 1px ${c.color}33, 0 10px 26px -16px rgba(30,41,90,0.3)` } : undefined}
                className={`group relative flex h-full min-h-[86px] items-center gap-4 overflow-hidden rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_26px_-18px_rgba(30,41,90,0.3)] transition duration-200 ${c.bucket ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_16px_30px_-18px_rgba(30,41,90,0.38)]' : ''}`}
              >
                {/* soft wave in the bottom-right corner */}
                <svg aria-hidden='true' viewBox='0 0 160 70' preserveAspectRatio='none' className='pointer-events-none absolute bottom-0 right-0 h-[62%] w-[58%]'>
                  <path d='M0 70 C 30 66, 45 40, 72 44 S 118 30, 132 14 S 152 2, 160 0 L160 70 Z' fill={c.wave} fillOpacity='0.55' />
                  <path d='M20 70 C 48 68, 66 52, 92 54 S 132 40, 160 22 L160 70 Z' fill={c.wave} fillOpacity='0.7' />
                </svg>
                <span className='relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl' style={{ backgroundColor: c.soft, color: c.color }}>
                  <CardIcon className='h-6 w-6' strokeWidth={2.2} />
                </span>
                <span className='relative min-w-0'>
                  <span className='block truncate text-sm font-semibold text-ink'>{c.label}</span>
                  <span className='mt-1 flex items-baseline gap-2 whitespace-nowrap'>
                    <span className='text-2xl font-bold leading-none tracking-tight text-ink'>{c.value}</span>
                    <span className={`truncate text-xs ${c.warn ? 'font-semibold text-orange-600' : 'text-slate-500'}`}>{c.note}</span>
                  </span>
                </span>
              </Tag>
            )
          })}
        </div>

        {/* Leads table: same card and toolbar as Fitness Records */}
        <div className='overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl'>
          <div className='border-b border-slate-100 bg-white px-4 py-3.5 sm:px-5'>
            <div className='flex flex-wrap items-center gap-2.5'>
              {/* Search (was in the top bar): name, phone or vehicle number */}
              <label className='group relative flex h-10 w-full min-w-0 items-center rounded-[11px] border border-[#b9dcd4] bg-[#eef6f4] shadow-[inset_0_1px_2px_rgba(15,85,89,0.06)] transition duration-150 hover:border-[#9fd8cb] hover:bg-[#e6f3ef] focus-within:border-[#14666b] focus-within:bg-[#e3f5ef] focus-within:ring-4 focus-within:ring-[#14666b]/15 sm:w-auto sm:min-w-[220px] sm:max-w-[400px] sm:flex-1'>
                <Search aria-hidden='true' className='pointer-events-none absolute left-3.5 h-4 w-4 text-[#14666b] transition group-hover:text-[#0f5559] group-focus-within:text-[#0f5559]' />
                <input
                  type='search'
                  value={L.search}
                  onChange={(e) => { const v = e.target.value; L.setSearch(v); setDraft((d) => ({ ...d, search: v })) }}
                  placeholder='Search by name, phone or vehicle number...'
                  aria-label='Search by name, phone or vehicle number'
                  className='h-full w-full min-w-0 rounded-[11px] bg-transparent pl-10 pr-3 text-[13px] font-medium text-ink placeholder:font-normal placeholder:text-slate-600 focus:outline-none [&::-webkit-search-cancel-button]:hidden'
                />
              </label>

              {L.canAdd && (
                <button
                  type='button'
                  onClick={L.openAdd}
                  className='flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] bg-[#14666b] px-4 text-[13px] font-medium text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition duration-150 hover:bg-[#0f5559] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/25 focus-visible:ring-offset-2'
                >
                  <Plus className='h-4 w-4' strokeWidth={2.4} />
                  Add New Lead
                </button>
              )}
              <button
                type='button'
                onClick={() => setShowFilters(true)}
                className={`flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] border px-3.5 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition duration-150 hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/25 ${panelFilterCount > 0 ? 'border-teal-300 bg-[#e3f5ef]' : 'border-slate-200 bg-white'}`}
              >
                <ListFilter className='h-4 w-4' strokeWidth={2.1} />
                Filters
                {panelFilterCount > 0 && (
                  <span className='inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#14666b] px-1 text-[10px] font-semibold text-white'>{panelFilterCount}</span>
                )}
              </button>
              {/* Lead type, grouped at the right end */}
              <div className='flex items-center gap-2 overflow-x-auto lg:ml-auto [&::-webkit-scrollbar]:hidden'>
                <span className='shrink-0 text-xs font-semibold text-slate-500'>Lead type</span>
                {LEAD_TEMPS.map((t) => (
                  <button
                    key={t.value || 'all'}
                    type='button'
                    onClick={() => { L.setFilter('priority', t.value); setDraft((d) => ({ ...d, priority: t.value })) }}
                    className={`shrink-0 cursor-pointer ${tempChip(L.filters.priority === t.value, t.active)}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {selected.size > 0 && (
            <div className='flex flex-wrap items-center gap-2 border-b border-teal-100 bg-[#e3f5ef] px-4 py-2.5 sm:px-5'>
              <span className='text-sm font-semibold text-[#0f5559]'>{selected.size} selected</span>
              {L.canEdit && (
                <div className='w-48'>
                  <PanelSelect value='' onChange={bulkStatus}>
                    <option value=''>Change status…</option>
                    {LEAD_STATUSES.map((st) => <option key={st.value} value={st.value}>{st.label}</option>)}
                  </PanelSelect>
                </div>
              )}
              {L.canDelete && (
                <button type='button' disabled={bulkBusy} onClick={bulkDelete} className='h-9 cursor-pointer rounded-[10px] border border-rose-200 bg-white px-3 text-sm font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50'>Delete</button>
              )}
              <button type='button' onClick={() => setSelected(new Set())} className='ml-auto cursor-pointer text-sm font-semibold text-[#14666b] hover:underline'>Clear</button>
            </div>
          )}

          {L.loading && leads.length === 0 ? (
            <div className='flex flex-col items-center gap-3 py-20'>
              <div className='h-9 w-9 animate-spin rounded-full border-4 border-[#14666b] border-r-transparent' />
              <p className='text-sm text-slate-400'>Loading leads…</p>
            </div>
          ) : leads.length === 0 ? (
            <div className='flex flex-col items-center gap-2 px-6 py-20 text-center'>
              <span className='flex h-14 w-14 items-center justify-center rounded-full bg-[#e3f5ef] text-[#14666b]'>
                <Icon d={ICON_PATHS.users} className='h-7 w-7' />
              </span>
              <p className='font-semibold text-ink'>{L.activeFilterCount ? 'No leads match these filters' : L.bucket === 'all' ? 'No leads yet' : 'No leads in this tab'}</p>
              <p className='text-sm text-slate-500'>{L.activeFilterCount ? 'Try removing some filters.' : 'Add a lead to start tracking follow-ups.'}</p>
              {(L.activeFilterCount > 0 || L.canAdd) && (
                <button
                  type='button'
                  onClick={L.activeFilterCount ? () => { setDraft(EMPTY_DRAFT); L.clearFilters() } : L.openAdd}
                  className='mt-2 h-10 cursor-pointer rounded-[11px] bg-[#14666b] px-5 text-[13px] font-medium text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] hover:bg-[#0f5559]'
                >
                  {L.activeFilterCount ? 'Reset filters' : '+ Add New Lead'}
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className='hidden overflow-x-auto lg:block'>
                <table className='w-full text-left'>
                  <thead>
                    <tr className='bg-[#eef2f8] text-xs font-bold uppercase tracking-wide text-ink 2xl:text-[13px]'>
                      {canBulk && (
                        <th className='w-10 py-4 pl-6 pr-2'>
                          <input type='checkbox' checked={allOnPageSelected} onChange={toggleAll} className='h-4 w-4 cursor-pointer rounded border-slate-300 accent-[#14666b]' aria-label='Select all on page' />
                        </th>
                      )}
                      <th className={`whitespace-nowrap py-4 pr-3 ${canBulk ? 'pl-3' : 'pl-6'}`}>Lead</th>
                      <th className='whitespace-nowrap px-3 py-4'>Lead For</th>
                      <th className='whitespace-nowrap px-3 py-4'>Status</th>
                      <th className='whitespace-nowrap px-3 py-4'>Next Follow-up</th>
                      <th className='whitespace-nowrap px-3 py-4'>Created</th>
                      <th className='px-3 py-4 pr-6 text-center'>Actions</th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-slate-100'>
                    {pageLeads.map((lead) => {
                      const created = formatCreated(lead.createdAt)
                      const isChecked = selected.has(lead._id)
                      return (
                        <tr key={lead._id} onClick={() => L.setDetailLead(lead)} className={`cursor-pointer transition-colors ${isChecked ? 'bg-[#e3f5ef]/60' : 'hover:bg-[#f6f9fd]'}`}>
                          {canBulk && (
                            <td className='py-4 pl-6 pr-2' onClick={(e) => e.stopPropagation()}>
                              <input type='checkbox' checked={isChecked} onChange={() => toggleOne(lead._id)} className='h-4 w-4 cursor-pointer rounded border-slate-300 accent-[#14666b]' aria-label={`Select ${lead.name}`} />
                            </td>
                          )}
                          <td className={`py-4 pr-3 ${canBulk ? 'pl-3' : 'pl-6'}`}>
                            <div className='flex items-center gap-3'>
                              <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${avatarColor(lead.name)}`}>{initials(lead.name)}</div>
                              <div className='min-w-0'>
                                <p className='max-w-[220px] truncate text-sm font-bold text-ink'>{lead.name}</p>
                                <p className='text-xs text-slate-500'>{phoneText(lead.mobile) || '—'}</p>
                              </div>
                            </div>
                          </td>
                          <td className='px-3 py-4'>
                            <p className='text-sm text-slate-700'>{lead.leadType || '—'}</p>
                            <div className='mt-1 flex flex-wrap items-center gap-1.5'>
                              {lead.vehicleNumber && <Plate value={lead.vehicleNumber} />}
                              {lead.source && (
                                <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${SOURCE_STYLES[lead.source] || SOURCE_STYLES.Other}`}>{lead.source}</span>
                              )}
                            </div>
                            <DocAlerts lead={lead} className='mt-1.5' />
                          </td>
                          <td className='px-3 py-4'><StatusTag status={lead.status} /></td>
                          <td className={`whitespace-nowrap px-3 py-4 text-xs font-semibold ${isClosedStatus(lead.status) ? 'text-slate-300' : followUpTone(lead.nextFollowUpDate)}`}>
                            {isClosedStatus(lead.status) ? '—' : followUpLabel(lead.nextFollowUpDate, lead.nextFollowUpTime)}
                          </td>
                          <td className='whitespace-nowrap px-3 py-4 text-xs text-slate-600'>
                            {created.date}<p className='text-slate-400'>{created.time}</p>
                          </td>
                          <td className='whitespace-nowrap py-4 pl-3 pr-6' onClick={(e) => e.stopPropagation()}>
                            <div className='flex items-center justify-center gap-1.5'>
                              <button
                                type='button'
                                onClick={() => L.setDetailLead(lead)}
                                title='View lead details'
                                aria-label='View lead details'
                                className='flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white text-blue-700 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-blue-200 hover:bg-blue-50'
                              >
                                <Eye className='h-[18px] w-[18px]' strokeWidth={2.2} />
                              </button>
                              <RowActionsMenu size='h-9 w-9' actions={rowActions(lead)} />
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <ul className='space-y-3 p-3 lg:hidden'>
                {pageLeads.map((lead) => (
                  <li key={lead._id} className='rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_26px_-18px_rgba(30,41,90,0.3)]'>
                    <button type='button' onClick={() => L.setDetailLead(lead)} className='block w-full rounded-t-xl p-3.5 text-left active:bg-[#f6f9fd]'>
                      <span className='flex items-start gap-3'>
                        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${avatarColor(lead.name)}`}>{initials(lead.name)}</span>
                        <span className='min-w-0 flex-1'>
                          <span className='flex items-start justify-between gap-2'>
                            <span className='truncate text-[15px] font-semibold text-ink'>{lead.name}</span>
                            <StatusTag status={lead.status} />
                          </span>
                          <span className='block text-xs text-slate-500'>{phoneText(lead.mobile)}</span>
                          <span className='mt-1.5 flex flex-wrap items-center gap-1.5'>
                            {lead.leadType && <span className='text-xs font-medium text-slate-700'>{lead.leadType}</span>}
                            {lead.vehicleNumber && <Plate value={lead.vehicleNumber} small />}
                            {lead.source && (
                              <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${SOURCE_STYLES[lead.source] || SOURCE_STYLES.Other}`}>{lead.source}</span>
                            )}
                          </span>
                          <DocAlerts lead={lead} className='mt-1.5' />
                        </span>
                      </span>
                    </button>
                    <div className='flex items-center justify-between gap-2 rounded-b-xl border-t border-slate-100 bg-gradient-to-r from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef] py-1.5 pl-3.5 pr-1.5'>
                      <span className={`min-w-0 truncate text-xs font-semibold ${isClosedStatus(lead.status) ? 'text-slate-400' : followUpTone(lead.nextFollowUpDate)}`}>
                        {isClosedStatus(lead.status) ? 'Closed' : followUpLabel(lead.nextFollowUpDate, lead.nextFollowUpTime)}
                      </span>
                      <span className='flex shrink-0 items-center gap-1'>
                        {lead.mobile && (
                          <a href={`tel:+91${lead.mobile}`} className='flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-[#e3f5ef] hover:text-[#14666b]' aria-label='Call'>
                            <Icon d={ICON_PATHS.phone} className='h-4 w-4' />
                          </a>
                        )}
                        {lead.mobile && (
                          <a href={`https://wa.me/91${lead.mobile}`} target='_blank' rel='noopener noreferrer' className='flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600' aria-label='WhatsApp'>
                            <Icon d={ICON_PATHS.chat} className='h-4 w-4' />
                          </a>
                        )}
                        <RowMenu lead={lead} ctx='card' />
                      </span>
                    </div>
                  </li>
                ))}
              </ul>

            </>
          )}
        </div>

        {/* Pagination */}
        {leads.length > 0 && (
          <div className='mt-4 flex flex-wrap items-center justify-between gap-3'>
            <p className='text-sm text-slate-600'>
              Showing {(page - 1) * PAGE_SIZE + 1} to {Math.min(page * PAGE_SIZE, leads.length)} of {leads.length} leads
            </p>
            {totalPages > 1 && (
              <nav aria-label='Pagination' className='flex items-center gap-2'>
                <button type='button' disabled={page === 1} onClick={() => setPage((p) => p - 1)} aria-label='Previous page' className={pagerBtn}>
                  <ChevronLeft className='h-4 w-4' />
                </button>
                {pageNumbers.map((n, i) => (n === '…' ? (
                  <span key={`gap-${i}`} className='px-1 text-slate-400'>...</span>
                ) : (
                  <button
                    key={n}
                    type='button'
                    onClick={() => setPage(n)}
                    aria-current={n === page ? 'page' : undefined}
                    className={`flex h-10 min-w-10 cursor-pointer items-center justify-center rounded-xl border px-3 text-sm font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition ${n === page ? 'border-[#14666b] bg-[#14666b] text-white shadow-[0_6px_14px_-8px_rgba(20,102,107,0.8)]' : 'border-slate-200 bg-white text-ink hover:bg-slate-50'}`}
                  >
                    {n}
                  </button>
                )))}
                <button type='button' disabled={page === totalPages} onClick={() => setPage((p) => p + 1)} aria-label='Next page' className={pagerBtn}>
                  <ChevronRight className='h-4 w-4' />
                </button>
              </nav>
            )}
          </div>
        )}
      </main>
    </div>
      {/* Popups sit outside the page layer so the sidebar can't cover them */}
      {showFilters && (
        <div className='fixed inset-0 z-[65] flex items-center justify-center bg-black/60 p-2 md:p-4' onClick={() => setShowFilters(false)}>
          {filtersPanel}
        </div>
      )}
      {/* Row actions menu: rendered on the body so the table and page edges can't cut it off */}
      {menuFor && createPortal(
        <div
          ref={menuRef}
          role='menu'
          style={menuFor.style}
          className='fixed z-[60] w-48 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-left shadow-xl'
        >
          {menuItems.map((item) => (
            <button
              key={item.label}
              type='button'
              role='menuitem'
              onClick={() => { setMenuFor(null); item.run() }}
              className={`block w-full px-3.5 py-2 text-left text-sm ${item.danger ? 'text-rose-600 hover:bg-rose-50' : 'text-slate-700 hover:bg-slate-50'}`}
            >
              {item.label}
            </button>
          ))}
        </div>,
        document.body
      )}
      <LeadModals leads={L} />
    </>
  )
}

export default Leads
