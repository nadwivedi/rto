import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useSession } from '../session'
import { formatDateTime, maskKey, rupees } from '../api'
import { PRODUCTS } from '../snippets'
import { CopyButton } from '../components/CodeBlock'
import CodeTabs from '../components/CodeTabs'
import { Badge, PageTitle, card } from '../components/ui'

const KeyCard = ({ k, rate }) => {
  const [show, setShow] = useState(false)
  const p = PRODUCTS[k.product]
  const params = { [p.param]: p.example, ...(k.needsEngine ? { engine: 'K12MN1234567' } : {}) }
  return (
    <div className={`${card} p-4`}>
      <div className='flex flex-wrap items-center gap-2 mb-2'>
        <Badge live={!k.sandbox} />
        <h2 className='text-sm font-bold text-gray-900'>{p.name} API</h2>
        {!k.active && <span className='text-[11px] font-semibold text-red-600'>Switched off by RTO Sarthi</span>}
        <span className='ml-auto text-[11px] text-gray-400'>Last used {formatDateTime(k.lastUsedAt)}</span>
      </div>
      <div className='flex flex-wrap items-center gap-2 p-2 bg-gray-50 border border-gray-200 rounded-lg'>
        <code className='flex-1 min-w-0 break-all text-xs font-mono text-gray-800'>{show ? k.key : maskKey(k.key)}</code>
        <button type='button' onClick={() => setShow(!show)} className='p-1 text-gray-500 hover:text-gray-800 cursor-pointer' aria-label={show ? 'Hide key' : 'Show key'}>
          {show ? <EyeOff className='w-4 h-4' /> : <Eye className='w-4 h-4' />}
        </button>
        <CopyButton text={k.key} label='Copy key' />
      </div>
      <p className='text-xs text-gray-500 mt-2'>
        {k.sandbox
          ? 'Sandbox: sample data, no real lookup. Each call uses 1 sandbox credit (a "not found" gives it back).'
          : `Live: ${rate ? `${rupees(rate)} per call that returns vehicle details` : 'no rate set yet: contact RTO Sarthi'}, taken from your balance. Not found and errors are free.`}
        {k.needsEngine && ' This key also needs the engine number (engine=...).'}
      </p>
      <div className='mt-3'>
        <CodeTabs product={k.product} apiKey={k.key} params={params} />
      </div>
    </div>
  )
}

const Keys = () => {
  const { account } = useSession()
  const { keys, user } = account
  const live = keys.filter((k) => !k.sandbox)
  const sandbox = keys.filter((k) => k.sandbox)

  return (
    <div>
      <PageTitle title='API Keys' sub='Send the key in the x-api-key header. Keep live keys secret: call the API from your server, not from a browser or app.' />
      <h2 className='text-xs font-bold text-gray-500 uppercase tracking-wider mb-2'>Live keys</h2>
      {live.length === 0 ? (
        <div className={`${card} p-4 mb-4 text-sm text-gray-600`}>
          You have no live key yet. Test on the sandbox, then contact RTO Sarthi to get live access, your rate and balance.
        </div>
      ) : (
        <div className='space-y-3 mb-5'>
          {live.map((k) => (
            <KeyCard key={k._id} k={k} rate={user.rates[k.product]} />
          ))}
        </div>
      )}
      <h2 className='text-xs font-bold text-gray-500 uppercase tracking-wider mb-2'>Sandbox keys</h2>
      <div className='space-y-3'>
        {sandbox.map((k) => (
          <KeyCard key={k._id} k={k} />
        ))}
      </div>
    </div>
  )
}

export default Keys
