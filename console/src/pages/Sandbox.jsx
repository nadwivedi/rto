import { useState } from 'react'
import { Send } from 'lucide-react'
import { useSession } from '../session'
import { BACKEND_URL, rupees } from '../api'
import { PRODUCTS } from '../snippets'
import CodeBlock from '../components/CodeBlock'
import CodeTabs from '../components/CodeTabs'
import { Badge, PageTitle, card } from '../components/ui'
import { inputClass, labelClass } from '../components/AuthShell'

// Try a call from the browser: sandbox keys by default (sample data), or a live key (charged)
const Sandbox = () => {
  const { account, reload } = useSession()
  const { keys, user } = account
  const [product, setProduct] = useState('rc')
  const [mode, setMode] = useState('sandbox')
  const [value, setValue] = useState(PRODUCTS.rc.example)
  const [engine, setEngine] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)

  const p = PRODUCTS[product]
  const key = keys.find((k) => k.product === product && k.sandbox === (mode === 'sandbox'))
  const liveAvailable = keys.some((k) => !k.sandbox && k.active && k.product === product)
  const needsEngine = Boolean(key?.needsEngine)
  const params = { [p.param]: value.trim() || p.example, ...(needsEngine ? { engine: engine.trim() || 'ENGINE_NUMBER' } : {}) }

  const pick = (next) => {
    setProduct(next)
    setValue(PRODUCTS[next].example)
    setResult(null)
    if (!keys.some((k) => !k.sandbox && k.active && k.product === next)) setMode('sandbox')
  }

  const send = async (e) => {
    e.preventDefault()
    if (!key) return
    if (mode === 'live' && !window.confirm(`This is a LIVE call: ${user.rates[product] ? `${rupees(user.rates[product])} is taken from your balance` : 'it is charged'} if vehicle details are found. Continue?`)) return
    setBusy(true)
    setResult(null)
    const started = Date.now()
    try {
      const res = await fetch(`${BACKEND_URL}${p.path}?${new URLSearchParams(params)}`, { headers: { 'x-api-key': key.key } })
      const text = await res.text()
      let body
      try {
        body = JSON.stringify(JSON.parse(text), null, 2)
      } catch {
        body = text
      }
      setResult({ status: res.status, ms: Date.now() - started, body })
    } catch {
      setResult({ status: 0, ms: Date.now() - started, body: 'No answer from the server. Please check your internet and try again.' })
    } finally {
      setBusy(false)
      reload()
    }
  }

  return (
    <div>
      <PageTitle title='Sandbox' sub='Test both APIs with sample data. Sandbox calls use sandbox credits, never your balance.' />

      <div className='grid grid-cols-1 xl:grid-cols-2 gap-3'>
        <form onSubmit={send} className={`${card} p-4 space-y-3`}>
          <div className='flex flex-wrap gap-2'>
            {Object.entries(PRODUCTS).map(([id, item]) => (
              <button
                key={id}
                type='button'
                onClick={() => pick(id)}
                className={`px-3 py-1.5 text-sm font-semibold rounded-lg border cursor-pointer ${product === id ? 'bg-indigo-600 text-white border-indigo-600' : 'text-gray-700 border-gray-300 hover:bg-gray-50'}`}
              >
                {item.name}
              </button>
            ))}
          </div>

          <div className='flex flex-wrap items-center gap-3 text-sm'>
            <label className='inline-flex items-center gap-1.5 cursor-pointer'>
              <input type='radio' checked={mode === 'sandbox'} onChange={() => setMode('sandbox')} className='accent-indigo-600' />
              <Badge live={false} /> {user.sandboxCredits} credits left
            </label>
            <label className={`inline-flex items-center gap-1.5 ${liveAvailable ? 'cursor-pointer' : 'opacity-40'}`} title={liveAvailable ? '' : 'No live key for this API yet'}>
              <input type='radio' disabled={!liveAvailable} checked={mode === 'live'} onChange={() => setMode('live')} className='accent-indigo-600' />
              <Badge live /> {rupees(user.balance)} balance
            </label>
          </div>

          <div>
            <label className={labelClass}>
              {p.label} <span className='font-mono text-gray-400'>({p.param})</span>
            </label>
            <input value={value} onChange={(e) => setValue(e.target.value.toUpperCase())} placeholder={p.placeholder} className={`${inputClass} font-mono`} />
            {mode === 'sandbox' && (
              <p className='text-[11px] text-gray-400 mt-1'>
                Any number returns the sample vehicle. Use{' '}
                <button type='button' onClick={() => setValue(p.notFound)} className='font-mono text-indigo-600 cursor-pointer'>
                  {p.notFound}
                </button>{' '}
                to see a &quot;not found&quot; reply.
              </p>
            )}
          </div>
          {needsEngine && (
            <div>
              <label className={labelClass}>
                Engine number <span className='font-mono text-gray-400'>(engine)</span>
              </label>
              <input value={engine} onChange={(e) => setEngine(e.target.value.toUpperCase())} className={`${inputClass} font-mono`} />
            </div>
          )}

          <button type='submit' disabled={busy || !key} className='inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 cursor-pointer'>
            <Send className='w-4 h-4' /> {busy ? 'Sending…' : `Send ${mode === 'live' ? 'live' : 'sandbox'} request`}
          </button>

          <div>
            <p className='text-xs font-semibold text-gray-600 mb-1.5'>The same request in code</p>
            <CodeTabs product={product} apiKey={key?.key} params={params} />
          </div>
        </form>

        <div className={`${card} p-4`}>
          <div className='flex items-center gap-2 mb-2'>
            <h2 className='text-sm font-bold text-gray-900'>Response</h2>
            {result && (
              <span className={`text-xs font-semibold ${result.status === 200 ? 'text-emerald-600' : 'text-red-600'}`}>
                HTTP {result.status || '-'} · {result.ms} ms
              </span>
            )}
          </div>
          {result ? (
            <CodeBlock code={result.body} title='JSON' maxHeight='max-h-[40rem]' />
          ) : (
            <p className='text-sm text-gray-500'>Send a request to see the exact JSON reply here. Every reply has a transactionId; find it later under API Calls.</p>
          )}
        </div>
      </div>
    </div>
  )
}

export default Sandbox
