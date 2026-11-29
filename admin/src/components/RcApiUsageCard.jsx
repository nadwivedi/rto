import { useState, useEffect, useCallback } from 'react'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://api.rtosarthi.com'

const formatDateTime = (value) => {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

const formatNumber = (n) => Number(n || 0).toLocaleString('en-IN')

// Vehicle API balances for the admin panel: API 5 HSRP calls left, API 3's wallet and API 7's credits.
// The providers only report these on a search response, so the figures are as of the last search.
const RcApiUsageCard = ({ className = '' }) => {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchUsage = useCallback(async () => {
    try {
      setLoading(true)
      setError('')
      const response = await fetch(`${BACKEND_URL}/api/admin/users/rc-api-usage`, {
        credentials: 'include'
      })
      const json = await response.json()
      if (json.success) {
        setData(json.data)
      } else {
        setError(json.message || 'Failed to load vehicle API limit')
      }
    } catch {
      setError('Failed to load vehicle API limit')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchUsage()
  }, [fetchUsage])

  return (
    <div className={`grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4 ${className}`}>
    <div className='bg-white rounded-xl p-4 shadow-sm border border-gray-100'>
      <div className='flex items-start justify-between gap-3'>
        <div>
          <p className='text-xs text-gray-500 font-semibold uppercase tracking-wide'>API 5 HSRP</p>
          <p className='text-[11px] text-gray-400 mt-0.5'>HSRP (number plate) calls left with parzivalapi.online</p>
        </div>
        <button
          onClick={fetchUsage}
          disabled={loading}
          className='p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors disabled:opacity-40 disabled:cursor-wait cursor-pointer shrink-0'
          title='Reload (does not use an API search)'
        >
          <svg className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} fill='none' stroke='currentColor' viewBox='0 0 24 24'>
            <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15' />
          </svg>
        </button>
      </div>
      {error ? (
        <p className='text-sm text-red-600 mt-3'>{error}</p>
      ) : loading && !data ? (
        <div className='mt-3 h-8 w-32 bg-gray-100 rounded animate-pulse' />
      ) : (
        <Api5HsrpRow usage={data?.hsrpUsage} allocation={data?.hsrpAllocation} />
      )}
    </div>
    <ParzivalCard usage={data?.api3Usage} chassisUsage={data?.chassisUsage} chassisAllocation={data?.chassisAllocation} loading={loading && !data} error={error} />
    <Api7Card usage={data?.api7Usage} allocation={data?.allocation} loading={loading && !data} error={error} />
    </div>
  )
}

// API 5 HSRP calls left, from the last HSRP reply, and what is still promised to users
const Api5HsrpRow = ({ usage, allocation }) => {
  const has = usage && usage.remaining !== null && usage.remaining !== undefined
  const left = has ? usage.remaining : null
  const oversold = has && allocation && allocation.allocatedRemaining > left
  return (
    <div className='mt-3'>
      {has ? (
        <>
          <div className='flex flex-wrap items-baseline gap-x-2 gap-y-0.5'>
            <span className={`text-3xl font-bold tabular-nums ${left <= 0 ? 'text-red-600' : left <= 10 ? 'text-orange-600' : 'text-gray-900'}`}>
              {formatNumber(left)}
            </span>
            <span className='text-sm text-gray-500'>calls left</span>
            {usage.lastCharge > 0 && <span className='text-sm text-gray-400'>· ₹{usage.lastCharge} per call</span>}
          </div>
          <p className='text-[11px] text-gray-400 mt-2'>
            As of the last HSRP search
            {usage.checkedAt && <> on {formatDateTime(usage.checkedAt)}</>}
            {usage.lastVehicleNumber && <> ({usage.lastVehicleNumber})</>}.
          </p>
        </>
      ) : (
        <p className='text-sm text-gray-500'>No HSRP search has been made yet. The calls left appear here after the first one.</p>
      )}
      {allocation?.users > 0 && (
        <p className={`text-[11px] mt-1 ${oversold ? 'text-orange-700 font-semibold' : 'text-gray-500'}`}>
          {oversold && <span aria-hidden='true'>⚠️ </span>}
          {formatNumber(allocation.allocatedRemaining)} HSRP search{allocation.allocatedRemaining === 1 ? '' : 'es'} still allotted to {allocation.users} user
          {allocation.users === 1 ? '' : 's'}
          {oversold && <> — more than API 5 has left</>}.
        </p>
      )}
    </div>
  )
}

// API 7 (vehicleinfo.online, Telegram basic details): credits left, from its last reply
// `allocation`: RC searches still promised to users (API 7 is the default source)
const Api7Card = ({ usage, allocation, loading, error }) => {
  const has = usage && usage.remaining !== null && usage.remaining !== undefined
  const left = has ? usage.remaining : null
  const oversold = has && allocation && allocation.allocatedRemaining > left
  return (
    <div className='bg-white rounded-xl p-4 shadow-sm border border-gray-100'>
      <p className='text-xs text-gray-500 font-semibold uppercase tracking-wide'>API 7 Credits</p>
      <p className='text-[11px] text-gray-400 mt-0.5'>Telegram basic details · vehicleinfo.online (also used by PeriOne + API 7 (transport advanced))</p>
      {error ? (
        <p className='text-sm text-red-600 mt-3'>{error}</p>
      ) : loading ? (
        <div className='mt-3 h-8 w-32 bg-gray-100 rounded animate-pulse' />
      ) : !has ? (
        <p className='text-sm text-gray-500 mt-3'>No API 7 search has been made yet. The credits left appear here after the first one.</p>
      ) : (
        <>
          <div className='flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-3'>
            <span className={`text-3xl font-bold tabular-nums ${left <= 0 ? 'text-red-600' : left <= 50 ? 'text-orange-600' : 'text-gray-900'}`}>{formatNumber(left)}</span>
            <span className='text-sm text-gray-500'>credits left</span>
            {usage.lastCharge > 0 && <span className='text-sm text-gray-400'>· {usage.lastCharge} per search</span>}
          </div>
          <p className='text-[11px] text-gray-400 mt-2'>
            As of the last search
            {usage.checkedAt && <> on {formatDateTime(usage.checkedAt)}</>}
            {usage.lastVehicleNumber && <> ({usage.lastVehicleNumber})</>}.
          </p>
          {allocation?.users > 0 && (
            <p className={`text-[11px] mt-1 ${oversold ? 'text-orange-700 font-semibold' : 'text-gray-500'}`}>
              {oversold && <span aria-hidden='true'>⚠️ </span>}
              {formatNumber(allocation.allocatedRemaining)} RC search{allocation.allocatedRemaining === 1 ? '' : 'es'} still allotted to {allocation.users} user
              {allocation.users === 1 ? '' : 's'}
              {oversold && <> — more than API 7 has left</>}.
            </p>
          )}
        </>
      )}
    </div>
  )
}

const DAY_MS = 24 * 60 * 60 * 1000
const formatMoney = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const formatDate = (value) =>
  new Date(value).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })

// API 3 – Parzival API: wallet balance, quota and access expiry, as sent in the meta of its last reply
const ParzivalCard = ({ usage, chassisUsage, chassisAllocation, loading, error }) => {
  // Time read once when the card mounts, for the days-left count
  const [now] = useState(() => Date.now())
  const has = (v) => v !== null && v !== undefined
  const wallet = usage?.walletBalance
  const charge = usage?.lastCharge
  // How many more searches the wallet pays for at the last search's price
  const searchesLeft = has(wallet) && charge > 0 ? Math.floor(wallet / charge) : null
  const expires = usage?.accessExpiresAt ? new Date(usage.accessExpiresAt) : null
  const daysLeft = expires ? Math.ceil((expires.getTime() - now) / DAY_MS) : null

  let status = null
  if (usage) {
    if ((has(wallet) && wallet <= 0) || usage.quotaRemaining === 0 || (daysLeft !== null && daysLeft <= 0)) {
      status = { label: daysLeft !== null && daysLeft <= 0 ? 'Expired' : 'Exhausted', icon: '⛔', chip: 'bg-red-50 text-red-700 border-red-200' }
    } else if ((searchesLeft !== null && searchesLeft <= 25) || (daysLeft !== null && daysLeft <= 7)) {
      status = { label: 'Running low', icon: '⚠️', chip: 'bg-orange-50 text-orange-700 border-orange-200' }
    } else {
      status = { label: 'Healthy', icon: '✓', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
    }
  }

  return (
    <div className='bg-white rounded-xl p-4 shadow-sm border border-gray-100'>
      <div className='flex items-start justify-between gap-3'>
        <div>
          <p className='text-xs text-gray-500 font-semibold uppercase tracking-wide'>API 3 – Parzival API</p>
          <p className='text-[11px] text-gray-400 mt-0.5'>Wallet, quota and access with ParzivalHub</p>
        </div>
        {status && (
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-bold shrink-0 ${status.chip}`}>
            <span aria-hidden='true'>{status.icon}</span>
            {status.label}
          </span>
        )}
      </div>

      {error ? null : loading ? (
        <div className='mt-3 grid grid-cols-3 gap-2'>
          {[0, 1, 2].map((i) => <div key={i} className='h-14 bg-gray-100 rounded-lg animate-pulse' />)}
        </div>
      ) : !usage ? (
        <p className='text-sm text-gray-500 mt-3'>
          No Parzival API search has been made yet. The wallet, quota and expiry appear here after the first search.
        </p>
      ) : (
        <>
          <div className='mt-3 grid grid-cols-3 gap-2'>
            <div className='p-2.5 rounded-lg bg-emerald-50/60 border border-emerald-100'>
              <p className='text-[10px] font-semibold text-gray-500 uppercase tracking-wide'>Wallet balance</p>
              <p className='text-lg sm:text-xl font-bold text-gray-900 tabular-nums'>{has(wallet) ? formatMoney(wallet) : '—'}</p>
              {searchesLeft !== null && <p className='text-[11px] text-gray-500'>≈ {formatNumber(searchesLeft)} searches</p>}
            </div>
            <div className='p-2.5 rounded-lg bg-gray-50 border border-gray-100'>
              <p className='text-[10px] font-semibold text-gray-500 uppercase tracking-wide'>Quota left</p>
              <p className='text-lg sm:text-xl font-bold text-gray-900 tabular-nums'>{has(usage.quotaRemaining) ? formatNumber(usage.quotaRemaining) : '—'}</p>
              {has(charge) && <p className='text-[11px] text-gray-500'>{formatMoney(charge)} per search</p>}
            </div>
            <div className={`p-2.5 rounded-lg border ${daysLeft !== null && daysLeft <= 7 ? 'bg-orange-50 border-orange-200' : 'bg-gray-50 border-gray-100'}`}>
              <p className='text-[10px] font-semibold text-gray-500 uppercase tracking-wide'>Access expires</p>
              <p className='text-sm sm:text-base font-bold text-gray-900'>{expires ? formatDate(expires) : '—'}</p>
              {daysLeft !== null && (
                <p className={`text-[11px] ${daysLeft <= 7 ? 'text-orange-700 font-semibold' : 'text-gray-500'}`}>
                  {daysLeft > 0 ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} left` : 'Expired'}
                </p>
              )}
            </div>
          </div>
          <p className='text-[11px] text-gray-400 mt-2'>
            As of the last search
            {usage.checkedAt && <> on {formatDateTime(usage.checkedAt)}</>}
            {usage.lastVehicleNumber && <> ({usage.lastVehicleNumber})</>}. Updates after every Parzival API search.
          </p>
        </>
      )}

      {/* Same account and wallet, separate API: Chassis -> RC, with its own quota and price */}
      {!error && !loading && <ChassisRow usage={chassisUsage} allocation={chassisAllocation} now={now} />}
    </div>
  )
}

// Chassis to RC (POST /v1/chassis-to-rc) quota and price from its last reply, and what is still promised to users
const ChassisRow = ({ usage, allocation, now }) => {
  const has = (v) => v !== null && v !== undefined
  const quota = usage?.quotaRemaining
  const expires = usage?.accessExpiresAt ? new Date(usage.accessExpiresAt) : null
  const daysLeft = expires ? Math.ceil((expires.getTime() - now) / DAY_MS) : null
  const oversold = has(quota) && allocation && allocation.allocatedRemaining > quota
  return (
    <div className='mt-3 pt-3 border-t border-gray-100'>
      <div className='flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1'>
        <p className='text-[11px] font-semibold text-violet-700 uppercase tracking-wide'>Chassis to RC</p>
        {usage ? (
          <p className='text-sm'>
            {has(quota) ? (
              <>
                <span className={`text-xl font-bold tabular-nums ${quota <= 0 ? 'text-red-600' : quota <= 10 ? 'text-orange-600' : 'text-gray-900'}`}>
                  {formatNumber(quota)}
                </span>
                <span className='text-gray-500'> quota left</span>
              </>
            ) : (
              <span className='text-gray-500'>No quota limit sent</span>
            )}
            {usage.lastCharge > 0 && <span className='text-gray-400'> · {formatMoney(usage.lastCharge)} per search</span>}
            {daysLeft !== null && (
              <span className={daysLeft <= 7 ? 'text-orange-700 font-semibold' : 'text-gray-400'}>
                {' · '}{daysLeft > 0 ? `access ${daysLeft} day${daysLeft === 1 ? '' : 's'} left` : 'access expired'}
              </span>
            )}
          </p>
        ) : (
          <p className='text-xs text-gray-400'>Shown after the first chassis search</p>
        )}
      </div>
      {allocation?.users > 0 && (
        <p className={`text-[11px] mt-0.5 ${oversold ? 'text-orange-700 font-semibold' : 'text-gray-500'}`}>
          {formatNumber(allocation.allocatedRemaining)} chassis search{allocation.allocatedRemaining === 1 ? '' : 'es'} still allotted to {allocation.users} user
          {allocation.users === 1 ? '' : 's'}
          {oversold && <> — more than the ParzivalHub quota left</>}.
        </p>
      )}
      {usage?.checkedAt && (
        <p className='text-[11px] text-gray-400 mt-0.5'>
          Last chassis search {formatDateTime(usage.checkedAt)}
          {usage.lastChassisNumber && <> ({usage.lastChassisNumber})</>}
        </p>
      )}
    </div>
  )
}

export default RcApiUsageCard
