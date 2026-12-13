import { useEffect, useId, useMemo } from 'react'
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
      className={`group relative items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium transition-all duration-200 ${hideOnMobile ? 'hidden lg:flex' : 'flex'} ${
        active
          ? 'bg-gradient-to-r from-[#3b82f6] to-[#1d4ed8] text-white shadow-[0_6px_18px_-4px_rgba(59,130,246,0.7)] ring-1 ring-inset ring-white/15'
          : 'text-blue-100/75 hover:translate-x-0.5 hover:bg-white/[0.07] hover:text-white'
      }`}
    >
      <Icon
        className={`h-[18px] w-[18px] shrink-0 transition-colors ${active ? 'text-white' : 'text-white/70 group-hover:text-white'}`}
        strokeWidth={1.9}
      />
      <span className='truncate'>{item.name}</span>
    </Link>
  )
}

const initialsOf = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'U'

// Layered blue waves along the bottom of the sidebar, rising from the lower right and flowing left.
// Pure SVG, drawn behind the menu and the weather card.
const SidebarWaves = () => {
  // Each copy of the sidebar (desktop and mobile drawer) needs its own gradient ids
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const id = (name) => `${name}-${uid}`
  return (
  <div aria-hidden='true' className='pointer-events-none absolute inset-x-0 bottom-0 z-0 h-[340px] overflow-hidden'>
    {/* soft glow behind the waves, strongest at the lower right */}
    <div className='absolute -bottom-24 -right-20 h-72 w-72 rounded-full bg-[#2563eb]/30 blur-3xl' />
    <div className='absolute -bottom-10 left-0 h-40 w-48 rounded-full bg-[#1e40af]/25 blur-2xl' />
    <svg className='absolute inset-0 h-full w-full' viewBox='0 0 260 340' preserveAspectRatio='none'>
      <defs>
        <linearGradient id={id('sbWaveBack')} x1='1' y1='0' x2='0' y2='1'>
          <stop offset='0' stopColor='#3b82f6' stopOpacity='0.55' />
          <stop offset='1' stopColor='#1e3a8a' stopOpacity='0.25' />
        </linearGradient>
        <linearGradient id={id('sbWaveMid')} x1='1' y1='0' x2='0' y2='1'>
          <stop offset='0' stopColor='#1d4ed8' stopOpacity='0.75' />
          <stop offset='1' stopColor='#172f7a' stopOpacity='0.55' />
        </linearGradient>
        <linearGradient id={id('sbWaveFront')} x1='1' y1='0' x2='0' y2='1'>
          <stop offset='0' stopColor='#1e40af' stopOpacity='0.95' />
          <stop offset='1' stopColor='#0a1a4d' stopOpacity='0.95' />
        </linearGradient>
        <linearGradient id={id('sbWaveEdge')} x1='1' y1='0' x2='0' y2='0'>
          <stop offset='0' stopColor='#93c5fd' stopOpacity='0.9' />
          <stop offset='1' stopColor='#60a5fa' stopOpacity='0' />
        </linearGradient>
        <filter id={id('sbWaveGlow')} x='-20%' y='-20%' width='140%' height='140%'>
          <feGaussianBlur stdDeviation='3' />
        </filter>
      </defs>

      {/* back layer: lightest, highest on the right */}
      <path d='M260 70 C 212 96, 196 168, 132 190 C 84 207, 38 214, 0 252 L 0 340 L 260 340 Z' fill={`url(#${id('sbWaveBack')})`} />
      {/* middle layer */}
      <path d='M260 140 C 222 158, 200 214, 140 236 C 92 253, 44 260, 0 292 L 0 340 L 260 340 Z' fill={`url(#${id('sbWaveMid')})`} />
      {/* front layer: deep navy so the card on top stays readable */}
      <path d='M260 214 C 226 226, 204 266, 148 282 C 100 296, 52 300, 0 326 L 0 340 L 260 340 Z' fill={`url(#${id('sbWaveFront')})`} />

      {/* glowing edges along the wave crests */}
      <g fill='none' stroke={`url(#${id('sbWaveEdge')})`} strokeLinecap='round'>
        <path d='M260 70 C 212 96, 196 168, 132 190 C 84 207, 38 214, 0 252' strokeWidth='4' filter={`url(#${id('sbWaveGlow')})`} opacity='0.55' />
        <path d='M260 70 C 212 96, 196 168, 132 190 C 84 207, 38 214, 0 252' strokeWidth='1' opacity='0.7' />
        <path d='M260 140 C 222 158, 200 214, 140 236 C 92 253, 44 260, 0 292' strokeWidth='4' filter={`url(#${id('sbWaveGlow')})`} opacity='0.45' />
        <path d='M260 140 C 222 158, 200 214, 140 236 C 92 253, 44 260, 0 292' strokeWidth='1' opacity='0.55' />
        <path d='M260 214 C 226 226, 204 266, 148 282 C 100 296, 52 300, 0 326' strokeWidth='1' opacity='0.35' />
      </g>
    </svg>
  </div>
  )
}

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
    <div className='relative flex h-full flex-col overflow-hidden bg-gradient-to-b from-[#071436] via-[#0b2263] to-[#0f3391] text-white'>
      {/* faint light at the top left so the gradient does not look flat */}
      <div aria-hidden='true' className='pointer-events-none absolute -left-16 -top-20 h-56 w-56 rounded-full bg-[#2563eb]/20 blur-3xl' />
      <SidebarWaves />

      <div className='relative z-10 flex-none px-5 pb-4 pt-6'>
        <Link to='/' className='block leading-tight'>
          <span className='block text-[20px] font-extrabold tracking-tight text-white'>
            RTO <span className='bg-gradient-to-r from-[#93c5fd] to-[#60a5fa] bg-clip-text text-transparent'>Sarthi</span>
          </span>
          <span className='mt-1 block text-[11px] font-medium tracking-wide text-blue-100/60'>Vahan · Sarthi · Accounts</span>
        </Link>
        <button
          type='button'
          onClick={onClose}
          className='absolute right-3 top-5 rounded-lg p-2 text-blue-100/70 transition hover:bg-white/10 hover:text-white lg:hidden'
          aria-label='Close menu'
        >
          <X className='h-5 w-5' />
        </button>
      </div>

      <div className='relative z-10 mx-5 h-px bg-gradient-to-r from-white/15 via-white/10 to-transparent' />

      <div className='relative z-10 flex-1 space-y-5 overflow-y-auto px-3 py-4 [&::-webkit-scrollbar]:hidden [scrollbar-width:none] [mask-image:linear-gradient(to_bottom,transparent,black_14px,black_calc(100%_-_32px),transparent)]'>
        {sections.map((section) => (
          // A section whose items are all in the mobile bottom bar is left out of the mobile drawer, heading too
          <div key={section.title} className={section.items.every((item) => item.bottom) ? 'hidden lg:block' : undefined}>
            <p className='mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-blue-200/45'>{section.title}</p>
            <nav className='space-y-0.5'>
              {section.items.map((item) => (
                <NavLink key={item.path} item={item} active={activePath === item.path} hideOnMobile={item.bottom} />
              ))}
            </nav>
          </div>
        ))}
      </div>

      <div className='relative z-10 flex-none space-y-2.5 px-3 pb-4 pt-2'>
        {user?.type !== 'staff' && (
          <NavLink item={{ name: 'Settings', path: '/setting', icon: Settings }} active={activePath === '/setting'} />
        )}
        <div className='flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-2 backdrop-blur-sm'>
          <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#3b82f6] to-[#1d4ed8] text-xs font-bold text-white ring-1 ring-white/20'>
            {initialsOf(user?.name)}
          </span>
          <span className='min-w-0 flex-1 leading-tight'>
            <span className='block truncate text-[13px] font-semibold text-white'>{user?.name || 'My account'}</span>
            <span className='block truncate text-[11px] text-blue-100/60'>{user?.type === 'staff' ? 'Staff login' : (user?.mobile1 || user?.email || '')}</span>
          </span>
          <button
            type='button'
            onClick={handleLogout}
            className='rounded-lg p-1.5 text-blue-100/70 transition hover:bg-rose-500/15 hover:text-rose-300'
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
      <aside className='fixed inset-y-0 left-0 z-30 hidden w-[260px] flex-col shadow-[4px_0_24px_-12px_rgba(7,20,54,0.6)] lg:flex'>
        {content}
      </aside>

      <div data-shell className={`fixed inset-0 z-50 lg:hidden ${mobileOpen ? '' : 'pointer-events-none'}`} aria-hidden={!mobileOpen}>
        <div
          className={`absolute inset-0 bg-slate-900/50 transition-opacity duration-200 ${mobileOpen ? 'opacity-100' : 'opacity-0'}`}
          onClick={onClose}
        />
        <aside
          className={`absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col shadow-2xl transition-transform duration-200 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}`}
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
