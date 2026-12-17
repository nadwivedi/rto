import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Search, SlidersHorizontal, Clock, CheckCircle2, AlertTriangle, ArrowRight, ChevronLeft, ChevronRight, Check, FileX2,
} from 'lucide-react'
import { formatVehicleNumber } from '../../utils/vehicleNoCheck'

const PAGE_SIZE = 5

const WA_TEXT = { sent: 'text-emerald-600', pending: 'text-amber-600', failed: 'text-rose-600' }

// "Due within" choices of the filter button (the list itself only holds the next 30 days)
const DUE_WITHIN = [
  { days: 30, label: 'Next 30 days' },
  { days: 15, label: 'Next 15 days' },
  { days: 7, label: 'Next 7 days' },
]

const statusOf = (days) => {
  if (days === null) return null
  if (days < 0) return { label: 'Expired', icon: AlertTriangle, cls: 'bg-rose-50 text-rose-600 ring-rose-100' }
  if (days <= 30) return { label: 'Expiring Soon', icon: Clock, cls: 'bg-orange-50 text-orange-600 ring-orange-100' }
  return { label: 'Active', icon: CheckCircle2, cls: 'bg-blue-50 text-blue-600 ring-blue-100' }
}

const remainingText = (days) => {
  if (days === null) return ''
  if (days < 0) return `Expired ${-days} day${days === -1 ? '' : 's'} ago`
  if (days === 0) return 'Expires today'
  return `${days} day${days === 1 ? '' : 's'} left`
}

// Page numbers with gaps: 1 … 4 5 6 … 12
const pageList = (page, pages) => {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  const out = [1]
  const from = Math.max(2, page - 1)
  const to = Math.min(pages - 1, page + 1)
  if (from > 2) out.push('…')
  for (let p = from; p <= to; p++) out.push(p)
  if (to < pages - 1) out.push('…')
  out.push(pages)
  return out
}

const StatusBadge = ({ days }) => {
  const s = statusOf(days)
  if (!s) return <span className='text-xs text-slate-400'>—</span>
  const Icon = s.icon
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${s.cls}`}>
      <Icon className='h-3.5 w-3.5' strokeWidth={2.2} />
      {s.label}
    </span>
  )
}

const DocIcon = ({ icon }) => {
  const Icon = icon
  return (
    <span className='flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-inset ring-blue-100'>
      <Icon className='h-[18px] w-[18px]' strokeWidth={2} />
    </span>
  )
}

/**
 * The dashboard's "Expiring Soon" list: search, document tabs, a due-within filter and pages of 5.
 * rows: [{ id, type, vehicleNumber, name, mobile, validTo, days, wa }] from the dashboard endpoint.
 */
const ExpiringSoon = ({ rows, types, typeByKey, loading, failed, hasData, onRetry }) => {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [dueWithin, setDueWithin] = useState(30)
  const [filterOpen, setFilterOpen] = useState(false)
  const [page, setPage] = useState(1)
  const filterRef = useRef(null)

  useEffect(() => {
    if (!filterOpen) return undefined
    const onDown = (e) => { if (filterRef.current && !filterRef.current.contains(e.target)) setFilterOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setFilterOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [filterOpen])

  const typeCounts = useMemo(() => rows.reduce((acc, r) => ({ ...acc, [r.type]: (acc[r.type] || 0) + 1 }), {}), [rows])

  const q = query.trim().toLowerCase()
  const qDigits = q.replace(/\s+/g, '')
  const filtered = useMemo(() => rows.filter((r) => {
    if (typeFilter !== 'all' && r.type !== typeFilter) return false
    if (dueWithin < 30 && (r.days === null || r.days > dueWithin)) return false
    if (!q) return true
    return [r.vehicleNumber, r.name, r.mobile].some((v) => {
      const s = String(v || '').toLowerCase()
      return s.includes(q) || s.replace(/\s+/g, '').includes(qDigits)
    })
  }), [rows, typeFilter, dueWithin, q, qDigits])

  // Back to the first page whenever what is shown changes
  useEffect(() => { setPage(1) }, [typeFilter, dueWithin, q])

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const current = Math.min(page, pages)
  const start = (current - 1) * PAGE_SIZE
  const pageRows = filtered.slice(start, start + PAGE_SIZE)

  const tabs = [{ key: 'all', label: 'All', count: rows.length }, ...types
    .map((t) => ({ key: t.key, label: t.label, count: typeCounts[t.key] || 0 }))
    .filter((t) => t.count > 0)]

  const filtering = q || typeFilter !== 'all' || dueWithin < 30
  const open = (r) => navigate(typeByKey[r.type]?.path || '/')

  return (
    <section className='order-2 self-start overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-16px_rgba(15,23,42,0.18)] xl:order-1'>
      {/* Header */}
      <div className='px-4 pb-3 pt-4 md:px-6'>
        <div className='flex flex-col gap-4 md:flex-row md:items-center md:justify-between'>
          <div className='flex items-center gap-3'>
            <span className='flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-inset ring-blue-100'>
              <Clock className='h-5 w-5' strokeWidth={2.2} />
            </span>
            <div>
              <h2 className='text-[17px] font-bold leading-tight text-ink'>Expiring Soon</h2>
              <p className='mt-0.5 text-[13px] text-slate-500'>Documents running out in the next 30 days</p>
            </div>
          </div>

          <div className='flex items-center gap-2'>
            <label className='relative block min-w-0 flex-1 md:w-72 md:flex-none'>
              <Search className='pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400' />
              <input
                type='search'
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder='Search vehicle, name or mobile'
                className='h-10 w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-500/10'
              />
            </label>

            <div ref={filterRef} className='relative'>
              <button
                type='button'
                onClick={() => setFilterOpen((o) => !o)}
                className={`relative flex h-10 w-10 items-center justify-center rounded-xl border transition ${dueWithin < 30 ? 'border-blue-200 bg-blue-50 text-blue-600' : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-700'}`}
                aria-haspopup='true'
                aria-expanded={filterOpen}
                aria-label='Filter by due date'
                title='Filter'
              >
                <SlidersHorizontal className='h-4 w-4' />
                {dueWithin < 30 && <span className='absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-blue-600 ring-2 ring-white' />}
              </button>
              {filterOpen && (
                <div className='absolute right-0 top-[calc(100%+8px)] z-30 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_16px_32px_-12px_rgba(15,23,42,0.25)]'>
                  <p className='px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400'>Due within</p>
                  {DUE_WITHIN.map((o) => (
                    <button
                      key={o.days}
                      type='button'
                      onClick={() => { setDueWithin(o.days); setFilterOpen(false) }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition ${dueWithin === o.days ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-50'}`}
                    >
                      {o.label}
                      {dueWithin === o.days && <Check className='h-4 w-4' />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Document tabs */}
        <div className='-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-0.5 md:-mx-6 md:px-6 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]'>
          {tabs.map((t) => {
            const active = typeFilter === t.key
            return (
              <button
                key={t.key}
                type='button'
                onClick={() => setTypeFilter(t.key)}
                aria-pressed={active}
                className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-[13px] font-semibold transition ${active ? 'bg-brand text-white shadow-[0_4px_12px_-4px_rgba(11,63,168,0.55)]' : 'bg-[#eef3fc] text-slate-700 hover:bg-[#e2eafa]'}`}
              >
                {t.label} ({t.count})
              </button>
            )
          })}
        </div>
      </div>

      {loading && !hasData ? (
        <div className='flex flex-col items-center gap-3 border-t border-slate-100 py-16'>
          <div className='h-9 w-9 animate-spin rounded-full border-4 border-brand border-r-transparent' />
          <p className='text-sm text-slate-400'>Loading documents…</p>
        </div>
      ) : failed && !hasData ? (
        <div className='flex flex-col items-center gap-3 border-t border-slate-100 px-6 py-16 text-center'>
          <p className='font-semibold text-slate-800'>Could not load the dashboard</p>
          <button type='button' onClick={onRetry} className='rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark'>Try again</button>
        </div>
      ) : filtered.length === 0 ? (
        <div className='flex flex-col items-center gap-2 border-t border-slate-100 px-6 py-16 text-center'>
          <span className={`flex h-14 w-14 items-center justify-center rounded-full ${filtering ? 'bg-slate-100 text-slate-400' : 'bg-emerald-50 text-emerald-600'}`}>
            {filtering ? <FileX2 className='h-7 w-7' /> : <CheckCircle2 className='h-7 w-7' />}
          </span>
          <p className='font-semibold text-slate-800'>{filtering ? 'No matching documents' : 'Nothing expiring soon'}</p>
          <p className='text-sm text-slate-500'>{filtering ? 'Try a different search or filter.' : 'You are all caught up.'}</p>
        </div>
      ) : (
        <>
          {/* Table (tablet and up) */}
          <div className='hidden overflow-x-auto md:block'>
            <table className='w-full min-w-[640px] text-left'>
              <thead>
                <tr className='border-y border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500'>
                  <th className='py-2.5 pl-5 pr-3 2xl:pl-6'>Document</th>
                  <th className='px-3 py-2.5'>Owner &amp; Vehicle</th>
                  <th className='px-3 py-2.5'>Valid To</th>
                  <th className='px-3 py-2.5'>Status</th>
                  <th className='py-2.5 pl-2 pr-5 text-right 2xl:pr-6'>Action</th>
                </tr>
              </thead>
              <tbody className='divide-y divide-slate-100'>
                {pageRows.map((r) => {
                  const t = typeByKey[r.type]
                  return (
                    <tr key={r.id} onClick={() => open(r)} className='cursor-pointer transition hover:bg-blue-50/40'>
                      <td className='py-2.5 pl-5 pr-3 2xl:pl-6'>
                        <div className='flex items-center gap-3'>
                          <DocIcon icon={t.icon} />
                          <span className='min-w-0'>
                            <span className='block whitespace-nowrap text-sm font-semibold text-slate-800'>{t.label}</span>
                            <span className='block whitespace-nowrap text-[11px] text-slate-400'>
                              WhatsApp: <span className={`capitalize ${WA_TEXT[r.wa] || ''}`}>{r.wa || 'not sent'}</span>
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className='px-3 py-2.5'>
                        <p className='max-w-[190px] truncate text-sm font-bold text-slate-800' title={r.name}>{r.name || '—'}</p>
                        <p className='mt-0.5 whitespace-nowrap text-xs font-medium tracking-wide text-slate-500'>{formatVehicleNumber(r.vehicleNumber) || '—'}</p>
                      </td>
                      <td className='px-3 py-2.5'>
                        <p className='whitespace-nowrap text-sm font-semibold text-slate-800'>{r.validTo || '—'}</p>
                        <p className='mt-0.5 whitespace-nowrap text-xs font-semibold text-rose-600'>{remainingText(r.days)}</p>
                      </td>
                      <td className='px-3 py-2.5'><StatusBadge days={r.days} /></td>
                      <td className='py-2.5 pl-2 pr-5 text-right 2xl:pr-6'>
                        <button
                          type='button'
                          onClick={(e) => { e.stopPropagation(); open(r) }}
                          className='inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700'
                        >
                          View <ArrowRight className='h-3.5 w-3.5' />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Cards (phones) */}
          <ul className='divide-y divide-slate-100 border-t border-slate-100 md:hidden'>
            {pageRows.map((r) => {
              const t = typeByKey[r.type]
              return (
                <li key={r.id}>
                  <button type='button' onClick={() => open(r)} className='flex w-full items-start gap-3 px-4 py-3 text-left active:bg-slate-50'>
                    <DocIcon icon={t.icon} />
                    <span className='min-w-0 flex-1'>
                      <span className='flex items-start justify-between gap-2'>
                        <span className='min-w-0'>
                          <span className='block truncate text-sm font-bold text-slate-800'>{r.name || '—'}</span>
                          <span className='block whitespace-nowrap text-xs font-medium tracking-wide text-slate-500'>{formatVehicleNumber(r.vehicleNumber)}</span>
                        </span>
                        <span className='shrink-0 text-right'>
                          <span className='block text-xs font-semibold text-slate-700'>{r.validTo}</span>
                          <span className='block text-[11px] font-semibold text-rose-600'>{remainingText(r.days)}</span>
                        </span>
                      </span>
                      <span className='mt-2 flex items-center justify-between gap-2'>
                        <span className='flex min-w-0 items-center gap-2'>
                          <span className='truncate text-xs font-medium text-slate-500'>{t.label}</span>
                          <StatusBadge days={r.days} />
                        </span>
                        <span className='inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-blue-700'>
                          View <ArrowRight className='h-3.5 w-3.5' />
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>

          {/* Pagination */}
          <div className='flex flex-col items-center gap-3 border-t border-slate-100 px-4 py-3.5 sm:flex-row sm:justify-between md:px-6'>
            <p className='text-[13px] text-slate-500'>
              Showing <span className='font-semibold text-slate-700'>{start + 1}</span> to{' '}
              <span className='font-semibold text-slate-700'>{start + pageRows.length}</span> of{' '}
              <span className='font-semibold text-slate-700'>{filtered.length}</span> records
            </p>
            <nav className='flex items-center gap-1' aria-label='Pages'>
              <button
                type='button'
                onClick={() => setPage(current - 1)}
                disabled={current === 1}
                className='inline-flex h-9 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-slate-600 transition hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-40'
              >
                <ChevronLeft className='h-4 w-4' /> <span className='hidden sm:inline'>Previous</span>
              </button>
              {pageList(current, pages).map((p, i) => (p === '…' ? (
                <span key={`gap-${i}`} className='w-6 text-center text-sm text-slate-400'>…</span>
              ) : (
                <button
                  key={p}
                  type='button'
                  onClick={() => setPage(p)}
                  aria-current={p === current ? 'page' : undefined}
                  className={`h-9 w-9 rounded-full text-[13px] font-semibold transition ${p === current ? 'bg-brand text-white shadow-[0_4px_12px_-4px_rgba(11,63,168,0.6)]' : 'text-slate-600 hover:bg-slate-100'}`}
                >
                  {p}
                </button>
              )))}
              <button
                type='button'
                onClick={() => setPage(current + 1)}
                disabled={current === pages}
                className='inline-flex h-9 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-slate-600 transition hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-40'
              >
                <span className='hidden sm:inline'>Next</span> <ChevronRight className='h-4 w-4' />
              </button>
            </nav>
          </div>
        </>
      )}
    </section>
  )
}

export default ExpiringSoon
