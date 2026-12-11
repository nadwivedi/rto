import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink, Search } from 'lucide-react'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://api.rtosarthi.com'
export const CONSOLE_URL = 'https://apiconsole.rtosarthi.com'

const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }) : '-'

const Tile = ({ label, value, sub }) => (
  <div className='bg-white rounded-xl border border-gray-100 p-2.5 sm:p-4 shadow-sm'>
    <p className='text-[10px] sm:text-xs text-gray-500 font-semibold uppercase tracking-wide'>{label}</p>
    <p className='text-lg sm:text-2xl font-bold text-gray-900 mt-0.5'>{value}</p>
    {sub && <p className='text-[10px] sm:text-xs text-gray-400 mt-0.5'>{sub}</p>}
  </div>
)

const th = 'px-3 py-2 text-[11px] font-semibold text-gray-500 uppercase tracking-wider text-left whitespace-nowrap'
const td = 'px-3 py-2 text-xs'

// Developers who signed up on the API console (apiconsole.rtosarthi.com)
const ConsoleUsers = () => {
  const [users, setUsers] = useState([])
  const [totals, setTotals] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  const load = useCallback(async () => {
    try {
      const json = await (await fetch(`${BACKEND_URL}/api/admin/console-users`, { credentials: 'include' })).json()
      if (!json.success) throw new Error(json.message)
      setUsers(json.data)
      setTotals(json.totals)
    } catch (err) {
      setError(err.message || 'Failed to load console users')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const term = query.trim().toLowerCase()
  const shown = users.filter((u) => !term || [u.name, u.email, u.mobile, u.company].some((v) => String(v || '').toLowerCase().includes(term)))

  return (
    <div className='max-w-[1500px] mx-auto'>
      <div className='flex flex-wrap items-start justify-between gap-2 mb-3'>
        <div>
          <h1 className='text-xl sm:text-2xl font-bold text-gray-800'>API Console Users</h1>
          <p className='text-xs sm:text-sm text-gray-500 mt-0.5'>
            Developers who signed up on the API console. They test on the sandbox; give them a live key, a rate and balance to go live.
          </p>
        </div>
        <a href={CONSOLE_URL} target='_blank' rel='noreferrer' className='inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:text-indigo-800'>
          Open console <ExternalLink className='w-3.5 h-3.5' />
        </a>
      </div>

      <div className='grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 mb-3'>
        <Tile label='Users' value={totals?.users ?? '-'} />
        <Tile label='Balance held' value={rupees(totals?.balance)} sub='prepaid, not yet used' />
        <Tile label='Spent on live calls' value={rupees(totals?.spent)} />
        <Tile label='Live calls today' value={totals?.liveToday ?? '-'} />
      </div>

      <div className='relative mb-3 max-w-sm'>
        <Search className='w-4 h-4 text-gray-400 absolute left-2.5 top-2.5' />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder='Search name, email, mobile, company'
          className='w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent'
        />
      </div>

      {error && <p className='mb-3 text-sm text-red-600'>{error}</p>}

      <div className='bg-white rounded-xl shadow-sm border border-gray-100 overflow-x-auto'>
        <table className='w-full'>
          <thead>
            <tr className='border-b border-gray-100 bg-gray-50/60'>
              {['User', 'Status', 'Balance', 'Sandbox', 'Rates (₹/call)', 'Live keys', 'Live calls', 'Spent', 'Joined'].map((h) => (
                <th key={h} className={th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className='divide-y divide-gray-100'>
            {loading && (
              <tr>
                <td colSpan={9} className='px-3 py-8 text-center text-sm text-gray-500'>Loading…</td>
              </tr>
            )}
            {!loading && shown.length === 0 && (
              <tr>
                <td colSpan={9} className='px-3 py-8 text-center text-sm text-gray-500'>No console users yet.</td>
              </tr>
            )}
            {shown.map((u) => (
              <tr key={u._id} className='hover:bg-gray-50/80'>
                <td className={td}>
                  <Link to={`/console-users/${u._id}`} className='font-semibold text-gray-900 hover:text-indigo-600'>
                    {u.name}
                  </Link>
                  {u.company && <span className='text-gray-500'> · {u.company}</span>}
                  <div className='text-gray-400'>
                    {u.email} · {u.mobile}
                  </div>
                </td>
                <td className={td}>
                  <span className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold ${u.status === 'active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
                    {u.status === 'active' ? 'Active' : 'Blocked'}
                  </span>
                </td>
                <td className={`${td} font-semibold`}>{rupees(u.balance)}</td>
                <td className={td}>{u.sandboxCredits}</td>
                <td className={`${td} whitespace-nowrap`}>
                  RC {u.rates?.rc ? rupees(u.rates.rc) : '-'} · Chassis {u.rates?.chassis ? rupees(u.rates.chassis) : '-'}
                </td>
                <td className={td}>
                  {u.liveKeys.length === 0 ? (
                    <span className='text-amber-600 font-semibold'>Sandbox only</span>
                  ) : (
                    u.liveKeys.map((k) => (
                      <span key={k.product} className={`mr-1 px-1.5 py-0.5 rounded border text-[10px] font-bold ${k.active ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-gray-50 text-gray-400 border-gray-200 line-through'}`}>
                        {k.product === 'chassis' ? 'Chassis' : 'RC'}
                      </span>
                    ))
                  )}
                </td>
                <td className={td}>
                  {u.stats.liveCalls}
                  {u.stats.liveToday > 0 && <span className='text-gray-400'> ({u.stats.liveToday} today)</span>}
                </td>
                <td className={td}>{rupees(u.stats.spent)}</td>
                <td className={`${td} whitespace-nowrap text-gray-500`}>{formatDate(u.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default ConsoleUsers
