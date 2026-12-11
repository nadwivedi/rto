import { useState, useEffect, useCallback } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Check, Copy } from 'lucide-react'
import { SHARED_PROVIDER_OPTIONS, DEFAULT_PROVIDER, CHASSIS_PROVIDER_OPTIONS } from '../components/apiProviders'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'https://api.rtosarthi.com'

const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '-'
const maskKey = (key) => (key ? `${key.slice(0, 12)}••••${key.slice(-4)}` : '')
const PRODUCT_NAMES = { rc: 'Vehicle RC', chassis: 'Chassis to Vehicle' }

const inputClass = 'w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent'
const labelClass = 'block text-xs font-semibold text-gray-600 mb-1'
const card = 'bg-white rounded-xl shadow-sm border border-gray-100 p-3 sm:p-4'
const th = 'px-3 py-2 text-[11px] font-semibold text-gray-500 uppercase tracking-wider text-left whitespace-nowrap'
const td = 'px-3 py-2 text-xs'

const CopyKey = ({ text }) => {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type='button'
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        } catch {
          setCopied(false)
        }
      }}
      className='p-1 rounded text-gray-500 hover:bg-gray-100 cursor-pointer'
      title='Copy key'
      aria-label='Copy key'
    >
      {copied ? <Check className='w-3.5 h-3.5 text-emerald-600' /> : <Copy className='w-3.5 h-3.5' />}
    </button>
  )
}

// Add (+) or take back (-) balance in ₹, or sandbox credits
const AdjustForm = ({ label, unit, onSubmit, busy }) => {
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (await onSubmit(amount, note)) {
          setAmount('')
          setNote('')
        }
      }}
      className='flex flex-wrap gap-2 mt-2'
    >
      <input
        type='number'
        step={unit === '₹' ? '0.01' : '1'}
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        placeholder={`${label} (${unit}, minus to take back)`}
        className={`${inputClass} flex-1 min-w-[140px]`}
      />
      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder='Note (e.g. UPI ref)' className={`${inputClass} flex-1 min-w-[140px]`} />
      <button type='submit' disabled={busy || !amount} className='px-3 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 cursor-pointer'>
        Save
      </button>
    </form>
  )
}

const ConsoleUserDetail = () => {
  const { id } = useParams()
  const [detail, setDetail] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [rates, setRates] = useState({ rc: '', chassis: '' })
  const [note, setNote] = useState('')
  const [newKey, setNewKey] = useState({ product: 'rc', provider: DEFAULT_PROVIDER, chassisProvider: 'api1' })

  const load = useCallback(async () => {
    try {
      const json = await (await fetch(`${BACKEND_URL}/api/admin/console-users/${id}`, { credentials: 'include' })).json()
      if (!json.success) throw new Error(json.message)
      setDetail(json.data)
      setRates({ rc: String(json.data.user.rates?.rc ?? 0), chassis: String(json.data.user.rates?.chassis ?? 0) })
      setNote(json.data.user.note || '')
    } catch (err) {
      setError(err.message || 'Failed to load')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    load()
  }, [load])

  // Sends one change; shows its message and reloads. Resolves true when it worked.
  const send = async (path, method, body, done) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const json = await (
        await fetch(`${BACKEND_URL}/api/admin/console-users/${id}${path}`, {
          method,
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        })
      ).json()
      if (!json.success) {
        setError(json.message || 'Failed')
        return false
      }
      setNotice(json.message || done || 'Saved')
      await load()
      return true
    } catch {
      setError('Failed. Please try again.')
      return false
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className='max-w-[1500px] mx-auto h-64 bg-white rounded-xl border border-gray-100 animate-pulse' />
  if (!detail) {
    return (
      <div className='max-w-[1500px] mx-auto'>
        <Link to='/console-users' className='text-sm text-indigo-600 font-semibold'>← Console Users</Link>
        <p className='mt-4 text-sm text-red-600'>{error || 'Not found'}</p>
      </div>
    )
  }

  const { user, keys, transactions, calls, stats } = detail
  const liveKeys = keys.filter((k) => !k.sandbox)
  const missing = ['rc', 'chassis'].filter((p) => !liveKeys.some((k) => (k.product || 'rc') === p))

  return (
    <div className='max-w-[1500px] mx-auto'>
      <Link to='/console-users' className='text-sm text-indigo-600 font-semibold'>← Console Users</Link>
      <div className='flex flex-wrap items-start justify-between gap-2 mt-2 mb-3'>
        <div>
          <h1 className='text-xl sm:text-2xl font-bold text-gray-800'>
            {user.name}
            {user.company && <span className='text-gray-500 font-semibold'> · {user.company}</span>}
          </h1>
          <p className='text-xs sm:text-sm text-gray-500 mt-0.5'>
            {user.email} · {user.mobile}
            {user.website && <> · {user.website}</>} · Joined {formatDateTime(user.createdAt)} · Last login {formatDateTime(user.lastLoginAt)}
          </p>
        </div>
        <button
          type='button'
          disabled={busy}
          onClick={() => {
            const next = user.status === 'active' ? 'blocked' : 'active'
            if (next === 'blocked' && !confirm(`Block ${user.email}? They are logged out and every key of theirs stops working.`)) return
            send('', 'PATCH', { status: next }, next === 'blocked' ? 'Blocked' : 'Unblocked')
          }}
          className={`px-3 py-2 text-sm font-semibold rounded-lg border cursor-pointer disabled:opacity-50 ${user.status === 'active' ? 'text-red-600 border-red-200 hover:bg-red-50' : 'text-emerald-700 border-emerald-200 hover:bg-emerald-50'}`}
        >
          {user.status === 'active' ? 'Block user' : 'Unblock user'}
        </button>
      </div>

      {user.status !== 'active' && <p className='mb-3 p-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg'>Blocked: cannot log in, and all their keys are refused.</p>}
      {error && <p className='mb-3 text-sm text-red-600'>{error}</p>}
      {notice && <p className='mb-3 text-sm text-emerald-700'>{notice}</p>}

      <div className='grid grid-cols-1 lg:grid-cols-3 gap-3 mb-3'>
        <div className={card}>
          <p className='text-xs font-semibold text-gray-500 uppercase'>Balance</p>
          <p className='text-2xl font-bold text-gray-900'>{rupees(user.balance)}</p>
          <p className='text-[11px] text-gray-400'>Spent {rupees(stats.spent)} on {stats.liveCalls} live calls ({stats.liveToday} today)</p>
          <AdjustForm label='Amount' unit='₹' busy={busy} onSubmit={(amount, n) => send('/balance', 'POST', { amount: Number(amount), note: n })} />
        </div>
        <div className={card}>
          <p className='text-xs font-semibold text-gray-500 uppercase'>Sandbox credits</p>
          <p className='text-2xl font-bold text-gray-900'>{user.sandboxCredits}</p>
          <p className='text-[11px] text-gray-400'>{stats.sandboxCalls} sandbox calls made. Sample data only, no real lookup.</p>
          <AdjustForm label='Credits' unit='calls' busy={busy} onSubmit={(credits, n) => send('/sandbox', 'POST', { credits: Number(credits), note: n })} />
        </div>
        <form
          className={card}
          onSubmit={(e) => {
            e.preventDefault()
            send('', 'PATCH', { rates: { rc: Number(rates.rc), chassis: Number(rates.chassis) }, note }, 'Rates saved')
          }}
        >
          <p className='text-xs font-semibold text-gray-500 uppercase mb-2'>Rates (₹ per call that returns vehicle details)</p>
          <div className='grid grid-cols-2 gap-2'>
            <div>
              <label className={labelClass}>Vehicle RC</label>
              <input type='number' step='0.01' min='0' value={rates.rc} onChange={(e) => setRates((r) => ({ ...r, rc: e.target.value }))} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Chassis to Vehicle</label>
              <input type='number' step='0.01' min='0' value={rates.chassis} onChange={(e) => setRates((r) => ({ ...r, chassis: e.target.value }))} className={inputClass} />
            </div>
          </div>
          <label className={`${labelClass} mt-2`}>Admin note (not shown to the user)</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
          <p className='text-[11px] text-gray-400 mt-1'>Rate 0 = live calls on that API are refused. Not found and errors are never charged.</p>
          <button type='submit' disabled={busy} className='mt-2 px-3 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 cursor-pointer'>
            Save rates
          </button>
        </form>
      </div>

      <div className={`${card} mb-3`}>
        <h2 className='text-sm font-bold text-gray-800 mb-2'>API keys</h2>
        <div className='overflow-x-auto'>
          <table className='w-full'>
            <thead>
              <tr className='border-b border-gray-100'>
                {['Type', 'API', 'Key', 'Last used', 'Status', ''].map((h) => (
                  <th key={h} className={th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className='divide-y divide-gray-100'>
              {keys.map((k) => (
                <tr key={k._id}>
                  <td className={td}>
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${k.sandbox ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-indigo-50 text-indigo-700 border-indigo-200'}`}>
                      {k.sandbox ? 'Sandbox' : 'Live'}
                    </span>
                  </td>
                  <td className={td}>{PRODUCT_NAMES[k.product || 'rc']}</td>
                  <td className={`${td} font-mono`}>
                    {maskKey(k.key)} <CopyKey text={k.key} />
                  </td>
                  <td className={`${td} text-gray-500 whitespace-nowrap`}>{formatDateTime(k.lastUsedAt)}</td>
                  <td className={td}>
                    <button
                      type='button'
                      disabled={busy}
                      onClick={() => send(`/keys/${k._id}`, 'PATCH', { active: k.active === false }, k.active === false ? 'Key switched on' : 'Key switched off')}
                      className={`px-1.5 py-0.5 rounded-full border text-[10px] font-bold cursor-pointer ${k.active !== false ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-gray-50 text-gray-500 border-gray-200'}`}
                      title='Click to switch on / off'
                    >
                      {k.active !== false ? 'On' : 'Off'}
                    </button>
                  </td>
                  <td className={td}>
                    {!k.sandbox && (
                      <Link to={`/api-keys/${k._id}`} className='font-semibold text-indigo-600 hover:text-indigo-800 whitespace-nowrap'>
                        Calls & data source →
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {missing.length > 0 && (
          <form
            className='mt-3 pt-3 border-t border-gray-100 flex flex-wrap items-end gap-2'
            onSubmit={(e) => {
              e.preventDefault()
              const product = missing.includes(newKey.product) ? newKey.product : missing[0]
              if (!Number(user.rates?.[product])) {
                if (!confirm(`The ${PRODUCT_NAMES[product]} rate is ₹0, so live calls will be refused until you set a rate. Create the key anyway?`)) return
              }
              send('/keys', 'POST', { ...newKey, product })
            }}
          >
            <div>
              <label className={labelClass}>Give a live key</label>
              <select value={missing.includes(newKey.product) ? newKey.product : missing[0]} onChange={(e) => setNewKey((k) => ({ ...k, product: e.target.value }))} className={`${inputClass} cursor-pointer`}>
                {missing.map((p) => (
                  <option key={p} value={p}>{PRODUCT_NAMES[p]}</option>
                ))}
              </select>
            </div>
            {(missing.includes(newKey.product) ? newKey.product : missing[0]) === 'rc' ? (
              <div>
                <label className={labelClass}>Data source</label>
                <select value={newKey.provider} onChange={(e) => setNewKey((k) => ({ ...k, provider: e.target.value }))} className={`${inputClass} cursor-pointer`}>
                  {SHARED_PROVIDER_OPTIONS.map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className={labelClass}>Chassis data source</label>
                <select value={newKey.chassisProvider} onChange={(e) => setNewKey((k) => ({ ...k, chassisProvider: e.target.value }))} className={`${inputClass} cursor-pointer`}>
                  {CHASSIS_PROVIDER_OPTIONS.map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
              </div>
            )}
            <button type='submit' disabled={busy} className='px-3 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 cursor-pointer'>
              Create live key
            </button>
          </form>
        )}
      </div>

      <div className='grid grid-cols-1 xl:grid-cols-2 gap-3'>
        <div className={card}>
          <h2 className='text-sm font-bold text-gray-800 mb-2'>Balance & sandbox credit entries</h2>
          <div className='overflow-x-auto max-h-[420px] overflow-y-auto'>
            <table className='w-full'>
              <thead>
                <tr className='border-b border-gray-100'>
                  {['Time', 'Transaction', 'Change', 'After', 'Note'].map((h) => (
                    <th key={h} className={th}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className='divide-y divide-gray-100'>
                {transactions.length === 0 && (
                  <tr>
                    <td colSpan={5} className='px-3 py-6 text-center text-xs text-gray-500'>Nothing yet.</td>
                  </tr>
                )}
                {transactions.map((t) => (
                  <tr key={t._id}>
                    <td className={`${td} whitespace-nowrap text-gray-500`}>{formatDateTime(t.createdAt)}</td>
                    <td className={`${td} font-mono text-[11px]`}>{t.transactionId}</td>
                    <td className={`${td} font-semibold ${t.amount > 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                      {t.amount > 0 ? '+' : ''}
                      {t.kind === 'balance' ? rupees(t.amount) : `${t.amount} sandbox`}
                    </td>
                    <td className={td}>{t.kind === 'balance' ? rupees(t.after) : t.after}</td>
                    <td className={`${td} text-gray-500`}>
                      {t.note || '-'}
                      {t.adminEmail && <span className='text-gray-400'> · {t.adminEmail}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className={card}>
          <h2 className='text-sm font-bold text-gray-800 mb-2'>Latest 100 API calls</h2>
          <div className='overflow-x-auto max-h-[420px] overflow-y-auto'>
            <table className='w-full'>
              <thead>
                <tr className='border-b border-gray-100'>
                  {['Time', 'Transaction', 'Key', 'Number', 'Result', 'Charge'].map((h) => (
                    <th key={h} className={th}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className='divide-y divide-gray-100'>
                {calls.length === 0 && (
                  <tr>
                    <td colSpan={6} className='px-3 py-6 text-center text-xs text-gray-500'>No calls yet.</td>
                  </tr>
                )}
                {calls.map((c) => (
                  <tr key={c._id}>
                    <td className={`${td} whitespace-nowrap text-gray-500`}>{formatDateTime(c.createdAt)}</td>
                    <td className={`${td} font-mono text-[11px]`}>{c.transactionId || '-'}</td>
                    <td className={`${td} whitespace-nowrap`}>
                      {c.sandbox ? 'Sandbox' : 'Live'} {c.product === 'chassis' ? 'Chassis' : 'RC'}
                    </td>
                    <td className={`${td} font-mono`}>{c.chassisNumber || c.vehicleNumber || '-'}</td>
                    <td className={td}>
                      <span title={c.message || ''} className={c.success ? 'text-emerald-700 font-semibold' : 'text-gray-500'}>
                        {c.statusCode} {c.success ? 'Found' : c.message ? `· ${c.message.slice(0, 40)}` : ''}
                      </span>
                    </td>
                    <td className={td}>{c.sandbox ? '-' : rupees(c.charge)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ConsoleUserDetail
