import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Circle } from 'lucide-react'
import { useSession } from '../session'
import { rupees } from '../api'
import { PRODUCTS } from '../snippets'
import { PageTitle, Stat, card } from '../components/ui'

const Step = ({ done, title, children }) => (
  <li className='flex gap-2.5'>
    {done ? <CheckCircle2 className='w-5 h-5 text-emerald-600 shrink-0' /> : <Circle className='w-5 h-5 text-gray-300 shrink-0' />}
    <div>
      <p className={`text-sm font-semibold ${done ? 'text-gray-500' : 'text-gray-900'}`}>{title}</p>
      <div className='text-xs text-gray-500 mt-0.5'>{children}</div>
    </div>
  </li>
)

const Overview = () => {
  const { account } = useSession()
  const { user, keys, stats } = account
  const liveKeys = keys.filter((k) => !k.sandbox && k.active)

  return (
    <div>
      <PageTitle title={`Welcome, ${user.name.split(' ')[0]}`} sub='Vehicle RC and Chassis to Vehicle APIs: test on the sandbox, go live with a prepaid balance.' />

      <div className='grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 mb-4'>
        <Stat label='Balance' value={rupees(user.balance)} tone='text-emerald-700' sub='prepaid, for live calls' />
        <Stat label='Sandbox credits' value={user.sandboxCredits} tone='text-amber-700' sub={`${stats.sandboxCalls} sandbox calls made`} />
        <Stat label='Live calls' value={stats.liveCalls} sub={`${stats.liveToday} today`} />
        <Stat label='Spent' value={rupees(stats.spent)} sub={`${rupees(stats.spentToday)} today`} />
      </div>

      <div className='grid grid-cols-1 lg:grid-cols-2 gap-3'>
        <div className={`${card} p-4`}>
          <h2 className='text-sm font-bold text-gray-900 mb-3'>Getting started</h2>
          <ol className='space-y-3'>
            <Step done title='Create your account'>You have sandbox keys for both APIs.</Step>
            <Step done={stats.sandboxCalls > 0} title='Try the sandbox'>
              Make test calls with sample data on the <Link to='/sandbox' className='text-indigo-600 font-semibold'>Sandbox</Link> page, or from your own code with a sandbox key.
            </Step>
            <Step done={liveKeys.length > 0} title='Get a live key'>
              Contact RTO Sarthi to switch on live access and agree your rate per call.
            </Step>
            <Step done={user.balance > 0} title='Add balance'>
              Live calls are paid from your prepaid balance. Only calls that return vehicle details are charged.
            </Step>
          </ol>
        </div>

        <div className={`${card} p-4`}>
          <h2 className='text-sm font-bold text-gray-900 mb-3'>Your rates</h2>
          <div className='divide-y divide-gray-100'>
            {Object.entries(PRODUCTS).map(([id, p]) => {
              const live = keys.find((k) => !k.sandbox && k.product === id)
              return (
                <div key={id} className='flex items-center justify-between py-2.5'>
                  <div>
                    <p className='text-sm font-semibold text-gray-900'>{p.name} API</p>
                    <p className='text-[11px] text-gray-500 font-mono'>{p.path}</p>
                  </div>
                  <div className='text-right'>
                    <p className='text-sm font-bold text-gray-900'>{user.rates[id] ? `${rupees(user.rates[id])} / call` : '-'}</p>
                    <p className={`text-[11px] font-semibold ${live?.active ? 'text-emerald-600' : 'text-gray-400'}`}>{live ? (live.active ? 'Live key active' : 'Live key switched off') : 'Sandbox only'}</p>
                  </div>
                </div>
              )
            })}
          </div>
          <div className='flex flex-wrap gap-3 mt-3'>
            <Link to='/keys' className='inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:text-indigo-800'>
              API keys <ArrowRight className='w-4 h-4' />
            </Link>
            <Link to='/docs' className='inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:text-indigo-800'>
              API docs <ArrowRight className='w-4 h-4' />
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Overview
