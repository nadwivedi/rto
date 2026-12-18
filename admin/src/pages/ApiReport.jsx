import { useState, useEffect, useCallback, useRef } from 'react'
import { RefreshCw } from 'lucide-react'
import { PROVIDER_OPTIONS, providerOption } from '../components/apiProviders'
import ApiSearches from './ApiSearches'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://api.rtosarthi.com'

// India date 'YYYY-MM-DD', `offset` days from today
const istDay = (offset = 0) => new Date(Date.now() + 5.5 * 3600 * 1000 + offset * 86400000).toISOString().slice(0, 10)
const formatDay = (day) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
const formatNumber = (n) => Number(n || 0).toLocaleString('en-IN')
const percent = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : '-')

const RANGES = [
  { id: 'today', label: 'Today', days: 1 },
  { id: '7', label: 'Last 7 days', days: 7 },
  { id: '30', label: 'Last 30 days', days: 30 },
  { id: 'custom', label: 'Date range' }
]

// A logged API's name; one no longer known (or 'unknown') keeps its own id instead of the API 7 fallback
const KNOWN = new Set(PROVIDER_OPTIONS.map((o) => o.value).concat(['api1', 'api2', 'api5', 'api24', 'api32', 'localapi']))
const apiOption = (value) =>
  KNOWN.has(value) ? providerOption(value) : { value, label: value, short: value, tag: 'bg-gray-50 text-gray-500 border-gray-200' }
// The order APIs are listed in: as in the admin's provider list, then any others
const ORDER = PROVIDER_OPTIONS.map((o) => o.value)
const byOrder = (a, b) => (ORDER.indexOf(a) === -1 ? 99 : ORDER.indexOf(a)) - (ORDER.indexOf(b) === -1 ? 99 : ORDER.indexOf(b)) || a.localeCompare(b)

const th = 'px-2.5 sm:px-3 py-2 text-[10px] sm:text-[11px] font-semibold text-gray-500 uppercase tracking-wider whitespace-nowrap'
const td = 'px-2.5 sm:px-3 py-2 text-xs tabular-nums'
const input = 'px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent'

const ApiChip = ({ api }) => {
  const opt = apiOption(api)
  return (
    <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold border whitespace-nowrap ${opt.tag}`} title={opt.label}>
      {opt.short}
    </span>
  )
}

const ApiReport = () => {
  const [range, setRange] = useState('7')
  const [customFrom, setCustomFrom] = useState(istDay(-6))
  const [customTo, setCustomTo] = useState(istDay())
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // The API whose logs are shown below ('all': every API)
  const [logApi, setLogApi] = useState('all')
  const [logPick, setLogPick] = useState(0)
  const requestId = useRef(0)

  const preset = RANGES.find((r) => r.id === range)
  const from = range === 'custom' ? customFrom : istDay(-(preset.days - 1))
  const to = range === 'custom' ? customTo : istDay()

  const load = useCallback(async () => {
    const id = ++requestId.current
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ from, to })
      const response = await fetch(`${BACKEND_URL}/api/admin/searches/report?${params}`, { credentials: 'include' })
      const json = await response.json()
      if (id !== requestId.current) return
      if (!json.success) throw new Error(json.message || 'Failed to load the report')
      setReport(json.data)
    } catch (err) {
      if (id === requestId.current) setError(err.message || 'Failed to load the report')
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }, [from, to])

  useEffect(() => {
    if (from && to) load()
  }, [load, from, to])

  const totals = report?.totals || {}
  const apis = Object.keys(totals).sort(byOrder)
  const sum = apis.reduce(
    (t, api) => ({
      total: t.total + totals[api].total,
      found: t.found + totals[api].found,
      not_found: t.not_found + totals[api].not_found,
      unavailable: t.unavailable + totals[api].unavailable,
      app: t.app + totals[api].app,
      key: t.key + totals[api].key
    }),
    { total: 0, found: 0, not_found: 0, unavailable: 0, app: 0, key: 0 }
  )
  const days = report?.days || []

  const showLogs = (api) => {
    setLogApi(api)
    setLogPick((n) => n + 1)
    document.getElementById('api-report-logs')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div>
      <div className='flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-3 sm:mb-4'>
        <div>
          <h1 className='text-xl sm:text-2xl font-bold text-gray-800'>API Report</h1>
          <p className='text-xs sm:text-sm text-gray-500 mt-0.5'>
            Which API answered how many RC searches (app users and API keys): success and failed, day by day, with every search's log.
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
        <span className='text-xs text-gray-500 ml-auto'>
          {from === to ? formatDay(from) : `${formatDay(from)} – ${formatDay(to)}`}
        </span>
      </div>

      {error && <p className='mb-3 text-sm text-red-600'>{error}</p>}

      {/* Stat tiles */}
      <div className='grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 mb-3'>
        {[
          { label: 'Searches', value: sum.total, hint: `${formatNumber(sum.app)} app · ${formatNumber(sum.key)} API keys` },
          { label: 'Success (found)', value: sum.found, hint: percent(sum.found, sum.total), tone: 'text-emerald-700' },
          { label: 'Not found', value: sum.not_found, hint: percent(sum.not_found, sum.total), tone: 'text-gray-700' },
          { label: 'API failed', value: sum.unavailable, hint: percent(sum.unavailable, sum.total), tone: 'text-red-700' }
        ].map((tile) => (
          <div key={tile.label} className='bg-white rounded-xl shadow-sm border border-gray-100 p-3'>
            <p className='text-[11px] font-semibold text-gray-500 uppercase tracking-wider'>{tile.label}</p>
            <p className={`text-xl sm:text-2xl font-bold tabular-nums mt-0.5 ${tile.tone || 'text-gray-900'}`}>{loading ? '…' : formatNumber(tile.value)}</p>
            <p className='text-[11px] text-gray-500 mt-0.5'>{loading ? '' : tile.hint}</p>
          </div>
        ))}
      </div>

      {/* API wise */}
      <div className='bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden mb-3'>
        <h3 className='text-sm font-bold text-gray-800 p-3 border-b border-gray-100'>API-wise usage</h3>
        <div className='overflow-x-auto'>
          <table className='w-full'>
            <thead>
              <tr className='border-b border-gray-100 bg-gray-50/60'>
                <th className={`${th} text-left`}>API</th>
                <th className={`${th} text-right`}>Searches</th>
                <th className={`${th} text-right`}>Success</th>
                <th className={`${th} text-right`}>Not found</th>
                <th className={`${th} text-right`}>API failed</th>
                <th className={`${th} text-right`}>Success rate</th>
                <th className={`${th} text-right`}>App users</th>
                <th className={`${th} text-right`}>API keys</th>
                <th className={`${th} text-center`}>Logs</th>
              </tr>
            </thead>
            <tbody className='divide-y divide-gray-100'>
              {loading ? (
                [...Array(4)].map((_, i) => (
                  <tr key={i}>
                    <td colSpan={9} className='px-3 py-3'>
                      <div className='h-4 bg-gray-100 rounded animate-pulse' />
                    </td>
                  </tr>
                ))
              ) : apis.length === 0 ? (
                <tr>
                  <td colSpan={9} className='px-3 py-8 text-center text-sm text-gray-500'>No searches in these dates.</td>
                </tr>
              ) : (
                <>
                  {apis.map((api) => {
                    const t = totals[api]
                    return (
                      <tr key={api} className={`hover:bg-gray-50/80 ${logApi === api ? 'bg-indigo-50/50' : ''}`}>
                        <td className={`${td} text-left`}><ApiChip api={api} /></td>
                        <td className={`${td} text-right font-bold text-gray-900`}>{formatNumber(t.total)}</td>
                        <td className={`${td} text-right text-emerald-700`}>{formatNumber(t.found)}</td>
                        <td className={`${td} text-right text-gray-600`}>{formatNumber(t.not_found)}</td>
                        <td className={`${td} text-right ${t.unavailable ? 'text-red-700 font-semibold' : 'text-gray-400'}`}>{formatNumber(t.unavailable)}</td>
                        <td className={`${td} text-right text-gray-700`}>{percent(t.found, t.total)}</td>
                        <td className={`${td} text-right text-gray-700`}>{formatNumber(t.app)}</td>
                        <td className={`${td} text-right text-gray-700`}>{formatNumber(t.key)}</td>
                        <td className={`${td} text-center`}>
                          <button onClick={() => showLogs(api)} className='text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer'>
                            View logs
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                  <tr className='bg-gray-50/60 font-bold'>
                    <td className={`${td} text-left text-gray-800`}>Total</td>
                    <td className={`${td} text-right text-gray-900`}>{formatNumber(sum.total)}</td>
                    <td className={`${td} text-right text-emerald-700`}>{formatNumber(sum.found)}</td>
                    <td className={`${td} text-right text-gray-600`}>{formatNumber(sum.not_found)}</td>
                    <td className={`${td} text-right text-red-700`}>{formatNumber(sum.unavailable)}</td>
                    <td className={`${td} text-right text-gray-700`}>{percent(sum.found, sum.total)}</td>
                    <td className={`${td} text-right text-gray-700`}>{formatNumber(sum.app)}</td>
                    <td className={`${td} text-right text-gray-700`}>{formatNumber(sum.key)}</td>
                    <td className={`${td} text-center`}>
                      <button onClick={() => showLogs('all')} className='text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer'>
                        All logs
                      </button>
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
        <p className='px-3 py-2 text-[11px] text-gray-500 border-t border-gray-100'>
          A search answered by two APIs (PeriOne + API 7, or API 7 then API 3) counts once for each, so the Total row can be more than the number of searches users made.
        </p>
      </div>

      {/* Day wise */}
      {!loading && apis.length > 0 && (
        <div className='bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden mb-5'>
          <h3 className='text-sm font-bold text-gray-800 p-3 border-b border-gray-100'>Day-wise usage <span className='font-normal text-gray-500'>(success / total)</span></h3>
          <div className='overflow-x-auto max-h-[28rem]'>
            <table className='w-full'>
              <thead className='sticky top-0 bg-gray-50'>
                <tr className='border-b border-gray-100'>
                  <th className={`${th} text-left`}>Day</th>
                  {apis.map((api) => (
                    <th key={api} className={`${th} text-right`}><ApiChip api={api} /></th>
                  ))}
                  <th className={`${th} text-right`}>Total</th>
                </tr>
              </thead>
              <tbody className='divide-y divide-gray-100'>
                {days.map((day) => (
                  <tr key={day.date} className='hover:bg-gray-50/80'>
                    <td className={`${td} text-left text-gray-700 whitespace-nowrap`}>
                      {formatDay(day.date)}
                      {day.date === report.today && <span className='ml-1.5 text-[10px] font-bold text-indigo-600 uppercase'>Today</span>}
                    </td>
                    {apis.map((api) => {
                      const c = day.apis[api]
                      return (
                        <td
                          key={api}
                          className={`${td} text-right whitespace-nowrap`}
                          title={c ? `Success ${c.found} · Not found ${c.not_found} · API failed ${c.unavailable} · App ${c.app} · API keys ${c.key}` : ''}
                        >
                          {c ? (
                            <>
                              <span className='text-emerald-700 font-semibold'>{formatNumber(c.found)}</span>
                              <span className='text-gray-400'> / </span>
                              <span className='text-gray-800'>{formatNumber(c.total)}</span>
                              {c.unavailable > 0 && <span className='block text-[10px] text-red-600'>{c.unavailable} failed</span>}
                            </>
                          ) : (
                            <span className='text-gray-300'>-</span>
                          )}
                        </td>
                      )
                    })}
                    <td className={`${td} text-right font-bold ${day.total ? 'text-gray-900' : 'text-gray-400'}`}>{formatNumber(day.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Logs */}
      <div id='api-report-logs' className='scroll-mt-4'>
        <ApiSearches embedded api={logApi} apiPick={logPick} from={from} to={to} />
      </div>
    </div>
  )
}

export default ApiReport
