import { useState } from 'react'
import { useSession } from '../session'
import { api, formatDateTime } from '../api'
import { PageTitle, card } from '../components/ui'
import { inputClass, labelClass } from '../components/AuthShell'

const Settings = () => {
  const { account } = useSession()
  const { user } = account
  const [form, setForm] = useState({ current: '', password: '', confirm: '' })
  const [msg, setMsg] = useState({ ok: '', error: '' })
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (form.password !== form.confirm) return setMsg({ ok: '', error: 'The new passwords do not match' })
    setBusy(true)
    const json = await api('/password', { method: 'POST', body: { current: form.current, password: form.password } })
    setBusy(false)
    if (!json.success) return setMsg({ ok: '', error: json.message || 'Failed' })
    setForm({ current: '', password: '', confirm: '' })
    setMsg({ ok: 'Password changed', error: '' })
  }

  return (
    <div>
      <PageTitle title='Settings' />
      <div className='grid grid-cols-1 lg:grid-cols-2 gap-3'>
        <div className={`${card} p-4`}>
          <h2 className='text-sm font-bold text-gray-900 mb-3'>Account</h2>
          <dl className='space-y-2 text-sm'>
            {[
              ['Name', user.name],
              ['Email', user.email],
              ['Mobile', user.mobile],
              ['Company', user.company || '-'],
              ['Website', user.website || '-'],
              ['Member since', formatDateTime(user.createdAt)]
            ].map(([label, value]) => (
              <div key={label} className='flex justify-between gap-3 border-b border-gray-100 pb-2'>
                <dt className='text-gray-500'>{label}</dt>
                <dd className='font-semibold text-gray-900 text-right break-all'>{value}</dd>
              </div>
            ))}
          </dl>
          <p className='text-[11px] text-gray-400 mt-2'>To change these details, contact RTO Sarthi.</p>
        </div>
        <form onSubmit={submit} className={`${card} p-4 space-y-3`}>
          <h2 className='text-sm font-bold text-gray-900'>Change password</h2>
          {[
            ['current', 'Current password', 'current-password'],
            ['password', 'New password (at least 8 characters)', 'new-password'],
            ['confirm', 'New password again', 'new-password']
          ].map(([name, label, autoComplete]) => (
            <div key={name}>
              <label className={labelClass}>{label}</label>
              <input type='password' required autoComplete={autoComplete} value={form[name]} onChange={(e) => setForm((f) => ({ ...f, [name]: e.target.value }))} className={inputClass} />
            </div>
          ))}
          {msg.error && <p className='text-sm text-red-600'>{msg.error}</p>}
          {msg.ok && <p className='text-sm text-emerald-700'>{msg.ok}</p>}
          <button type='submit' disabled={busy} className='px-4 py-2 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 cursor-pointer'>
            Change password
          </button>
        </form>
      </div>
    </div>
  )
}

export default Settings
