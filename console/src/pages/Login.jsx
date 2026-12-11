import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useSession } from '../session'
import AuthShell, { inputClass, labelClass } from '../components/AuthShell'

const Login = () => {
  const { reload } = useSession()
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const json = await api('/auth/login', { method: 'POST', body: form })
    if (!json.success) {
      setError(json.message || 'Login failed')
      setBusy(false)
      return
    }
    await reload()
  }

  return (
    <AuthShell title='Log in' sub='Your API keys, sandbox, calls and balance.'>
      <form onSubmit={submit} className='space-y-3'>
        <div>
          <label className={labelClass}>Email</label>
          <input type='email' autoComplete='email' required value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Password</label>
          <input type='password' autoComplete='current-password' required value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} className={inputClass} />
        </div>
        {error && <p className='text-sm text-red-600'>{error}</p>}
        <button type='submit' disabled={busy} className='w-full py-2.5 text-sm font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 cursor-pointer'>
          {busy ? 'Logging in…' : 'Log in'}
        </button>
        <p className='text-sm text-gray-500 text-center'>
          New here?{' '}
          <Link to='/signup' className='font-semibold text-indigo-600 hover:text-indigo-800'>
            Create a free account
          </Link>
        </p>
        <p className='text-[11px] text-gray-400 text-center'>Forgot your password? Contact RTO Sarthi to reset it.</p>
      </form>
    </AuthShell>
  )
}

export default Login
