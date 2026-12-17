import React, { useState, useRef, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import axios from 'axios'
import { toast } from 'react-toastify'
import {
  User, ShieldCheck, Users, Bell, SlidersHorizontal, Palette, CreditCard,
  KeyRound, LogOut, Eye, EyeOff, Check, CarFront, CalendarClock, Infinity as InfinityIcon, Building2, Code2
} from 'lucide-react'
import { getAllThemes, getAllVehicleNumberDesigns } from '../context/ThemeContext'
import EmployeeManagement from './Setting/EmployeeManagement'
import WhatsAppSettings from './Setting/WhatsAppSettings'
import Profile from './Setting/Profile'
import PaymentDetails from './Setting/PaymentDetails'
import PageTopBar from '../layout/PageTopBar'
import { SettingsCard, Toggle, SettingRow, Badge, inputCls, labelCls, primaryBtnCls, secondaryBtnCls } from './Setting/SettingsUI'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

// Settings tabs. `owner` tabs are hidden for staff logins, as the sections were before.
const TABS = [
  { key: 'general', label: 'General', icon: SlidersHorizontal },
  { key: 'profile', label: 'Profile', icon: User, owner: true },
  { key: 'organization', label: 'Organization', icon: Building2, owner: true },
  { key: 'security', label: 'Security', icon: ShieldCheck },
  { key: 'notifications', label: 'Notifications', icon: Bell, owner: true },
  { key: 'api', label: 'API Configuration', icon: Code2 },
  { key: 'appearance', label: 'Appearance', icon: Palette },
  { key: 'billing', label: 'Billing', icon: CreditCard }
]
// Earlier section names still open the right tab
const ALIASES = { preferences: 'general', team: 'organization' }

const SECTION_INFO = {
  general: { title: 'General', description: 'Default behaviour of the add forms.' },
  profile: { title: 'Profile', description: 'Your photo and contact details.' },
  organization: { title: 'Organization', description: 'Your business details and the staff who work in your account.' },
  security: { title: 'Security', description: 'Change your password and manage your session.' },
  notifications: { title: 'Notifications', description: 'Automated WhatsApp messages and expiry alerts sent to your clients.' },
  api: { title: 'API Configuration', description: 'Keys and connections to outside services.' },
  appearance: { title: 'Appearance', description: 'Theme and how vehicle numbers are displayed.' },
  billing: { title: 'Billing', description: 'Your plan and when it renews.' }
}

const Setting = () => {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPasswords, setShowPasswords] = useState(false)

  const [expandDetails, setExpandDetails] = useState(user?.features?.expandAdditionalDetails === true)
  const [autoCreateRC, setAutoCreateRC] = useState(user?.features?.autoCreateRC === true)

  const themes = getAllThemes()
  const currentTheme = localStorage.getItem('theme') || 'theme1'

  const vehicleNumberDesigns = getAllVehicleNumberDesigns()
  const currentVehicleDesign = localStorage.getItem('vehicleNumberDesign') || 'design1'

  // Which settings section is open (kept in the address as ?section=, so it survives a reload)
  const isStaff = user?.type === 'staff'
  const tabs = TABS.filter(t => !(t.owner && isStaff))
  const allowed = tabs.map(t => t.key)
  const [searchParams, setSearchParams] = useSearchParams()
  const rawSection = searchParams.get('section')
  const requested = ALIASES[rawSection] || rawSection
  const active = allowed.includes(requested) ? requested : allowed[0]
  // Keep the open tab visible in the scrolling tab row on small screens
  const activeTabRef = useRef(null)
  useEffect(() => {
    activeTabRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active])
  const openSection = (key) => setSearchParams(key === allowed[0] ? {} : { section: key }, { replace: true })

  const handleThemeChange = (themeName) => {
    localStorage.setItem('theme', themeName)
    window.location.reload()
  }

  const handleVehicleDesignChange = (designName) => {
    localStorage.setItem('vehicleNumberDesign', designName)
    window.location.reload()
  }

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      toast.error('Please fill in all password fields')
      return
    }

    if (newPassword !== confirmPassword) {
      toast.error('New passwords do not match')
      return
    }

    if (newPassword.length < 4) {
      toast.error('New password must be at least 4 characters long')
      return
    }

    try {
      const response = await axios.post(
        `${API_URL}/api/auth/change-password`,
        { currentPassword, newPassword },
        { withCredentials: true }
      )

      if (response.data.success) {
        toast.success(response.data.message)
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to change password')
    }
  }

  // Subscription figures (same rules as before)
  const daysLeft = user?.subscriptionExpiresAt
    ? Math.ceil((new Date(user.subscriptionExpiresAt) - new Date()) / (1000 * 60 * 60 * 24))
    : null
  const isLifetime = user?.planType === 'lifetime'
  const planStatus = isLifetime
    ? { tone: 'green', label: 'Active' }
    : daysLeft === null
      ? { tone: 'slate', label: 'Not set' }
      : daysLeft <= 0
        ? { tone: 'red', label: 'Expired' }
        : daysLeft <= 7
          ? { tone: 'amber', label: 'Expiring soon' }
          : { tone: 'green', label: 'Active' }

  const passwordFields = [
    { label: 'Current password', value: currentPassword, set: setCurrentPassword, placeholder: 'Enter current password', auto: 'current-password' },
    { label: 'New password', value: newPassword, set: setNewPassword, placeholder: 'Enter new password', auto: 'new-password' },
    { label: 'Confirm new password', value: confirmPassword, set: setConfirmPassword, placeholder: 'Confirm new password', auto: 'new-password' }
  ]

  const saveFeature = async (feature, next, setLocal, label) => {
    setLocal(next)
    try {
      await axios.patch(`${API_URL}/api/auth/settings`, {
        features: { [feature]: next }
      }, { withCredentials: true })
      toast.success(`${label} ${next ? 'enabled' : 'disabled'}`)
    } catch {
      setLocal(!next)
      toast.error('Failed to update setting')
    }
  }

  const info = SECTION_INFO[active]

  return (
    <div className='mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8'>
      <PageTopBar current='Settings' boxedMenu divider className='mb-5' />

      {/* Page header */}
      <div className='mb-6'>
        <h1 className='text-[26px] font-semibold tracking-tight text-ink sm:text-[30px]'>Settings</h1>
        <p className='mt-1 text-sm text-slate-500 sm:text-[15px]'>Manage your account, preferences, and application configuration.</p>
      </div>

      {/* Settings tabs: scroll sideways on smaller screens */}
      <nav aria-label='Settings sections' className='mb-6 border-b border-slate-200'>
        <div className='-mb-px flex gap-1 overflow-x-auto [&::-webkit-scrollbar]:hidden'>
          {tabs.map(tab => {
            const Icon = tab.icon
            const on = tab.key === active
            return (
              <button
                key={tab.key}
                ref={on ? activeTabRef : null}
                type='button'
                onClick={() => openSection(tab.key)}
                aria-current={on ? 'page' : undefined}
                className={`relative flex shrink-0 items-center gap-2 whitespace-nowrap rounded-t-xl px-3.5 py-3 text-sm transition sm:px-4 ${
                  on
                    ? 'bg-[#eaf0fb] font-semibold text-[#102a5c]'
                    : 'font-medium text-slate-500 hover:bg-slate-100/70 hover:text-ink'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${on ? 'text-[#102a5c]' : 'text-slate-400'}`} strokeWidth={1.9} />
                {tab.label}
                {on && <span aria-hidden='true' className='absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-[#102a5c]' />}
              </button>
            )
          })}
        </div>
      </nav>

      {/* Settings content */}
      <div className='min-w-0'>
          <div className='mb-4'>
            <h2 className='text-lg font-semibold text-ink'>{info.title}</h2>
            <p className='mt-0.5 text-[13px] text-slate-500'>{info.description}</p>
          </div>

          <div className='space-y-5'>
            {/* Profile */}
            {active === 'profile' && <Profile part='personal' />}

            {/* Account & Security */}
            {active === 'security' && (
              <>
                <SettingsCard
                  icon={KeyRound}
                  title='Password'
                  description='Update the password you use to sign in.'
                  action={<Badge tone='navy'>Min. 4 characters</Badge>}
                >
                  <div className='grid max-w-3xl grid-cols-1 gap-4 md:grid-cols-2'>
                    {passwordFields.map((f, i) => (
                      <div key={f.label} className={i === 0 ? 'md:col-span-2 md:max-w-[calc(50%-0.5rem)]' : ''}>
                        <label className={labelCls}>{f.label}</label>
                        <div className='relative'>
                          <input
                            type={showPasswords ? 'text' : 'password'}
                            value={f.value}
                            onChange={(e) => f.set(e.target.value)}
                            placeholder={f.placeholder}
                            autoComplete={f.auto}
                            className={`${inputCls} pr-11`}
                          />
                          <button
                            type='button'
                            onClick={() => setShowPasswords(!showPasswords)}
                            aria-label={showPasswords ? 'Hide passwords' : 'Show passwords'}
                            className='absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 focus:outline-none'
                          >
                            {showPasswords ? <EyeOff className='h-4 w-4' /> : <Eye className='h-4 w-4' />}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className='mt-6 flex flex-col-reverse gap-2.5 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end'>
                    <button
                      type='button'
                      onClick={() => {
                        setCurrentPassword('')
                        setNewPassword('')
                        setConfirmPassword('')
                      }}
                      className={secondaryBtnCls}
                    >
                      Cancel
                    </button>
                    <button type='button' onClick={handleChangePassword} className={primaryBtnCls}>
                      Update Password
                    </button>
                  </div>
                </SettingsCard>

                <SettingsCard
                  icon={LogOut}
                  tone='danger'
                  title='Sign out'
                  description='Sign out of your account on this device.'
                >
                  <div className='flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between'>
                    <p className='max-w-xl text-[13px] leading-5 text-slate-600'>
                      You will be signed out of your account and redirected to the login page. Make sure you have saved any unsaved work before logging out.
                    </p>
                    <button
                      type='button'
                      onClick={handleLogout}
                      className='inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-600 transition hover:border-red-300 hover:bg-red-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-red-100'
                    >
                      <LogOut className='h-4 w-4' />
                      Logout
                    </button>
                  </div>
                </SettingsCard>
              </>
            )}

            {/* Organization: business details and staff */}
            {active === 'organization' && (
              <>
                <Profile part='business' />
                {/* Bank & UPI details for quotations */}
                <PaymentDetails />
                <EmployeeManagement />
              </>
            )}

            {/* Notifications (WhatsApp) */}
            {active === 'notifications' && <WhatsAppSettings />}

            {/* Application preferences */}
            {active === 'general' && (
              <SettingsCard
                icon={SlidersHorizontal}
                title='Default Form Settings'
                description='Configure default behaviour for add forms. Changes are saved straight away.'
              >
                <div className='divide-y divide-slate-100'>
                  <SettingRow title='Expand Additional Details' description='Auto-expand expense & payment sections when opening add forms'>
                    <Toggle
                      label='Expand Additional Details'
                      checked={expandDetails}
                      onChange={(e) => saveFeature('expandAdditionalDetails', e.target.checked, setExpandDetails, 'Expand Details')}
                    />
                  </SettingRow>
                  <SettingRow title='Auto Create RC on Insurance' description='Automatically create RC (Vehicle Registration) record when adding insurance'>
                    <Toggle
                      label='Auto Create RC on Insurance'
                      checked={autoCreateRC}
                      onChange={(e) => saveFeature('autoCreateRC', e.target.checked, setAutoCreateRC, 'Auto Create RC')}
                    />
                  </SettingRow>
                </div>
              </SettingsCard>
            )}

            {/* Appearance */}
            {active === 'appearance' && (
              <>
                <SettingsCard icon={Palette} title='Theme' description='Customize the appearance of your application. The page reloads to apply it.'>
                  <div className='grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5'>
                    {Object.keys(themes).map((themeName) => {
                      const themeData = themes[themeName]
                      const isSelected = currentTheme === themeName
                      return (
                        <button
                          key={themeName}
                          type='button'
                          onClick={() => handleThemeChange(themeName)}
                          aria-pressed={isSelected}
                          className={`group relative rounded-xl border p-3 text-left transition ${
                            isSelected
                              ? 'border-[#102a5c] bg-[#f5f8fe] ring-1 ring-[#102a5c]'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm'
                          }`}
                        >
                          <div className={`h-9 w-full rounded-lg ${themeData.navbar}`}></div>
                          <div className='mt-2.5 flex items-center justify-between'>
                            <span className='text-[13px] font-medium capitalize text-ink'>{themeName.replace('theme', 'Theme ')}</span>
                            {isSelected && (
                              <span className='flex h-5 w-5 items-center justify-center rounded-full bg-[#102a5c] text-white'>
                                <Check className='h-3 w-3' strokeWidth={3} />
                              </span>
                            )}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </SettingsCard>

                <SettingsCard icon={CarFront} title='Vehicle Number Design' description='Customize how vehicle numbers are displayed. The page reloads to apply it.'>
                  <div className='grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6'>
                    {Object.keys(vehicleNumberDesigns).map((designName) => {
                      const design = vehicleNumberDesigns[designName]
                      const isSelected = currentVehicleDesign === designName
                      return (
                        <button
                          key={designName}
                          type='button'
                          onClick={() => handleVehicleDesignChange(designName)}
                          aria-pressed={isSelected}
                          className={`rounded-xl border p-3 text-left transition ${
                            isSelected
                              ? 'border-[#102a5c] bg-[#f5f8fe] ring-1 ring-[#102a5c]'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm'
                          }`}
                        >
                          <div className='flex min-h-[55px] items-center justify-center rounded-lg bg-slate-50 p-2'>
                            <div className={design.container}>
                              <span className={design.stateCode.replace('text-sm', 'text-xs')}>CG</span>
                              <span className={design.districtCode.replace('text-sm', 'text-xs')}>04</span>
                              <span className={design.series.replace('text-sm', 'text-xs')}>AA</span>
                              <span className={design.last4Digits.replace('text-sm', 'text-xs')}>4793</span>
                            </div>
                          </div>
                          <div className='mt-2.5 flex items-center justify-between gap-2'>
                            <span className='text-[13px] font-medium leading-tight text-ink'>{design.name}</span>
                            {isSelected && (
                              <span className='flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#102a5c] text-white'>
                                <Check className='h-3 w-3' strokeWidth={3} />
                              </span>
                            )}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </SettingsCard>
              </>
            )}

            {/* API configuration: there are no API settings for accounts yet, so say so plainly */}
            {active === 'api' && (
              <SettingsCard icon={Code2} title='API Configuration' description='Keys and connections to outside services'>
                <div className='flex flex-col items-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center'>
                  <span className='flex h-11 w-11 items-center justify-center rounded-xl bg-white text-slate-400 ring-1 ring-slate-200'>
                    <Code2 className='h-5 w-5' />
                  </span>
                  <p className='mt-3 text-sm font-semibold text-ink'>No API settings for your account</p>
                  <p className='mt-1 max-w-md text-[13px] leading-5 text-slate-500'>RTO Sarthi manages its outside connections for you, so there is nothing to set up here.</p>
                </div>
              </SettingsCard>
            )}

            {/* Billing & Subscription */}
            {active === 'billing' && (
              <SettingsCard
                icon={CreditCard}
                title='Subscription'
                description='Your subscription plan and status'
                action={<Badge tone={planStatus.tone}>{planStatus.label}</Badge>}
              >
                {isLifetime ? (
                  <div className='flex items-center gap-4 rounded-xl border border-[#dbe5f7] bg-gradient-to-br from-[#f3f7ff] to-white p-5'>
                    <span className='flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#102a5c] text-white'>
                      <InfinityIcon className='h-5 w-5' />
                    </span>
                    <div>
                      <p className='text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500'>Plan Type</p>
                      <p className='mt-0.5 text-lg font-semibold text-ink'>Lifetime Plan</p>
                      <p className='text-[13px] text-slate-500'>This is a lifetime plan — it never expires.</p>
                    </div>
                  </div>
                ) : (
                  <div className='grid grid-cols-1 gap-3 sm:grid-cols-3'>
                    <div className='rounded-xl border border-[#dbe5f7] bg-gradient-to-br from-[#f3f7ff] to-white p-4'>
                      <p className='text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500'>Plan Type</p>
                      <p className='mt-1.5 text-lg font-semibold text-ink'>Yearly Plan</p>
                    </div>
                    <div className='rounded-xl border border-slate-200 bg-white p-4'>
                      <p className='flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500'>
                        <CalendarClock className='h-3.5 w-3.5' /> Expires On
                      </p>
                      <p className='mt-1.5 text-lg font-semibold text-ink'>
                        {user?.subscriptionExpiresAt
                          ? new Date(user.subscriptionExpiresAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                          : 'Not set'}
                      </p>
                    </div>
                    <div className='rounded-xl border border-slate-200 bg-white p-4'>
                      <p className='text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500'>Days Remaining</p>
                      <p className={`mt-1.5 text-lg font-semibold ${
                        daysLeft === null ? 'text-slate-400' : daysLeft <= 0 ? 'text-red-600' : daysLeft <= 7 ? 'text-amber-600' : 'text-emerald-600'
                      }`}>
                        {daysLeft === null ? 'N/A' : daysLeft <= 0 ? 'Expired' : daysLeft === 1 ? '1 day' : `${daysLeft} days`}
                      </p>
                    </div>
                  </div>
                )}
              </SettingsCard>
            )}
          </div>
      </div>

      {/* Developed by Footer */}
      <div className='mt-12 border-t border-slate-200/70 pb-6 pt-8 text-center'>
        <a
          href='https://softwarebytes.in'
          target='_blank'
          rel='noopener noreferrer'
          className='group inline-flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-6 py-3 shadow-sm transition-opacity hover:opacity-80'
        >
          <span className='text-xs font-semibold uppercase tracking-[0.2em] text-slate-400'>Developed by</span>
          <img src='/softwarebytes logo.webp' alt='Softwarebytes Logo' className='h-12 opacity-70 grayscale transition-all duration-300 group-hover:opacity-100 group-hover:grayscale-0' />
        </a>
      </div>
    </div>
  )
}

export default Setting
