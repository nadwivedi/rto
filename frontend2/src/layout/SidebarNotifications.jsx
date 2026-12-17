import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'
import { Bell, BellOff } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from './notificationsContext'

// Alerts already seen in the bell, kept per page and account in this browser, so the badge counts only new ones
const seenKey = (scope, user) => `rto.${scope}.seenAlerts.${user?.id || user?._id || 'me'}`
const readSeen = (scope, user) => {
  try { return new Set(JSON.parse(localStorage.getItem(seenKey(scope, user)) || '[]')) } catch { return new Set() }
}

const PANEL_W = 340

/**
 * The alerts bell, in the sidebar header beside the RTO Sarthi name. Shows the alerts of the page on screen
 * (each page hands them over through its header), with the same unread badge and list as before.
 * The list opens beside the sidebar on desktop and below the top bar on phones.
 */
const SidebarNotifications = () => {
  const { user } = useAuth()
  const { page } = useNotifications()
  const location = useLocation()
  const alerts = useMemo(() => page?.alerts || [], [page])
  const scope = page?.scope || 'dashboard'
  const badge = page?.badge || 'count'

  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState(null)
  const btnRef = useRef(null)
  const panelRef = useRef(null)

  const [seen, setSeen] = useState(() => readSeen(scope, user))
  useEffect(() => { setSeen(readSeen(scope, user)) }, [scope, user])
  const unread = useMemo(() => alerts.filter((a) => !seen.has(a.id)).length, [alerts, seen])

  // Opening the bell marks what it shows as seen
  useEffect(() => {
    if (!open || alerts.length === 0) return
    const ids = alerts.map((a) => a.id)
    try { localStorage.setItem(seenKey(scope, user), JSON.stringify(ids)) } catch { /* storage blocked */ }
    setSeen(new Set(ids))
  }, [open, alerts, scope, user])

  // Closes on a page change, an outside click or Escape
  useEffect(() => { setOpen(false) }, [location.pathname])
  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => {
      if (btnRef.current?.contains(e.target) || panelRef.current?.contains(e.target)) return
      setOpen(false)
    }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    const onResize = () => setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    }
  }, [open])

  // Desktop: beside the sidebar, level with the button. Phones: full width under the top bar.
  useLayoutEffect(() => {
    if (!open || !btnRef.current) return
    if (!window.matchMedia('(min-width: 1024px)').matches) { setPos(null); return }
    const r = btnRef.current.getBoundingClientRect()
    // just past the sidebar's right edge, so the list never covers the menu
    const edge = btnRef.current.closest('aside')?.getBoundingClientRect().right ?? r.right
    setPos({ left: edge + 12, top: Math.max(12, Math.min(r.top, window.innerHeight - 440)) })
  }, [open])

  // The page's newest version of an alert, so its click does what the page does now
  const current = (a) => page?.latest?.current?.find((x) => x.id === a.id) || a

  const panel = open && createPortal(
    <div
      ref={panelRef}
      role='dialog'
      aria-label='Notifications'
      style={pos ? { left: pos.left, top: pos.top, width: PANEL_W } : undefined}
      className={`fixed z-[60] overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_20px_40px_-12px_rgba(15,23,42,0.35)] ${pos ? '' : 'inset-x-3 top-20'}`}
    >
      <div className='flex items-center justify-between border-b border-slate-100 px-4 py-3'>
        <p className='text-sm font-semibold text-ink'>Notifications</p>
        {alerts.length > 0 && <span className='rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand'>{alerts.length}</span>}
      </div>
      {alerts.length === 0 ? (
        <div className='flex flex-col items-center gap-2 px-4 py-8 text-center'>
          <BellOff className='h-6 w-6 text-slate-300' />
          <p className='text-sm text-slate-500'>You&apos;re all caught up.</p>
        </div>
      ) : (
        <ul className='max-h-80 divide-y divide-slate-100 overflow-y-auto'>
          {alerts.map((a) => {
            const Icon = a.icon || Bell
            const danger = a.tone === 'danger'
            const body = (
              <>
                <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${danger ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-600'}`}>
                  <Icon className='h-4 w-4' />
                </span>
                <span className='min-w-0'>
                  <span className='block truncate text-[13px] font-semibold text-slate-800'>{a.title}</span>
                  <span className={`block text-xs ${danger ? 'text-rose-600' : 'text-amber-600'}`}>{a.text}</span>
                </span>
              </>
            )
            const rowCls = 'flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-slate-50'
            return (
              <li key={a.id}>
                {a.onClick ? (
                  <button type='button' onClick={() => { setOpen(false); current(a).onClick() }} className={rowCls}>{body}</button>
                ) : (
                  <Link to={a.to} onClick={() => setOpen(false)} className={rowCls}>{body}</Link>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>,
    document.body
  )

  return (
    <>
      <button
        ref={btnRef}
        type='button'
        onClick={() => setOpen((o) => !o)}
        aria-haspopup='dialog'
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        title='Notifications'
        className={`relative flex h-9 w-9 items-center justify-center rounded-xl ring-1 ring-inset transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/50 ${
          open ? 'bg-white/[0.14] text-white ring-white/25' : 'bg-white/[0.06] text-blue-100/80 ring-white/10 hover:bg-white/[0.12] hover:text-white'
        }`}
      >
        <Bell className='h-[18px] w-[18px]' strokeWidth={1.9} />
        {unread > 0 && (badge === 'dot' ? (
          <span className='absolute right-2 top-2 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-[#04133c]' />
        ) : (
          <span className='absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white shadow-sm ring-2 ring-[#04133c]'>
            {unread > 9 ? '9+' : unread}
          </span>
        ))}
      </button>
      {panel}
    </>
  )
}

export default SidebarNotifications
