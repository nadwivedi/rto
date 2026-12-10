import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import axios from 'axios'
import { toast } from 'react-toastify'
import { getAllThemes, getAllVehicleNumberDesigns } from '../context/ThemeContext'
import EmployeeManagement from './Setting/EmployeeManagement'
import WhatsAppSettings from './Setting/WhatsAppSettings'
import Profile from './Setting/Profile'
import PaymentDetails from './Setting/PaymentDetails'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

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



  return (
    <div className='p-4 md:p-6 lg:p-8 pt-4 lg:pt-6 max-w-[1400px] mx-auto'>
      {/* Header */}
      <div className='mb-6'>
        <div className='flex items-center gap-3 mb-2'>
          <button
            onClick={() => navigate('/')}
            className='flex items-center justify-center w-10 h-10 rounded-xl bg-white border border-gray-200 shadow-sm hover:shadow-md hover:border-indigo-300 transition-all cursor-pointer flex-shrink-0'
            title='Back to Home'
          >
            <svg className='w-5 h-5 text-gray-600' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
              <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M10 19l-7-7m0 0l7-7m-7 7h18' />
            </svg>
          </button>
          <h1 className='text-2xl font-black text-gray-800 mb-1'>Settings</h1>
        </div>
        <p className='text-sm text-gray-600'>Manage your application preferences and configuration</p>
      </div>

      {/* Settings Cards */}
      <div className='space-y-4'>
        {/* My Profile (main user accounts only) */}
        {user?.type !== 'staff' && <Profile />}

        {/* Bank & UPI details for quotations (main user accounts only) */}
        {user?.type !== 'staff' && <PaymentDetails />}

        {/* Subscription Info */}
        <div className='bg-white rounded-xl p-6 shadow-lg border border-gray-200'>
          <div className='flex items-center gap-3 mb-4'>
            <div className='w-10 h-10 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-lg flex items-center justify-center text-white text-xl'>
              💳
            </div>
            <div>
              <h2 className='text-lg font-bold text-gray-800'>Subscription</h2>
              <p className='text-xs text-gray-500'>Your subscription plan and status</p>
            </div>
          </div>
          {user?.planType === 'lifetime' ? (
            <div className='p-4 bg-violet-50 border border-violet-200 rounded-lg'>
              <p className='text-xs text-violet-500 font-semibold uppercase tracking-wide'>Plan Type</p>
              <p className='text-lg font-bold text-violet-700 mt-1'>♾️ Lifetime Plan</p>
              <p className='text-xs text-violet-600 mt-1'>This is a lifetime plan — it never expires.</p>
            </div>
          ) : (
          <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
            <div className='p-4 bg-gray-50 rounded-lg'>
              <p className='text-xs text-gray-500 font-semibold uppercase tracking-wide'>Plan Type</p>
              <p className='text-lg font-bold text-gray-800 mt-1'>Yearly Plan</p>
            </div>
            <div className='p-4 bg-gray-50 rounded-lg'>
              <p className='text-xs text-gray-500 font-semibold uppercase tracking-wide'>Expires On</p>
              <p className='text-lg font-bold text-gray-800 mt-1'>
                {user?.subscriptionExpiresAt
                  ? new Date(user.subscriptionExpiresAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                  : 'Not set'}
              </p>
            </div>
            <div className='p-4 bg-gray-50 rounded-lg'>
              <p className='text-xs text-gray-500 font-semibold uppercase tracking-wide'>Days Remaining</p>
              <p className={`text-lg font-bold mt-1 ${(() => {
                if (!user?.subscriptionExpiresAt) return 'text-gray-400'
                const days = Math.ceil((new Date(user.subscriptionExpiresAt) - new Date()) / (1000 * 60 * 60 * 24))
                if (days <= 0) return 'text-red-600'
                if (days <= 7) return 'text-orange-500'
                return 'text-emerald-600'
              })()}`}>
                {(() => {
                  if (!user?.subscriptionExpiresAt) return 'N/A'
                  const days = Math.ceil((new Date(user.subscriptionExpiresAt) - new Date()) / (1000 * 60 * 60 * 24))
                  if (days <= 0) return 'Expired'
                  if (days === 1) return '1 day'
                  return `${days} days`
                })()}
              </p>
            </div>
          </div>
          )}
        </div>

        {/* Theme Settings */}
        <div className='bg-white rounded-xl p-6 shadow-lg border border-gray-200'>
          <div className='flex items-center gap-3 mb-4'>
            <div className='w-10 h-10 bg-gradient-to-br from-purple-500 to-indigo-600 rounded-lg flex items-center justify-center text-white text-xl'>
              🎨
            </div>
            <div>
              <h2 className='text-lg font-bold text-gray-800'>Theme Settings</h2>
              <p className='text-xs text-gray-500'>Customize the appearance of your application</p>
            </div>
          </div>

          <div className='space-y-3'>
            <label className='text-sm font-semibold text-gray-700'>Select Theme</label>
            <div className='grid grid-cols-2 sm:flex sm:flex-wrap gap-3'>
              {Object.keys(themes).map((themeName) => {
                const themeData = themes[themeName]
                const isSelected = currentTheme === themeName
                return (
                  <button
                    key={themeName}
                    onClick={() => handleThemeChange(themeName)}
                    className={`px-3 py-2 rounded-lg border-2 transition-all flex items-center gap-2 ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50 shadow-md'
                        : 'border-gray-200 bg-white hover:border-indigo-300 hover:shadow-sm'
                    }`}
                  >
                    <span className='font-semibold text-gray-800 text-xs capitalize'>
                      {themeName.replace('theme', 'Theme ')}
                    </span>
                    <div className={`w-16 h-5 rounded ${themeData.navbar}`}></div>
                    {isSelected && (
                      <div className='w-4 h-4 bg-indigo-600 rounded-full flex items-center justify-center text-white text-[10px]'>
                        ✓
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Vehicle Number Design Settings */}
        <div className='bg-white rounded-xl p-6 shadow-lg border border-gray-200'>
          <div className='flex items-center gap-3 mb-4'>
            <div className='w-10 h-10 bg-gradient-to-br from-blue-500 to-cyan-600 rounded-lg flex items-center justify-center text-white text-xl'>
              🚗
            </div>
            <div>
              <h2 className='text-lg font-bold text-gray-800'>Vehicle Number Design</h2>
              <p className='text-xs text-gray-500'>Customize how vehicle numbers are displayed</p>
            </div>
          </div>

          <div className='space-y-3'>
            <label className='text-sm font-semibold text-gray-700'>Select Design</label>
            <div className='grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3'>
              {Object.keys(vehicleNumberDesigns).map((designName) => {
                const design = vehicleNumberDesigns[designName]
                const isSelected = currentVehicleDesign === designName
                return (
                  <button
                    key={designName}
                    onClick={() => handleVehicleDesignChange(designName)}
                    className={`p-3 rounded-lg border-2 transition-all ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50 shadow-md'
                        : 'border-gray-200 bg-white hover:border-indigo-300 hover:shadow-sm'
                    }`}
                  >
                    <div className='flex flex-col items-center mb-2'>
                      <div className='text-center mb-1.5'>
                        <div className='font-semibold text-gray-800 text-xs leading-tight'>{design.name}</div>
                      </div>
                      {isSelected && (
                        <div className='w-4 h-4 bg-indigo-600 rounded-full flex items-center justify-center text-white text-[10px]'>
                          ✓
                        </div>
                      )}
                    </div>
                    {/* Preview with larger text */}
                    <div className='mt-2 p-2 bg-gray-50 rounded flex justify-center items-center min-h-[55px]'>
                      <div className={design.container}>
                        <span className={design.stateCode.replace('text-sm', 'text-xs')}>CG</span>
                        <span className={design.districtCode.replace('text-sm', 'text-xs')}>04</span>
                        <span className={design.series.replace('text-sm', 'text-xs')}>AA</span>
                        <span className={design.last4Digits.replace('text-sm', 'text-xs')}>4793</span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Default Form Settings */}
        <div className='bg-white rounded-xl p-6 shadow-lg border border-gray-200'>
          <div className='flex items-center gap-3 mb-4'>
            <div className='w-10 h-10 bg-gradient-to-br from-orange-500 to-amber-600 rounded-lg flex items-center justify-center text-white text-xl'>
              ⚙️
            </div>
            <div>
              <h2 className='text-lg font-bold text-gray-800'>Default Form Settings</h2>
              <p className='text-xs text-gray-500'>Configure default behavior for add forms</p>
            </div>
          </div>

          <div className='space-y-3'>
            <div className='flex items-center justify-between p-4 bg-gray-50 rounded-lg'>
              <div>
                <p className='text-sm font-semibold text-gray-800'>Expand Additional Details</p>
                <p className='text-xs text-gray-500'>Auto-expand expense & payment sections when opening add forms</p>
              </div>
              <label className='relative inline-flex items-center cursor-pointer'>
                <input
                  type='checkbox'
                  className='sr-only peer'
                  checked={expandDetails}
                  onChange={async (e) => {
                    const next = e.target.checked
                    setExpandDetails(next)
                    try {
                      await axios.patch(`${API_URL}/api/auth/settings`, {
                        features: { expandAdditionalDetails: next }
                      }, { withCredentials: true })
                      toast.success(`Expand Details ${next ? 'enabled' : 'disabled'}`)
                    } catch {
                      setExpandDetails(!next)
                      toast.error('Failed to update setting')
                    }
                  }}
                />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-orange-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-600"></div>
              </label>
            </div>

            <div className='flex items-center justify-between p-4 bg-gray-50 rounded-lg'>
              <div>
                <p className='text-sm font-semibold text-gray-800'>Auto Create RC on Insurance</p>
                <p className='text-xs text-gray-500'>Automatically create RC (Vehicle Registration) record when adding insurance</p>
              </div>
              <label className='relative inline-flex items-center cursor-pointer'>
                <input
                  type='checkbox'
                  className='sr-only peer'
                  checked={autoCreateRC}
                  onChange={async (e) => {
                    const next = e.target.checked
                    setAutoCreateRC(next)
                    try {
                      await axios.patch(`${API_URL}/api/auth/settings`, {
                        features: { autoCreateRC: next }
                      }, { withCredentials: true })
                      toast.success(`Auto Create RC ${next ? 'enabled' : 'disabled'}`)
                    } catch {
                      setAutoCreateRC(!next)
                      toast.error('Failed to update setting')
                    }
                  }}
                />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-orange-300 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-600"></div>
              </label>
            </div>
          </div>
        </div>

        {/* Two-Column Row: Employee Management & Change Password */}
        <div className={`grid grid-cols-1 ${user?.type !== 'staff' ? 'lg:grid-cols-2' : ''} gap-4`}>
          {/* Employee Management Section */}
          {user?.type !== 'staff' && <EmployeeManagement />}

          {/* Change Password */}
          <div className='bg-white rounded-xl p-6 shadow-lg border border-gray-200 flex flex-col h-full'>
            <div className='flex items-center gap-3 mb-4'>
              <div className='w-10 h-10 bg-gradient-to-br from-red-500 to-pink-600 rounded-lg flex items-center justify-center text-white text-xl flex-shrink-0'>
                🔒
              </div>
              <div>
                <h2 className='text-lg font-bold text-gray-800'>Change Password</h2>
                <p className='text-xs text-gray-500'>Update your account password</p>
              </div>
            </div>

            <div className='space-y-4 flex-grow'>
              <div className='grid grid-cols-1 gap-4'>
                <div>
                  <label className='text-sm font-semibold text-gray-700 block mb-2'>
                    Current Password
                  </label>
                  <div className='relative'>
                    <input
                      type={showPasswords ? 'text' : 'password'}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder='Enter current password'
                      className='w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm pr-10'
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasswords(!showPasswords)}
                      className='absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 focus:outline-none'
                    >
                      {showPasswords ? '🙈' : '👁️'}
                    </button>
                  </div>
                </div>

                <div>
                  <label className='text-sm font-semibold text-gray-700 block mb-2'>
                    New Password
                  </label>
                  <div className='relative'>
                    <input
                      type={showPasswords ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder='Enter new password'
                      className='w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm pr-10'
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasswords(!showPasswords)}
                      className='absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 focus:outline-none'
                    >
                      {showPasswords ? '🙈' : '👁️'}
                    </button>
                  </div>
                </div>

                <div>
                  <label className='text-sm font-semibold text-gray-700 block mb-2'>
                    Confirm New Password
                  </label>
                  <div className='relative'>
                    <input
                      type={showPasswords ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder='Confirm new password'
                      className='w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm pr-10'
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasswords(!showPasswords)}
                      className='absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 focus:outline-none'
                    >
                      {showPasswords ? '🙈' : '👁️'}
                    </button>
                  </div>
                </div>
              </div>

              <div className='flex gap-3 pt-4 mt-auto'>
                <button 
                  onClick={handleChangePassword}
                  className='px-6 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-lg font-semibold hover:from-indigo-700 hover:to-purple-700 transition text-sm flex-1'
                >
                  Update Password
                </button>
                <button 
                  onClick={() => {
                    setCurrentPassword('')
                    setNewPassword('')
                    setConfirmPassword('')
                  }}
                  className='px-6 py-2.5 bg-gray-100 text-gray-700 rounded-lg font-semibold hover:bg-gray-200 transition text-sm flex-1'
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>

        {user?.type !== 'staff' && <WhatsAppSettings />}



        {/* Logout Section */}
        <div className='bg-white rounded-xl p-6 shadow-lg border border-red-200'>
          <div className='flex items-center gap-3 mb-4'>
            <div className='w-10 h-10 bg-gradient-to-br from-red-500 to-red-700 rounded-lg flex items-center justify-center text-white text-xl'>
              🚪
            </div>
            <div>
              <h2 className='text-lg font-bold text-gray-800'>Logout</h2>
              <p className='text-xs text-gray-500'>Sign out of your account</p>
            </div>
          </div>

          <div className='space-y-3'>
            <div className='p-4 bg-red-50 border border-red-200 rounded-lg'>
              <p className='text-sm text-red-800 mb-4'>
                You will be signed out of your account and redirected to the login page. Make sure you have saved any unsaved work before logging out.
              </p>
              <button
                onClick={handleLogout}
                className='w-full flex items-center justify-center gap-3 p-4 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 text-white rounded-lg transition font-semibold text-sm shadow-lg hover:shadow-xl transform hover:scale-105'
              >
                <span className='text-xl'>🚪</span>
                <span>Logout</span>
              </button>
            </div>
          </div>
        </div>
      </div>


      {/* Developed by Footer */}
      <div className="mt-12 pt-8 border-t border-gray-100 text-center pb-8">
        <a 
          href="https://softwarebytes.in" 
          target="_blank" 
          rel="noopener noreferrer"
          className="inline-flex items-center gap-3 group hover:opacity-80 transition-opacity bg-white px-6 py-3 rounded-2xl shadow-sm border border-gray-100"
        >
          <span className="text-xs font-bold text-gray-400 uppercase tracking-[0.2em]">Developed by</span>
          <img src="/softwarebytes logo.webp" alt="Softwarebytes Logo" className="h-12 grayscale opacity-70 group-hover:grayscale-0 group-hover:opacity-100 transition-all duration-300" />
        </a>
      </div>
    </div>
  )
}

export default Setting
