import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import axios from 'axios'
import {
  Search, ShieldCheck, BadgeCheck, Landmark, Wind, MapPin, Globe2, FileText, Bus, Timer, Truck,
  IdCard, ArrowLeftRight, FileCheck2, RefreshCw, FileSignature, Car, Users, ClipboardCheck,
  CheckCircle2, Clock, AlertTriangle, Database, ChevronRight, MessageCircle, Bookmark, ExternalLink,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { parseDate } from '../../utils/dateFormatter'
import { canSee } from '../../layout/navConfig'
import DashboardHeader from './DashboardHeader'
import StatCard from './StatCard'
import ExpiringSoon from './ExpiringSoon'
import DocumentsPanel from './DocumentsPanel'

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

const Dashboard = () => {
  const navigate = useNavigate()
  const { user } = useAuth()
  const isStaff = user?.type === 'staff'

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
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

  const canRc = canSee({ path: '/vehicle-details', feature: 'rcDetails' }, user)
  const quickActions = QUICK_ACTIONS.filter((a) => canSee({ path: a.path }, user))

  const submitRc = (e) => {
    e.preventDefault()
    const vno = rcNumber.replace(/[\s-]/g, '').toUpperCase()
    navigate(vno ? `/vehicle-details?number=${encodeURIComponent(vno)}` : '/vehicle-details')
  }

  const now = new Date()
  const today = {
    long: now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    short: now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
  }

  // Bell alerts, from data this page already loads: documents running out within 7 days, and WhatsApp not linked
  const alerts = useMemo(() => {
    const list = rows
      .filter((r) => r.days !== null && r.days <= 7)
      .map((r) => {
        const t = TYPE_BY_KEY[r.type]
        return {
          id: `${r.id}-${r.validTo}`,
          title: `${t?.label || 'Document'} · ${r.vehicleNumber || r.name || ''}`,
          text: dueText(r.days).text,
          tone: r.days <= 2 ? 'danger' : 'warning',
          to: t?.path || '/',
          icon: t?.icon,
        }
      })
    if (!isStaff && !waConnected) {
      list.unshift({ id: 'whatsapp-not-connected', title: 'WhatsApp not connected', text: 'Expiry reminders are not being sent. Tap to connect.', tone: 'danger', to: '/whatsapp', icon: MessageCircle })
    }
    return list
  }, [rows, isStaff, waConnected])

  const STAT_TILES = [
    { label: 'Total records', value: totals.total, icon: Database, accent: 'blue' },
    { label: 'Active', value: totals.active, icon: CheckCircle2, accent: 'emerald' },
    { label: 'Expiring in 30 days', value: totals.expiringSoon, icon: Clock, accent: 'amber' },
    { label: 'Expired', value: totals.expired, icon: AlertTriangle, accent: 'rose' },
  ]

  return (
    <div className='min-h-screen bg-canvas'>
      <main className='mx-auto max-w-[1400px] space-y-5 px-3 py-4 sm:px-5 md:py-6 lg:px-8'>
        <DashboardHeader greeting={greeting()} today={today} alerts={alerts} />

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
          {STAT_TILES.map((s) => (
            <StatCard key={s.label} label={s.label} icon={s.icon} accent={s.accent} value={loading && !data ? '…' : s.value.toLocaleString('en-IN')} />
          ))}
        </section>

        <div className='grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]'>
          {/* Expiring list */}
          <ExpiringSoon rows={rows} types={visibleTypes} typeByKey={TYPE_BY_KEY} loading={loading} failed={failed} hasData={!!data} onRetry={load} />

          {/* Right column: per-document counts */}
          <aside className='order-1 space-y-5 xl:order-2'>
            <DocumentsPanel types={perType} loading={loading} />
          </aside>
        </div>

        {/* Quick links and quick actions, side by side */}
        <div className='grid items-stretch gap-5 md:grid-cols-2'>
          <section className={`flex h-full flex-col rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 md:p-5 ${quickActions.length === 0 ? 'md:col-span-2' : ''}`}>
            <div className='mb-3 flex min-h-[24px] items-center justify-between'>
              <h2 className='font-bold text-ink'>Quick links</h2>
              <Link to='/quick-links' className='text-xs font-semibold text-brand hover:underline'>Manage</Link>
            </div>
            {bookmarks.length === 0 ? (
              <Link to='/quick-links' className='flex flex-1 items-center gap-2 rounded-xl border border-dashed border-slate-300 p-3 text-xs font-medium text-slate-500 hover:border-brand hover:text-brand'>
                <Bookmark className='h-4 w-4' />
                Save websites you open daily (Vahan, Sarthi, insurance portals)
              </Link>
            ) : (
              <div className='flex flex-wrap content-start gap-2'>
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
            <section className='flex h-full flex-col rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 md:p-5'>
              <div className='mb-3 flex min-h-[24px] items-center'>
                <h2 className='font-bold text-ink'>Quick actions</h2>
              </div>
              <div className='grid grid-cols-4 gap-2'>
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
        </div>
      </main>
    </div>
  )
}

export default Dashboard
