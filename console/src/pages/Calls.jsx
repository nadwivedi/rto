import { useEffect, useState } from 'react'
import { Search, X } from 'lucide-react'
import { api, formatDateTime, rupees } from '../api'
import { PRODUCTS } from '../snippets'
import CodeBlock, { CopyButton } from '../components/CodeBlock'
import { Badge, PageTitle, card } from '../components/ui'

const th = 'px-3 py-2 text-[11px] font-semibold text-gray-500 uppercase tracking-wider text-left whitespace-nowrap'
const td = 'px-3 py-2 text-xs'

// One call: its transaction id, charge and the exact reply
const CallPanel = ({ id, onClose }) => {
  const [call, setCall] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api(`/calls/${id}`).then((json) => (json.success ? setCall(json.data) : setError(json.message || 'Failed to load')))
  }, [id])

  return (
    <div className='fixed inset-0 z-50 flex justify-end'>
      <div className='absolute inset-0 bg-black/40' onClick={onClose} />
      <div className='relative w-full max-w-2xl bg-white h-full overflow-y-auto p-4 sm:p-5'>
        <button type='button' onClick={onClose} aria-label='Close' className='absolute top-4 right-4 text-gray-500 hover:text-gray-800 cursor-pointer'>
          <X className='w-5 h-5' />
        </button>
        <h2 className='text-lg font-bold text-gray-900 mb-3'>API call</h2>
        {error && <p className='text-sm text-red-600'>{error}</p>}
        {!call && !error && <p className='text-sm text-gray-500'>Loading…</p>}
        {call && (
          <>
            <dl className='grid grid-cols-2 gap-x-4 gap-y-2 text-xs mb-4'>
              {[
                ['Transaction ID', <span key='t' className='inline-flex items-center gap-1.5 font-mono'>{call.transactionId || '-'} {call.transactionId && <CopyButton text={call.transactionId} />}</span>],
                ['Time', formatDateTime(call.createdAt)],
                ['Type', <Badge key='b' live={!call.sandbox} />],
                ['API', `${PRODUCTS[call.product].name} (${PRODUCTS[call.product].path})`],
                [call.product === 'chassis' ? 'Chassis number' : 'Vehicle number', <span key='n' className='font-mono'>{call.chassisNumber || call.vehicleNumber || '-'}</span>],
                ...(call.product === 'chassis' && call.vehicleNumber ? [['Vehicle found', <span key='v' className='font-mono'>{call.vehicleNumber}</span>]] : []),
                ['HTTP status', call.statusCode],
                ['Result', call.message || (call.success ? 'Vehicle details fetched' : '-')],
                ['Charge', call.sandbox ? '1 sandbox credit' : rupees(call.charge)],
                [call.sandbox ? 'Sandbox credits after' : 'Balance after', call.sandbox ? call.balanceAfter ?? '-' : rupees(call.balanceAfter)],
                ['Time taken', call.durationMs !== undefined ? `${call.durationMs} ms` : '-'],
                ['From IP', call.ip || '-']
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className='text-gray-500'>{label}</dt>
                  <dd className='font-semibold text-gray-900 mt-0.5'>{value}</dd>
                </div>
              ))}
            </dl>
            <p className='text-xs font-semibold text-gray-600 mb-1.5'>Response sent</p>
            <CodeBlock code={call.replyBody ? JSON.stringify(call.replyBody, null, 2) : 'Not saved for this call'} title='JSON' maxHeight='max-h-[60vh]' />
          </>
        )}
      </div>
    </div>
  )
}

const MODES = [
  { id: '', label: 'All' },
  { id: 'live', label: 'Live' },
  { id: 'sandbox', label: 'Sandbox' }
]

const Calls = () => {
  const [rows, setRows] = useState([])
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [mode, setMode] = useState('')
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(null)

  useEffect(() => {
    let current = true
    api(`/calls?${new URLSearchParams({ page, mode, q })}`).then((json) => {
      if (!current) return
      if (json.success) {
        setRows(json.data)
        setPages(json.pagination.totalPages)
        setTotal(json.pagination.totalRecords)
        setError('')
      } else setError(json.message || 'Failed to load')
      setLoading(false)
    })
    return () => {
      current = false
    }
  }, [page, mode, q])

  return (
    <div>
      <PageTitle title='API Calls' sub='Every call made with your keys: transaction ID, charge and the exact response.' />

      <div className='flex flex-wrap items-center gap-2 mb-3'>
        <div className='inline-flex rounded-lg border border-gray-300 overflow-hidden'>
          {MODES.map((m) => (
            <button
              key={m.id}
              type='button'
              onClick={() => {
                setMode(m.id)
                setPage(1)
              }}
              className={`px-3 py-1.5 text-sm font-semibold cursor-pointer ${mode === m.id ? 'bg-indigo-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setQ(search.trim())
            setPage(1)
          }}
          className='relative flex-1 min-w-[220px] max-w-sm'
        >
          <Search className='w-4 h-4 text-gray-400 absolute left-2.5 top-2.5' />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder='Transaction ID, vehicle or chassis number'
            className='w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent'
          />
        </form>
        <span className='text-xs text-gray-500'>{total} calls</span>
      </div>

      {error && <p className='mb-3 text-sm text-red-600'>{error}</p>}

      <div className={`${card} overflow-x-auto`}>
        <table className='w-full'>
          <thead>
            <tr className='border-b border-gray-200 bg-gray-50'>
              {['Time', 'Transaction ID', 'Type', 'API', 'Number', 'Status', 'Charge', 'Balance after', ''].map((h) => (
                <th key={h} className={th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className='divide-y divide-gray-100'>
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={9} className='px-3 py-10 text-center text-sm text-gray-500'>No calls yet. Try the Sandbox.</td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r._id} onClick={() => setOpen(r._id)} className='hover:bg-indigo-50/40 cursor-pointer'>
                <td className={`${td} whitespace-nowrap text-gray-600`}>{formatDateTime(r.createdAt)}</td>
                <td className={`${td} font-mono text-[11px]`}>{r.transactionId || '-'}</td>
                <td className={td}>
                  <Badge live={!r.sandbox} />
                </td>
                <td className={`${td} whitespace-nowrap`}>{PRODUCTS[r.product].name}</td>
                <td className={`${td} font-mono`}>{r.chassisNumber || r.vehicleNumber || '-'}</td>
                <td className={td}>
                  <span title={r.message || ''} className={`font-semibold ${r.success ? 'text-emerald-600' : r.statusCode === 404 ? 'text-gray-500' : 'text-red-600'}`}>
                    {r.statusCode} {r.success ? 'Found' : r.statusCode === 404 ? 'Not found' : 'Error'}
                  </span>
                </td>
                <td className={`${td} font-semibold`}>{r.sandbox ? (r.success ? '1 credit' : '-') : r.charge ? rupees(r.charge) : '₹0'}</td>
                <td className={td}>{r.sandbox ? (r.balanceAfter ?? '-') : r.balanceAfter !== undefined ? rupees(r.balanceAfter) : '-'}</td>
                <td className={`${td} text-indigo-600 font-semibold whitespace-nowrap`}>View</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className='flex items-center justify-center gap-3 mt-3 text-xs text-gray-600'>
          <button type='button' disabled={page <= 1} onClick={() => setPage(page - 1)} className='px-3 py-1.5 bg-white border border-gray-300 rounded-lg disabled:opacity-40 cursor-pointer'>
            Previous
          </button>
          Page {page} of {pages}
          <button type='button' disabled={page >= pages} onClick={() => setPage(page + 1)} className='px-3 py-1.5 bg-white border border-gray-300 rounded-lg disabled:opacity-40 cursor-pointer'>
            Next
          </button>
        </div>
      )}

      {open && <CallPanel id={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

export default Calls
