import { useState, useEffect, useCallback } from 'react'
import { Check, Copy, Eye, Search } from 'lucide-react'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://api.rtosarthi.com'
const API = `${BACKEND_URL}/api/admin/chassis-search`
// Shown before paying; the real charge comes back with each search
const PRICE = 25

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

// 'owner_name' -> 'Owner name'
const labelOf = (key) => {
  const text = key.replace(/_/g, ' ')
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

const ChassisSearch = () => {
  const [chassis, setChassis] = useState('')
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

  const search = async (number, force) => {
    const clean = cleanChassis(number)
    if (clean.length < 5 || clean.length > 25) return setError('Please enter a valid chassis number')
    const cost = `A vehicle found costs about ₹${PRICE} from the ParzivalHub wallet.`
    const ask = force
      ? `Search ${clean} again?\n\n${cost}`
      : `Search RC for chassis ${clean}?\n\n${cost} If you already have it saved, it opens free.`
    if (!window.confirm(ask)) return
    setBusy(true)
    setError('')
    setShown(null)
    try {
      const res = await fetch(API, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chassis: clean, force })
      })
      const json = await res.json()
      if (!json.success) return setError(json.message || 'Search failed')
      setShown(json)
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
  const details = data?.result === 'found' ? detailsOf(reply?.data) : []
  const result = data && RESULTS[data.result]

  return (
    <div>
      <h1 className='text-xl sm:text-2xl font-bold text-gray-800'>Search RC by Chassis</h1>
      <p className='text-xs sm:text-sm text-gray-500 mt-0.5 mb-3'>
        Enter a chassis number to get the vehicle&apos;s RC details from ParzivalHub. Saved searches open free.
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          search(chassis, false)
        }}
        className='bg-white rounded-xl shadow-sm border border-gray-100 p-3 mb-3 flex flex-wrap gap-2'
      >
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
          <Search className='w-4 h-4' /> {busy ? 'Searching…' : `Search (₹${PRICE})`}
        </button>
      </form>

      {error && <p className='mb-3 text-sm text-red-600'>{error}</p>}

      {data && (
        <div className='bg-white rounded-xl shadow-sm border border-gray-100 p-4 mb-4'>
          <div className='flex flex-wrap items-center gap-2 mb-2'>
            <span className='font-mono font-bold text-gray-800'>{data.chassisNumber}</span>
            <span className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold ${result.chip}`}>{result.label}</span>
            {data.statusCode && <span className='text-xs text-gray-500'>HTTP {data.statusCode}</span>}
            <span className='text-xs text-gray-500'>Charged: {chargeText(data.charged)}</span>
            {shown.saved && (
              <>
                <span className='text-xs text-gray-500'>Saved {formatDateTime(data.createdAt)}</span>
                <button type='button' disabled={busy} onClick={() => search(data.chassisNumber, true)} className='text-xs font-semibold text-indigo-600 hover:text-indigo-800 disabled:opacity-50 cursor-pointer'>
                  Search again (₹{PRICE})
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
              {['Time', 'Chassis', 'Result', 'Vehicle no', 'Owner', 'Charged', 'View'].map((h) => (
                <th key={h} className={th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className='divide-y divide-gray-100'>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className='px-3 py-8 text-center text-sm text-gray-500'>No searches yet.</td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={row._id}>
                <td className={`${td} text-gray-600 whitespace-nowrap`}>{formatDateTime(row.createdAt)}</td>
                <td className={`${td} font-mono font-semibold`}>{row.chassisNumber}</td>
                <td className={td}>
                  <span title={row.message || ''} className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold whitespace-nowrap ${RESULTS[row.result].chip}`}>{RESULTS[row.result].label}</span>
                </td>
                <td className={`${td} font-mono`}>{row.registrationNumber || '-'}</td>
                <td className={td}>{row.ownerName || '-'}</td>
                <td className={td}>{chargeText(row.charged)}</td>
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
