import { useEffect, useState } from 'react'
import { useSession } from '../session'
import { api, formatDateTime, rupees } from '../api'
import { PRODUCTS } from '../snippets'
import { PageTitle, Stat, card } from '../components/ui'

const th = 'px-3 py-2 text-[11px] font-semibold text-gray-500 uppercase tracking-wider text-left whitespace-nowrap'
const td = 'px-3 py-2 text-xs'

const Billing = () => {
  const { account } = useSession()
  const { user, stats } = account
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api('/transactions').then((json) => (json.success ? setRows(json.data) : setError(json.message || 'Failed to load')))
  }, [])

  return (
    <div>
      <PageTitle title='Billing' sub='Prepaid balance for live calls. Each live call that returns vehicle details is charged at your rate; not found and errors are free.' />

      <div className='grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 mb-4'>
        <Stat label='Balance' value={rupees(user.balance)} tone='text-emerald-700' />
        <Stat label='Spent on live calls' value={rupees(stats.spent)} sub={`${stats.liveCalls} live calls`} />
        {Object.entries(PRODUCTS).map(([id, p]) => (
          <Stat key={id} label={`${p.name} rate`} value={user.rates[id] ? rupees(user.rates[id]) : '-'} sub='per successful call' />
        ))}
      </div>

      <div className={`${card} p-4 mb-4 text-sm text-gray-700`}>
        <p className='font-semibold text-gray-900'>Add balance</p>
        <p className='mt-1 text-gray-600'>
          Pay RTO Sarthi by UPI or bank transfer and share the payment reference with us on call or WhatsApp. Your balance is updated here, and each top-up is
          listed below with its transaction ID. Each charged call&apos;s own transaction ID and amount are on the API Calls page.
        </p>
      </div>

      <h2 className='text-xs font-bold text-gray-500 uppercase tracking-wider mb-2'>Balance and sandbox credit history</h2>
      {error && <p className='mb-3 text-sm text-red-600'>{error}</p>}
      <div className={`${card} overflow-x-auto`}>
        <table className='w-full'>
          <thead>
            <tr className='border-b border-gray-200 bg-gray-50'>
              {['Time', 'Transaction ID', 'Type', 'Amount', 'After', 'Note'].map((h) => (
                <th key={h} className={th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className='divide-y divide-gray-100'>
            {rows === null && !error && (
              <tr>
                <td colSpan={6} className='px-3 py-8 text-center text-sm text-gray-500'>Loading…</td>
              </tr>
            )}
            {rows?.length === 0 && (
              <tr>
                <td colSpan={6} className='px-3 py-8 text-center text-sm text-gray-500'>Nothing yet.</td>
              </tr>
            )}
            {rows?.map((t) => (
              <tr key={t._id}>
                <td className={`${td} whitespace-nowrap text-gray-600`}>{formatDateTime(t.createdAt)}</td>
                <td className={`${td} font-mono text-[11px]`}>{t.transactionId}</td>
                <td className={td}>{t.kind === 'balance' ? (t.amount > 0 ? 'Balance added' : 'Balance reversed') : t.amount > 0 ? 'Sandbox credits' : 'Sandbox credits removed'}</td>
                <td className={`${td} font-semibold ${t.amount > 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                  {t.amount > 0 ? '+' : ''}
                  {t.kind === 'balance' ? rupees(t.amount) : `${t.amount} credits`}
                </td>
                <td className={td}>{t.kind === 'balance' ? rupees(t.after) : t.after}</td>
                <td className={`${td} text-gray-500`}>{t.note || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export default Billing
