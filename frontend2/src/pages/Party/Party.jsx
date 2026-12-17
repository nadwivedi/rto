import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { ChevronLeft, ChevronRight, Eye, Mail, MapPin, Pencil, Phone, Plus, Trash2, Truck } from 'lucide-react'
import AddEditPartyModal from './components/AddEditPartyModal'
import { PageWaves, NavbarBand } from '../../components/Waves'
import PageTopBar from '../../layout/PageTopBar'
import RowActionsMenu from '../../components/RowActionsMenu'
import { navSections } from '../../layout/navConfig'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

const formatCurrency = (amount = 0) => `₹${Number(amount || 0).toLocaleString('en-IN')}`

// Page numbers to show: all when few, else first, last and two around the current page, with gaps
const pageList = (current, total) => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const set = new Set([1, total, current - 1, current, current + 1].filter((n) => n >= 1 && n <= total))
  const pages = [...set].sort((a, b) => a - b)
  return pages.flatMap((n, i) => (i && n - pages[i - 1] > 1 ? ['gap-' + n, n] : [n]))
}

// The sidebar's own Party icon, so the heading shows the same logo
const PartyIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/party').icon

const Party = () => {
  const navigate = useNavigate()
  const [parties, setParties] = useState([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editData, setEditData] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [statistics, setStatistics] = useState({
    total: 0
  })
  const [pagination, setPagination] = useState({
    currentPage: 1,
    totalPages: 1,
    totalRecords: 0,
    limit: 20
  })

  useEffect(() => {
    fetchParties(1)
    fetchStatistics()
  }, [searchTerm])

  const fetchParties = async (page = pagination.currentPage) => {
    try {
      setLoading(true)
      const response = await axios.get(`${API_URL}/api/parties`, {
        params: {
          page,
          limit: pagination.limit,
          search: searchTerm
        },
        withCredentials: true
      })

      if (response.data.success) {
        setParties(response.data.data || [])

        if (response.data.pagination) {
          setPagination({
            currentPage: response.data.pagination.currentPage,
            totalPages: response.data.pagination.totalPages,
            totalRecords: response.data.pagination.totalRecords,
            limit: pagination.limit
          })
        }
      }
    } catch (error) {
      console.error('Error fetching parties:', error)
    } finally {
      setLoading(false)
    }
  }

  const fetchStatistics = async () => {
    try {
      const response = await axios.get(`${API_URL}/api/parties/statistics`, { withCredentials: true })

      if (response.data.success) {
        setStatistics(response.data.data)
      }
    } catch (error) {
      console.error('Error fetching statistics:', error)
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this party?')) {
      return
    }

    try {
      const response = await axios.delete(`${API_URL}/api/parties/${id}`, { withCredentials: true })

      if (response.data.success) {
        toast.success('Party deleted successfully!', { position: 'top-right', autoClose: 3000 })
        fetchParties()
        fetchStatistics()
      } else {
        toast.error(response.data.message || 'Failed to delete party', { position: 'top-right', autoClose: 3000 })
      }
    } catch (error) {
      const errorMessage = error.response?.data?.message || 'Error deleting party. Please try again.'
      toast.error(errorMessage, { position: 'top-right', autoClose: 3000 })
      console.error('Error:', error)
    }
  }

  const handleEdit = (party) => {
    setEditData(party)
    setShowModal(true)
  }

  const handlePageChange = (newPage) => {
    fetchParties(newPage)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const filteredParties = parties

  return (
    <>
      <div className="relative isolate min-h-screen bg-canvas">
        {/* Bus Permit waves and navbar band (blue) */}
        <PageWaves palette="blue" />
        <NavbarBand palette="blue" compact />
        <main className="mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8">
          <PageTopBar
            current="Party"
            scope="party"
            boxedMenu
            badge="count"
            divider
            className="mb-5"
            search={{ value: searchTerm, onChange: setSearchTerm, placeholder: 'Search by party name, mobile...', upperCase: true }}
          />

          {/* Page heading */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <span className="relative flex h-[60px] w-[60px] shrink-0 items-center justify-center sm:h-16 sm:w-16">
                <svg viewBox="0 0 64 64" aria-hidden="true" className="absolute inset-0 h-full w-full drop-shadow-[0_8px_14px_rgba(11,63,168,0.25)]">
                  <defs>
                    <linearGradient id="partyHex" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#0b3fa8" />
                      <stop offset="1" stopColor="#082f7e" />
                    </linearGradient>
                  </defs>
                  <path d="M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z" fill="url(#partyHex)" />
                </svg>
                <PartyIcon className="relative h-7 w-7 text-white sm:h-8 sm:w-8" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">Party Records</h1>
                <p className="mt-0.5 text-sm text-slate-500 sm:text-[17px]">Manage parties, their vehicles and balances</p>
              </div>
            </div>
          </div>

          {/* Summary card: Bus Permit card design and size (its blue "Total" card) */}
          <div className="mb-5 grid grid-cols-1 gap-3 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-4">
            <div className="relative flex h-full min-h-[86px] items-center gap-3 overflow-hidden rounded-2xl border border-blue-100 bg-[#f2f6ff] px-3.5 py-3 text-left min-[1340px]:gap-2.5 min-[1340px]:px-3 2xl:gap-3 2xl:px-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]">
              {/* soft wave in the bottom-right corner */}
              <svg aria-hidden="true" viewBox="0 0 160 70" preserveAspectRatio="none" className="pointer-events-none absolute bottom-0 right-0 h-[62%] w-[58%] text-blue-300">
                <path d="M0 70 C 30 66, 45 40, 72 44 S 118 30, 132 14 S 152 2, 160 0 L160 70 Z" fill="currentColor" fillOpacity="0.25" />
                <path d="M20 70 C 48 68, 66 52, 92 54 S 132 40, 160 22 L160 70 Z" fill="currentColor" fillOpacity="0.35" />
              </svg>
              <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-brand min-[1340px]:h-9 min-[1340px]:w-9 2xl:h-11 2xl:w-11">
                <PartyIcon className="h-[22px] w-[22px] min-[1340px]:h-5 min-[1340px]:w-5 2xl:h-[22px] 2xl:w-[22px]" strokeWidth={2.2} />
              </span>
              <span className="relative min-w-0">
                <span className="block text-[13px] font-semibold leading-snug text-ink">Total Parties</span>
                <span className="mt-1 block text-[22px] font-bold leading-none tracking-tight text-ink">{statistics.total}</span>
              </span>
            </div>
          </div>

          {/* Parties Table (Bus Permit card and toolbar) */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]">
            {/* Add party */}
            <div className="border-b border-slate-100 bg-white px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditData(null)
                    setShowModal(true)
                  }}
                  className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] bg-brand px-4 text-[13px] font-medium text-white shadow-lg shadow-brand/25 transition duration-150 hover:-translate-y-px hover:bg-brand-dark focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/10"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.4} />
                  Add New Party
                </button>
              </div>
            </div>

            {loading ? (
              <div className="p-12 text-center">
                <div className="inline-block h-12 w-12 animate-spin rounded-full border-4 border-brand border-r-transparent"></div>
                <p className="mt-4 text-sm text-slate-400">Loading parties...</p>
              </div>
            ) : filteredParties.length === 0 ? (
              <div className="px-4 py-12 text-center">
                <p className="text-sm font-semibold text-slate-600">No parties found</p>
                <p className="mt-1 text-xs text-slate-500">{searchTerm ? 'Try a different search.' : 'Click "Add New Party" to add your first party.'}</p>
              </div>
            ) : (
              <>
                {/* Mobile Card View */}
                <div className='block lg:hidden'>
                  <div className='p-4 space-y-3'>
                    {filteredParties.map((party) => (
                      <div key={party._id} className='bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]'>
                        {/* Card Header */}
                        <div className='bg-gradient-to-r from-[#f2f6ff] via-brand-soft to-[#f7f3ff] p-3 flex items-start justify-between border-b border-blue-100'>
                          <div
                            className='min-w-0 flex-1 mr-2 cursor-pointer'
                            onClick={() => navigate(`/party/${party._id}`)}
                          >
                            <div className='text-sm font-bold text-gray-900 mb-1 flex items-center gap-2'>
                              <div className='w-8 h-8 rounded-full bg-gradient-to-br from-brand to-brand-dark flex items-center justify-center text-white text-xs font-bold'>
                                {party.partyName?.charAt(0)?.toUpperCase() || 'P'}
                              </div>
                              <span className='truncate hover:text-brand'>{party.partyName}</span>
                            </div>
                            {party.mobile && (
                              <div className='text-xs text-gray-600 ml-10'>{party.mobile}</div>
                            )}
                          </div>

                          {/* Action Buttons */}
                          <div className='flex items-center gap-1'>
                            <button
                              onClick={() => handleEdit(party)}
                              className='p-1.5 text-gray-600 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-all cursor-pointer'
                              title='Edit'
                            >
                              <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z' />
                              </svg>
                            </button>
                            <button
                              onClick={() => handleDelete(party._id)}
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
                        <div className='p-3 space-y-2'>
                          {party.sonWifeDaughterOf && (
                            <div>
                              <p className='text-[10px] text-gray-500 font-semibold uppercase'>S/o, W/o, D/o</p>
                              <p className='text-xs font-semibold text-gray-700'>{party.sonWifeDaughterOf}</p>
                            </div>
                          )}

                          {party.email && (
                            <div>
                              <p className='text-[10px] text-gray-500 font-semibold uppercase'>Email</p>
                              <p className='text-xs text-gray-700 lowercase'>{party.email}</p>
                            </div>
                          )}

                          {party.address && (
                            <div>
                              <p className='text-[10px] text-gray-500 font-semibold uppercase'>Address</p>
                              <p className='text-xs text-gray-700 line-clamp-2 max-w-[260px] whitespace-normal'>{party.address}</p>
                            </div>
                          )}

                          <div>
                            <p className='text-[10px] text-gray-500 font-semibold uppercase'>Party Balance</p>
                            <p className={`text-xs font-bold ${party.totalPending > 0 ? 'text-red-600' : 'text-green-600'}`}>
                              {formatCurrency(party.totalPending)}
                            </p>
                          </div>

                          <div>
                            <p className='text-[10px] text-gray-500 font-semibold uppercase'>Total Vehicle</p>
                            <p className='text-xs font-bold text-brand'>{party.truckCount || 0}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Desktop Table View */}
                <div className="hidden lg:block overflow-x-auto record-table">
                  <table className="w-full !min-w-0">
                    <thead className="bg-brand-soft/60">
                      <tr>
                        <th className="px-3 2xl:px-4 py-4 pl-6 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Party Name</th>
                        <th className="px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Contact</th>
                        <th className="px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Address</th>
                        <th className="whitespace-nowrap px-3 2xl:px-4 py-4 text-center text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Total Vehicle</th>
                        <th className="px-3 2xl:px-4 py-4 text-right text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Balance</th>
                        <th className="px-3 2xl:px-4 py-4 pr-6 text-center text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredParties.map((party) => (
                        <tr key={party._id} className="group cursor-pointer transition-colors hover:bg-[#f8faff]" onClick={() => navigate(`/party/${party._id}`)}>
                          {/* Party name, then S/o, W/o, D/o */}
                          <td className="py-4 pl-5 2xl:pl-6 pr-3 2xl:pr-4">
                            <div className="flex items-center gap-3">
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand to-brand-dark text-sm font-bold text-white shadow-[0_4px_10px_-4px_rgba(11,63,168,0.5)]">
                                {party.partyName?.charAt(0)?.toUpperCase() || 'P'}
                              </span>
                              <div className="min-w-0">
                                <div className="text-sm 2xl:text-[15px] font-bold text-ink group-hover:text-brand">{party.partyName}</div>
                                <div className="mt-0.5 text-xs text-slate-500">{party.sonWifeDaughterOf || '-'}</div>
                              </div>
                            </div>
                          </td>

                          {/* Mobile and email */}
                          <td className="px-3 2xl:px-4 py-4">
                            <div className="space-y-1.5">
                              <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                                <Phone aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                                {party.mobile || '-'}
                              </span>
                              <span className="flex items-center gap-2 text-sm lowercase text-slate-500">
                                <Mail aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                                <span className="truncate">{party.email || '-'}</span>
                              </span>
                            </div>
                          </td>

                          {/* Address */}
                          <td className="max-w-xs px-3 2xl:px-4 py-4">
                            <span className="flex items-start gap-2 text-sm text-slate-600">
                              <MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                              <span className="line-clamp-2">{party.address || '-'}</span>
                            </span>
                          </td>

                          {/* Total vehicles */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4 text-center">
                            <span className="inline-flex min-w-10 items-center justify-center gap-1.5 rounded-lg bg-brand-soft px-2.5 py-1 text-xs 2xl:text-[13px] font-semibold text-brand ring-1 ring-blue-100">
                              <Truck aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.4} />
                              {party.truckCount || 0}
                            </span>
                          </td>

                          {/* Balance */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4 text-right">
                            <span className={`text-sm 2xl:text-[15px] font-bold tabular-nums ${party.totalPending > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                              {formatCurrency(party.totalPending)}
                            </span>
                          </td>

                          {/* Actions: open the party, then a menu with edit and delete */}
                          <td className="whitespace-nowrap py-4 pl-3 2xl:pl-4 pr-5 2xl:pr-6" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => navigate(`/party/${party._id}`)}
                                title="View Party"
                                aria-label="View party details"
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-brand shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-blue-200 hover:bg-brand-soft"
                              >
                                <Eye className="h-[18px] w-[18px]" strokeWidth={2.2} />
                              </button>
                              <RowActionsMenu
                                size="h-9 w-9"
                                actions={[
                                  { key: 'edit', label: 'Edit', icon: Pencil, onClick: () => handleEdit(party) },
                                  { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => handleDelete(party._id), danger: true },
                                ]}
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Pagination */}
          {!loading && filteredParties.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-500">
                Showing {(pagination.currentPage - 1) * pagination.limit + 1} to {(pagination.currentPage - 1) * pagination.limit + filteredParties.length} of {pagination.totalRecords} records
              </p>
              <nav aria-label="Pagination" className="flex items-center gap-2">
                <button type="button" onClick={() => handlePageChange(pagination.currentPage - 1)} disabled={pagination.currentPage <= 1} aria-label="Previous page" className="flex h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                {pageList(pagination.currentPage, Math.max(1, pagination.totalPages)).map((n) =>
                  typeof n === 'string' ? (
                    <span key={n} className="px-1 text-slate-400">...</span>
                  ) : (
                    <button
                      key={n}
                      type="button"
                      onClick={() => n !== pagination.currentPage && handlePageChange(n)}
                      aria-current={n === pagination.currentPage ? 'page' : undefined}
                      className={`flex h-10 min-w-10 items-center justify-center rounded-xl border px-3 text-sm font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition ${n === pagination.currentPage ? 'border-brand bg-brand text-white shadow-lg shadow-brand/25' : 'border-slate-200 bg-white text-ink hover:bg-slate-50'}`}
                    >
                      {n}
                    </button>
                  )
                )}
                <button type="button" onClick={() => handlePageChange(pagination.currentPage + 1)} disabled={pagination.currentPage >= pagination.totalPages} aria-label="Next page" className="flex h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </nav>
            </div>
          )}
        </main>
      </div>

      {/* Add/Edit Modal */}
      {showModal && (
        <AddEditPartyModal
          isOpen={showModal}
          onClose={() => {
            setShowModal(false)
            setEditData(null)
          }}
          onSuccess={() => {
            fetchParties()
            fetchStatistics()
          }}
          editData={editData}
        />
      )}
    </>
  )
}

export default Party
