import { useState, useEffect, useCallback, useRef } from 'react'
import { RefreshCw } from 'lucide-react'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://api.rtosarthi.com'

// India date 'YYYY-MM-DD', `offset` days from today
const istDay = (offset = 0) => new Date(Date.now() + 5.5 * 3600 * 1000 + offset * 86400000).toISOString().slice(0, 10)
const formatDay = (day) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
const formatNumber = (n) => Number(n || 0).toLocaleString('en-IN')
const rate = (part, whole) => (whole ? (part / whole) * 100 : null)
const formatRate = (value) => (value === null ? '-' : `${value.toFixed(1)}%`)
const formatSeconds = (ms) => (ms ? `${(ms / 1000).toFixed(1)}s` : '-')
const STATUS_NAMES = { 0: 'No reply (timeout / network)', 200: 'OK', 404: 'Not found', 422: 'No record', 429: 'Too many requests', 500: 'Server error', 502: 'Bad gateway', 503: 'Service unavailable', 504: 'Gateway timeout' }

// The APIs whose retries are saved. `retried`: what is asked again, `answered`: what counts as success.
const APIS = {
  api8: {
    label: 'API 8 (Surepass)',
    company: 'Surepass',
    retried: 'HTTP 500 / 502 / 503',
    answered: 'vehicle found or a plain not found',
    statusNames: {}
  },
  api1: {
    label: 'API 1 (IDSPay mobile)',
    company: 'IDSPay',
    retried: '"no mobile found" (404), HTTP 500 / 502 / 503 / 504 / 429, timeouts, non-JSON replies and dropped connections',
    answered: 'mobile found or "no mobile found"',
    statusNames: { 404: 'No mobile found (retried)' }
  }
}

const RANGES = [
  { id: 'today', label: 'Today', days: 1 },
  { id: '7', label: 'Last 7 days', days: 7 },
  { id: '30', label: 'Last 30 days', days: 30 },
  { id: 'custom', label: 'Date range' }
]

const th = 'px-2.5 sm:px-3 py-2 text-[10px] sm:text-[11px] font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap'
const td = 'px-2.5 sm:px-3 py-2 text-xs tabular-nums'
const input = 'px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent'

// Success = Surepass answered: the vehicle, or a plain "not found"
const successOf = (t, first) => (first ? t.firstFound + t.firstNotFound : t.found + t.notFound)

// One method's success rate, as a number and a thin bar
const RateCard = ({ title, note, value, found, notFound, failed, accent }) => (
  <div className='bg-white rounded-xl shadow-sm border border-gray-100 p-4'>
    <div className='text-[11px] font-semibold text-gray-500 uppercase tracking-wider'>{title}</div>
    <div className={`text-3xl font-bold mt-1 tabular-nums ${accent ? 'text-indigo-700' : 'text-gray-800'}`}>{formatRate(value)}</div>
    <div className='h-2 mt-2 rounded-full bg-gray-100 overflow-hidden' role='img' aria-label={`Success rate ${formatRate(value)}`}>
      <div className={`h-full rounded-full ${accent ? 'bg-indigo-600' : 'bg-gray-400'}`} style={{ width: `${value || 0}%` }} />
    </div>
    <div className='text-[11px] text-gray-600 mt-2 tabular-nums'>
      {formatNumber(found)} found · {formatNumber(notFound)} not found · <span className='font-semibold'>{formatNumber(failed)} failed</span>
    </div>
    <div className='text-[11px] text-gray-400 mt-1'>{note}</div>
  </div>
)

const Tile = ({ label, value, note }) => (
  <div className='bg-white rounded-xl shadow-sm border border-gray-100 p-3'>
    <div className='text-[10px] font-semibold text-gray-500 uppercase tracking-wider'>{label}</div>
    <div className='text-xl font-bold text-gray-800 mt-0.5 tabular-nums'>{value}</div>
    {note && <div className='text-[10px] text-gray-400 mt-0.5'>{note}</div>}
  </div>
)

const Api8Stats = () => {
  const [api, setApi] = useState('api8')
  const [range, setRange] = useState('7')
  const [customFrom, setCustomFrom] = useState(istDay(-6))
  const [customTo, setCustomTo] = useState(istDay())
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const requestId = useRef(0)

  const preset = RANGES.find((r) => r.id === range)
  const from = range === 'custom' ? customFrom : istDay(-(preset.days - 1))
  const to = range === 'custom' ? customTo : istDay()

  const load = useCallback(async () => {
    const id = ++requestId.current
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ from, to, api })
      const response = await fetch(`${BACKEND_URL}/api/admin/searches/api8-stats?${params}`, { credentials: 'include' })
      const json = await response.json()
      if (id !== requestId.current) return
      if (!json.success) throw new Error(json.message || 'Failed to load the stats')
      setStats(json.data)
    } catch (err) {
      if (id === requestId.current) setError(err.message || 'Failed to load the stats')
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }, [from, to, api])

  useEffect(() => {
    if (from && to) load()
  }, [load, from, to])

  const info = APIS[api]
  const name = info.company
  // A reply for the other API is not shown while the new one loads
  const t = stats?.api === api ? stats.totals : null
  const firstRate = t ? rate(successOf(t, true), t.lookups) : null
  const finalRate = t ? rate(successOf(t, false), t.lookups) : null
  const recovered = t ? successOf(t, false) - successOf(t, true) : 0
  const totalCalls = (stats?.statuses || []).reduce((n, s) => n + s.calls, 0)

  return (
    <div>
      <div className='flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-3 sm:mb-4'>
        <div>
          <h1 className='text-xl sm:text-2xl font-bold text-gray-800'>Retry Stats</h1>
          <p className='text-xs sm:text-sm text-gray-500 mt-0.5'>
            {info.label} on one call, as before, vs. what users get now that {info.retried} are retried. Users never see the retries.
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className='self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 cursor-pointer'
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Date range */}
      <div className='bg-white rounded-xl shadow-sm border border-gray-100 p-3 mb-3 flex flex-wrap items-center gap-2'>
        <div className='inline-flex rounded-lg border border-gray-300 overflow-hidden' role='group' aria-label='API'>
          {Object.entries(APIS).map(([id, a]) => (
            <button
              key={id}
              onClick={() => setApi(id)}
              aria-pressed={api === id}
              className={`px-3 py-1.5 text-xs font-semibold cursor-pointer border-r border-gray-300 last:border-r-0 ${
                api === id ? 'bg-gray-800 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>
        <div className='inline-flex rounded-lg border border-gray-300 overflow-hidden' role='group' aria-label='Dates'>
          {RANGES.map((r) => (
            <button
              key={r.id}
              onClick={() => setRange(r.id)}
              className={`px-3 py-1.5 text-xs font-semibold cursor-pointer border-r border-gray-300 last:border-r-0 ${
                range === r.id ? 'bg-indigo-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
        {range === 'custom' && (
          <div className='flex items-center gap-1.5'>
            <input type='date' value={customFrom} max={customTo || undefined} onChange={(e) => setCustomFrom(e.target.value)} className={input} aria-label='From' />
            <span className='text-xs text-gray-500'>to</span>
            <input type='date' value={customTo} min={customFrom || undefined} max={istDay()} onChange={(e) => setCustomTo(e.target.value)} className={input} aria-label='To' />
          </div>
        )}
      </div>

      {error && <p className='text-sm text-red-600 mb-3'>{error}</p>}

      {loading && !t ? (
        <div className='h-48 bg-white rounded-xl border border-gray-100 animate-pulse' />
      ) : !t ? (
        <div className='bg-white rounded-xl shadow-sm border border-gray-100 p-6 text-center text-sm text-gray-500'>
          No {info.label} searches in these dates. Stats are saved from the moment retries went live.
        </div>
      ) : (
        <>
          {/* Before vs now */}
          <div className='grid grid-cols-1 md:grid-cols-3 gap-3 mb-3'>
            <RateCard
              title={`${name} alone (old method)`}
              note='What the first call gave: one call per search, no retry'
              value={firstRate}
              found={t.firstFound}
              notFound={t.firstNotFound}
              failed={t.firstFailed}
            />
            <RateCard
              title='With our retries (now)'
              note={`What users got after retrying ${info.retried}`}
              value={finalRate}
              found={t.found}
              notFound={t.notFound}
              failed={t.failed}
              accent
            />
            <div className='bg-white rounded-xl shadow-sm border border-gray-100 p-4'>
              <div className='text-[11px] font-semibold text-gray-500 uppercase tracking-wider'>Improvement</div>
              <div className='text-3xl font-bold mt-1 tabular-nums text-gray-800'>
                {firstRate === null ? '-' : `+${(finalRate - firstRate).toFixed(1)}`}
                <span className='text-base font-semibold text-gray-500'> points</span>
              </div>
              <div className='text-[11px] text-gray-600 mt-2'>
                <span className='font-semibold'>{formatNumber(recovered)}</span> searches saved by retries
                {t.firstFailed > 0 && <> ({formatRate(rate(recovered, t.firstFailed))} of first-call failures)</>}
              </div>
              {t.found > t.firstFound && (
                <div className='text-[11px] text-gray-600 mt-1'>
                  <span className='font-semibold'>{formatNumber(t.found - t.firstFound)}</span> more {api === 'api1' ? 'mobiles' : 'vehicles'} found than on the first call
                </div>
              )}
              <div className='text-[11px] text-gray-400 mt-1'>Success = {name} answered ({info.answered})</div>
            </div>
          </div>

          {/* Calls made */}
          <div className='grid grid-cols-2 lg:grid-cols-6 gap-3 mb-3'>
            <Tile label='Searches' value={formatNumber(t.lookups)} />
            <Tile label={`${name} calls`} value={formatNumber(t.hits)} note='Every hit, retries included' />
            <Tile label='Extra calls (retries)' value={formatNumber(t.retries)} note={`Retried: ${info.retried}`} />
            <Tile label='Calls per search' value={(t.hits / t.lookups).toFixed(2)} />
            <Tile label='Searches retried' value={formatNumber(t.retried)} note={formatRate(rate(t.retried, t.lookups))} />
            <Tile label='Avg time' value={formatSeconds(t.durationMs / t.lookups)} note={t.retried ? `${formatSeconds(t.retriedDurationMs / t.retried)} when retried` : undefined} />
          </div>

          <div className='grid grid-cols-1 lg:grid-cols-2 gap-3 mb-3'>
            {/* Retries per search */}
            <div className='bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden'>
              <div className='px-3 py-2 border-b border-gray-100 text-sm font-semibold text-gray-700'>Retries per search</div>
              <table className='w-full'>
                <thead className='bg-gray-50'>
                  <tr>
                    <th className={`${th} text-left`}>Retries</th>
                    <th className={`${th} text-right`}>Searches</th>
                    <th className={`${th} text-left w-1/3`}>Share</th>
                    <th className={`${th} text-right`}>Still failed</th>
                  </tr>
                </thead>
                <tbody className='divide-y divide-gray-100'>
                  {stats.byRetries.map((r) => (
                    <tr key={r.retries}>
                      <td className={td}>{r.retries === 0 ? 'None (first call)' : r.retries}</td>
                      <td className={`${td} text-right`}>{formatNumber(r.lookups)}</td>
                      <td className={td}>
                        <div className='h-1.5 rounded-full bg-gray-100 overflow-hidden' title={formatRate(rate(r.lookups, t.lookups))}>
                          <div className='h-full rounded-full bg-indigo-500' style={{ width: `${rate(r.lookups, t.lookups)}%` }} />
                        </div>
                      </td>
                      <td className={`${td} text-right ${r.failed ? 'text-red-600 font-semibold' : 'text-gray-400'}`}>{formatNumber(r.failed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* What the API answered, call by call */}
            <div className='bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden'>
              <div className='px-3 py-2 border-b border-gray-100 text-sm font-semibold text-gray-700'>{name} replies, every call</div>
              <table className='w-full'>
                <thead className='bg-gray-50'>
                  <tr>
                    <th className={`${th} text-left`}>HTTP</th>
                    <th className={`${th} text-right`}>Calls</th>
                    <th className={`${th} text-right`}>Share</th>
                  </tr>
                </thead>
                <tbody className='divide-y divide-gray-100'>
                  {stats.statuses.map((s) => (
                    <tr key={s.status}>
                      <td className={td}>
                        <span className='font-semibold'>{s.status || '-'}</span>{' '}
                        <span className='text-gray-500'>{info.statusNames[s.status] || STATUS_NAMES[s.status] || ''}</span>
                      </td>
                      <td className={`${td} text-right`}>{formatNumber(s.calls)}</td>
                      <td className={`${td} text-right text-gray-500`}>{formatRate(rate(s.calls, totalCalls))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Day by day */}
          <div className='bg-white rounded-xl shadow-sm border border-gray-100 overflow-x-auto'>
            <div className='px-3 py-2 border-b border-gray-100 text-sm font-semibold text-gray-700'>Day by day</div>
            <table className='w-full'>
              <thead className='bg-gray-50'>
                <tr>
                  <th className={`${th} text-left`}>Day</th>
                  <th className={`${th} text-right`}>Searches</th>
                  <th className={`${th} text-right`}>{name} calls</th>
                  <th className={`${th} text-right`}>Old method</th>
                  <th className={`${th} text-right`}>With retries</th>
                  <th className={`${th} text-right`}>Saved by retries</th>
                  <th className={`${th} text-right`}>Still failed</th>
                </tr>
              </thead>
              <tbody className='divide-y divide-gray-100'>
                {stats.days.map((d) => (
                  <tr key={d.day}>
                    <td className={`${td} whitespace-nowrap`}>{formatDay(d.day)}</td>
                    <td className={`${td} text-right`}>{formatNumber(d.lookups)}</td>
                    <td className={`${td} text-right`}>{formatNumber(d.hits)}</td>
                    <td className={`${td} text-right text-gray-600`}>{formatRate(rate(successOf(d, true), d.lookups))}</td>
                    <td className={`${td} text-right font-semibold text-indigo-700`}>{formatRate(rate(successOf(d, false), d.lookups))}</td>
                    <td className={`${td} text-right`}>{formatNumber(successOf(d, false) - successOf(d, true))}</td>
                    <td className={`${td} text-right ${d.failed ? 'text-red-600 font-semibold' : 'text-gray-400'}`}>{formatNumber(d.failed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

export default Api8Stats
