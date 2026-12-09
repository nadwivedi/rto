import { useEffect, useMemo } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Settings, LogOut, X } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { navSections, canSee, isActivePath } from './navConfig'

const NavLink = ({ item, active, hideOnMobile }) => {
  const Icon = item.icon
  return (
    <Link
      to={item.path}
      aria-current={active ? 'page' : undefined}
      className={`group items-center gap-3 rounded-xl px-2.5 py-1.5 text-[13px] font-medium transition-all duration-150 ${hideOnMobile ? 'hidden lg:flex' : 'flex'} ${
        active ? 'bg-brand text-white shadow-md shadow-brand/25' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
          active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500 group-hover:bg-white group-hover:text-brand'
        }`}
      >
        <Icon className='h-[18px] w-[18px]' strokeWidth={2} />
      </span>
      <span className='truncate'>{item.name}</span>
    </Link>
  )
}

const initialsOf = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'U'

const Sidebar = ({ mobileOpen = false, onClose }) => {
  const location = useLocation()
  const navigate = useNavigate()
  const { user, logout } = useAuth()

  const sections = useMemo(
    () => navSections
      .map((s) => ({ ...s, items: s.items.filter((item) => canSee(item, user)) }))
      .filter((s) => s.items.length > 0),
    [user]
  )

  // Only the most specific match is active (so /insurance/reports does not also light up Insurance)
  const activePath = useMemo(() => {
    let best = null
    sections.forEach((s) => s.items.forEach((item) => {
      if (isActivePath(location.pathname, item.path) && (!best || item.path.length > best.length)) best = item.path
    }))
    if (!best && isActivePath(location.pathname, '/setting')) best = '/setting'
    return best
  }, [sections, location.pathname])

  useEffect(() => {
    onClose?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname])

  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e) => { if (e.key === 'Escape') onClose?.() }
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [mobileOpen, onClose])

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  const content = (
    <div className='relative flex h-full flex-col'>
      <div className='flex-none px-4 pb-3 pt-4'>
        <Link to='/' className='flex items-center gap-2.5'>
          <img src='/rtosarthi.avif' alt='RTO Sarthi' className='h-10 w-10 rounded-xl object-contain' />
          <span className='leading-tight'>
            <span className='block text-[15px] font-extrabold tracking-tight text-ink'>RTO Sarthi</span>
            <span className='block text-[11px] font-medium text-slate-400'>Vahan · Sarthi · Accounts</span>
          </span>
        </Link>
        <button
          type='button'
          onClick={onClose}
          className='absolute right-3 top-4 rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 lg:hidden'
          aria-label='Close menu'
        >
          <X className='h-5 w-5' />
        </button>
      </div>

      <div className='mx-4 h-px bg-slate-200' />

      <div className='flex-1 space-y-5 overflow-y-auto px-3 py-4 [&::-webkit-scrollbar]:hidden'>
        {sections.map((section) => (
          <div key={section.title}>
            <p className='mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-400'>{section.title}</p>
            <nav className='space-y-0.5'>
              {section.items.map((item) => (
                <NavLink key={item.path} item={item} active={activePath === item.path} hideOnMobile={item.bottom} />
              ))}
            </nav>
          </div>
        ))}
      </div>

      <div className='flex-none space-y-1 border-t border-slate-200 p-3'>
        {user?.type !== 'staff' && (
          <NavLink item={{ name: 'Settings', path: '/setting', icon: Settings }} active={activePath === '/setting'} />
        )}
        <div className='flex items-center gap-2.5 rounded-xl bg-slate-50 px-2.5 py-2'>
          <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand'>
            {initialsOf(user?.name)}
          </span>
          <span className='min-w-0 flex-1 leading-tight'>
            <span className='block truncate text-[13px] font-semibold text-slate-800'>{user?.name || 'My account'}</span>
            <span className='block truncate text-[11px] text-slate-400'>{user?.type === 'staff' ? 'Staff login' : (user?.mobile1 || user?.email || '')}</span>
          </span>
          <button
            type='button'
            onClick={handleLogout}
            className='rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600'
            title='Log out'
            aria-label='Log out'
          >
            <LogOut className='h-4 w-4' />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <>
      <aside className='fixed inset-y-0 left-0 z-30 hidden w-[260px] flex-col border-r border-slate-200 bg-white lg:flex'>
        {content}
      </aside>

      <div data-shell className={`fixed inset-0 z-50 lg:hidden ${mobileOpen ? '' : 'pointer-events-none'}`} aria-hidden={!mobileOpen}>
        <div
          className={`absolute inset-0 bg-slate-900/50 transition-opacity duration-200 ${mobileOpen ? 'opacity-100' : 'opacity-0'}`}
          onClick={onClose}
        />
        <aside
          className={`absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col bg-white shadow-2xl transition-transform duration-200 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
          role={mobileOpen ? 'dialog' : undefined}
          aria-modal={mobileOpen ? 'true' : undefined}
          aria-label='Menu'
        >
          {content}
        </aside>
      </div>
    </>
  )
}

export default Sidebar
