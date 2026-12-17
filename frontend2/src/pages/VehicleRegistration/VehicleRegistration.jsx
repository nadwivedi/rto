import { useState, useEffect, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import {
  Car, ChevronRight, ChevronLeft, ChevronDown, Plus, Search, Eye, Phone, Cog, Weight,
  ArrowUpDown, ArrowUp, ArrowDown, Copy, Pencil, Trash2, BookOpen,
} from 'lucide-react'
import PageTopBar from '../../layout/PageTopBar'
import { PageWaves, NavbarBand } from '../../components/Waves'
import RowActionsMenu from '../../components/RowActionsMenu'
import { getVehicleNumberDesign } from '../../context/ThemeContext'
import { getVehicleNumberParts } from '../../utils/vehicleNoCheck'
import RegisterVehicleModal from './components/RegisterVehicleModal'
import ViewVehicleRegistrationModal from './components/ViewVehicleRegistrationModal'
import VehicleLedgerModal from './components/VehicleLedgerModal'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

const getPartyDisplayId = (registration) => {
  if (!registration?.partyId) return ''
  return typeof registration.partyId === 'object' ? registration.partyId._id || '' : registration.partyId
}

// Table columns; key = sortable
const VR_COLUMNS = [
  { label: 'Registration No.', key: 'registrationNumber' },
  { label: 'Chassis No.', key: 'chassisNumber' },
  { label: 'Engine No.', key: 'engineNumber' },
  { label: 'Owner Name', key: 'ownerName' },
  { label: 'Laden Weight', key: 'ladenWeight' },
  { label: 'Actions', key: null },
]

// Page numbers with gaps: 1 2 3 … 8
const pageNumbers = (page, total) => {
  const want = new Set([1, total, page - 1, page, page + 1])
  const nums = [...want].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b)
  const out = []
  nums.forEach((n, k) => {
    if (k && n - nums[k - 1] > 1) out.push(`gap-${n}`)
    out.push(n)
  })
  return out
}

const VehicleRegistration = () => {
  const location = useLocation()
  const navigate = useNavigate()
  const vehicleDesign = getVehicleNumberDesign()
  const [registrations, setRegistrations] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editData, setEditData] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [statistics, setStatistics] = useState({
    total: 0
  })
  const [selectedRegistration, setSelectedRegistration] = useState(null)
  const [showDetailsModal, setShowDetailsModal] = useState(false)
  const [showLedgerModal, setShowLedgerModal] = useState(false)
  const [ledgerRegistration, setLedgerRegistration] = useState(null)
  const [perPage, setPerPage] = useState(10)
  const [pagination, setPagination] = useState({
    currentPage: 1,
    totalPages: 1,
    totalRecords: 0,
    limit: 10
  })
  // Column sort, applied to the rows on the current page (the API returns newest first)
  const [sort, setSort] = useState({ key: null, dir: 'asc' })

  useEffect(() => {
    fetchRegistrations(1)
    fetchStatistics()
  }, [searchTerm, perPage])

  useEffect(() => {
    if (!location.state?.openAddModal) return

    setEditData(null)
    setShowModal(true)
    navigate(location.pathname, { replace: true, state: {} })
  }, [location.pathname, location.state, navigate])

  const fetchRegistrations = async (page = pagination.currentPage) => {
    try {
      setLoading(true)
      const response = await axios.get(`${API_URL}/api/vehicle-registrations`, {
        params: {
          page,
          limit: perPage,
          search: searchTerm
        },
        withCredentials: true
      })

      if (response.data.success) {
        setRegistrations(response.data.data || [])

        // Update pagination state
        if (response.data.pagination) {
          setPagination({
            currentPage: response.data.pagination.currentPage,
            totalPages: response.data.pagination.totalPages,
            totalRecords: response.data.pagination.totalRecords,
            limit: perPage
          })
        }
      }
    } catch (error) {
      console.error('Error fetching registrations:', error)
    } finally {
      setLoading(false)
    }
  }

  const fetchStatistics = async () => {
    try {
      const response = await axios.get(`${API_URL}/api/vehicle-registrations/statistics`, { withCredentials: true })

      if (response.data.success) {
        setStatistics(response.data.data)
      }
    } catch (error) {
      console.error('Error fetching statistics:', error)
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this vehicle registration?')) {
      return
    }

    try {
      const response = await axios.delete(`${API_URL}/api/vehicle-registrations/${id}`, { withCredentials: true })

      if (response.data.success) {
        toast.success('Vehicle registration deleted successfully!', { position: 'top-right', autoClose: 3000 })
        fetchRegistrations()
        fetchStatistics()
      } else {
        toast.error(response.data.message || 'Failed to delete vehicle registration', { position: 'top-right', autoClose: 3000 })
      }
    } catch (error) {
      toast.error('Error deleting vehicle registration. Please try again.', { position: 'top-right', autoClose: 3000 })
      console.error('Error:', error)
    }
  }

  const handleEdit = (registration) => {
    setEditData(registration)
    setShowModal(true)
  }

  const handleCopyChassisNumber = (chassisNumber) => {
    if (!chassisNumber || chassisNumber === 'N/A') {
      toast.warning('No chassis number to copy', { position: 'top-right', autoClose: 2000 })
      return
    }

    navigator.clipboard.writeText(chassisNumber)
      .then(() => {
        toast.success('Chassis number copied to clipboard!', { position: 'top-right', autoClose: 2000 })
      })
      .catch((err) => {
        console.error('Failed to copy:', err)
        toast.error('Failed to copy chassis number', { position: 'top-right', autoClose: 2000 })
      })
  }

  const handleViewDetails = (registration) => {
    setSelectedRegistration(registration)
    setShowDetailsModal(true)
  }

  const handleOpenLedger = (registration) => {
    const vehicleNum = registration.registrationNumber || registration.vehicleNumber
    if (vehicleNum) {
      navigate(`/vehicle-ledger/${vehicleNum}`)
    }
  }


  // Page change handler
  const handlePageChange = (newPage) => {
    fetchRegistrations(newPage)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Filtering is done on the backend; sorting reorders the current page
  const filteredRegistrations = useMemo(() => {
    if (!sort.key) return registrations
    const val = (r) => {
      if (sort.key === 'registrationNumber') return r.vehicleNumber || r.registrationNumber || ''
      if (sort.key === 'ladenWeight') return Number(r.ladenWeight) || 0
      return r[sort.key] || ''
    }
    const sorted = [...registrations].sort((a, b) => {
      const x = val(a); const y = val(b)
      return typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true })
    })
    return sort.dir === 'asc' ? sorted : sorted.reverse()
  }, [registrations, sort])
  const toggleSort = (key) => setSort((s) => (s.key !== key ? { key, dir: 'asc' } : s.dir === 'asc' ? { key, dir: 'desc' } : { key: null, dir: 'asc' }))

  return (
    <>
      <div className='relative isolate min-h-screen bg-canvas'>
        {/* Mint and teal waves behind the header, and the edge-to-edge top bar band */}
        <PageWaves palette='teal' />
        <NavbarBand palette='teal' compact />

        {/* Same container as the Dashboard */}
        <main className='mx-auto max-w-[1400px] space-y-5 px-3 py-4 sm:px-5 md:py-6 lg:px-8'>
          <PageTopBar current='Vehicle Registration' scope='vehicleRegistration' />

          {/* Title and total */}
          <section className='flex flex-wrap items-center gap-x-6 gap-y-3 pt-1'>
            <h1 className='text-[26px] font-extrabold leading-tight tracking-tight text-ink sm:text-[32px]'>Vehicle Registration</h1>
            <div className='inline-flex items-center gap-3 rounded-2xl bg-[#e3f5ef] py-2 pl-2.5 pr-5 ring-1 ring-inset ring-emerald-100'>
              <span className='flex h-10 w-10 items-center justify-center rounded-full bg-[#c9ede1] text-teal-800'>
                <Car className='h-5 w-5' strokeWidth={2.2} />
              </span>
              <span className='leading-tight'>
                <span className='block text-xs font-medium text-slate-600'>Total Vehicles</span>
                <span className='block text-xl font-bold text-ink'>{statistics.total ?? 0}</span>
              </span>
            </div>
          </section>

          {/* Search and register */}
          <section className='flex flex-col gap-3 sm:flex-row sm:items-center'>
            <label className='relative flex h-12 min-w-0 flex-1 items-center rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)] transition focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-600/10'>
              <Search className='pointer-events-none absolute left-4 h-5 w-5 text-slate-500' />
              <input
                type='text'
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value.toUpperCase())}
                placeholder='Search by Regn No, Owner, Chassis...'
                aria-label='Search by registration number, owner or chassis'
                className='h-full w-full min-w-0 rounded-xl bg-transparent pl-12 pr-4 text-[15px] text-ink placeholder:text-slate-400 focus:outline-none'
              />
            </label>
            <button
              type='button'
              onClick={() => {
                setEditData(null)
                setShowModal(true)
              }}
              className='inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#14666b] px-5 text-[15px] font-semibold text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition hover:-translate-y-px hover:bg-[#0f5559] focus:outline-none focus-visible:ring-4 focus-visible:ring-teal-600/25 active:translate-y-0'
            >
              <Plus className='h-5 w-5' strokeWidth={2.5} /> Register New Vehicle
            </button>
          </section>

          {/* Records */}
          <section className='overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_28px_-18px_rgba(15,23,42,0.25)]'>
            {/* Count, page size, pages */}
            <div className='flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5'>
              <p className='text-[15px] font-semibold text-ink'>
                Showing {filteredRegistrations.length} of {pagination.totalRecords} records
              </p>
              <div className='flex items-center gap-3'>
                <label className='relative flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white pl-3.5 pr-2.5 text-sm font-medium text-ink shadow-sm transition hover:border-slate-300 focus-within:border-teal-500 focus-within:ring-4 focus-within:ring-teal-600/10'>
                  <span className='sr-only'>Records per page</span>
                  <span aria-hidden='true' className='whitespace-nowrap'>{perPage} per page</span>
                  <ChevronDown aria-hidden='true' className='h-4 w-4 text-slate-500' />
                  <select value={perPage} onChange={(e) => setPerPage(Number(e.target.value))} className='absolute inset-0 cursor-pointer opacity-0'>
                    {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n} per page</option>)}
                  </select>
                </label>
                <nav aria-label='Pages' className='flex items-center gap-1.5'>
                  <button type='button' onClick={() => handlePageChange(pagination.currentPage - 1)} disabled={pagination.currentPage <= 1} aria-label='Previous page' className='flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-slate-300 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40'>
                    <ChevronLeft className='h-4 w-4' />
                  </button>
                  {pageNumbers(pagination.currentPage, pagination.totalPages).map((n) => (typeof n === 'string' ? (
                    <span key={n} className='px-1 text-slate-400'>…</span>
                  ) : (
                    <button
                      key={n}
                      type='button'
                      onClick={() => n !== pagination.currentPage && handlePageChange(n)}
                      aria-current={n === pagination.currentPage ? 'page' : undefined}
                      className={`flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-sm font-semibold transition ${n === pagination.currentPage ? 'bg-[#14666b] text-white shadow-[0_6px_14px_-8px_rgba(20,102,107,0.8)]' : 'text-slate-600 hover:bg-slate-100'}`}
                    >
                      {n}
                    </button>
                  )))}
                  <button type='button' onClick={() => handlePageChange(pagination.currentPage + 1)} disabled={pagination.currentPage >= pagination.totalPages} aria-label='Next page' className='flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-slate-300 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40'>
                    <ChevronRight className='h-4 w-4' />
                  </button>
                </nav>
              </div>
            </div>

            {loading && registrations.length === 0 ? (
              <div className='flex flex-col items-center gap-3 border-t border-slate-100 py-16'>
                <div className='h-8 w-8 animate-spin rounded-full border-4 border-[#14666b] border-r-transparent' />
                <p className='text-sm font-medium text-slate-500'>Loading registrations…</p>
              </div>
            ) : filteredRegistrations.length === 0 ? (
              <div className='flex flex-col items-center gap-1 border-t border-slate-100 py-16 text-center'>
                <Car className='mb-2 h-8 w-8 text-slate-300' />
                <p className='text-sm font-semibold text-slate-700'>No vehicle registrations found</p>
                <p className='text-xs text-slate-500'>{searchTerm ? 'Try another search.' : 'Click "Register New Vehicle" to add your first registration.'}</p>
              </div>
            ) : (
              <div className={`transition-opacity ${loading ? 'opacity-60' : ''}`}>
                {/* Mobile Card View */}
                <div className='block md:hidden'>
                  <div className='p-4 space-y-3'>
                    {filteredRegistrations.map((registration) => (
                      <div key={registration._id} onClick={() => handleOpenLedger(registration)} className='bg-white rounded-lg shadow border border-gray-200 overflow-hidden hover:shadow-md transition-shadow cursor-pointer'>
                        {/* Card Header with Avatar and Actions */}
                        <div className='bg-gray-50 p-3 flex items-start justify-between border-b border-gray-200'>
                          <div className='min-w-0 flex-1 mr-2'>
                            <div className='text-sm font-bold text-gray-900 mb-1'>
                              {(() => {
                                const vehicleNum = registration.vehicleNumber || registration.registrationNumber;
                                const parts = getVehicleNumberParts(vehicleNum);
                                if (!parts) {
                                  return <span className='font-mono'>{vehicleNum}</span>;
                                }
                                return (
                                  <div className={vehicleDesign.container}>
                                    <span className={vehicleDesign.stateCode}>{parts.stateCode}</span>
                                    <span className={vehicleDesign.districtCode}>{parts.districtCode}</span>
                                    <span className={vehicleDesign.series}>{parts.series}</span>
                                    <span className={vehicleDesign.last4Digits}>{parts.last4Digits}</span>
                                  </div>
                                );
                              })()}
                            </div>
                            <div className='text-xs text-gray-600 truncate'>{registration.ownerName || '-'}</div>
                            {getPartyDisplayId(registration) && (
                              <div className='mt-0.5 text-[10px] font-mono font-semibold text-purple-600 truncate'>
                                Party ID: {getPartyDisplayId(registration)}
                              </div>
                            )}
                          </div>

                          {/* Action Buttons */}
                          <div className='flex items-center gap-1'>
                            <button
                              onClick={(e) => { e.stopPropagation(); handleViewDetails(registration); }}
                              className='p-1.5 text-gray-600 hover:text-indigo-600 hover:bg-indigo-50 rounded-md transition-all cursor-pointer'
                              title='View'
                            >
                              <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M15 12a3 3 0 11-6 0 3 3 0 016 0z' />
                                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z' />
                              </svg>
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); handleEdit(registration); }}
                              className='p-1.5 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-all cursor-pointer'
                              title='Edit'
                            >
                              <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z' />
                              </svg>
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); handleDelete(registration._id); }}
                              className='p-1.5 text-gray-600 hover:text-red-600 hover:bg-red-50 rounded-md transition-all cursor-pointer'
                              title='Delete'
                            >
                              <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16' />
                              </svg>
                            </button>
                          </div>
                        </div>

                        {/* Card Body */}
                        <div className='p-3 space-y-2.5'>
                          {/* Vehicle Details */}
                          <div className='flex gap-2'>
                            <div className='bg-gradient-to-br from-blue-50 to-cyan-50 p-2 rounded-lg border border-blue-200 flex-[0.6] min-w-0 relative'>
                              <div className='flex items-center justify-between mb-1'>
                                <p className='text-[10px] text-blue-600 font-semibold uppercase'>
                                  Chassis No
                                </p>
                                {registration.chassisNumber && registration.chassisNumber !== 'N/A' && (
                                  <button
                                    onClick={() => handleCopyChassisNumber(registration.chassisNumber)}
                                    className='p-0.5 text-blue-400 hover:text-indigo-600 hover:bg-indigo-100 rounded transition-all duration-200 flex-shrink-0'
                                    title='Copy Chassis Number'
                                  >
                                    <svg className='w-3 h-3' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z' />
                                    </svg>
                                  </button>
                                )}
                              </div>
                              <p className='text-[9.5px] font-mono font-semibold text-blue-900 break-all leading-tight'>{registration.chassisNumber || 'N/A'}</p>
                            </div>
                            <div className='bg-gradient-to-br from-green-50 to-emerald-50 p-2 rounded-lg border border-green-200 flex-[0.4] min-w-0'>
                              <p className='text-[10px] text-green-600 font-semibold uppercase flex items-center gap-1 mb-1'>
                                <svg className='w-3 h-3' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z' />
                                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M15 12a3 3 0 11-6 0 3 3 0 016 0z' />
                                </svg>
                                Engine No
                              </p>
                              <p className='text-[9px] font-mono font-semibold text-green-900 break-all leading-tight'>{registration.engineNumber || 'N/A'}</p>
                            </div>
                          </div>

                          {/* Owner Details */}
                          {registration.sonWifeDaughterOf && (
                            <div className='pt-2 border-t border-gray-100'>
                              <p className='text-[10px] text-gray-500 font-semibold uppercase'>S/W/D of</p>
                              <p className='text-xs font-semibold text-gray-700'>{registration.sonWifeDaughterOf}</p>
                              {getPartyDisplayId(registration) && (
                                <p className='mt-0.5 text-[10px] font-mono font-semibold text-purple-600 break-all'>
                                  Party ID: {getPartyDisplayId(registration)}
                                </p>
                              )}
                            </div>
                          )}

                          {/* Weight Details */}
                          <div className='grid grid-cols-2 gap-2 pt-2 border-t border-gray-100'>
                            <div>
                              <p className='text-[10px] text-gray-500 font-semibold uppercase'>Laden Weight</p>
                              <p className='text-sm text-gray-700'>{registration.ladenWeight ? `${registration.ladenWeight} kg` : 'N/A'}</p>
                            </div>
                            <div>
                              <p className='text-[10px] text-gray-500 font-semibold uppercase'>Unladen Weight</p>
                              <p className='text-sm text-gray-700'>{registration.unladenWeight ? `${registration.unladenWeight} kg` : 'N/A'}</p>
                            </div>
                          </div>

                          {/* Registration Date */}
                          {registration.dateOfRegistration && (
                            <div className='pt-2 border-t border-gray-100'>
                              <p className='text-[10px] text-gray-500 font-semibold uppercase flex items-center gap-1'>
                                <svg className='w-3 h-3 text-indigo-500' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' />
                                </svg>
                                Registration Date
                              </p>
                              <p className='text-xs font-semibold text-gray-700'>{registration.dateOfRegistration}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Table (scrolls sideways when narrow, so columns keep their alignment) */}
                <div className='hidden overflow-x-auto md:block'>
                  <table className='w-full min-w-[960px] border-separate border-spacing-0 text-left'>
                    <thead>
                      <tr className='bg-[#eef2f8]'>
                        {VR_COLUMNS.map((c) => (
                          <th key={c.label} scope='col' aria-sort={c.key && sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined} className={`h-14 whitespace-nowrap px-4 text-[15px] font-semibold text-ink first:pl-5 last:pr-5 ${c.key ? '' : 'border-l border-slate-200/80 text-center'}`}>
                            {c.key ? (
                              <button type='button' onClick={() => toggleSort(c.key)} className='inline-flex items-center gap-2 transition hover:text-[#14666b]'>
                                {c.label}
                                {sort.key !== c.key ? <ArrowUpDown className='h-3.5 w-3.5 text-slate-400' /> : sort.dir === 'asc' ? <ArrowUp className='h-3.5 w-3.5 text-[#14666b]' /> : <ArrowDown className='h-3.5 w-3.5 text-[#14666b]' />}
                              </button>
                            ) : c.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRegistrations.map((registration) => {
                        const vehicleNum = registration.vehicleNumber || registration.registrationNumber || ''
                        const parts = getVehicleNumberParts(vehicleNum)
                        const plate = parts ? [parts.stateCode, parts.districtCode, parts.series, parts.last4Digits].filter(Boolean).join(' ') : vehicleNum
                        const hasChassis = registration.chassisNumber && registration.chassisNumber !== 'N/A'
                        const cell = 'border-b border-slate-100 px-4 py-4 first:pl-5 last:pr-5'
                        return (
                          <tr key={registration._id} onClick={() => handleOpenLedger(registration)} title='Open vehicle ledger' className='group cursor-pointer transition-colors hover:bg-[#f6f9fd]'>
                            <td className={cell}>
                              <span title={registration.dateOfRegistration ? `Registered ${registration.dateOfRegistration}` : undefined} className='inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#e6effb] px-3.5 py-1.5 text-[15px] font-semibold text-ink'>
                                <Car className='h-4 w-4 text-blue-800' strokeWidth={2.4} />
                                {plate || 'N/A'}
                              </span>
                            </td>
                            <td className={cell}>
                              <span className='inline-flex items-center gap-1.5'>
                                <span className='whitespace-nowrap text-[15px] text-ink'>{registration.chassisNumber || 'N/A'}</span>
                                {hasChassis && (
                                  <button type='button' onClick={(e) => { e.stopPropagation(); handleCopyChassisNumber(registration.chassisNumber) }} title='Copy chassis number' aria-label='Copy chassis number' className='rounded-md p-1 text-slate-400 opacity-0 transition hover:bg-slate-100 hover:text-ink focus:opacity-100 group-hover:opacity-100'>
                                    <Copy className='h-3.5 w-3.5' />
                                  </button>
                                )}
                              </span>
                            </td>
                            <td className={cell}>
                              <span className='inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#e3f5ec] px-3 py-1.5 text-sm font-semibold text-ink'>
                                <Cog className='h-4 w-4 text-emerald-700' strokeWidth={2.4} />
                                {registration.engineNumber || 'N/A'}
                              </span>
                            </td>
                            {/* Owner, with the contact number under the name */}
                            <td className={`${cell} max-w-[240px]`}>
                              <div className='flex flex-col gap-1'>
                                <span className='text-[15px] font-semibold leading-snug text-ink'>{registration.ownerName || 'N/A'}</span>
                                <span className='inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-slate-500'>
                                  <Phone className='h-3.5 w-3.5 text-slate-400' />
                                  {registration.mobileNumber || 'No contact'}
                                </span>
                              </div>
                            </td>
                            <td className={cell}>
                              {registration.ladenWeight ? (
                                <span className='inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-[#eeeafb] px-3 py-1.5 text-sm font-semibold text-ink'>
                                  <Weight className='h-4 w-4 text-violet-700' strokeWidth={2.4} />
                                  {registration.ladenWeight} kg
                                </span>
                              ) : <span className='text-sm text-slate-400'>N/A</span>}
                            </td>
                            <td className={`${cell} border-l border-l-slate-200/80`}>
                              <div className='flex items-center justify-center gap-2'>
                                <button type='button' onClick={(e) => { e.stopPropagation(); handleViewDetails(registration) }} title='View details' aria-label='View details' className='flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-blue-700 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-blue-200 hover:bg-blue-50'>
                                  <Eye className='h-[18px] w-[18px]' strokeWidth={2.2} />
                                </button>
                                <RowActionsMenu
                                  actions={[
                                    { key: 'edit', label: 'Edit', icon: Pencil, onClick: () => handleEdit(registration) },
                                    { key: 'ledger', label: 'Open ledger', icon: BookOpen, onClick: () => handleOpenLedger(registration) },
                                    ...(hasChassis ? [{ key: 'copy', label: 'Copy chassis no.', icon: Copy, onClick: () => handleCopyChassisNumber(registration.chassisNumber) }] : []),
                                    { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => handleDelete(registration._id), danger: true },
                                  ]}
                                />
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </main>
      </div>

      {/* Register/Edit Modal */}
      {showModal && (
        <RegisterVehicleModal
          isOpen={showModal}
          onClose={() => {
            setShowModal(false)
            setEditData(null)
          }}
          onSuccess={() => {
            fetchRegistrations()
            fetchStatistics()
          }}
          editData={editData}
        />
      )}

      {/* View Details Modal */}
      {showDetailsModal && (
        <ViewVehicleRegistrationModal
          isOpen={showDetailsModal}
          onClose={() => setShowDetailsModal(false)}
          selectedRegistration={selectedRegistration}
          onRefresh={() => fetchRegistrations()}
        />
      )}

      {/* Vehicle Ledger Modal */}
      {showLedgerModal && (
        <VehicleLedgerModal
          isOpen={showLedgerModal}
          onClose={() => {
            setShowLedgerModal(false)
            setLedgerRegistration(null)
          }}
          registration={ledgerRegistration}
        />
      )}
    </>
  )
}

export default VehicleRegistration
