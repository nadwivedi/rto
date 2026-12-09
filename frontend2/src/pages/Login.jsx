import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Mail, Lock, User, ShieldCheck, ArrowRight, Loader2, Download, Smartphone } from 'lucide-react'
import axios from 'axios'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL

const Login = () => {
  const navigate = useNavigate()
  const { setUser, setIsAuthenticated, isAuthenticated, loading: authLoading } = useAuth()
  const [formData, setFormData] = useState({
    identifier: '',
    password: ''
  })
  const [loginType, setLoginType] = useState('admin') // 'admin' or 'staff'
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // PWA Install State
  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [showInstallBtn, setShowInstallBtn] = useState(false)
  const [isInstalled, setIsInstalled] = useState(false)
  const [installDismissed, setInstallDismissed] = useState(false)

  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      navigate('/')
    }
  }, [isAuthenticated, authLoading, navigate])

  // Check if app is already installed (standalone mode)
  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
      setIsInstalled(true)
    }
  }, [])

  // Capture the beforeinstallprompt event
  useEffect(() => {
    const handler = (e) => {
      e.preventDefault()
      setDeferredPrompt(e)
      setShowInstallBtn(true)
    }

    window.addEventListener('beforeinstallprompt', handler)

    // Listen for successful install
    const installedHandler = () => {
      setIsInstalled(true)
      setShowInstallBtn(false)
      setDeferredPrompt(null)
    }
    window.addEventListener('appinstalled', installedHandler)

    return () => {
      window.removeEventListener('beforeinstallprompt', handler)
      window.removeEventListener('appinstalled', installedHandler)
    }
  }, [])

  const handleInstallClick = async () => {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === 'accepted') {
      setShowInstallBtn(false)
    }
    setDeferredPrompt(null)
  }

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    })
    setError('')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (!formData.identifier || !formData.password) {
      setError('Please enter email/mobile and password')
      return
    }

    setLoading(true)

    try {
      const endpoint = loginType === 'staff' ? '/api/auth/staff-login' : '/api/auth/login'
      const response = await axios.post(`${BACKEND_URL}${endpoint}`, {
        identifier: formData.identifier,
        password: formData.password
      }, {
        withCredentials: true
      })

      if (response.data.success) {
        setUser(response.data.data.user)
        setIsAuthenticated(true)
        navigate('/')
      } else {
        setError(response.data.message || 'Login failed')
      }
    } catch (err) {
      console.error('Login error:', err)
      setError(err.response?.data?.message || 'Invalid credentials. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (authLoading) {
    return (
      <div className='min-h-screen bg-canvas flex items-center justify-center p-4'>
        <div className='flex flex-col items-center gap-4'>
          <Loader2 className='animate-spin text-blue-500 w-12 h-12' />
          <p className='text-slate-500 font-medium animate-pulse'>Authenticating...</p>
        </div>
      </div>
    )
  }

  const FEATURES = [
    'Vehicle RC lookup with insurance, fitness, tax, PUC and permit dates',
    'Expiry alerts on WhatsApp for every document',
    'Driving licence, transfer, NOC, HPA and RTO forms in one place',
  ]

  return (
    <div className='flex min-h-screen bg-canvas font-inter'>
      {/* Brand panel (desktop) */}
      <aside className='relative hidden w-[46%] max-w-[620px] flex-col justify-between overflow-hidden bg-gradient-to-br from-brand-dark via-brand to-blue-600 p-10 text-white lg:flex'>
        <div className='absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10' />
        <div className='absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-white/5' />
        <div className='relative flex items-center gap-3'>
          <img src='/rtosarthi.avif' alt='RTO Sarthi' className='h-12 w-12 rounded-xl bg-white p-1 object-contain' />
          <span className='text-xl font-extrabold tracking-tight'>RTO Sarthi</span>
        </div>
        <div className='relative'>
          <h2 className='text-3xl font-bold leading-tight xl:text-4xl'>All your RTO work,<br />one simple dashboard.</h2>
          <ul className='mt-6 space-y-3'>
            {FEATURES.map((f) => (
              <li key={f} className='flex items-start gap-3 text-sm text-blue-50'>
                <span className='mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/20'>
                  <ShieldCheck className='h-3 w-3' />
                </span>
                {f}
              </li>
            ))}
          </ul>
        </div>
        <a href='https://softwarebytes.in' target='_blank' rel='noopener noreferrer' className='relative flex items-center gap-2 text-xs text-blue-100 hover:text-white'>
          Developed by
          <img src='/softwarebytes logo.webp' alt='Softwarebytes' className='h-8 rounded bg-white/90 px-1.5' />
        </a>
      </aside>

      {/* Form */}
      <main className='flex flex-1 flex-col items-center justify-center p-4 sm:p-8'>
        <div className='w-full max-w-sm'>
          <div className='mb-6 flex flex-col items-center text-center lg:items-start lg:text-left'>
            <img src='/rtosarthi.avif' alt='RTO Sarthi' className='mb-4 h-14 w-14 rounded-2xl object-contain lg:hidden' />
            <h1 className='text-2xl font-bold tracking-tight text-ink'>Welcome back</h1>
            <p className='mt-1 text-sm text-slate-500'>Sign in to your RTO Sarthi account</p>
          </div>

          <div className='rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6'>
            {/* Login type */}
            <div className='mb-5 grid grid-cols-2 rounded-lg bg-slate-100 p-1'>
              {[
                { key: 'admin', label: 'Owner', icon: <ShieldCheck className='h-4 w-4' /> },
                { key: 'staff', label: 'Staff', icon: <User className='h-4 w-4' /> },
              ].map(({ key, label, icon }) => (
                <button
                  key={key}
                  type='button'
                  onClick={() => { setLoginType(key); setError('') }}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-sm font-semibold transition ${loginType === key ? 'bg-white text-ink shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  {icon}
                  {label}
                </button>
              ))}
            </div>

            {error && (
              <div className='mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700'>
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className='space-y-4'>
              <label className='block'>
                <span className='mb-1.5 block text-sm font-medium text-slate-700'>Email or mobile</span>
                <span className='relative block'>
                  <Mail className='pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400' />
                  <input
                    type='text'
                    name='identifier'
                    value={formData.identifier}
                    onChange={handleChange}
                    placeholder='Enter mobile or email'
                    autoComplete='username'
                    className='w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/10'
                    disabled={loading}
                  />
                </span>
              </label>

              <label className='block'>
                <span className='mb-1.5 block text-sm font-medium text-slate-700'>Password</span>
                <span className='relative block'>
                  <Lock className='pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400' />
                  <input
                    type='password'
                    name='password'
                    value={formData.password}
                    onChange={handleChange}
                    placeholder='••••••••'
                    autoComplete='current-password'
                    className='w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/10'
                    disabled={loading}
                  />
                </span>
              </label>

              <button
                type='submit'
                disabled={loading}
                className='group flex w-full items-center justify-center gap-2 rounded-lg bg-brand py-2.5 text-sm font-semibold text-white shadow-md shadow-brand/20 transition hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50'
              >
                {loading ? <Loader2 className='h-4 w-4 animate-spin' /> : (
                  <>
                    Sign in
                    <ArrowRight className='h-4 w-4 transition-transform group-hover:translate-x-0.5' />
                  </>
                )}
              </button>
            </form>
          </div>

          {showInstallBtn && !installDismissed && !isInstalled && (
            <div className='mt-4 flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200'>
              <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand'>
                <Smartphone className='h-5 w-5' />
              </span>
              <span className='min-w-0 flex-1'>
                <span className='block text-sm font-semibold text-slate-800'>Install RTO Sarthi</span>
                <span className='block text-xs text-slate-500'>Open it from your home screen</span>
              </span>
              <button
                type='button'
                onClick={handleInstallClick}
                id='pwa-install-btn'
                className='flex shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark'
              >
                <Download className='h-3.5 w-3.5' />
                Install
              </button>
              <button type='button' onClick={() => setInstallDismissed(true)} className='shrink-0 p-1 text-slate-400 hover:text-slate-600' aria-label='Dismiss install prompt'>
                ✕
              </button>
            </div>
          )}

          <p className='mt-6 text-center text-xs text-slate-400'>© {new Date().getFullYear()} RTO Sarthi · Support +91-6264682508</p>
        </div>
      </main>
    </div>
  )
}

export default Login
