import { useState, useEffect, useCallback, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import RcApiUsageCard from '../components/RcApiUsageCard'
import { providerOption } from '../components/apiProviders'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://api.rtosarthi.com'

// Dates are pinned to India time so the admin's device timezone can't shift a day.
const formatDay = (key) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    weekday: 'short',
    day: '2-digit',
    month: 'short'
  })
}

const formatNumber = (n) => Number(n || 0).toLocaleString('en-IN')

const Tile = ({ label, value, sub, accent = 'text-gray-900', className = '' }) => (
  <div className={`bg-white rounded-xl border border-gray-100 p-2.5 sm:p-4 shadow-sm ${className}`}>
    <p className='text-[10px] sm:text-xs text-gray-500 font-semibold uppercase tracking-wide'>{label}</p>
    <p className={`text-lg sm:text-2xl font-bold mt-0.5 sm:mt-1 tabular-nums ${accent}`}>{value}</p>
    {sub && <p className='text-[11px] text-gray-400 mt-0.5'>{sub}</p>}
  </div>
)

const th = 'px-2.5 sm:px-4 py-2 sm:py-2.5 text-[10px] sm:text-[11px] font-semibold text-gray-500 uppercase tracking-wider'

// API Usage: calls left with the providers and the searches app users and API keys actually made.
// Sales and purchases are on the API Sales page.
// The products searches are counted for (backend getUsage ?product=)
const USAGE_PRODUCTS = {
  rc: { label: 'Vehicle RC', tone: 'bg-indigo-600 text-white' },
  hsrp: { label: 'HSRP', tone: 'bg-teal-600 text-white' },
  chassis: { label: 'Chassis to RC', tone: 'bg-violet-600 text-white' }
}

const ApiUsage = () => {
  const [usage, setUsage] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  // Vehicle RC searches (app + API keys), Chassis searches (app + Chassis to RC API keys) or HSRP (app only)
  const [searchParams, setSearchParams] = useSearchParams()
  const product = USAGE_PRODUCTS[searchParams.get('product')] ? searchParams.get('product') : 'rc'
  // No per-source API key columns (Chassis keys all use the one Chassis to RC API: one "API keys" column)
  const appOnly = product !== 'rc'
  const chassisKeys = product === 'chassis'
  const changeProduct = (value) => setSearchParams(value === 'rc' ? {} : { product: value }, { replace: true })

  // App users and API keys in one list, most used first
  const usageRows = useMemo(
    () =>
      [
        ...(usage?.users || []).map((u) => ({ ...u, rowKey: `u-${u.userId}`, left: u.rcSearchRemaining })),
        ...(usage?.apiKeys || []).map((k) => ({ ...k, rowKey: `k-${k.apiKeyId}`, isKey: true, left: k.remaining }))
      ].sort((a, b) => b.last28 - a.last28 || b.last7 - a.last7),
    [usage]
  )

  const fetchUsage = useCallback(async () => {
    try {
      setLoading(true)
      setError('')
      const res = await fetch(`${BACKEND_URL}/api/admin/api-credits/usage?product=${product}`, { credentials: 'include' })
      const json = await res.json()
      if (!json.success) throw new Error(json.message || 'Failed to load usage')
      setUsage(json.data)
    } catch (err) {
      setError(err.message || 'Failed to load usage')
    } finally {
      setLoading(false)
    }
  }, [product])

  useEffect(() => {
    fetchUsage()
  }, [fetchUsage])

  const reload = () => {
    setRefreshKey((k) => k + 1)
    fetchUsage()
  }

  return (
    <div className='max-w-[1500px] mx-auto'>
      <div className='flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2.5 sm:gap-4 mb-3 sm:mb-6'>
        <div>
          <h1 className='text-xl sm:text-3xl font-bold text-gray-800'>API Usage</h1>
          <p className='text-xs sm:text-base text-gray-600 mt-0.5 sm:mt-1'>
            Calls left with the providers, and the vehicle searches app users and API keys made
          </p>
          <div className='mt-2 inline-flex rounded-lg border border-gray-300 overflow-hidden bg-white' role='group' aria-label='Product'>
            {Object.entries(USAGE_PRODUCTS).map(([value, { label }], i) => (
              <button
                key={value}
                onClick={() => changeProduct(value)}
                aria-pressed={product === value}
                className={`px-3 sm:px-4 py-1.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  product === value ? USAGE_PRODUCTS[value].tone : 'text-gray-600 hover:bg-gray-50'
                } ${i > 0 ? 'border-l border-gray-300' : ''}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className='flex gap-2'>
          <Link
            to='/api-credits'
            className='px-3 py-2 sm:px-4 sm:py-2.5 bg-white border border-gray-300 text-gray-700 rounded-xl hover:bg-gray-50 font-semibold text-sm transition-colors'
          >
            API Sales →
          </Link>
          <button
            onClick={reload}
            disabled={loading}
            className='px-3 py-2 sm:px-4 sm:py-2.5 bg-white border border-gray-300 text-gray-700 rounded-xl hover:bg-gray-50 font-semibold text-sm transition-colors disabled:opacity-50 cursor-pointer'
          >
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Provider quota actually left */}
      <RcApiUsageCard key={refreshKey} className='mb-3 sm:mb-5' />

      {error && (
        <div className='mb-5 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm font-medium'>
          {error}
        </div>
      )}

      {loading && !usage ? (
        <div className='space-y-4'>
          <div className='grid grid-cols-3 gap-3'>
            {[0, 1, 2].map((i) => (
              <div key={i} className='h-24 bg-white rounded-xl border border-gray-100 animate-pulse' />
            ))}
          </div>
          <div className='h-64 bg-white rounded-xl border border-gray-100 animate-pulse' />
        </div>
      ) : (
        usage && (
          <>
          {/* Searches users actually made */}
          <div className='mb-3 sm:mb-5'>
            <div className='flex flex-wrap items-baseline justify-between gap-x-2 mb-2'>
              <h2 className='text-sm font-bold text-gray-800'>{USAGE_PRODUCTS[product].label} searches made</h2>
              <p className='text-[11px] text-gray-400'>
                {usage?.trackingSince
                  ? `Counting since ${formatDay(usage.trackingSince)} · searches before that are not included`
                  : 'No search has been counted yet · counting starts with the next search'}
              </p>
            </div>
            <div className='grid grid-cols-3 gap-2 sm:gap-3 mb-3'>
              <Tile label='Today' value={formatNumber(usage?.totals?.today)} sub='searches so far today' />
              <Tile
                label='Last 7 Days'
                value={formatNumber(usage?.totals?.last7)}
                sub={`avg ${formatNumber(usage?.totals?.avg7)} per day`}
              />
              <Tile
                label='Last 28 Days'
                value={formatNumber(usage?.totals?.last28)}
                sub={`avg ${formatNumber(usage?.totals?.avg28)} per day`}
              />
            </div>

            {!appOnly && (
            <p className='mb-3 text-[11px] text-gray-500'>
              API key calls · today: API 1 (Nikhil, removed) <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api1Today)}</span>
              {' · '}Parzival API <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api3Today)}</span>
              {' · '}PeriOne API <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api4Today)}</span>
              {' · '}API 7 <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api7Today)}</span>
              {' · '}PeriOne + API 7 (transport advanced) <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api47Today)}</span>
              {' · '}API 8 (Surepass) <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api8Today)}</span>
              {' · '}API 9 (RechargeKit) <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api9Today)}</span>
              {' · '}API 10 (KDAPI) <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api10Today)}</span>
              {' · '}API 10 + 7 <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api107Today)}</span>
              {' · '}API 8 + 1 <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api81Today)}</span>
              {' · last 28 days: '}API 1 (Nikhil, removed) <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api1Last28)}</span>
              {' · '}Parzival API <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api3Last28)}</span>
              {' · '}PeriOne API <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api4Last28)}</span>
              {' · '}API 7 <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api7Last28)}</span>
              {' · '}PeriOne + API 7 (transport advanced) <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api47Last28)}</span>
              {' · '}API 8 (Surepass) <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api8Last28)}</span>
              {' · '}API 9 (RechargeKit) <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api9Last28)}</span>
              {' · '}API 10 (KDAPI) <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api10Last28)}</span>
              {' · '}API 10 + 7 <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api107Last28)}</span>
              {' · '}API 8 + 1 <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.api81Last28)}</span>
              {' · '}App <span className='font-semibold text-gray-800'>{formatNumber(usage?.totals?.appLast28)}</span>
              {/* Calls served by the removed APIs (API 2, API 5, API 2 + 4, API 3 + 2) before they went */}
              {usage?.totals?.removedLast28 > 0 && <>{' · '}removed APIs <span className='font-semibold text-gray-800'>{formatNumber(usage.totals.removedLast28)}</span></>}
            </p>
            )}

            <div className='grid grid-cols-1 xl:grid-cols-2 gap-3 sm:gap-5'>
              {/* Day-wise */}
              <div className='bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden'>
                <h3 className='text-sm font-bold text-gray-800 p-3 border-b border-gray-100'>Day-wise usage · last 7 days</h3>
                <div className='overflow-x-auto'>
                <table className='w-full'>
                  <thead>
                    <tr className='border-b border-gray-100 bg-gray-50/60'>
                      <th className={`${th} text-left`}>Day</th>
                      <th className={`${th} text-right`}>App</th>
                      {chassisKeys && <th className={`${th} text-right`} title='Calls made with Chassis to RC API keys'>API keys</th>}
                      {!appOnly && <th className={`${th} text-right`} title='API key calls served by API 1 – Nikhil API (removed; older calls only)'>API 1 (old)</th>}
                      {!appOnly && <th className={`${th} text-right`} title='API key calls served by API 3 – Parzival API'>Parzival</th>}
                      {!appOnly && <th className={`${th} text-right`} title='API key calls served by API 4 – PeriOne API'>PeriOne</th>}
                      {!appOnly && <th className={`${th} text-right`} title='API key calls served by API 7 – Telegram basic details'>API 7</th>}
                      {!appOnly && <th className={`${th} text-right`} title='API key calls served by PeriOne + API 7 (transport advanced)'>PeriOne + API 7</th>}
                      {!appOnly && <th className={`${th} text-right`} title='API key calls served by API 8 – Surepass API'>API 8</th>}
                      {!appOnly && <th className={`${th} text-right`} title='API key calls served by API 9 – RechargeKit API'>API 9</th>}
                      {!appOnly && <th className={`${th} text-right`} title='API key calls served by API 10 – KDAPI'>API 10</th>}
                      {!appOnly && <th className={`${th} text-right`} title='API key calls of keys set to API 10 + API 7 (fallback)'>API 10 + 7</th>}
                      {!appOnly && <th className={`${th} text-right`} title='API key calls of keys set to API 8 + API 1 (mobile): record from Surepass, mobile from IDSPay RC to Mobile'>API 8 + 1</th>}
                      <th className={`${th} text-right`}>Total</th>
                      <th className={`${th} text-right`} title='Users and API keys that searched that day'>Active</th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-gray-100'>
                    {(usage?.days || []).slice(0, 7).map((day) => (
                      <tr key={day.date} className='hover:bg-gray-50/80 transition-colors'>
                        <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 whitespace-nowrap'>
                          {formatDay(day.date)}
                          {day.date === usage.today && <span className='ml-1.5 text-[10px] font-bold text-indigo-600 uppercase'>Today</span>}
                        </td>
                        <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber(day.appCount)}</td>
                        {chassisKeys && <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber(day.keyCount)}</td>}
                        {!appOnly && <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber(day.api1Count)}</td>}
                        {!appOnly && <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber(day.api3Count)}</td>}
                        {!appOnly && <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber(day.api4Count)}</td>}
                        {!appOnly && <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber(day.api7Count)}</td>}
                        {!appOnly && <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber(day.api47Count)}</td>}
                        {!appOnly && <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber(day.api8Count)}</td>}
                        {!appOnly && <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber(day.api9Count)}</td>}
                        {!appOnly && <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber(day.api10Count)}</td>}
                        {!appOnly && <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber(day.api107Count)}</td>}
                        {!appOnly && <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber(day.api81Count)}</td>}
                        <td className={`px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-right tabular-nums ${day.count ? 'font-bold text-gray-900' : 'text-gray-400'}`}>
                          {formatNumber(day.count)}
                        </td>
                        <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber((day.users || 0) + (day.keys || 0))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>

              {/* User-wise */}
              <div className='bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden flex flex-col'>
                <h3 className='text-sm font-bold text-gray-800 p-3 border-b border-gray-100'>
                  {appOnly && !chassisKeys ? 'Usage by user' : <>Usage by user &amp; API key</>}
                  {usageRows.length > 0 && <span className='font-normal text-gray-400'> ({usageRows.length})</span>}
                </h3>
                {usageRows.length ? (
                  // Side by side (xl) the list takes the height of the day-wise card and scrolls; stacked it is capped to about the same height
                  <div className='relative max-h-[340px] overflow-auto xl:max-h-none xl:flex-1 xl:min-h-0'>
                    <div className='xl:absolute xl:inset-0 xl:overflow-auto'>
                      <table className='w-full'>
                        <thead className='sticky top-0 z-10 bg-gray-50'>
                          <tr className='border-b border-gray-100'>
                            <th className={`${th} text-left`}>User</th>
                            <th className={`${th} text-right`}>Today</th>
                            <th className={`${th} text-right`}>Last 7 Days</th>
                            <th className={`${th} text-right`}>Last 28 Days</th>
                            <th className={`${th} text-right`}>Left</th>
                          </tr>
                        </thead>
                        <tbody className='divide-y divide-gray-100'>
                          {usageRows.map((u) => (
                            <tr key={u.rowKey} className='hover:bg-gray-50/80 transition-colors'>
                              <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs'>
                                {u.isKey ? (
                                  <>
                                    <Link to={`/api-keys/${u.apiKeyId}`} className='font-semibold text-gray-900 hover:text-indigo-600'>
                                      {u.name || 'Deleted API key'}
                                    </Link>
                                    <div className='text-gray-400'>
                                      {chassisKeys ? (
                                        <span className='mr-1 rounded px-1 py-px text-[10px] font-bold uppercase bg-violet-100 text-violet-700'>API key · Chassis</span>
                                      ) : (
                                        <span
                                          className={`mr-1 rounded px-1 py-px text-[10px] font-bold uppercase ${providerOption(u.provider).tag}`}
                                        >
                                          API key · {providerOption(u.provider).short}
                                        </span>
                                      )}
                                      {u.userName}
                                      {!u.active && <span className='ml-1 text-rose-500'>· off</span>}
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <div className='font-semibold text-gray-900'>{u.name || 'Deleted user'}</div>
                                    <div className='text-gray-400'>{u.mobile1 || ''}</div>
                                  </>
                                )}
                              </td>
                              <td className={`px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-right tabular-nums ${u.today ? 'font-bold text-gray-900' : 'text-gray-400'}`}>
                                {formatNumber(u.today)}
                              </td>
                              <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber(u.last7)}</td>
                              <td className='px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-gray-700 text-right tabular-nums'>{formatNumber(u.last28)}</td>
                              <td className={`px-2.5 sm:px-4 py-2 sm:py-2.5 text-xs text-right tabular-nums ${u.left <= 0 ? 'font-bold text-rose-600' : 'text-gray-700'}`}>
                                {formatNumber(u.left)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <p className='p-6 text-center text-sm text-gray-500'>No user or API key has searched in the last 28 days.</p>
                )}
              </div>
            </div>
          </div>
          </>
        )
      )}
    </div>
  )
}

export default ApiUsage
