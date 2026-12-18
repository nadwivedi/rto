import { useState, useMemo, useEffect } from 'react'
import axios from 'axios'
import { ArrowRight, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Eye, IndianRupee, ListFilter, Pencil, Plus, Trash2, Truck, User, X, Search } from 'lucide-react'
import AddVehicleTransferModal from './components/AddVehicleTransferModal'
import VehicleTransferDetailModal from './components/VehicleTransferDetailModal'
import MobileCardView from '../../components/MobileCardView'
import { PageWaves } from '../../components/Waves'
import { usePageAlerts } from '../../layout/notificationsContext'
import RowActionsMenu from '../../components/RowActionsMenu'
import { navSections } from '../../layout/navConfig'
import { getVehicleNumberParts } from '../../utils/vehicleNoCheck'

// Payment status choices: the page's existing filter (header dropdown and Filters panel)
const STATUS_FILTERS = [
  { value: 'all', label: 'All Transfers' },
  { value: 'pending', label: 'Pending Payments' },
]

// Page numbers to show: all when few, else first, last and two around the current page, with gaps
const pageList = (current, total) => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const set = new Set([1, total, current - 1, current, current + 1].filter((n) => n >= 1 && n <= total))
  const pages = [...set].sort((a, b) => a - b)
  return pages.flatMap((n, i) => (i && n - pages[i - 1] > 1 ? ['gap-' + n, n] : [n]))
}

const inr = (n) => `₹${(n || 0).toLocaleString('en-IN')}`

// "CG04NE6107" -> "CG 04 NE 6107"; anything that does not parse is shown as stored
const spacedVehicleNo = (no) => {
  const p = getVehicleNumberParts(no)
  return p ? [p.stateCode, p.districtCode, p.series, p.last4Digits].filter(Boolean).join(' ') : no
}

// The sidebar's own Vehicle Transfer icon, so the heading shows the same logo
const VehicleTransferIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/vehicle-transfer').icon

const VehicleTransfer = () => {
  const [transfers, setTransfers] = useState([])
  const [showModal, setShowModal] = useState(false)
  const [showDetailModal, setShowDetailModal] = useState(false)
  const [editData, setEditData] = useState(null)
  const [viewData, setViewData] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('all') // 'all' or 'pending'
  const [showFilters, setShowFilters] = useState(false)
  const [draftStatus, setDraftStatus] = useState('all')
  const [loading, setLoading] = useState(false)
  const [pagination, setPagination] = useState({
    currentPage: 1,
    totalPages: 1,
    total: 0,
    limit: 20
  })
  const [statistics, setStatistics] = useState({
    total: 0,
    pendingPayments: 0,
    pendingPaymentAmount: 0
  })

  const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:8080'

  // Fetch transfers from API
  useEffect(() => {
    fetchTransfers(1)
    fetchStatistics()
  }, [searchTerm, statusFilter])

  const fetchTransfers = async (page = pagination.currentPage) => {
    try {
      setLoading(true)

      // Build URL based on statusFilter
      let url = `${API_URL}/api/vehicle-transfers`
      if (statusFilter !== 'all') {
        url = `${API_URL}/api/vehicle-transfers/${statusFilter}`
      }

      const response = await axios.get(`${url}?page=${page}&limit=${pagination.limit}&search=${searchTerm}`, {
        withCredentials: true
      })
      const data = response.data

      if (data.success) {
        setTransfers(data.data)
        if (data.pagination) {
          setPagination({
            currentPage: data.pagination.page,
            totalPages: data.pagination.pages,
            total: data.pagination.total,
            limit: pagination.limit
          })
        }
      }
    } catch (error) {
      console.error('Error fetching transfers:', error)
    } finally {
      setLoading(false)
    }
  }

  const fetchStatistics = async () => {
    try {
      const response = await axios.get(`${API_URL}/api/vehicle-transfers/statistics`, {
        withCredentials: true
      })
      const data = response.data

      if (data.success) {
        // Calculate pending payment amount
        const transfersResponse = await axios.get(`${API_URL}/api/vehicle-transfers`, {
          withCredentials: true
        })
        const transfersData = transfersResponse.data

        let pendingAmount = 0
        if (transfersData.success) {
          pendingAmount = transfersData.data
            .filter(t => t.balance > 0)
            .reduce((sum, t) => sum + t.balance, 0)
        }

        setStatistics({
          ...data.data,
          pendingPaymentAmount: pendingAmount
        })
      }
    } catch (error) {
      console.error('Error fetching statistics:', error)
    }
  }

  const handlePageChange = (newPage) => {
    fetchTransfers(newPage)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const filteredTransfers = useMemo(() => {
    return transfers
  }, [transfers])

  const handleAddNew = () => {
    setEditData(null)
    setShowModal(true)
  }

  const handleEdit = (transfer) => {
    setEditData(transfer)
    setShowModal(true)
  }

  const handleViewDetail = (transfer) => {
    setViewData(transfer)
    setShowDetailModal(true)
  }

  const handleSuccess = () => {
    // Refresh transfers list and statistics
    fetchTransfers()
    fetchStatistics()
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this transfer?')) {
      return
    }

    try {
      const response = await axios.delete(`${API_URL}/api/vehicle-transfers/${id}`, {
        withCredentials: true
      })
      const data = response.data

      if (data.success) {
        fetchTransfers()
        fetchStatistics()
        alert('Transfer deleted successfully')
      } else {
        alert(data.message || 'Failed to delete transfer')
      }
    } catch (error) {
      console.error('Error deleting transfer:', error)
      alert('Error deleting transfer')
    }
  }

  // Summary cards: the page's existing figures and filters (same card design as Driving Licence)
  const summaryCards = [
    { key: 'all', title: 'Total Transfers', value: statistics.total, icon: VehicleTransferIcon, box: 'bg-blue-100 text-brand' },
    { key: 'pending', title: 'Pending Payments', value: statistics.pendingPayments, amount: inr(statistics.pendingPaymentAmount), icon: IndianRupee, box: 'bg-rose-100 text-rose-600' },
  ]

  // Bell alerts, shown by the sidebar's Notifications button
  const pageAlerts = [
    statistics.pendingPayments > 0 && { id: `vt-pending-${statistics.pendingPayments}`, icon: IndianRupee, tone: 'danger', title: `${statistics.pendingPayments} transfer${statistics.pendingPayments === 1 ? '' : 's'} with pending payment`, text: `${inr(statistics.pendingPaymentAmount)} to collect`, onClick: () => setStatusFilter('pending') },
  ].filter(Boolean);
  usePageAlerts(pageAlerts, 'vehicleTransfer', 'count');

  return (
    <>
      <div className="relative isolate min-h-screen bg-canvas">
        {/* Same waves and navbar band as Driving Licence, in soft blue */}
        <PageWaves palette="sky" />
        <main className="mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8">

          {/* Page heading */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <span className="relative flex h-[60px] w-[60px] shrink-0 items-center justify-center sm:h-16 sm:w-16">
                <svg viewBox="0 0 64 64" aria-hidden="true" className="absolute inset-0 h-full w-full drop-shadow-[0_8px_14px_rgba(11,63,168,0.25)]">
                  <defs>
                    <linearGradient id="vtHex" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#0b3fa8" />
                      <stop offset="1" stopColor="#082f7e" />
                    </linearGradient>
                  </defs>
                  <path d="M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z" fill="url(#vtHex)" />
                </svg>
                <VehicleTransferIcon className="relative h-7 w-7 text-white sm:h-8 sm:w-8" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">Vehicle Transfer Records</h1>
                <p className="mt-0.5 text-sm text-slate-500 sm:text-[17px]">Manage and track vehicle ownership transfers</p>
              </div>
            </div>
            {/* Header dropdown: the page's existing status filter */}
            <label className="relative flex h-11 shrink-0 items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white pl-3.5 pr-3 text-[15px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_-8px_rgba(15,23,42,0.2)] transition hover:border-slate-300 focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10">
              <CalendarDays aria-hidden="true" className="h-[18px] w-[18px] text-slate-700" />
              <span>{(STATUS_FILTERS.find((v) => v.value === statusFilter) || STATUS_FILTERS[0]).label}</span>
              <ChevronDown aria-hidden="true" className="h-4 w-4 text-slate-400" />
              <select
                aria-label="Payment status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="absolute inset-0 cursor-pointer opacity-0"
              >
                {STATUS_FILTERS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
              </select>
            </label>
          </div>

          {/* Summary cards: Driving Licence card design and size; click one to filter the table */}
          <div className="mb-5 grid grid-cols-1 gap-3 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-3 min-[1340px]:grid-cols-5">
            {summaryCards.map((c) => {
              const Icon = c.icon
              const active = statusFilter === c.key
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setStatusFilter(c.key === 'all' || active ? 'all' : c.key)}
                  aria-pressed={active}
                  className={`group relative flex h-full min-h-[86px] items-center gap-3 overflow-hidden rounded-2xl border border-blue-100 bg-gradient-to-br from-[#f7faff] via-[#eef4ff] to-[#e3edfd] px-3.5 py-3 text-left min-[1340px]:gap-2.5 min-[1340px]:px-3 2xl:gap-3 2xl:px-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)] transition duration-200 ${active ? 'ring-2 ring-brand ring-offset-2 ring-offset-canvas' : 'hover:-translate-y-px hover:shadow-[0_10px_24px_-14px_rgba(15,23,42,0.35)]'}`}
                >
                  {/* soft wave in the bottom-right corner */}
                  <svg aria-hidden="true" viewBox="0 0 160 70" preserveAspectRatio="none" className="pointer-events-none absolute bottom-0 right-0 h-[62%] w-[58%] text-blue-300">
                    <path d="M0 70 C 30 66, 45 40, 72 44 S 118 30, 132 14 S 152 2, 160 0 L160 70 Z" fill="currentColor" fillOpacity="0.25" />
                    <path d="M20 70 C 48 68, 66 52, 92 54 S 132 40, 160 22 L160 70 Z" fill="currentColor" fillOpacity="0.35" />
                  </svg>
                  <span className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl min-[1340px]:h-9 min-[1340px]:w-9 2xl:h-11 2xl:w-11 ${c.box}`}>
                    <Icon className="h-[22px] w-[22px] min-[1340px]:h-5 min-[1340px]:w-5 2xl:h-[22px] 2xl:w-[22px]" strokeWidth={2.2} />
                  </span>
                  <span className="relative min-w-0">
                    <span className="block text-[13px] font-semibold leading-snug text-ink">{c.title}</span>
                    <span className="mt-1 flex items-baseline gap-2 whitespace-nowrap min-[1340px]:gap-1.5 2xl:gap-2">
                      <span className="text-[22px] font-bold leading-none tracking-tight text-ink">{c.value}</span>
                      {c.amount && <span className="text-[13px] font-semibold text-emerald-600">{c.amount}</span>}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>

          {/* Transfers Table (Driving Licence card and toolbar) */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]">
            {/* New transfer and filters */}
            <div className="border-b border-slate-100 bg-white px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Search (was in the top bar) */}
                <label className="group relative flex h-10 w-full min-w-0 items-center rounded-[11px] border border-[#c3d3f0] bg-[#eef3fb] shadow-[inset_0_1px_2px_rgba(11,63,168,0.06)] transition duration-150 hover:border-[#a9c0ea] hover:bg-[#e8eefa] focus-within:border-brand focus-within:bg-[#e6eefc] focus-within:ring-4 focus-within:ring-brand/15 sm:w-auto sm:min-w-[220px] sm:max-w-[400px] sm:flex-1">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 h-4 w-4 text-brand transition group-hover:text-brand-dark group-focus-within:text-brand-dark" />
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value.toUpperCase())}
                    placeholder="Search by vehicle no, owner..."
                    aria-label="Search by vehicle no, owner"
                    className="h-full w-full min-w-0 rounded-[11px] bg-transparent pl-10 pr-3 text-[13px] font-medium text-ink placeholder:font-normal placeholder:text-slate-600 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
                  />
                </label>

                {/* New Transfer (primary) */}
                <button
                  type="button"
                  onClick={handleAddNew}
                  className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] bg-brand px-4 text-[13px] font-medium text-white shadow-lg shadow-brand/25 transition duration-150 hover:-translate-y-px hover:bg-brand-dark focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/10"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.4} />
                  New Transfer
                </button>

                {/* Filter Button with Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => { setDraftStatus(statusFilter); setShowFilters((o) => !o) }}
                    aria-expanded={showFilters}
                    className={`flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] border px-3.5 text-[13px] font-medium shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition duration-150 hover:border-slate-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/10 ${
                      statusFilter !== 'all' ? 'border-blue-200 bg-brand-soft text-brand' : 'border-slate-200 bg-white text-ink hover:bg-slate-50'
                    }`}
                  >
                    <ListFilter className="h-4 w-4" strokeWidth={2.1} />
                    Filters
                    {statusFilter !== 'all' && (
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold text-white">1</span>
                    )}
                    <ChevronDown className={`h-4 w-4 text-slate-400 transition ${showFilters ? 'rotate-180' : ''}`} />
                  </button>

                  {showFilters && (
                    <>
                      <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" onClick={() => setShowFilters(false)}></div>
                      <div className="popup-surface absolute left-0 z-50 mt-2 w-72 space-y-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_16px_32px_-12px_rgba(15,23,42,0.25)]">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-700">Filters</span>
                          {draftStatus !== 'all' && (
                            <button onClick={() => setDraftStatus('all')} className="cursor-pointer text-[10px] font-semibold text-rose-600 hover:text-rose-700">
                              Clear All
                            </button>
                          )}
                          <button onClick={() => setShowFilters(false)} aria-label="Close filters" className="cursor-pointer rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600">
                            <X className="h-4 w-4" />
                          </button>
                        </div>

                        {/* Payment Status Filter */}
                        <div>
                          <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-500">Payment Status</label>
                          <select
                            value={draftStatus}
                            onChange={(e) => setDraftStatus(e.target.value)}
                            className="w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/10"
                          >
                            {STATUS_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                          </select>
                        </div>

                        {/* Apply / Cancel */}
                        <div className="flex gap-2 border-t border-slate-100 pt-2">
                          <button
                            onClick={() => { setStatusFilter(draftStatus); setShowFilters(false) }}
                            className="flex-1 cursor-pointer rounded-xl bg-brand py-2 text-xs font-bold text-white transition hover:bg-brand-dark"
                          >
                            Apply Filters
                          </button>
                          <button
                            onClick={() => setShowFilters(false)}
                            className="flex-1 cursor-pointer rounded-xl border border-slate-300 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Loading Indicator */}
            {loading && (
              <div className="p-8 text-center">
                <div className="inline-block h-12 w-12 animate-spin rounded-full border-4 border-brand border-r-transparent"></div>
                <p className="mt-4 text-sm text-slate-400">Loading vehicle transfers...</p>
              </div>
            )}

            {/* Mobile Card View */}
            <MobileCardView
              loading={loading}
              records={filteredTransfers}
              emptyMessage={{
                title: 'No vehicle transfers found',
                description: 'Click "Add New" to add your first transfer',
              }}
              loadingMessage='Loading vehicle transfers...'
              headerGradient='from-[#f2f6ff] via-brand-soft to-[#f7f3ff]'
              avatarGradient='from-brand to-brand-dark'
              emptyIconGradient='from-brand-soft to-[#f2f6ff]'
              emptyIconColor='text-brand'
              cardConfig={{
                header: {
                  avatar: () => (
                    <svg className='w-5 h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4' />
                    </svg>
                  ),
                  title: (record) => record.vehicleNumber,
                  subtitle: () => 'Vehicle Transfer',
                  showVehicleParts: true,
                },
                body: {
                  showStatus: false,
                  showPayment: true,
                  showValidity: false,
                  customFields: [
                    {
                      render: (record) => (
                        <div className='flex items-center justify-between pb-2 border-b border-gray-100'>
                          <span className='text-xs text-gray-500 font-semibold uppercase'>Transfer Date</span>
                          <span className='text-xs font-semibold text-gray-700'>{record.transferDate}</span>
                        </div>
                      ),
                    },
                    {
                      render: (record) => (
                        <div className='bg-gray-50 rounded-lg p-2'>
                          <p className='text-[10px] text-gray-500 font-semibold uppercase mb-1'>Ownership Transfer</p>
                          <div className='flex items-center gap-2'>
                            <div className='flex-1'>
                              <p className='text-xs font-semibold text-gray-900'>{record.currentOwnerName}</p>
                              <p className='text-[10px] text-gray-500'>Current Owner</p>
                            </div>
                            <svg className='w-4 h-4 text-indigo-600 flex-shrink-0' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                              <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M13 7l5 5m0 0l-5 5m5-5H6' />
                            </svg>
                            <div className='flex-1'>
                              <p className='text-xs font-semibold text-indigo-700'>{record.newOwnerName}</p>
                              <p className='text-[10px] text-indigo-600'>New Owner</p>
                            </div>
                          </div>
                        </div>
                      ),
                    },
                  ],
                },
              }}
              actions={[
                {
                  title: 'View Details',
                  onClick: handleViewDetail,
                  bgColor: 'bg-blue-100',
                  textColor: 'text-blue-600',
                  hoverBgColor: 'bg-blue-200',
                  icon: (
                    <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M15 12a3 3 0 11-6 0 3 3 0 016 0z' />
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z' />
                    </svg>
                  ),
                },
                {
                  title: 'Edit',
                  onClick: handleEdit,
                  bgColor: 'bg-green-100',
                  textColor: 'text-green-600',
                  hoverBgColor: 'bg-green-200',
                  icon: (
                    <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z' />
                    </svg>
                  ),
                },
                {
                  title: 'Delete',
                  onClick: (record) => handleDelete(record._id),
                  bgColor: 'bg-red-100',
                  textColor: 'text-red-600',
                  hoverBgColor: 'bg-red-200',
                  icon: (
                    <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16' />
                    </svg>
                  ),
                },
              ]}
            />

            {/* Desktop Table View */}
            <div className="hidden lg:block overflow-x-auto record-table">
              <table className="w-full !min-w-0">
                <thead className="bg-brand-soft/60">
                  <tr>
                    <th className="px-3 2xl:px-4 py-4 pl-6 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Vehicle No</th>
                    <th className="px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Old Owner / New Owner</th>
                    <th className="px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Transfer Date</th>
                    <th className="px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Payment Details</th>
                    <th className="px-3 2xl:px-4 py-4 text-center text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Payment Status</th>
                    <th className="px-3 2xl:px-4 py-4 pr-6 text-center text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {!loading && filteredTransfers.length > 0 ? (
                    filteredTransfers.map((transfer) => {
                      const due = (transfer.balance || 0) > 0
                      return (
                        <tr key={transfer._id} className="transition-colors hover:bg-[#f8faff]">
                          {/* Vehicle Number */}
                          <td className="whitespace-nowrap py-4 pl-5 2xl:pl-6 pr-3 2xl:pr-4">
                            <span className="flex items-center gap-2 text-sm 2xl:text-[15px] font-bold text-ink">
                              <Truck aria-hidden="true" className="h-4 w-4 shrink-0 text-brand" strokeWidth={2.4} />
                              {spacedVehicleNo(transfer.vehicleNumber)}
                            </span>
                          </td>

                          {/* Old owner, then new (current) owner */}
                          <td className="px-3 2xl:px-4 py-4">
                            <div className="space-y-1.5">
                              <span className="flex items-center gap-2 text-sm text-slate-700">
                                <User aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                                <span>{transfer.currentOwnerName}<span className="ml-1.5 text-xs text-slate-400">Previous Owner</span></span>
                              </span>
                              <span className="flex items-center gap-2 text-sm font-semibold text-brand">
                                <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2.4} />
                                <span>{transfer.newOwnerName}<span className="ml-1.5 text-xs font-normal text-slate-400">Current Owner</span></span>
                              </span>
                            </div>
                          </td>

                          {/* Transfer Date */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4">
                            <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                              <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                              {transfer.transferDate}
                            </span>
                          </td>

                          {/* Payment details: total, paid and balance, one per line */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4">
                            <dl className="grid w-max grid-cols-[auto_auto] items-baseline gap-x-3 gap-y-1">
                              <dt className="text-xs text-slate-500">Total Fee</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-bold tabular-nums text-ink">{inr(transfer.totalFee)}</dd>
                              <dt className="text-xs text-slate-500">Paid</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-semibold tabular-nums text-emerald-600">{inr(transfer.paid)}</dd>
                              <dt className="text-xs text-slate-500">Balance</dt>
                              <dd className={`text-right text-sm 2xl:text-[15px] font-semibold tabular-nums ${due ? 'text-rose-600' : 'text-slate-500'}`}>{inr(transfer.balance)}</dd>
                            </dl>
                          </td>

                          {/* Payment Status */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4 text-center">
                            <span className={`inline-flex items-center gap-2 rounded-lg px-2.5 2xl:px-3 py-1.5 text-xs 2xl:text-[13px] font-semibold ring-1 ${due ? 'bg-orange-50 text-orange-600 ring-orange-100' : 'bg-emerald-50 text-emerald-700 ring-emerald-100'}`}>
                              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${due ? 'bg-orange-500' : 'bg-emerald-500'}`} />
                              {due ? 'Pending' : 'Paid'}
                            </span>
                          </td>

                          {/* Actions: view, then a menu with edit and delete */}
                          <td className="whitespace-nowrap py-4 pl-3 2xl:pl-4 pr-5 2xl:pr-6">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleViewDetail(transfer)}
                                title="View Details"
                                aria-label="View transfer details"
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-brand shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-blue-200 hover:bg-brand-soft"
                              >
                                <Eye className="h-[18px] w-[18px]" strokeWidth={2.2} />
                              </button>
                              <RowActionsMenu
                                size="h-9 w-9"
                                actions={[
                                  { key: 'edit', label: 'Edit', icon: Pencil, onClick: () => handleEdit(transfer) },
                                  { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => handleDelete(transfer._id), danger: true },
                                ]}
                              />
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  ) : !loading ? (
                    <tr>
                      <td colSpan="6" className="px-4 py-12 text-center">
                        <p className="text-sm font-semibold text-slate-600">No vehicle transfers found</p>
                        <p className="mt-1 text-xs text-slate-500">{searchTerm || statusFilter !== 'all' ? 'Try a different search or filter.' : 'Click "New Transfer" to add your first record.'}</p>
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          {!loading && filteredTransfers.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-500">
                Showing {(pagination.currentPage - 1) * pagination.limit + 1} to {(pagination.currentPage - 1) * pagination.limit + filteredTransfers.length} of {pagination.total} transfers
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
        <AddVehicleTransferModal
          isOpen={showModal}
          onClose={() => {
            setShowModal(false)
            setEditData(null)
          }}
          onSuccess={handleSuccess}
          editData={editData}
        />
      )}

      {/* Detail View Modal */}
      {showDetailModal && (
        <VehicleTransferDetailModal
          isOpen={showDetailModal}
          onClose={() => {
            setShowDetailModal(false)
            setViewData(null)
          }}
          transfer={viewData}
        />
      )}
    </>
  )
}

export default VehicleTransfer
