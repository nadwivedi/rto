import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Mail, Lock, User, ShieldCheck, ArrowRight, Loader2, Download, Smartphone, Eye, EyeOff } from 'lucide-react'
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
  const [showPassword, setShowPassword] = useState(false)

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
      <div className='flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_center,#12307a_0%,#0a1d52_45%,#050c26_100%)] p-4'>
        <div className='flex flex-col items-center gap-4'>
          <Loader2 className='animate-spin text-blue-400 w-12 h-12' />
          <p className='text-blue-100/80 font-medium animate-pulse'>Authenticating...</p>
        </div>
      </div>
    )
  }

  const inputCls = 'h-12 w-full rounded-2xl border border-[#e1e6ee] bg-white pl-12 pr-4 text-[15px] text-[#0f172a] shadow-[0_1px_2px_rgba(15,23,42,0.03)] outline-none transition placeholder:text-slate-400 hover:border-[#cfd8e6] focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10 disabled:opacity-60 sm:h-14'
  const iconCls = 'pointer-events-none absolute left-[18px] top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-slate-400 transition group-focus-within:text-[#2563eb]'
  const labelCls = 'mb-2.5 block pl-1 text-[11.5px] font-bold uppercase tracking-[0.14em] text-slate-500 sm:text-[12px]'

  return (
    <div className='flex min-h-screen items-center justify-center bg-[radial-gradient(ellipse_at_50%_45%,#12307a_0%,#0a1d52_42%,#050c26_100%)] px-4 py-6 font-inter sm:py-10 [@media(max-height:900px)]:sm:py-4'>
      <div className='w-full max-w-[560px]'>
        <div className='rounded-[32px] bg-[#f1f3f7] px-6 pb-8 pt-9 shadow-[0_40px_90px_-30px_rgba(0,0,0,0.7)] ring-1 ring-white/60 sm:rounded-[44px] sm:px-10 sm:pb-11 sm:pt-11 [@media(max-height:900px)]:sm:pb-7 [@media(max-height:900px)]:sm:pt-7'>
          {/* Logo and heading */}
          <div className='flex flex-col items-center text-center'>
            <img src='/rtosarthi.avif' alt='RTO Sarthi' className='h-16 w-auto max-w-[240px] object-contain sm:h-[78px] [@media(max-height:900px)]:sm:h-[62px]' />
            <h1 className='mt-5 text-[26px] font-bold tracking-tight text-[#0b1220] sm:mt-6 sm:text-[30px] [@media(max-height:900px)]:sm:mt-4'>Sign In</h1>
            <p className='mt-1.5 text-[11.5px] font-medium uppercase tracking-[0.3em] text-slate-600 sm:text-[12.5px]'>RTO Management System</p>
          </div>

          {/* Admin / Staff */}
          <div className='mt-7 grid grid-cols-2 rounded-2xl border border-[#e1e6ee] bg-[#e9edf3] p-1 sm:mt-8 [@media(max-height:900px)]:sm:mt-6'>
            {[
              { key: 'admin', label: 'Admin', icon: <ShieldCheck className='h-4 w-4' /> },
              { key: 'staff', label: 'Staff', icon: <User className='h-4 w-4' /> },
            ].map(({ key, label, icon }) => (
              <button
                key={key}
                type='button'
                onClick={() => { setLoginType(key); setError('') }}
                className={`flex h-10 items-center justify-center gap-2 rounded-xl text-[12.5px] font-bold uppercase tracking-wide transition ${loginType === key ? 'bg-white text-[#1d4ed8] shadow-[0_2px_8px_-2px_rgba(15,23,42,0.15)]' : 'text-slate-500 hover:text-slate-700'}`}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>

          {error && (
            <div className='mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700'>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className='mt-7 space-y-5 sm:mt-8 sm:space-y-6 [@media(max-height:900px)]:sm:mt-6 [@media(max-height:900px)]:sm:space-y-4'>
            <label className='block'>
              <span className={labelCls}>Email or mobile</span>
              <span className='group relative block'>
                <Mail className={iconCls} />
                <input
                  type='text'
                  name='identifier'
                  value={formData.identifier}
                  onChange={handleChange}
                  placeholder='Enter mobile or email'
                  autoComplete='username'
                  className={inputCls}
                  disabled={loading}
                />
              </span>
            </label>

            <label className='block'>
              <span className={labelCls}>Password</span>
              <span className='group relative block'>
                <Lock className={iconCls} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  name='password'
                  value={formData.password}
                  onChange={handleChange}
                  placeholder='••••••••'
                  autoComplete='current-password'
                  className={`${inputCls} pr-12`}
                  disabled={loading}
                />
                <button
                  type='button'
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className='absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-[#1d4ed8]'
                >
                  {showPassword ? <EyeOff className='h-[18px] w-[18px]' /> : <Eye className='h-[18px] w-[18px]' />}
                </button>
              </span>
            </label>

            <button
              type='submit'
              disabled={loading}
              className='group flex h-12 w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-[#1a5cff] to-[#0b45e6] text-[16px] font-bold text-white shadow-[0_14px_28px_-12px_rgba(26,92,255,0.7)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60 sm:h-14 sm:text-[17px]'
            >
              {loading ? <Loader2 className='h-5 w-5 animate-spin' /> : (
                <>
                  Sign In
                  <ArrowRight className='h-5 w-5 transition-transform group-hover:translate-x-0.5' strokeWidth={2.4} />
                </>
              )}
            </button>
          </form>

          {showInstallBtn && !installDismissed && !isInstalled && (
            <div className='mt-4 flex items-center justify-center gap-2 text-[13px] text-slate-500'>
              <Smartphone className='h-4 w-4 shrink-0 text-[#1d4ed8]' />
              <span>Use it like an app</span>
              <button
                type='button'
                onClick={handleInstallClick}
                id='pwa-install-btn'
                className='flex items-center gap-1 rounded-lg px-2 py-1 font-bold text-[#1d4ed8] transition hover:bg-[#e6edff]'
              >
                <Download className='h-3.5 w-3.5' />
                Install
              </button>
              <button type='button' onClick={() => setInstallDismissed(true)} className='p-1 text-slate-400 hover:text-slate-600' aria-label='Dismiss install prompt'>
                ✕
              </button>
            </div>
          )}

          {/* Footer */}
          <p className='mt-10 text-center text-[11.5px] font-bold uppercase tracking-[0.35em] text-slate-400 sm:mt-14 sm:text-[12.5px] [@media(max-height:900px)]:sm:mt-8'>© {new Date().getFullYear()} RTO Sarthi</p>
          <a href='https://softwarebytes.in' target='_blank' rel='noopener noreferrer' className='mt-4 flex items-center justify-center gap-3 sm:mt-5 [@media(max-height:900px)]:sm:mt-3'>
            <span className='text-[11.5px] font-bold uppercase tracking-[0.12em] text-slate-500 sm:text-[12.5px]'>Developed by</span>
            <img src='/softwarebytes logo.webp' alt='Softwarebytes' className='h-8 w-auto object-contain mix-blend-multiply sm:h-9' />
          </a>
        </div>
      </div>
    </div>
  )
}

export default Login
