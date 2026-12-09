import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Menu, ChevronLeft } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { bottomNavItems, canSee, isActivePath, titleFor } from './navConfig'

// Phone-only top bar: menu, back, and the page name
export const MobileTopBar = ({ onMenu }) => {
  const location = useLocation()
  const navigate = useNavigate()
  const onHome = location.pathname === '/'

  return (
    <header className='fixed inset-x-0 top-0 z-20 flex h-14 items-center gap-1 border-b border-slate-200 bg-white/95 px-2 backdrop-blur lg:hidden'>
      <button type='button' onClick={onMenu} className='rounded-lg p-2 text-slate-700 transition hover:bg-slate-100' aria-label='Open menu'>
        <Menu className='h-6 w-6' />
      </button>
      {!onHome && (
        <button type='button' onClick={() => navigate(-1)} className='rounded-lg p-2 text-slate-600 transition hover:bg-slate-100' aria-label='Go back'>
          <ChevronLeft className='h-6 w-6' />
        </button>
      )}
      <Link to='/' className='flex min-w-0 items-center gap-2'>
        {onHome && <img src='/rtosarthi.avif' alt='' className='h-8 w-8 rounded-lg object-contain' />}
        <span className='truncate text-[15px] font-bold text-ink'>{titleFor(location.pathname)}</span>
      </Link>
    </header>
  )
}

// Phone-only shortcut bar; the full menu stays in the drawer
export const BottomNav = () => {
  const location = useLocation()
  const { user } = useAuth()
  const items = bottomNavItems.filter((item) => canSee(item, user))

  return (
    <nav
      className='fixed inset-x-0 bottom-0 z-20 grid border-t border-slate-200 bg-white shadow-[0_-2px_10px_rgba(15,23,42,0.06)] lg:hidden'
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`, paddingBottom: 'env(safe-area-inset-bottom)' }}
      aria-label='Quick navigation'
    >
      {items.map((item) => {
        const active = isActivePath(location.pathname, item.path)
        const Icon = item.icon
        return (
          <Link
            key={item.path}
            to={item.path}
            aria-current={active ? 'page' : undefined}
            className={`flex min-w-0 flex-col items-center gap-0.5 px-0.5 pb-1.5 pt-2 transition ${active ? 'text-brand' : 'text-slate-500 active:bg-slate-50'}`}
          >
            <span className={`flex h-7 w-11 items-center justify-center rounded-full ${active ? 'bg-brand-soft' : ''}`}>
              <Icon className='h-5 w-5' strokeWidth={2} />
            </span>
            <span className={`w-full truncate text-center text-[10px] leading-tight ${active ? 'font-semibold' : 'font-medium'}`}>{item.name}</span>
          </Link>
        )
      })}
    </nav>
  )
}
