import { Link } from 'react-router-dom'
import { ChevronRight, Menu, Search } from 'lucide-react'
import HeaderActions from './HeaderActions'
import { useSidebar } from './sidebarContext'

/**
 * Top bar of the redesigned record pages: menu (hides/shows the sidebar), breadcrumb, alerts and account.
 * Sits first inside the page's <main> (which must use py-4 md:py-6) and runs up into that padding;
 * pair it with <NavbarBand compact> at the top of the page for the full-width background (68px, the bar's height).
 * boxedMenu: the menu button gets a white/light-blue rounded box instead of a plain icon.
 * search: { value, onChange, placeholder, upperCase } shows the page's search box in place of the breadcrumb.
 * badge ('dot' or 'count') and divider are passed to HeaderActions.
 */
const PageTopBar = ({ current, alerts = [], scope, boxedMenu = false, search = null, badge = 'dot', divider = false, className = '' }) => {
  const { collapsed, toggleSidebar } = useSidebar()
  const menuCls = boxedMenu
    ? 'h-11 w-11 rounded-xl border border-[#d3ddf2] bg-gradient-to-b from-white to-[#f3f7ff] text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-10px_rgba(30,64,175,0.35)] hover:-translate-y-px hover:border-blue-200 hover:from-[#eef4ff] hover:to-[#e3ecff] active:translate-y-0'
    : '-ml-2.5 h-11 w-11 rounded-xl text-slate-700 hover:bg-blue-50'
  return (
    <header className={`relative z-20 -mt-4 flex h-[68px] items-center gap-2 pb-2 pt-4 sm:gap-3 md:-mt-6 ${className}`}>
      <button
        type='button'
        onClick={toggleSidebar}
        aria-label={collapsed ? 'Show sidebar' : 'Hide sidebar'}
        aria-expanded={!collapsed}
        title={collapsed ? 'Show sidebar' : 'Hide sidebar'}
        className={`hidden shrink-0 items-center justify-center transition duration-200 hover:text-blue-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/15 lg:flex ${menuCls}`}
      >
        <Menu className={boxedMenu ? 'h-[22px] w-[22px]' : 'h-6 w-6'} />
      </button>
      {search ? (
        <label className='group relative flex h-11 min-w-0 flex-1 items-center rounded-full border border-[#d3ddf2] bg-[#f8faff] shadow-[inset_0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_-8px_rgba(30,64,175,0.3)] transition duration-200 hover:border-[#c3d1f0] focus-within:border-blue-400 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-500/10 lg:max-w-[560px]'>
          <Search className='pointer-events-none absolute left-4 h-5 w-5 text-slate-600 transition group-focus-within:text-blue-600' />
          <input
            type='search'
            value={search.value}
            onChange={(e) => search.onChange(search.upperCase ? e.target.value.toUpperCase() : e.target.value)}
            placeholder={search.placeholder}
            aria-label={search.placeholder}
            className='h-full w-full min-w-0 rounded-full bg-transparent pl-12 pr-5 text-[15px] text-ink placeholder:text-slate-500 focus:outline-none [&::-webkit-search-cancel-button]:hidden'
          />
        </label>
      ) : (
        <nav aria-label='Breadcrumb' className='min-w-0'>
          <ol className='flex items-center gap-2 text-[15px]'>
            <li><Link to='/' className='text-slate-500 transition hover:text-brand'>Dashboard</Link></li>
            <li aria-hidden='true'><ChevronRight className='h-4 w-4 text-slate-400' /></li>
            <li aria-current='page' className='truncate font-medium text-ink'>{current}</li>
          </ol>
        </nav>
      )}
      <div className='ml-auto flex shrink-0 items-center gap-2 sm:gap-3'>
        <HeaderActions alerts={alerts} scope={scope} badge={badge} divider={divider} />
      </div>
    </header>
  )
}

export default PageTopBar
