import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useSession } from '../session'
import AuthShell, { inputClass, labelClass } from '../components/AuthShell'

const FIELDS = [
  { name: 'name', label: 'Your name', required: true, autoComplete: 'name' },
  { name: 'email', label: 'Email', type: 'email', required: true, autoComplete: 'email' },
  { name: 'mobile', label: 'Mobile number', type: 'tel', required: true, autoComplete: 'tel' },
  { name: 'company', label: 'Company / business name (optional)', autoComplete: 'organization' },
  { name: 'website', label: 'Website (optional)', autoComplete: 'url' },
  { name: 'password', label: 'Password (at least 8 characters)', type: 'password', required: true, autoComplete: 'new-password' }
]

const Signup = () => {
  const { reload } = useSession()
  const [form, setForm] = useState({ name: '', email: '', mobile: '', company: '', website: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const json = await api('/auth/signup', { method: 'POST', body: form })
    if (!json.success) {
      setError(json.message || 'Sign up failed')
      setBusy(false)
      return
    }
    await reload()
  }

  return (
    <AuthShell title='Create your account' sub='Free sandbox credits to test both APIs right away. Live keys are given by RTO Sarthi.'>
      <form onSubmit={submit} className='space-y-3'>
        {FIELDS.map((f) => (
          <div key={f.name}>
            <label className={labelClass}>{f.label}</label>
            <input
              type={f.type || 'text'}
              required={f.required}
              autoComplete={f.autoComplete}
              minLength={f.name === 'password' ? 8 : undefined}
              value={form[f.name]}
              onChange={(e) => setForm((v) => ({ ...v, [f.name]: e.target.value }))}
              className={inputClass}
            />
          </div>
        ))}
        {error && <p className='text-sm text-red-600'>{error}</p>}
        <button type='submit' disabled={busy} className='w-full py-2.5 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 cursor-pointer'>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
        <p className='text-sm text-gray-500 text-center'>
          Already have an account?{' '}
          <Link to='/login' className='font-semibold text-indigo-600 hover:text-indigo-800'>
            Log in
          </Link>
        </p>
      </form>
    </AuthShell>
  )
}

export default Signup
