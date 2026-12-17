import { CalendarDays } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import HeaderActions from '../../layout/HeaderActions'
import { headerPill as pill } from '../../layout/headerStyles'

/**
 * Top of the dashboard: greeting on the left; today's date, alerts and the account menu on the right.
 * alerts: [{ id, title, text, tone: 'danger' | 'warning', to, icon }] built by the dashboard from data it already loads.
 */
const DashboardHeader = ({ greeting, today, alerts = [] }) => {
  const { user } = useAuth()
  const firstName = user?.name?.split(' ')[0] || 'there'

  return (
    <section className='relative z-20 rounded-3xl border border-blue-100/70 bg-gradient-to-br from-[#eaf1ff] via-[#f5f8ff] to-[#e3ecff] px-5 py-6 shadow-[0_1px_2px_rgba(15,23,42,0.03),0_10px_30px_-18px_rgba(30,64,175,0.35)] sm:px-8 sm:py-7'>
      {/* soft light shapes, clipped to the card here so the dropdowns below are not */}
      <div aria-hidden='true' className='pointer-events-none absolute inset-0 overflow-hidden rounded-3xl'>
        <div className='absolute -right-24 -top-32 h-72 w-72 rounded-full bg-blue-300/20 blur-3xl' />
        <div className='absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent' />
      </div>

      <div className='relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between'>
        <div className='min-w-0'>
          <h1 className='text-2xl font-bold tracking-tight text-ink sm:text-[28px] sm:leading-9'>
            {greeting}, {firstName} <span aria-hidden='true'>👋</span>
          </h1>
          <p className='mt-1.5 text-sm text-slate-500 sm:text-[15px]'>Here&apos;s what&apos;s happening with your account today.</p>
        </div>

        <div className='flex flex-wrap items-center gap-2 sm:gap-3'>
          {/* Today */}
          <div className={`${pill} gap-2 px-3 text-[13px] font-semibold text-ink sm:gap-2.5 sm:px-4`} title={today.long}>
            <span className='flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-brand sm:h-7 sm:w-7'>
              <CalendarDays className='h-4 w-4' />
            </span>
            <span className='hidden sm:inline'>{today.long}</span>
            <span className='sm:hidden'>{today.short}</span>
          </div>

          <HeaderActions alerts={alerts} scope='dashboard' />
        </div>
      </div>
    </section>
  )
}

export default DashboardHeader
