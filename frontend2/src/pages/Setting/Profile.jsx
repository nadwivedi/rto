import React, { useRef, useState } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { useAuth } from '../../context/AuthContext'
import { UserRound, Mail, Smartphone, Phone, Landmark, Map, ReceiptText, MapPin, FileText, Building2, Camera, Trash2 } from 'lucide-react'
import { SettingsCard, Badge, primaryBtnCls, secondaryBtnCls } from './SettingsUI'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

// part: 'personal' shows the photo and contact card, 'business' the business card, 'all' both
const Profile = ({ part = 'all' }) => {
  const { user, setUser } = useAuth()
  const fileInputRef = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [removing, setRemoving] = useState(false)

  const profileImage = user?.profileImage
    ? `${API_URL}${user.profileImage}`
    : null

  const initials = (user?.name || 'U')
    .split(' ')
    .map(word => word.charAt(0))
    .slice(0, 2)
    .join('')
    .toUpperCase()

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']
    if (!allowedTypes.includes(file.type)) {
      toast.error('Only JPG, JPEG, PNG and WebP image formats are accepted')
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('File size exceeds the 5MB limit')
      return
    }

    const reader = new FileReader()
    reader.onload = async () => {
      try {
        setUploading(true)
        const response = await axios.post(
          `${API_URL}/api/auth/profile-picture`,
          { imageData: reader.result },
          { withCredentials: true }
        )
        if (response.data.success) {
          setUser(prev => ({ ...prev, profileImage: response.data.data.profileImage }))
          toast.success('Profile picture updated successfully')
        }
      } catch (error) {
        toast.error(error.response?.data?.message || 'Failed to upload profile picture')
      } finally {
        setUploading(false)
      }
    }
    reader.readAsDataURL(file)
  }

  const handleRemove = async () => {
    try {
      setRemoving(true)
      const response = await axios.delete(
        `${API_URL}/api/auth/profile-picture`,
        { withCredentials: true }
      )
      if (response.data.success) {
        setUser(prev => ({ ...prev, profileImage: null }))
        toast.success('Profile picture removed successfully')
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to remove profile picture')
    } finally {
      setRemoving(false)
    }
  }

  const personal = [
    { label: 'Name', value: user?.name, icon: UserRound },
    { label: 'Email', value: user?.email || 'Not set', icon: Mail },
    { label: 'Mobile 1', value: user?.mobile1 || 'Not set', icon: Smartphone },
    { label: 'Mobile 2', value: user?.mobile2 || 'Not set', icon: Phone }
  ]
  const business = [
    { label: 'RTO', value: user?.rto, icon: Landmark },
    { label: 'State', value: user?.state, icon: Map },
    { label: 'Bill Name', value: user?.billName || 'Not set', icon: ReceiptText },
    { label: 'Address', value: user?.address || 'Not set', icon: MapPin, wide: true },
    { label: 'Bill Description', value: user?.billDescription || 'Not set', icon: FileText, wide: true }
  ]

  // Read-only value shown like a field, label above
  const Field = ({ item }) => {
    const Icon = item.icon
    const empty = !item.value || item.value === 'Not set'
    return (
      <div className={item.wide ? 'sm:col-span-2 xl:col-span-3' : ''}>
        <p className='mb-1.5 text-[13px] font-medium text-slate-700'>{item.label}</p>
        <div className='flex min-h-11 items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5'>
          <Icon className='mt-0.5 h-4 w-4 shrink-0 text-slate-400' strokeWidth={1.9} />
          <span className={`min-w-0 break-words text-sm ${empty ? 'text-slate-400' : 'font-medium text-ink'}`}>{item.value || 'Not set'}</span>
        </div>
      </div>
    )
  }

  return (
    <>
      {part !== 'business' && (
      <SettingsCard
        icon={UserRound}
        title='Profile'
        description='Your account details and profile picture'
        action={<Badge tone='slate'>Read-only details</Badge>}
      >
        <div className='flex flex-col gap-6 md:flex-row md:gap-8'>
          {/* Profile Picture */}
          <div className='flex shrink-0 flex-col items-center gap-4 md:w-48'>
            <div className='relative'>
              <div className='flex h-28 w-28 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-[#eaf0fb] to-[#d5e0f5] ring-4 ring-white shadow-[0_0_0_1px_rgba(15,23,42,0.08),0_10px_24px_-14px_rgba(16,42,92,0.5)]'>
                {profileImage ? (
                  <img
                    src={profileImage}
                    alt='Profile'
                    className='h-full w-full object-cover'
                  />
                ) : (
                  <span className='text-3xl font-semibold text-[#102a5c]'>{initials}</span>
                )}
              </div>
              {uploading && (
                <div className='absolute inset-0 flex items-center justify-center rounded-full bg-black/40'>
                  <div className='h-8 w-8 animate-spin rounded-full border-2 border-white border-t-transparent'></div>
                </div>
              )}
            </div>

            <div className='flex w-full flex-col gap-2'>
              <button
                type='button'
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading || removing}
                className={primaryBtnCls}
              >
                <Camera className='h-4 w-4' />
                {profileImage ? 'Change Photo' : 'Upload Photo'}
              </button>
              {profileImage && (
                <button
                  type='button'
                  onClick={handleRemove}
                  disabled={uploading || removing}
                  className={`${secondaryBtnCls} text-red-600 hover:border-red-200 hover:bg-red-50`}
                >
                  <Trash2 className='h-4 w-4' />
                  {removing ? 'Removing...' : 'Remove Photo'}
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type='file'
              accept='image/jpeg,image/png,image/webp'
              className='hidden'
              onChange={handleFileChange}
            />

            <p className='text-center text-[11px] text-slate-400'>
              JPG, PNG or WebP. Max 5MB.
            </p>
          </div>

          {/* User Details */}
          <div className='grid flex-1 grid-cols-1 content-start gap-4 sm:grid-cols-2'>
            {personal.map((item) => <Field key={item.label} item={item} />)}
          </div>
        </div>
      </SettingsCard>
      )}

      {part !== 'personal' && (
      <SettingsCard
        icon={Building2}
        title='Business Details'
        description='Your RTO office and the details printed on your bills'
      >
        <div className='grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3'>
          {business.map((item) => <Field key={item.label} item={item} />)}
        </div>
      </SettingsCard>
      )}
    </>
  )
}

export default Profile
