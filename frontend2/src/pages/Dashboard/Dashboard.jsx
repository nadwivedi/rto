import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import axios from 'axios'
import {
  Search, ShieldCheck, BadgeCheck, Landmark, Wind, MapPin, Globe2, FileText, Bus, Timer, Truck,
  IdCard, ArrowLeftRight, FileCheck2, RefreshCw, FileSignature, Car, Users, ClipboardCheck,
  CheckCircle2, Clock, AlertTriangle, Layers, ChevronRight, MessageCircle, RotateCw, Bookmark, ExternalLink,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { parseDate } from '../../utils/dateFormatter'
import { canSee } from '../../layout/navConfig'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

// One entry per document the dashboard endpoint reports on
const DOC_TYPES = [
  { key: 'insurance', label: 'Insurance', path: '/insurance', icon: ShieldCheck, tile: 'bg-blue-50 text-blue-700 ring-blue-100', name: 'policyHolderName', to: 'validTo' },
  { key: 'insuranceThirdParty', label: 'Insurance (TP)', path: '/insurance', icon: ShieldCheck, tile: 'bg-sky-50 text-sky-700 ring-sky-100', name: 'policyHolderName', to: 'thirdPartyValidTo', listOnly: true },
  { key: 'fitness', label: 'Fitness', path: '/fitness', icon: BadgeCheck, tile: 'bg-rose-50 text-rose-700 ring-rose-100', name: 'ownerName', to: 'validTo' },
  { key: 'tax', label: 'Road Tax', path: '/tax', icon: Landmark, tile: 'bg-emerald-50 text-emerald-700 ring-emerald-100', name: 'ownerName', to: 'taxTo' },
  { key: 'puc', label: 'PUC', path: '/puc', icon: Wind, tile: 'bg-amber-50 text-amber-700 ring-amber-100', name: 'ownerName', to: 'validTo' },
  { key: 'gps', label: 'GPS', path: '/gps', icon: MapPin, tile: 'bg-indigo-50 text-indigo-700 ring-indigo-100', name: 'ownerName', to: 'validTo' },
  { key: 'nationalPermit', label: 'National Permit', path: '/national-permit', icon: Globe2, tile: 'bg-teal-50 text-teal-700 ring-teal-100', name: 'permitHolder', to: 'partAValidTo' },
  { key: 'cgPermit', label: 'State Permit', path: '/state-permit', icon: FileText, tile: 'bg-violet-50 text-violet-700 ring-violet-100', name: 'permitHolder', to: 'validTo' },
  { key: 'busPermit', label: 'Bus Permit', path: '/bus-permit', icon: Bus, tile: 'bg-orange-50 text-orange-700 ring-orange-100', name: 'permitHolder', to: 'validTo' },
  { key: 'temporaryPermit', label: 'Temp Permit', path: '/temporary-permit', icon: Timer, tile: 'bg-cyan-50 text-cyan-700 ring-cyan-100', name: 'permitHolder', to: 'validTo' },
  { key: 'temporaryPermitOtherState', label: 'Temp Permit (Other State)', path: '/temporary-permit-other-state', icon: Truck, tile: 'bg-slate-100 text-slate-700 ring-slate-200', name: 'permitHolder', to: 'validTo' },
]
const TYPE_BY_KEY = Object.fromEntries(DOC_TYPES.map((t) => [t.key, t]))

const QUICK_ACTIONS = [
  { name: 'Order Book', path: '/order-book', icon: ClipboardCheck, tone: 'text-brand bg-brand-soft' },
  { name: 'Register Vehicle', path: '/vehicle-registration', icon: Car, tone: 'text-blue-700 bg-blue-50' },
  { name: 'Driving Licence', path: '/driving', icon: IdCard, tone: 'text-indigo-700 bg-indigo-50' },
  { name: 'Vehicle Transfer', path: '/vehicle-transfer', icon: ArrowLeftRight, tone: 'text-orange-700 bg-orange-50' },
  { name: 'NOC', path: '/noc', icon: FileCheck2, tone: 'text-emerald-700 bg-emerald-50' },
  { name: 'RC Renewal', path: '/registration-renewal', icon: RefreshCw, tone: 'text-violet-700 bg-violet-50' },
  { name: 'HPA / HPT', path: '/hpa-hpt', icon: FileSignature, tone: 'text-rose-700 bg-rose-50' },
  { name: 'Party', path: '/party', icon: Users, tone: 'text-slate-700 bg-slate-100' },
]

const daysUntil = (dateStr) => {
  const d = parseDate(dateStr)
  if (!d || Number.isNaN(d.getTime())) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  d.setHours(0, 0, 0, 0)
  return Math.round((d.getTime() - today.getTime()) / 86400000)
}

const dueText = (days) => {
  if (days === null) return { text: '—', cls: 'text-slate-400' }
  if (days < 0) return { text: `Expired ${-days}d ago`, cls: 'text-rose-600' }
  if (days === 0) return { text: 'Expires today', cls: 'text-rose-600' }
  return { text: `In ${days} day${days === 1 ? '' : 's'}`, cls: days <= 7 ? 'text-amber-600' : 'text-emerald-600' }
}

const greeting = () => {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

const WA_BADGE = {
  sent: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  pending: 'bg-amber-50 text-amber-700 ring-amber-200',
  failed: 'bg-rose-50 text-rose-700 ring-rose-200',
}

export const Plate = ({ number, small }) => (
  <span className={`inline-block rounded-md border-2 border-slate-800 bg-amber-300 font-mono font-bold tracking-widest text-slate-900 ${small ? 'px-1.5 text-[11px]' : 'px-2 py-0.5 text-xs'}`}>
    {number || '—'}
  </span>
)

const Dashboard = () => {
  const navigate = useNavigate()
  const { user } = useAuth()
  const isStaff = user?.type === 'staff'

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [typeFilter, setTypeFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [rcNumber, setRcNumber] = useState('')
  const [waConnected, setWaConnected] = useState(true)
  const [bookmarks, setBookmarks] = useState([])

  const load = useCallback(async () => {
    setLoading(true)
    setFailed(false)
    try {
      const res = await axios.get(`${API_URL}/api/dashboard`, { withCredentials: true })
      if (res.data?.success) setData(res.data.data)
      else setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    axios.get(`${API_URL}/api/bookmarks`, { withCredentials: true })
      .then((res) => { if (res.data?.success) setBookmarks(res.data.data || []) })
      .catch(() => {})
  }, [])

  const hostOf = (url) => {
    try { return new URL(url).hostname } catch { return '' }
  }

  // WhatsApp only connects while sending, so "connected" means the login is linked
  useEffect(() => {
    if (isStaff) return undefined
    const check = async () => {
      try {
        const res = await axios.get(`${API_URL}/api/whatsapp/status`, { withCredentials: true })
        const s = res.data || {}
        setWaConnected(s.status === 'authenticated' || (!!s.hasSavedSession && s.status !== 'needs_qr'))
      } catch { /* keep the last known state */ }
    }
    check()
    const t = setInterval(check, 30000)
    return () => clearInterval(t)
  }, [isStaff])

  const visibleTypes = useMemo(() => DOC_TYPES.filter((t) => canSee({ path: t.path }, user)), [user])

  const perType = useMemo(() => {
    const stats = data?.statistics || {}
    return visibleTypes.filter((t) => !t.listOnly).map((t) => {
      const s = stats[t.key] || {}
      if (t.key === 'nationalPermit') {
        return { ...t, total: s.total || 0, active: 0, expiringSoon: (s.partAExpiringSoon || 0) + (s.partBExpiringSoon || 0), expired: 0 }
      }
      return { ...t, total: s.total || 0, active: s.active || 0, expiringSoon: s.expiringSoon || 0, expired: s.expired || 0 }
    })
  }, [data, visibleTypes])

  const totals = useMemo(() => perType.reduce((acc, t) => ({
    total: acc.total + t.total,
    active: acc.active + t.active,
    expiringSoon: acc.expiringSoon + t.expiringSoon,
    expired: acc.expired + t.expired,
  }), { total: 0, active: 0, expiringSoon: 0, expired: 0 }), [perType])

  const rows = useMemo(() => {
    const records = data?.expiringRecords || {}
    const out = []
    visibleTypes.forEach((t) => {
      (records[t.key] || []).forEach((rec) => {
        let validTo = rec[t.to] || ''
        if (t.key === 'nationalPermit') {
          // Show whichever part is the one running out
          validTo = rec.partAStatus === 'expiring_soon' ? rec.partAValidTo : rec.partBValidTo
        }
        out.push({
          id: `${t.key}-${rec._id}`,
          type: t.key,
          vehicleNumber: rec.vehicleNumber || rec.vehicleNo || '',
          name: rec[t.name] || rec.ownerName || rec.name || '',
          mobile: rec.mobileNumber || '',
          validTo,
          days: daysUntil(validTo),
          wa: rec.whatsappLog?.status || null,
        })
      })
    })
    return out.sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999))
  }, [data, visibleTypes])

  const typeCounts = useMemo(() => rows.reduce((acc, r) => ({ ...acc, [r.type]: (acc[r.type] || 0) + 1 }), {}), [rows])

  const q = query.trim().toLowerCase()
  const visibleRows = rows.filter((r) => {
    if (typeFilter !== 'all' && r.type !== typeFilter) return false
    if (!q) return true
    return [r.vehicleNumber, r.name, r.mobile].some((v) => String(v).toLowerCase().includes(q))
  })

  const canRc = canSee({ path: '/vehicle-details', feature: 'rcDetails' }, user)
  const quickActions = QUICK_ACTIONS.filter((a) => canSee({ path: a.path }, user))

  const submitRc = (e) => {
    e.preventDefault()
    const vno = rcNumber.replace(/[\s-]/g, '').toUpperCase()
    navigate(vno ? `/vehicle-details?number=${encodeURIComponent(vno)}` : '/vehicle-details')
  }

  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

  const STAT_TILES = [
    { label: 'Total records', value: totals.total, icon: Layers, tone: 'from-slate-50 to-white border-slate-200', iconBg: 'bg-slate-700', valueCls: 'text-slate-800' },
    { label: 'Active', value: totals.active, icon: CheckCircle2, tone: 'from-emerald-50 to-teal-50 border-emerald-200', iconBg: 'bg-emerald-600', valueCls: 'text-emerald-700' },
    { label: 'Expiring in 30 days', value: totals.expiringSoon, icon: Clock, tone: 'from-amber-50 to-orange-50 border-amber-200', iconBg: 'bg-amber-500', valueCls: 'text-amber-700' },
    { label: 'Expired', value: totals.expired, icon: AlertTriangle, tone: 'from-rose-50 to-pink-50 border-rose-200', iconBg: 'bg-rose-600', valueCls: 'text-rose-700' },
  ]

  return (
    <div className='min-h-screen bg-canvas'>
      <main className='mx-auto max-w-[1400px] space-y-5 px-3 py-4 sm:px-5 md:py-6 lg:px-8'>
        {/* Greeting */}
        <section className='flex flex-col gap-3 md:flex-row md:items-end md:justify-between'>
          <div>
            <p className='text-xs font-medium text-slate-500'>{today}</p>
            <h1 className='text-xl font-bold tracking-tight text-ink md:text-2xl'>
              {greeting()}, {user?.name?.split(' ')[0] || 'there'}
            </h1>
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            {!isStaff && (
              <Link
                to='/whatsapp'
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition ${waConnected ? 'bg-emerald-50 text-emerald-700 ring-emerald-200 hover:bg-emerald-100' : 'animate-pulse bg-rose-50 text-rose-700 ring-rose-200 hover:bg-rose-100'}`}
              >
                <MessageCircle className='h-3.5 w-3.5' />
                {waConnected ? 'WhatsApp connected' : 'WhatsApp not connected — tap to connect'}
              </Link>
            )}
            <button
              type='button'
              onClick={load}
              className='inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-slate-300 hover:text-slate-800'
            >
              <RotateCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </section>

        {/* RC lookup hero */}
        {canRc && (
          <section className='relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-dark via-brand to-blue-600 p-4 text-white shadow-lg shadow-brand/20 md:p-6'>
            <div className='absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10' />
            <div className='absolute -bottom-12 right-24 h-32 w-32 rounded-full bg-white/5' />
            <div className='relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between'>
              <div>
                <h2 className='text-lg font-bold md:text-xl'>Vehicle RC lookup</h2>
                <p className='text-sm text-blue-100'>Owner, insurance, fitness, tax, PUC and permit details from the vehicle number.</p>
              </div>
              <form onSubmit={submitRc} className='flex w-full gap-2 md:w-auto'>
                <input
                  value={rcNumber}
                  onChange={(e) => setRcNumber(e.target.value.toUpperCase())}
                  placeholder='CG04AB1234'
                  maxLength={19}
                  className='min-w-0 flex-1 rounded-xl border-2 border-slate-900 bg-amber-300 px-3 py-2.5 text-center font-mono text-base font-bold tracking-[0.2em] text-slate-900 outline-none placeholder:text-slate-700/50 focus:ring-4 focus:ring-white/30 md:w-64'
                />
                <button type='submit' className='inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-brand shadow-sm transition hover:bg-blue-50'>
                  <Search className='h-4 w-4' />
                  <span className='hidden sm:inline'>Search</span>
                </button>
              </form>
            </div>
          </section>
        )}

        {/* Totals */}
        <section className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
          {STAT_TILES.map((s) => {
            const Icon = s.icon
            return (
              <div key={s.label} className={`flex items-center gap-3 rounded-2xl border bg-gradient-to-br p-3.5 md:p-4 ${s.tone}`}>
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm ${s.iconBg}`}>
                  <Icon className='h-5 w-5' />
                </span>
                <div className='min-w-0'>
                  <p className={`text-xl font-bold leading-tight md:text-2xl ${s.valueCls}`}>{loading && !data ? '…' : s.value.toLocaleString('en-IN')}</p>
                  <p className='truncate text-xs font-medium text-slate-500'>{s.label}</p>
                </div>
              </div>
            )
          })}
        </section>

        <div className='grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]'>
          {/* Expiring list */}
          <section className='order-2 overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200 xl:order-1'>
            <div className='border-b border-slate-100 px-4 py-3.5 md:px-5'>
              <div className='flex flex-col gap-3 md:flex-row md:items-center md:justify-between'>
                <div>
                  <h2 className='font-bold text-ink'>Expiring soon</h2>
                  <p className='text-xs text-slate-500'>Documents running out in the next 30 days</p>
                </div>
                <label className='relative block md:w-72'>
                  <Search className='pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400' />
                  <input
                    type='search'
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder='Search vehicle, name or mobile'
                    className='w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/10'
                  />
                </label>
              </div>
              <div className='mt-3 flex gap-2 overflow-x-auto [&::-webkit-scrollbar]:hidden'>
                {[{ key: 'all', label: 'All' }, ...visibleTypes].map((t) => {
                  const count = t.key === 'all' ? rows.length : typeCounts[t.key] || 0
                  if (t.key !== 'all' && count === 0) return null
                  const active = typeFilter === t.key
                  return (
                    <button
                      key={t.key}
                      type='button'
                      onClick={() => setTypeFilter(t.key)}
                      className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition ${active ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}`}
                    >
                      {t.label} <span className={active ? 'text-slate-300' : 'text-slate-400'}>{count}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {loading && !data ? (
              <div className='flex flex-col items-center gap-3 py-16'>
                <div className='h-9 w-9 animate-spin rounded-full border-4 border-brand border-r-transparent' />
                <p className='text-sm text-slate-400'>Loading documents…</p>
              </div>
            ) : failed && !data ? (
              <div className='flex flex-col items-center gap-3 px-6 py-16 text-center'>
                <p className='font-semibold text-slate-800'>Could not load the dashboard</p>
                <button type='button' onClick={load} className='rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark'>Try again</button>
              </div>
            ) : visibleRows.length === 0 ? (
              <div className='flex flex-col items-center gap-2 px-6 py-16 text-center'>
                <span className='flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600'>
                  <CheckCircle2 className='h-7 w-7' />
                </span>
                <p className='font-semibold text-slate-800'>{q || typeFilter !== 'all' ? 'No matching documents' : 'Nothing expiring soon'}</p>
                <p className='text-sm text-slate-500'>{q || typeFilter !== 'all' ? 'Try a different search or filter.' : 'You are all caught up.'}</p>
              </div>
            ) : (
              <>
                <table className='hidden w-full text-left md:table'>
                  <thead>
                    <tr className='bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500'>
                      <th className='px-5 py-2.5'>Document</th>
                      <th className='px-5 py-2.5'>Owner &amp; Vehicle</th>
                      <th className='px-5 py-2.5'>Valid to</th>
                      <th className='px-5 py-2.5'>WhatsApp</th>
                      <th className='px-5 py-2.5' />
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-slate-100'>
                    {visibleRows.map((r) => {
                      const t = TYPE_BY_KEY[r.type]
                      const Icon = t.icon
                      const due = dueText(r.days)
                      return (
                        <tr key={r.id} onClick={() => navigate(t.path)} className='cursor-pointer transition hover:bg-slate-50'>
                          <td className='px-5 py-3'>
                            <div className='flex items-center gap-3'>
                              <span className={`flex h-9 w-9 items-center justify-center rounded-lg ring-1 ring-inset ${t.tile}`}>
                                <Icon className='h-5 w-5' />
                              </span>
                              <span className='text-sm font-semibold text-slate-800'>{t.label}</span>
                            </div>
                          </td>
                          <td className='px-5 py-3'>
                            <p className='mb-1 max-w-[260px] truncate text-sm font-semibold text-slate-800' title={r.name}>{r.name || '—'}</p>
                            <Plate number={r.vehicleNumber} />
                          </td>
                          <td className='px-5 py-3'>
                            <p className='text-sm font-semibold text-slate-800'>{r.validTo || '—'}</p>
                            <p className={`text-xs font-semibold ${due.cls}`}>{due.text}</p>
                          </td>
                          <td className='px-5 py-3'>
                            <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ring-1 ${WA_BADGE[r.wa] || 'bg-slate-50 text-slate-500 ring-slate-200'}`}>
                              {r.wa || 'Not sent'}
                            </span>
                          </td>
                          <td className='px-5 py-3 text-right'>
                            <span className='inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm'>
                              Open <ChevronRight className='h-3.5 w-3.5' />
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>

                <ul className='divide-y divide-slate-100 md:hidden'>
                  {visibleRows.map((r) => {
                    const t = TYPE_BY_KEY[r.type]
                    const Icon = t.icon
                    const due = dueText(r.days)
                    return (
                      <li key={r.id}>
                        <button type='button' onClick={() => navigate(t.path)} className='flex w-full items-center gap-3 px-4 py-3 text-left active:bg-slate-50'>
                          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${t.tile}`}>
                            <Icon className='h-5 w-5' />
                          </span>
                          <span className='min-w-0 flex-1'>
                            <span className='mb-0.5 block truncate text-sm font-semibold text-slate-800'>{r.name || '—'}</span>
                            <Plate number={r.vehicleNumber} small />
                            <span className='block text-xs text-slate-500'>{t.label}</span>
                          </span>
                          <span className='shrink-0 text-right'>
                            <span className='block text-xs font-semibold text-slate-700'>{r.validTo}</span>
                            <span className={`block text-[11px] font-semibold ${due.cls}`}>{due.text}</span>
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>

                <p className='border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500 md:px-5'>
                  Showing {visibleRows.length} of {rows.length} expiring documents
                </p>
              </>
            )}
          </section>

          {/* Right column: per-document counts and quick actions */}
          <aside className='order-1 space-y-5 xl:order-2'>
            <section className='rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200'>
              <h2 className='mb-3 font-bold text-ink'>Documents</h2>
              <div className='grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-1'>
                {perType.map((t) => {
                  const Icon = t.icon
                  return (
                    <Link key={t.key} to={t.path} className='group flex items-center gap-2.5 rounded-xl border border-slate-100 p-2 transition hover:border-slate-200 hover:bg-slate-50'>
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${t.tile}`}>
                        <Icon className='h-4 w-4' />
                      </span>
                      <span className='min-w-0 flex-1'>
                        <span className='block truncate text-[13px] font-semibold text-slate-800'>{t.label}</span>
                        <span className='block text-[11px] text-slate-400'>{t.total} total</span>
                      </span>
                      <span className='flex shrink-0 flex-col items-end gap-0.5 text-[10px] font-bold'>
                        {t.expiringSoon > 0 && <span className='rounded bg-amber-100 px-1.5 text-amber-700'>{t.expiringSoon} soon</span>}
                        {t.expired > 0 && <span className='rounded bg-rose-100 px-1.5 text-rose-700'>{t.expired} expired</span>}
                      </span>
                    </Link>
                  )
                })}
              </div>
            </section>

            <section className='rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200'>
              <div className='mb-3 flex items-center justify-between'>
                <h2 className='font-bold text-ink'>Quick links</h2>
                <Link to='/quick-links' className='text-xs font-semibold text-brand hover:underline'>Manage</Link>
              </div>
              {bookmarks.length === 0 ? (
                <Link to='/quick-links' className='flex items-center gap-2 rounded-xl border border-dashed border-slate-300 p-3 text-xs font-medium text-slate-500 hover:border-brand hover:text-brand'>
                  <Bookmark className='h-4 w-4' />
                  Save websites you open daily (Vahan, Sarthi, insurance portals)
                </Link>
              ) : (
                <div className='flex flex-wrap gap-1.5'>
                  {bookmarks.map((bm) => (
                    <a
                      key={bm._id}
                      href={bm.url}
                      target='_blank'
                      rel='noreferrer'
                      className='inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-brand-soft hover:text-brand'
                    >
                      {hostOf(bm.url) && (
                        <img src={`https://www.google.com/s2/favicons?domain=${hostOf(bm.url)}&sz=32`} alt='' onError={(e) => { e.currentTarget.style.display = 'none' }} className='h-4 w-4' />
                      )}
                      {bm.name}
                      <ExternalLink className='h-3 w-3 opacity-40' />
                    </a>
                  ))}
                </div>
              )}
            </section>

            {quickActions.length > 0 && (
              <section className='rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200'>
                <h2 className='mb-3 font-bold text-ink'>Quick actions</h2>
                <div className='grid grid-cols-4 gap-2 sm:grid-cols-8 xl:grid-cols-3'>
                  {quickActions.map((a) => {
                    const Icon = a.icon
                    return (
                      <Link key={a.path} to={a.path} className='flex flex-col items-center gap-1.5 rounded-xl p-2 text-center transition hover:bg-slate-50'>
                        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${a.tone}`}>
                          <Icon className='h-5 w-5' />
                        </span>
                        <span className='text-[11px] font-semibold leading-tight text-slate-600'>{a.name}</span>
                      </Link>
                    )
                  })}
                </div>
              </section>
            )}
          </aside>
        </div>
      </main>
    </div>
  )
}

export default Dashboard
