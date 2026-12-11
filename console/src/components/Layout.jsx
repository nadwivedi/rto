import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { BookOpen, FlaskConical, KeyRound, LayoutDashboard, ListChecks, LogOut, Menu, Settings, Wallet, X } from 'lucide-react'
import { useSession } from '../session'
import { rupees } from '../api'

const NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/keys', label: 'API Keys', icon: KeyRound },
  { to: '/sandbox', label: 'Sandbox', icon: FlaskConical },
  { to: '/calls', label: 'API Calls', icon: ListChecks },
  { to: '/billing', label: 'Billing', icon: Wallet },
  { to: '/docs', label: 'API Docs', icon: BookOpen },
  { to: '/settings', label: 'Settings', icon: Settings }
]

const Layout = () => {
  const { account, logout } = useSession()
  const [open, setOpen] = useState(false)
  const user = account.user

  const nav = (
    <nav className='flex-1 px-2 py-3 space-y-0.5'>
      {NAV.map(({ to, label, icon, end }) => {
        const Icon = icon
        return (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium ${isActive ? 'bg-indigo-600 text-white' : 'text-gray-300 hover:bg-gray-800 hover:text-white'}`
          }
        >
          <Icon className='w-4 h-4' /> {label}
        </NavLink>
        )
      })}
    </nav>
  )

  const brand = (
    <div className='px-4 py-4 border-b border-gray-800'>
      <p className='text-white font-bold leading-tight'>RTO Sarthi</p>
      <p className='text-[11px] text-indigo-300 font-semibold uppercase tracking-wider'>API Console</p>
    </div>
  )

  const footer = (
    <div className='p-3 border-t border-gray-800'>
      <p className='text-xs text-white font-semibold truncate'>{user.name}</p>
      <p className='text-[11px] text-gray-400 truncate'>{user.email}</p>
      <button type='button' onClick={logout} className='mt-2 inline-flex items-center gap-1.5 text-xs text-gray-300 hover:text-white cursor-pointer'>
        <LogOut className='w-3.5 h-3.5' /> Log out
      </button>
    </div>
  )

  return (
    <div className='min-h-screen bg-gray-50 lg:flex'>
      <aside className='hidden lg:flex lg:flex-col w-56 bg-gray-900 fixed inset-y-0'>
        {brand}
        {nav}
        {footer}
      </aside>
      {open && (
        <div className='lg:hidden fixed inset-0 z-40 flex'>
          <div className='absolute inset-0 bg-black/40' onClick={() => setOpen(false)} />
          <aside className='relative flex flex-col w-60 bg-gray-900'>
            <button type='button' onClick={() => setOpen(false)} aria-label='Close menu' className='absolute top-3 right-3 text-gray-400 cursor-pointer'>
              <X className='w-5 h-5' />
            </button>
            {brand}
            {nav}
            {footer}
          </aside>
        </div>
      )}
      <div className='flex-1 lg:ml-56 min-w-0'>
        <header className='sticky top-0 z-30 bg-white border-b border-gray-200 px-3 sm:px-6 h-14 flex items-center gap-3'>
          <button type='button' onClick={() => setOpen(true)} aria-label='Open menu' className='lg:hidden text-gray-600 cursor-pointer'>
            <Menu className='w-5 h-5' />
          </button>
          <div className='ml-auto flex items-center gap-2 text-xs sm:text-sm'>
            <span className='px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold'>Balance {rupees(user.balance)}</span>
            <span className='px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-semibold'>Sandbox {user.sandboxCredits}</span>
          </div>
        </header>
        <main className='p-3 sm:p-6 max-w-6xl'>
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export default Layout
