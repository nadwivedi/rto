import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Bell, BellOff, ChevronDown, LogOut, MessageCircle, Settings } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { headerPill, initialsOf } from './headerStyles'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || ''

// Closes a dropdown on an outside click or Escape
const useDismiss = (open, setOpen) => {
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, setOpen])
  return ref
}

// Alerts already seen in the bell, kept per page and account in this browser, so the badge counts only new ones
const seenKey = (scope, user) => `rto.${scope}.seenAlerts.${user?.id || user?._id || 'me'}`
const readSeen = (scope, user) => {
  try { return new Set(JSON.parse(localStorage.getItem(seenKey(scope, user)) || '[]')) } catch { return new Set() }
}

const iconBtn = `${headerPill} relative w-10 justify-center sm:w-11 text-slate-500 hover:-translate-y-px hover:border-blue-100 hover:bg-white hover:text-brand hover:shadow-[0_6px_16px_-6px_rgba(30,64,175,0.35)] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30`
const panel = 'absolute right-0 top-[calc(100%+10px)] z-40 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_20px_40px_-12px_rgba(15,23,42,0.25)]'

/**
 * The alerts bell and the account menu, shared by the page headers.
 * alerts: [{ id, title, text, tone: 'danger' | 'warning', to?, onClick?, icon }]
 * scope: keeps each page's "seen" alerts apart. badge: 'count' shows the number of new alerts, 'dot' a small red dot.
 * divider: a thin vertical line between the bell and the account button.
 */
const HeaderActions = ({ alerts = [], scope = 'dashboard', badge = 'count', divider = false }) => {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const isStaff = user?.type === 'staff'

  const [bellOpen, setBellOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const bellRef = useDismiss(bellOpen, setBellOpen)
  const profileRef = useDismiss(profileOpen, setProfileOpen)

  const [seen, setSeen] = useState(() => readSeen(scope, user))
  useEffect(() => { setSeen(readSeen(scope, user)) }, [scope, user])
  const unread = useMemo(() => alerts.filter((a) => !seen.has(a.id)).length, [alerts, seen])

  // Opening the bell marks what it shows as seen
  useEffect(() => {
    if (!bellOpen || alerts.length === 0) return
    const ids = alerts.map((a) => a.id)
    try { localStorage.setItem(seenKey(scope, user), JSON.stringify(ids)) } catch { /* storage blocked */ }
    setSeen(new Set(ids))
  }, [bellOpen, alerts, scope, user])

  const handleLogout = async () => {
    setProfileOpen(false)
    await logout()
    navigate('/login')
  }

  return (
    <>
      {/* Alerts */}
      <div ref={bellRef} className='relative'>
        <button
          type='button'
          onClick={() => { setBellOpen((o) => !o); setProfileOpen(false) }}
          className={iconBtn}
          aria-haspopup='true'
          aria-expanded={bellOpen}
          aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        >
          <Bell className='h-[18px] w-[18px]' />
          {unread > 0 && (badge === 'dot' ? (
            <span className='absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white sm:right-3 sm:top-3' />
          ) : (
            <span className='absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white shadow-sm ring-2 ring-white'>
              {unread > 9 ? '9+' : unread}
            </span>
          ))}
        </button>
        {bellOpen && (
          <div className={`${panel} w-[340px] max-sm:fixed max-sm:inset-x-3 max-sm:top-20 max-sm:w-auto`}>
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
                        <button type='button' onClick={() => { setBellOpen(false); a.onClick() }} className={rowCls}>{body}</button>
                      ) : (
                        <Link to={a.to} onClick={() => setBellOpen(false)} className={rowCls}>{body}</Link>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {divider && <span aria-hidden='true' className='hidden h-8 w-px bg-slate-300 sm:block' />}

      {/* Account */}
      <div ref={profileRef} className='relative'>
        <button
          type='button'
          onClick={() => { setProfileOpen((o) => !o); setBellOpen(false) }}
          className={`${headerPill} gap-1.5 pl-1 pr-2 sm:gap-2 sm:pr-3 hover:-translate-y-px hover:border-blue-100 hover:bg-white hover:shadow-[0_6px_16px_-6px_rgba(30,64,175,0.35)] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30`}
          aria-haspopup='true'
          aria-expanded={profileOpen}
          aria-label='Account menu'
        >
          {user?.profileImage ? (
            <img src={`${BACKEND_URL}${user.profileImage}`} alt='' className='h-8 w-8 rounded-full object-cover ring-2 ring-white sm:h-9 sm:w-9' />
          ) : (
            <span className='flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br sm:h-9 sm:w-9 from-[#3b82f6] to-brand text-[13px] font-bold text-white ring-2 ring-white'>
              {initialsOf(user?.name)}
            </span>
          )}
          {/* The name, unless it would only repeat the letter already in the avatar */}
          {(user?.profileImage || (user?.name || '').trim().toUpperCase() !== initialsOf(user?.name)) && (
            <span className='hidden max-w-[140px] truncate text-[13px] font-semibold text-ink xl:inline'>{user?.name || 'My account'}</span>
          )}
          <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${profileOpen ? 'rotate-180' : ''}`} />
        </button>
        {profileOpen && (
          <div className={`${panel} w-60`}>
            <div className='border-b border-slate-100 px-4 py-3'>
              <p className='truncate text-sm font-semibold text-ink'>{user?.name || 'My account'}</p>
              <p className='truncate text-xs text-slate-500'>{isStaff ? 'Staff login' : (user?.mobile1 || user?.email || '')}</p>
            </div>
            <div className='p-1.5'>
              {!isStaff && (
                <Link to='/setting' onClick={() => setProfileOpen(false)} className='flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-slate-700 transition hover:bg-slate-50'>
                  <Settings className='h-4 w-4 text-slate-400' /> Settings
                </Link>
              )}
              {!isStaff && (
                <Link to='/whatsapp' onClick={() => setProfileOpen(false)} className='flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-slate-700 transition hover:bg-slate-50'>
                  <MessageCircle className='h-4 w-4 text-slate-400' /> WhatsApp
                </Link>
              )}
              <button type='button' onClick={handleLogout} className='flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-rose-600 transition hover:bg-rose-50'>
                <LogOut className='h-4 w-4' /> Log out
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}

export default HeaderActions
