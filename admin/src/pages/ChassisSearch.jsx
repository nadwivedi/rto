import { useState, useEffect, useCallback } from 'react'
import { Check, Copy, Eye, RefreshCw, Search } from 'lucide-react'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://api.rtosarthi.com'
const API = `${BACKEND_URL}/api/admin/chassis-search`
// ParzivalHub: shown before paying; the real charge comes back with each search
const PRICE = 25

// Which API a search goes to (backend AdminChassisSearch.provider). Searches saved before there was a
// choice were all ParzivalHub.
const SOURCES = {
  api1: { label: 'Nikhil API', note: 'Uses 1 call of the Nikhil chassis limit', chip: 'bg-violet-50 text-violet-700 border-violet-200' },
  api3: { label: 'ParzivalHub', note: `About ₹${PRICE} from the ParzivalHub wallet per vehicle found`, chip: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
}
const sourceOf = (value) => SOURCES[value] || SOURCES.api3
const num = (n) => (n === undefined || n === null ? '-' : Number(n).toLocaleString('en-IN'))

const RESULTS = {
  found: { label: 'Found', chip: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  not_found: { label: 'Not found', chip: 'bg-gray-100 text-gray-600 border-gray-200' },
  failed: { label: 'API failed', chip: 'bg-red-50 text-red-700 border-red-200' }
}

const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '-'
const chargeText = (n) => (n === undefined || n === null ? '-' : n > 0 ? `₹${n}` : 'Free')
const cleanChassis = (value) => value.replace(/[^A-Za-z0-9]/g, '').toUpperCase()

const parseReply = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// Names for the Nikhil API's fields (REGN_NO, CHASI_NO ...); the rest are spelled out from the key
const FIELD_LABELS = {
  REGN_NO: 'Vehicle number', REGN_DT: 'Registration date', REGN_UPTO: 'Registration valid upto', OWNER_NAME: 'Owner name',
  F_NAME: "Father's name", STATE_CD: 'State', RTO_CD: 'RTO', MOBILE_NO: 'Mobile', CHASI_NO: 'Chassis number', ENG_NO: 'Engine number',
  MAKER_DESC: 'Maker', MAKER_MODEL: 'Model', BODY_TYPE_DESC: 'Body type', FUEL_DESC: 'Fuel', FIT_UPTO: 'Fitness upto',
  INSURANCE_COMP: 'Insurance company', INSURANCE_UPTO: 'Insurance upto', MANU_MONTH_YR: 'Manufacturing month / year',
  PUC_UPTO: 'PUC upto', PUCC_UPTO: 'PUCC upto', PUCC_NO: 'PUCC number', INS_POLICY_NO: 'Insurance policy no', TAX_UPTO: 'Tax upto',
  RC_NP_NO: 'National permit no', CURRENTADD_STATENAME: 'Current address state', CURRENTADD_DISTRICTCODE: 'Current address district',
  CURRENTADD_PINCODE: 'Current address PIN', OWNER_SERIAL_NO: 'Owner serial no', CUBIC_CAPACITY: 'Cubic capacity (cc)',
  UNLADEN_WEIGHT: 'Unladen weight', LADEN_WEIGHT: 'Laden weight', NO_OF_CYLINDERS: 'Cylinders', IS_COMMERCIAL: 'Commercial'
}

// 'owner_name' -> 'Owner name'
const labelOf = (key) => {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key]
  const text = (key === key.toUpperCase() ? key.toLowerCase() : key).replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// Every filled detail of the record as [label, value]; details inside another one get its name in front
const detailsOf = (value, prefix = '') => {
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, v]) => {
    const label = prefix ? `${prefix} – ${labelOf(key)}` : labelOf(key)
    if (v === null || v === '') return []
    return typeof v === 'object' ? detailsOf(v, label) : [[label, String(v)]]
  })
}

const CopyButton = ({ text, label }) => {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }
  return (
    <button type='button' onClick={copy} className='inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-gray-600 border border-gray-300 rounded-md hover:bg-gray-50 cursor-pointer'>
      {copied ? <Check className='w-3.5 h-3.5 text-emerald-600' /> : <Copy className='w-3.5 h-3.5' />} {copied ? 'Copied' : label}
    </button>
  )
}

const th = 'px-3 py-2 text-[11px] font-semibold text-gray-500 uppercase tracking-wider text-left whitespace-nowrap'
const td = 'px-3 py-2 text-xs'

// The Nikhil API's call limit (and ParzivalHub's wallet), as their last reply said
const LimitsCard = ({ usage, onRefresh }) => {
  const api1 = usage?.api1
  const api3 = usage?.api3
  const low = api1?.remaining !== undefined && api1.remaining <= 5
  const pct = api1?.totalLimit ? Math.min(100, Math.round(((api1.used || 0) / api1.totalLimit) * 100)) : null
  return (
    <div className='grid grid-cols-1 md:grid-cols-2 gap-3 mb-3'>
      <div className={`bg-white rounded-xl shadow-sm border p-3 ${low ? 'border-red-200' : 'border-gray-100'}`}>
        <div className='flex items-center justify-between mb-2'>
          <h2 className='text-sm font-semibold text-gray-700'>Nikhil API · chassis limit</h2>
          <button type='button' onClick={onRefresh} title='Refresh' aria-label='Refresh limits' className='p-1 rounded-md text-gray-500 hover:bg-gray-100 cursor-pointer'>
            <RefreshCw className='w-3.5 h-3.5' />
          </button>
        </div>
        {api1 ? (
          <>
            <div className='grid grid-cols-3 gap-2 text-center'>
              <div>
                <p className='text-[10px] font-semibold text-gray-500 uppercase'>Total limit</p>
                <p className='text-lg font-bold text-gray-800'>{num(api1.totalLimit)}</p>
              </div>
              <div>
                <p className='text-[10px] font-semibold text-gray-500 uppercase'>Used</p>
                <p className='text-lg font-bold text-gray-800'>{num(api1.used)}</p>
              </div>
              <div>
                <p className='text-[10px] font-semibold text-gray-500 uppercase'>Remaining</p>
                <p className={`text-lg font-bold ${low ? 'text-red-600' : 'text-emerald-600'}`}>{num(api1.remaining)}</p>
              </div>
            </div>
            {pct !== null && (
              <div className='h-1.5 bg-gray-100 rounded-full mt-2 overflow-hidden'>
                <div className={`h-full ${low ? 'bg-red-500' : 'bg-violet-500'}`} style={{ width: `${pct}%` }} />
              </div>
            )}
            <p className='text-[11px] text-gray-400 mt-1.5'>As of the last search, {formatDateTime(api1.checkedAt)}</p>
          </>
        ) : (
          <p className='text-xs text-gray-500'>Shown after the first Nikhil API search.</p>
        )}
      </div>
      <div className='bg-white rounded-xl shadow-sm border border-gray-100 p-3'>
        <h2 className='text-sm font-semibold text-gray-700 mb-2'>ParzivalHub</h2>
        {api3 ? (
          <div className='grid grid-cols-3 gap-2 text-center'>
            <div>
              <p className='text-[10px] font-semibold text-gray-500 uppercase'>Wallet</p>
              <p className='text-lg font-bold text-gray-800'>{api3.walletBalance === undefined || api3.walletBalance === null ? '-' : `₹${num(api3.walletBalance)}`}</p>
            </div>
            <div>
              <p className='text-[10px] font-semibold text-gray-500 uppercase'>Last charge</p>
              <p className='text-lg font-bold text-gray-800'>{chargeText(api3.lastCharge)}</p>
            </div>
            <div>
              <p className='text-[10px] font-semibold text-gray-500 uppercase'>Quota left</p>
              <p className='text-lg font-bold text-gray-800'>{num(api3.remaining)}</p>
            </div>
          </div>
        ) : (
          <p className='text-xs text-gray-500'>Shown after the first ParzivalHub search.</p>
        )}
      </div>
    </div>
  )
}

const ChassisSearch = () => {
  const [chassis, setChassis] = useState('')
  const [provider, setProvider] = useState('api1')
  // { api1, api3 } limits from GET /usage
  const [usage, setUsage] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // { data, saved, notSaved } of the search on screen
  const [shown, setShown] = useState(null)
  const [rows, setRows] = useState([])
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)

  const loadRows = useCallback(async () => {
    try {
      const json = await (await fetch(`${API}?page=${page}`, { credentials: 'include' })).json()
      if (!json.success) return setError(json.message || 'Failed to load earlier searches')
      setRows(json.data)
      setPages(json.pagination.totalPages)
    } catch {
      setError('Failed to load earlier searches')
    }
  }, [page])

  useEffect(() => {
    loadRows()
  }, [loadRows])

  const loadUsage = useCallback(async () => {
    try {
      const json = await (await fetch(`${API}/usage`, { credentials: 'include' })).json()
      if (json.success) setUsage(json.data)
    } catch {
      /* the limits card just stays as it was */
    }
  }, [])

  useEffect(() => {
    loadUsage()
  }, [loadUsage])

  const search = async (number, force) => {
    const clean = cleanChassis(number)
    if (clean.length < 5 || clean.length > 25) return setError('Please enter a valid chassis number')
    const left = usage?.api1?.remaining
    const cost = provider === 'api1'
      ? `This uses 1 call of the Nikhil API chassis limit${left !== undefined && left !== null ? ` (${left} left)` : ''}.`
      : `A vehicle found costs about ₹${PRICE} from the ParzivalHub wallet.`
    const ask = force
      ? `Search ${clean} again on ${sourceOf(provider).label}?\n\n${cost}`
      : `Search RC for chassis ${clean} on ${sourceOf(provider).label}?\n\n${cost} If you already have it saved, it opens free.`
    if (!window.confirm(ask)) return
    setBusy(true)
    setError('')
    setShown(null)
    try {
      const res = await fetch(API, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chassis: clean, force, provider })
      })
      const json = await res.json()
      if (!json.success) return setError(json.message || 'Search failed')
      setShown(json)
      if (!json.saved) loadUsage()
      if (page === 1) loadRows()
      else setPage(1)
    } catch {
      setError('No answer from the server. The search may still have gone through: refresh and check Earlier searches before trying again.')
    } finally {
      setBusy(false)
    }
  }

  const openRow = async (row) => {
    setError('')
    try {
      const json = await (await fetch(`${API}/${row._id}`, { credentials: 'include' })).json()
      if (!json.success) return setError(json.message || 'Failed to load the search')
      setShown(json)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch {
      setError('Failed to load the search')
    }
  }

  const data = shown?.data
  const reply = data?.replyText ? parseReply(data.replyText) : null
  const jsonText = reply ? JSON.stringify(reply, null, 2) : data?.replyText || ''
  // Nikhil API: the record is the reply itself (with _usage); ParzivalHub: reply.data
  const record = data?.provider === 'api1' && reply && typeof reply === 'object' ? Object.fromEntries(Object.entries(reply).filter(([k]) => k !== '_usage')) : reply?.data
  const details = data?.result === 'found' ? detailsOf(record) : []
  const result = data && RESULTS[data.result]
  const shownSource = data && sourceOf(data.provider)

  return (
    <div>
      <h1 className='text-xl sm:text-2xl font-bold text-gray-800'>Search RC by Chassis</h1>
      <p className='text-xs sm:text-sm text-gray-500 mt-0.5 mb-3'>
        Enter a chassis number to get the vehicle&apos;s full RC details. Saved searches open free.
      </p>

      <LimitsCard usage={usage} onRefresh={loadUsage} />

      <form
        onSubmit={(e) => {
          e.preventDefault()
          search(chassis, false)
        }}
        className='bg-white rounded-xl shadow-sm border border-gray-100 p-3 mb-3 flex flex-wrap gap-2'
      >
        <div className='w-full flex flex-wrap items-center gap-2 text-xs'>
          <span className='font-semibold text-gray-600'>Search on:</span>
          {Object.entries(SOURCES).map(([value, s]) => (
            <label key={value} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer ${provider === value ? s.chip : 'border-gray-200 text-gray-600'}`}>
              <input type='radio' name='chassis-source' value={value} checked={provider === value} onChange={() => setProvider(value)} className='accent-indigo-600' />
              <span className='font-semibold'>{s.label}</span>
              <span className='hidden sm:inline text-gray-500'>· {s.note}</span>
            </label>
          ))}
        </div>
        <input
          value={chassis}
          onChange={(e) => setChassis(e.target.value.toUpperCase())}
          placeholder='Chassis number, e.g. MA3EWDE1S00123456'
          aria-label='Chassis number'
          autoComplete='off'
          className='flex-1 min-w-[220px] px-3 py-2 text-sm font-mono border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent'
        />
        <button
          type='submit'
          disabled={busy || !chassis.trim()}
          className='inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 cursor-pointer'
        >
          <Search className='w-4 h-4' /> {busy ? 'Searching…' : provider === 'api1' ? 'Search (1 call)' : `Search (₹${PRICE})`}
        </button>
      </form>

      {error && <p className='mb-3 text-sm text-red-600'>{error}</p>}

      {data && (
        <div className='bg-white rounded-xl shadow-sm border border-gray-100 p-4 mb-4'>
          <div className='flex flex-wrap items-center gap-2 mb-2'>
            <span className='font-mono font-bold text-gray-800'>{data.chassisNumber}</span>
            <span className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold ${result.chip}`}>{result.label}</span>
            <span className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold ${shownSource.chip}`}>{shownSource.label}</span>
            {data.statusCode && <span className='text-xs text-gray-500'>HTTP {data.statusCode}</span>}
            {data.provider === 'api1' ? (
              data.usage?.remaining !== undefined && (
                <span className='text-xs text-gray-500'>
                  Limit: {num(data.usage.used)} used of {num(data.usage.totalLimit)} · <span className='font-semibold text-gray-700'>{num(data.usage.remaining)} left</span>
                </span>
              )
            ) : (
              <span className='text-xs text-gray-500'>Charged: {chargeText(data.charged)}</span>
            )}
            {shown.saved && (
              <>
                <span className='text-xs text-gray-500'>Saved {formatDateTime(data.createdAt)}</span>
                <button type='button' disabled={busy} onClick={() => search(data.chassisNumber, true)} className='text-xs font-semibold text-indigo-600 hover:text-indigo-800 disabled:opacity-50 cursor-pointer'>
                  Search again on {sourceOf(provider).label}
                </button>
              </>
            )}
          </div>
          {data.result !== 'found' && <p className='text-sm text-gray-700 mb-2'>{data.message}</p>}
          {shown.notSaved && <p className='text-sm text-amber-700 mb-2'>This search could not be saved. Copy it now.</p>}
          {reply?.sandbox === true && <p className='text-sm text-amber-700 mb-2'>This is sample data: the server is using a ParzivalHub test key.</p>}

          {details.length > 0 && (
            <>
              <div className='flex items-center justify-between mb-1'>
                <h2 className='text-sm font-semibold text-gray-700'>Vehicle details</h2>
                <CopyButton key={`d${data._id}`} text={details.map(([label, value]) => `${label}: ${value}`).join('\n')} label='Copy details' />
              </div>
              <div className='grid grid-cols-1 md:grid-cols-2 gap-x-6 text-xs mb-4'>
                {details.map(([label, value]) => (
                  <div key={label} className='flex justify-between gap-3 border-b border-gray-100 py-1.5'>
                    <span className='text-gray-500'>{label}</span>
                    <span className='font-semibold text-gray-800 text-right break-words min-w-0'>{value}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {jsonText && (
            <>
              <div className='flex items-center justify-between mb-1'>
                <h2 className='text-sm font-semibold text-gray-700'>Exact JSON response</h2>
                <CopyButton key={`j${data._id}`} text={jsonText} label='Copy JSON' />
              </div>
              <pre className='p-2.5 bg-gray-900 text-gray-100 rounded-lg overflow-auto max-h-[32rem] text-[11px] whitespace-pre'>{jsonText}</pre>
            </>
          )}
        </div>
      )}

      <h2 className='text-sm font-semibold text-gray-700 mb-1.5'>Earlier searches</h2>
      <div className='bg-white rounded-xl shadow-sm border border-gray-100 overflow-x-auto'>
        <table className='w-full'>
          <thead>
            <tr className='border-b border-gray-100 bg-gray-50/60'>
              {['Time', 'Chassis', 'Source', 'Result', 'Vehicle no', 'Owner', 'Charged / left', 'View'].map((h) => (
                <th key={h} className={th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className='divide-y divide-gray-100'>
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className='px-3 py-8 text-center text-sm text-gray-500'>No searches yet.</td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={row._id}>
                <td className={`${td} text-gray-600 whitespace-nowrap`}>{formatDateTime(row.createdAt)}</td>
                <td className={`${td} font-mono font-semibold`}>{row.chassisNumber}</td>
                <td className={td}>
                  <span className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${sourceOf(row.provider).chip}`}>{sourceOf(row.provider).label}</span>
                </td>
                <td className={td}>
                  <span title={row.message || ''} className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${RESULTS[row.result].chip}`}>{RESULTS[row.result].label}</span>
                </td>
                <td className={`${td} font-mono`}>{row.registrationNumber || '-'}</td>
                <td className={td}>{row.ownerName || '-'}</td>
                <td className={td}>{row.provider === 'api1' ? (row.usage?.remaining !== undefined ? `${num(row.usage.remaining)} left` : '-') : chargeText(row.charged)}</td>
                <td className={td}>
                  <button type='button' disabled={busy} onClick={() => openRow(row)} aria-label='View details (free)' title='View details (free)' className='p-1.5 rounded-md text-indigo-600 hover:bg-indigo-50 disabled:opacity-50 cursor-pointer'>
                    <Eye className='w-4 h-4' />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className='flex items-center justify-center gap-3 mt-3 text-xs text-gray-600'>
          <button type='button' disabled={page <= 1} onClick={() => setPage(page - 1)} className='px-3 py-1.5 border border-gray-300 rounded-lg disabled:opacity-40 cursor-pointer'>Previous</button>
          Page {page} of {pages}
          <button type='button' disabled={page >= pages} onClick={() => setPage(page + 1)} className='px-3 py-1.5 border border-gray-300 rounded-lg disabled:opacity-40 cursor-pointer'>Next</button>
        </div>
      )}
    </div>
  )
}

export default ChassisSearch
