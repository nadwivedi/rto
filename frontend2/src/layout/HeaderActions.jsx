import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronDown, LogOut, MessageCircle, Settings } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { headerPill, initialsOf } from './headerStyles'
import { usePageAlerts } from './notificationsContext'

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

const panel = 'absolute right-0 top-[calc(100%+10px)] z-40 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_20px_40px_-12px_rgba(15,23,42,0.25)]'

/**
 * The account menu, shared by the page headers. The page's alerts are handed to the
 * Notifications bell at the top of the sidebar (SidebarNotifications), which shows them.
 * alerts: [{ id, title, text, tone: 'danger' | 'warning', to?, onClick?, icon }]
 * scope: keeps each page's "seen" alerts apart. badge: 'count' shows the number of new alerts, 'dot' a small red dot.
 */
const HeaderActions = ({ alerts = [], scope = 'dashboard', badge = 'count' }) => {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const isStaff = user?.type === 'staff'

  const [profileOpen, setProfileOpen] = useState(false)
  const profileRef = useDismiss(profileOpen, setProfileOpen)

  // Hand this page's alerts to the sidebar bell
  usePageAlerts(alerts, scope, badge)

  const handleLogout = async () => {
    setProfileOpen(false)
    await logout()
    navigate('/login')
  }

  return (
    <>
      {/* Account */}
      <div ref={profileRef} className='relative'>
        <button
          type='button'
          onClick={() => setProfileOpen((o) => !o)}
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
