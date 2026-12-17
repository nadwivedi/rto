import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import * as XLSX from 'xlsx'
import AddGreenTaxModal from './components/AddGreenTaxModal'
import GreenTaxDetailModal from './components/GreenTaxDetailModal'
import DocumentPreviewModal from '../../components/DocumentPreviewModal'
import MobileCardView from '../../components/MobileCardView'
import { PageWaves } from '../../components/Waves'
import { usePageAlerts } from '../../layout/notificationsContext'
import RowActionsMenu from '../../components/RowActionsMenu'
import { navSections } from '../../layout/navConfig'
import { ArrowDown, ArrowUp, BadgeCheck, CalendarDays, CarFront, ChartPie, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Clock, Download, Eye, FileText, Hourglass, IndianRupee, ListFilter, LoaderCircle, MessageCircle, Pencil, Phone, Plus, ShieldAlert, Trash2, Truck, User, X, Search } from 'lucide-react'
import { getStatusColor, getStatusText } from '../../utils/statusUtils'
import { getVehicleNumberParts } from '../../utils/vehicleNoCheck'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

// Header dropdown: the page's existing status filters for expiry
const EXPIRY_VIEWS = [
  { value: 'all', label: 'All Records' },
  { value: 'expiring_soon', label: 'Expiring in 30 Days' },
  { value: 'expired', label: 'Expired' },
];

// Status choices in the Filters panel; each maps to the page's existing status filter (and its API)
const STATUS_FILTERS = [
  { value: 'all', label: 'All records' },
  { value: 'expiring_soon', label: 'Expiring soon', hint: 'Within 30 days' },
  { value: 'expired', label: 'Expired' },
  { value: 'pending', label: 'Pending payment', hint: 'Balance due' },
];

// Status pill with a dot, in the Vehicle Registration palette: Active green, Expiring Soon amber, Expired rose
const STATUS_PILL = {
  active: { cls: 'bg-[#e3f5ec] text-emerald-800 ring-[#e3f5ec]', dot: 'bg-emerald-500' },
  expiring_soon: { cls: 'bg-amber-50 text-amber-800 ring-amber-50', dot: 'bg-amber-500' },
  expired: { cls: 'bg-[#fbe9ec] text-rose-700 ring-[#fbe9ec]', dot: 'bg-rose-500' },
};

// Page numbers to show: all when few, else first, last and two around the current page, with gaps
const pageList = (current, total) => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set([1, total, current - 1, current, current + 1].filter((n) => n >= 1 && n <= total));
  const pages = [...set].sort((a, b) => a - b);
  return pages.flatMap((n, i) => (i && n - pages[i - 1] > 1 ? ['gap-' + n, n] : [n]));
};

const inr = (n) => `₹${(n || 0).toLocaleString('en-IN')}`;


// The sidebar's own Green Tax icon (same nav entry), so the page heading shows the identical logo
const GreenTaxIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/green-tax').icon

// "CG04NE6107" -> "CG 04 NE 6107"; anything that does not parse is shown as stored
const spacedVehicleNo = (no) => {
  const p = getVehicleNumberParts(no)
  return p ? [p.stateCode, p.districtCode, p.series, p.last4Digits].filter(Boolean).join(' ') : no
}

const GreenTax = () => {
  const [records, setRecords] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('')
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)
  const [selectedRecord, setSelectedRecord] = useState(null)
  const [previewDoc, setPreviewDoc] = useState(null)
  const [loading, setLoading] = useState(false)
  const [statusFilter, setStatusFilter] = useState('all')
  const [showFilters, setShowFilters] = useState(false)
  const [draftStatus, setDraftStatus] = useState('all')
  const [exporting, setExporting] = useState(false)
  const [pagination, setPagination] = useState({ currentPage: 1, totalPages: 1, totalRecords: 0, limit: 20 })
  const [stats, setStats] = useState({ total: 0, active: 0, expiringSoon: 0, expired: 0, pendingPaymentCount: 0, pendingPaymentAmount: 0 })

  const fetchStatistics = async () => {
    try {
      const response = await axios.get(`${API_URL}/api/green-tax/statistics`, { withCredentials: true })
      if (response.data.success) {
        const { greenTax, pendingPayments } = response.data.data
        setStats({
          total: greenTax.total, active: greenTax.active, expiringSoon: greenTax.expiringSoon, expired: greenTax.expired,
          pendingPaymentCount: pendingPayments.count, pendingPaymentAmount: pendingPayments.amount
        })
      }
    } catch (error) { console.error('Error fetching statistics:', error) }
  }

  const fetchRecords = async (page = pagination.currentPage) => {
    setLoading(true)
    try {
      let url = `${API_URL}/api/green-tax`
      const params = { page, limit: pagination.limit, search: debouncedSearchQuery }
      if (statusFilter !== 'all') {
        const filterPath = statusFilter === 'pending' ? 'pending-payment' : statusFilter.replace('_', '-')
        url = `${API_URL}/api/green-tax/${filterPath}`
      }
      const response = await axios.get(url, { params, withCredentials: true })
      if (response.data.success) {
        setRecords(response.data.data)
        if (response.data.pagination) {
          setPagination({ currentPage: response.data.pagination.currentPage, totalPages: response.data.pagination.totalPages, totalRecords: response.data.pagination.totalRecords, limit: pagination.limit })
        }
      }
    } catch (error) {
      console.error('Error fetching records:', error)
      toast.error('Failed to fetch green tax records. Please check if the backend server is running.', { position: 'top-right', autoClose: 3000 })
    } finally { setLoading(false) }
  }

  useEffect(() => {
    const timer = setTimeout(() => { setDebouncedSearchQuery(searchQuery) }, 500)
    return () => clearTimeout(timer)
  }, [searchQuery])

  useEffect(() => {
    if (debouncedSearchQuery.length === 0 || debouncedSearchQuery.length >= 4) {
      fetchRecords(1)
      fetchStatistics()
    }
  }, [debouncedSearchQuery, statusFilter])

  const handlePageChange = (newPage) => { fetchRecords(newPage); window.scrollTo({ top: 0, behavior: 'smooth' }) }

  const handleAddRecord = async () => { await fetchRecords(); await fetchStatistics() }

  const handleEditClick = (record) => { setSelectedRecord(record); setIsEditModalOpen(true) }

  const handleViewClick = (record) => { setSelectedRecord(record); setIsDetailModalOpen(true) }

  const handlePreviewDoc = (record) => { setPreviewDoc(record.greenTaxDocument) }

  const handleEditRecord = async () => { await fetchRecords(); await fetchStatistics(); setIsEditModalOpen(false); setSelectedRecord(null) }

  const handleDeleteRecord = async (record) => {
    if (!window.confirm(`Are you sure you want to delete this green tax record?\n\nVehicle: ${record.vehicleNumber}\nTax Period: ${record.taxFrom} to ${record.taxTo}\n\nThis action cannot be undone.`)) return
    try {
      const response = await axios.delete(`${API_URL}/api/green-tax/${record._id}`, { withCredentials: true })
      if (response.data.success) {
        toast.success('Green tax record deleted successfully!', { position: 'top-right', autoClose: 3000 })
        await fetchRecords()
      } else { toast.error(response.data.message || 'Failed to delete record', { position: 'top-right', autoClose: 3000 }) }
    } catch (error) { toast.error('Error deleting record', { position: 'top-right', autoClose: 3000 }); console.error('Error:', error) }
  }

  const handleMarkAsPaid = async (record) => {
    if (!window.confirm(`Mark this payment as PAID?\n\nVehicle: ${record.vehicleNumber}\nTotal: ₹${(record.totalAmount || 0).toLocaleString('en-IN')}\nBalance: ₹${(record.balanceAmount || 0).toLocaleString('en-IN')}\n\nThis sets Paid = Total and Balance = 0`)) return
    try {
      const response = await axios.patch(`${API_URL}/api/green-tax/${record._id}/mark-as-paid`, {}, { withCredentials: true })
      if (!response.data.success) throw new Error(response.data.message || 'Failed to mark payment as paid')
      toast.success('Payment marked as paid!', { position: 'top-right', autoClose: 3000 })
      await fetchRecords()
    } catch (error) { toast.error(`Failed: ${error.message}`, { position: 'top-right', autoClose: 3000 }) }
  }

  const handleWhatsAppClick = async (record) => {
    if (!record.mobileNumber || record.mobileNumber === 'N/A') {
      toast.error('Mobile number not available', { position: 'top-right', autoClose: 3000 }); return
    }
    try {
      await axios.patch(`${API_URL}/api/green-tax/${record._id}/whatsapp-increment`, {}, { withCredentials: true })
    } catch (error) { console.error('Error incrementing WhatsApp count:', error) }

    let phoneNumber = record.mobileNumber.replace(/\D/g, '')
    if (!phoneNumber.startsWith('91')) phoneNumber = '91' + phoneNumber

    let message = `Hello,\n\n`
    if ((record.balanceAmount || 0) > 0) {
      message += `Your payment of ₹${(record.balanceAmount || 0).toLocaleString('en-IN')} is pending for Green Tax.\n`
      message += `Vehicle Number: ${record.vehicleNumber}\n\n`
    }
    if (record.status === 'expiring_soon' || record.status === 'expired') {
      const statusText = record.status === 'expired' ? 'has expired' : 'is going to expire'
      message += `Your Green Tax ${statusText} on ${record.taxTo}.\n`
      message += `Vehicle Number: ${record.vehicleNumber}\n`
      message += `Please renew your green tax at the earliest.\n\n`
    }
    message += `Thank you for your cooperation.`

    const whatsappURL = `whatsapp://send?phone=${phoneNumber}&text=${encodeURIComponent(message)}`
    window.location.href = whatsappURL
  }

  const shouldShowWhatsAppButton = (record) => (record.status === 'expiring_soon' || record.status === 'expired' || (record.balanceAmount || 0) > 0)

  const handleExportExcel = async () => {
    setExporting(true)
    try {
      const params = { ...(statusFilter !== 'all' ? { status: statusFilter } : {}), ...(debouncedSearchQuery ? { search: debouncedSearchQuery } : {}) }
      const response = await axios.get(`${API_URL}/api/green-tax/export`, { params, withCredentials: true })
      if (!response.data.success) { toast.error('Failed to export', { position: 'top-right', autoClose: 3000 }); return }
      const data = response.data.data
      if (!data || data.length === 0) { toast.info('No records to export', { position: 'top-right', autoClose: 3000 }); return }

      const mapped = data.map(item => ({
        'Vehicle Number': item.vehicleNumber, 'Owner Name': item.ownerName, 'Mobile Number': item.mobileNumber,
        'Date of Work': item.date, 'Tax From': item.taxFrom, 'Tax To': item.taxTo,
        'Total Amount': item.totalAmount || 0, 'Paid Amount': item.paidAmount || 0, 'Balance': item.balanceAmount || 0,
        'Status': item.status, 'Remarks': item.remarks || ''
      }))
      const ws = XLSX.utils.json_to_sheet(mapped)
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, ws, 'GreenTax')
      XLSX.writeFile(wb, `GreenTax_${new Date().toISOString().split('T')[0]}.xlsx`)
      toast.success(`Exported ${data.length} records`, { position: 'top-right', autoClose: 3000 })
    } catch (error) { console.error('Error exporting:', error); toast.error('Failed to export', { position: 'top-right', autoClose: 3000 }) } finally { setExporting(false) }
  }

  const filteredRecords = records


  // Bell alerts, shown by the sidebar's Notifications button
  const pageAlerts = [
    stats.expiringSoon > 0 && { id: `gt-expiring-${stats.expiringSoon}`, icon: Clock, title: `${stats.expiringSoon} green tax expiring soon`, text: 'Within the next 30 days', onClick: () => setStatusFilter('expiring_soon') },
    stats.expired > 0 && { id: `gt-expired-${stats.expired}`, icon: ShieldAlert, tone: 'danger', title: `${stats.expired} green tax expired`, text: 'Renew to stay compliant', onClick: () => setStatusFilter('expired') },
  ].filter(Boolean);
  usePageAlerts(pageAlerts, 'greenTax', 'count');

  return (
    <>
      <div className="relative isolate flex min-h-screen flex-col bg-canvas lg:h-dvh lg:min-h-[640px]">
        <PageWaves palette="teal" />
        <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-3 py-4 pb-8 sm:px-5 md:py-6 lg:min-h-0 lg:px-8 lg:pt-4 lg:pb-4">

          {/* Page heading */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4 lg:mb-3">
            <div className="flex min-w-0 items-center gap-4">
              <span className="relative flex h-[60px] w-[60px] shrink-0 items-center justify-center sm:h-16 sm:w-16">
                <svg viewBox="0 0 64 64" aria-hidden="true" className="absolute inset-0 h-full w-full drop-shadow-[0_8px_14px_rgba(20,102,107,0.3)]">
                  <defs>
                    <linearGradient id="gtHex" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#14666b" />
                      <stop offset="1" stopColor="#0f5559" />
                    </linearGradient>
                  </defs>
                  <path d="M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z" fill="url(#gtHex)" />
                </svg>
                <GreenTaxIcon className="relative h-7 w-7 text-white sm:h-8 sm:w-8" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">Green Tax Records</h1>
                <p className="mt-0.5 text-sm text-slate-600 sm:text-[17px]">Manage and track vehicle green tax details</p>
              </div>
            </div>
            <label className="relative flex h-11 shrink-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-white/90 pl-3.5 pr-3 text-[15px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-10px_rgba(30,64,175,0.3)] transition hover:border-blue-200">
              <CalendarDays aria-hidden="true" className="h-[18px] w-[18px] text-slate-700" />
              <span>{(EXPIRY_VIEWS.find((v) => v.value === statusFilter) || { label: 'Pending Payment' }).label}</span>
              <ChevronDown aria-hidden="true" className="h-4 w-4 text-slate-600" />
              <select
                aria-label="Expiry window"
                value={EXPIRY_VIEWS.some((v) => v.value === statusFilter) ? statusFilter : ''}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="absolute inset-0 cursor-pointer opacity-0"
              >
                {!EXPIRY_VIEWS.some((v) => v.value === statusFilter) && <option value="" disabled>Pending Payment</option>}
                {EXPIRY_VIEWS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
              </select>
            </label>
          </div>

          {/* Summary cards: click one to filter the table (same filters as before) */}
          <div className="mb-5 lg:mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            {[
              { key: 'all', title: 'Total Records', value: stats.total, icon: CarFront, color: '#115e59', soft: '#e3f5ef', wave: '#c9ede1',
                onClick: () => setStatusFilter('all') },
              { key: 'expiring_soon', title: 'Expiring Soon', value: stats.expiringSoon, sub: 'Within 30 days', icon: ChartPie, color: '#1e40af', soft: '#e6effb', wave: '#cfe0f6',
                onClick: () => setStatusFilter(statusFilter === 'expiring_soon' ? 'all' : 'expiring_soon') },
              { key: 'expired', title: 'Expired', value: stats.expired, icon: Hourglass, color: '#6d28d9', soft: '#eeeafb', wave: '#ddd5f6',
                onClick: () => setStatusFilter(statusFilter === 'expired' ? 'all' : 'expired') },
              { key: 'pending', title: 'Pending Payment', value: stats.pendingPaymentCount, amount: `₹${(stats.pendingPaymentAmount || 0).toLocaleString('en-IN')}`, icon: IndianRupee, color: '#047857', soft: '#e3f5ec', wave: '#c8ecd8',
                onClick: () => setStatusFilter(statusFilter === 'pending' ? 'all' : 'pending') },
            ].map((c) => {
              const Icon = c.icon
              const active = statusFilter === c.key
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={c.onClick}
                  aria-pressed={active}
                  style={active ? { borderColor: c.color, boxShadow: `0 0 0 1px ${c.color}33, 0 10px 26px -16px rgba(30,41,90,0.3)` } : undefined}
                  className="group relative flex h-full min-h-[86px] items-center gap-4 overflow-hidden rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_26px_-18px_rgba(30,41,90,0.3)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_30px_-18px_rgba(30,41,90,0.38)]"
                >
                  {/* soft wave in the bottom-right corner */}
                  <svg aria-hidden="true" viewBox="0 0 160 70" preserveAspectRatio="none" className="pointer-events-none absolute bottom-0 right-0 h-[62%] w-[58%]">
                    <path d="M0 70 C 30 66, 45 40, 72 44 S 118 30, 132 14 S 152 2, 160 0 L160 70 Z" fill={c.wave} fillOpacity="0.55" />
                    <path d="M20 70 C 48 68, 66 52, 92 54 S 132 40, 160 22 L160 70 Z" fill={c.wave} fillOpacity="0.7" />
                  </svg>
                  <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: c.soft, color: c.color }}>
                    <Icon className="h-6 w-6" strokeWidth={2.2} />
                  </span>
                  <span className="relative min-w-0">
                    <span className="block truncate text-sm font-semibold text-ink">{c.title}</span>
                    <span className="mt-1 flex items-baseline gap-2 whitespace-nowrap">
                      <span className="text-2xl font-bold leading-none tracking-tight text-ink">{c.value}</span>
                      {c.sub && <span className="text-xs text-slate-500">{c.sub}</span>}
                      {c.amount && <span className="text-sm font-semibold" style={{ color: c.color }}>{c.amount}</span>}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>

          {/* Green Tax Table (same card and toolbar as the Fitness page) */}
          <div className="flex min-h-[420px] flex-1 flex-col lg:min-h-[240px] bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden">
            {/* New record, filters and export */}
            <div className="border-b border-slate-100 bg-white px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Search (was in the top bar) */}
                <label className="group relative flex h-10 w-full min-w-0 items-center rounded-[11px] border border-[#b9dcd4] bg-[#eef6f4] shadow-[inset_0_1px_2px_rgba(15,85,89,0.06)] transition duration-150 hover:border-[#9fd8cb] hover:bg-[#e6f3ef] focus-within:border-[#14666b] focus-within:bg-[#e3f5ef] focus-within:ring-4 focus-within:ring-[#14666b]/15 sm:w-auto sm:min-w-[220px] sm:max-w-[400px] sm:flex-1">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#14666b] transition group-hover:text-[#0f5559] group-focus-within:text-[#0f5559]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by vehicle no or owner..."
                    aria-label="Search by vehicle no or owner"
                    className="h-full w-full min-w-0 rounded-[11px] bg-transparent pl-10 pr-3 text-[13px] font-medium text-ink placeholder:font-normal placeholder:text-slate-600 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
                  />
                </label>

                {/* New Green Tax Record (primary) */}
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(true)}
                  className="flex h-10 items-center justify-center gap-2 rounded-[11px] bg-[#14666b] px-4 text-[13px] font-medium text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition duration-150 hover:bg-[#0f5559] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/25 focus-visible:ring-offset-2 cursor-pointer"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.4} />
                  New Green Tax Record
                </button>

                {/* Filter Button with Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => { setDraftStatus(statusFilter); setShowFilters((o) => !o); }}
                    aria-expanded={showFilters}
                    className={`flex h-10 items-center justify-center gap-2 rounded-[11px] border px-3.5 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition duration-150 hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/25 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                      statusFilter !== 'all'
                        ? 'border-teal-300 bg-[#e3f5ef]'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <ListFilter className="h-4 w-4" strokeWidth={2.1} />
                    Filters
                    {statusFilter !== 'all' && (
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#14666b] px-1 text-[10px] font-semibold text-white">1</span>
                    )}
                    <ChevronDown className={`h-4 w-4 text-slate-500 transition ${showFilters ? 'rotate-180' : ''}`} />
                  </button>

                  {showFilters && (
                    <>
                      <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" onClick={() => setShowFilters(false)}></div>
                      <div className="popup-surface absolute left-0 mt-2 w-72 bg-white rounded-2xl shadow-2xl border border-gray-200 z-50 p-4 space-y-4">
                        <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">Filters</span>
                          </div>
                          <button onClick={() => setShowFilters(false)} aria-label="Close filters" className="p-1 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-all cursor-pointer">
                            <X className="w-4 h-4" />
                          </button>
                          {draftStatus !== 'all' && (
                            <button
                              onClick={() => setDraftStatus('all')}
                              className="text-[10px] font-semibold text-red-500 hover:text-red-600 cursor-pointer"
                            >
                              Clear All
                            </button>
                          )}
                        </div>

                        {/* Status Filter */}
                        <div>
                          <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1.5 block">Status</label>
                          <select
                            value={draftStatus}
                            onChange={(e) => setDraftStatus(e.target.value)}
                            className='w-full px-3 py-2 border border-gray-300 rounded-xl bg-white text-xs font-semibold text-gray-700 focus:ring-4 focus:ring-teal-600/10 focus:border-teal-500 focus:outline-none cursor-pointer'
                          >
                            {STATUS_FILTERS.map((f) => (
                              <option key={f.value} value={f.value}>{f.label}{f.hint ? ` (${f.hint.toLowerCase()})` : ''}</option>
                            ))}
                          </select>
                        </div>

                        {/* Apply / Cancel */}
                        <div className='flex gap-2 pt-2 border-t border-gray-100'>
                          <button
                            onClick={() => { setStatusFilter(draftStatus); setShowFilters(false); }}
                            className='flex-1 py-2 rounded-xl bg-[#14666b] text-white text-xs font-bold hover:bg-[#0f5559] transition cursor-pointer'
                          >
                            Apply Filters
                          </button>
                          <button
                            onClick={() => setShowFilters(false)}
                            className='flex-1 py-2 rounded-xl border border-gray-300 text-gray-600 text-xs font-bold hover:bg-gray-50 transition cursor-pointer'
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Excel export, at the right end */}
                <div className="flex flex-wrap items-center gap-2.5 lg:ml-auto">
                  <button
                    type="button"
                    onClick={handleExportExcel}
                    disabled={exporting}
                    className="flex h-10 items-center justify-center gap-2 rounded-[11px] border px-3.5 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition duration-150 hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/25 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 border-slate-200 bg-white"
                  >
                    {exporting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" strokeWidth={2.1} />}
                    {exporting ? 'Exporting...' : 'Export Excel'}
                  </button>
                </div>
              </div>
            </div>

            {/* Loading Indicator */}
            {loading && (
              <div className="p-8 text-center">
                <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-[#14666b]"></div>
                <p className="mt-4 text-gray-600 font-semibold">
                  Loading green tax records...
                </p>
              </div>
            )}

            {/* Mobile Card View */}
            <MobileCardView
              records={filteredRecords}
              loading={loading}
              searchQuery={searchQuery}
              emptyMessage={{ title: 'No Green Tax Records Found', description: 'Get started by adding your first green tax record.' }}
              loadingMessage='Loading green tax records...'
              headerGradient='from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef]'
              avatarGradient='from-[#14666b] to-teal-600'
              emptyIconGradient='from-[#e3f5ef] to-[#c9ede1]'
              emptyIconColor='text-teal-700'
              cardConfig={{
                header: {
                  avatar: null,
                  title: (record) => record.vehicleNumber,
                  subtitle: (record) => record.mobileNumber ? (
                    <a href={`tel:${record.mobileNumber}`} className='flex items-center mt-1 text-blue-600 font-semibold hover:text-blue-700 transition-all cursor-pointer underline decoration-blue-400 underline-offset-2'>
                      <svg className='w-3.5 h-3.5 mr-1 text-blue-600' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z' /></svg>
                      {record.mobileNumber}
                    </a>
                  ) : null,
                  extraInfo: null,
                  showVehicleParts: true,
                },
                body: {
                  showStatus: false,
                  showPayment: true,
                  showValidity: true,
                  customFields: [
                    {
                      render: (record) => (
                        <div className='flex items-center justify-between gap-2 pb-2.5 border-b border-gray-100'>
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${getStatusColor(record.status)}`}>{getStatusText(record.status)}</span>
                          <span className='text-xs font-medium text-gray-700'>{record.ownerName || ''}</span>
                        </div>
                      ),
                    },
                  ],
                },
                footer: null,
              }}
              actions={[
                {
                  title: 'WhatsApp Reminder', condition: shouldShowWhatsAppButton, onClick: handleWhatsAppClick,
                  bgColor: 'bg-green-50', textColor: 'text-green-600', hoverBgColor: 'bg-green-100',
                  icon: <svg className='w-4 h-4' fill='currentColor' viewBox='0 0 24 24'><path d='M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z' /></svg>,
                },
                {
                  title: 'Mark as Paid', condition: (record) => (record.balanceAmount || 0) > 0, onClick: handleMarkAsPaid,
                  bgColor: 'bg-green-100', textColor: 'text-green-600', hoverBgColor: 'bg-green-200',
                  icon: <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z' /></svg>,
                },
                {
                  title: 'View Document', condition: (record) => !!record.greenTaxDocument, onClick: (record) => handlePreviewDoc(record),
                  bgColor: 'bg-sky-100', textColor: 'text-sky-600', hoverBgColor: 'bg-sky-200',
                  icon: <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M15 12a3 3 0 11-6 0 3 3 0 016 0z' /><path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z' /></svg>,
                },
                {
                  title: 'Edit Record', onClick: handleEditClick, bgColor: 'bg-amber-100', textColor: 'text-amber-600', hoverBgColor: 'bg-amber-200',
                  icon: <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z' /></svg>,
                },
                {
                  title: 'Delete Record', onClick: handleDeleteRecord, bgColor: 'bg-red-100', textColor: 'text-red-600', hoverBgColor: 'bg-red-200',
                  icon: <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16' /></svg>,
                },
              ]}
              pagination={{
                currentPage: pagination.currentPage, totalPages: pagination.totalPages, onPageChange: handlePageChange,
                totalRecords: pagination.totalRecords, limit: pagination.limit,
              }}
            />

            {/* Desktop Table View */}
            <div className="hidden lg:flex lg:min-h-0 lg:flex-1 lg:flex-col overflow-x-auto lg:overflow-y-auto record-table">
              <table className={`w-full !min-w-0 ${records.length === 0 ? 'h-full flex-1' : ''}`}>
                <thead className="sticky top-0 z-10 bg-[#eef2f8]">
                  <tr>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink pl-6 text-left">Date</th>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink text-left">Vehicle / Owner</th>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink text-left">Tax Period</th>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink text-left">Payment Details</th>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink text-center">Status</th>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink pr-6 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {records.length > 0 ? (
                    records.map((record) => {
                      const due = (record.balanceAmount || 0) > 0;
                      const pill = STATUS_PILL[record.status];
                      return (
                        <tr key={record._id} className="transition-colors hover:bg-[#f6f9fd]">
                          {/* Date */}
                          <td className="whitespace-nowrap py-3 2xl:py-4 pl-5 2xl:pl-6 pr-3 2xl:pr-4">
                            <span className="flex items-center gap-2.5 text-sm 2xl:text-[15px] text-ink">
                              <CalendarDays aria-hidden="true" className="h-[18px] w-[18px] text-slate-400" />
                              {record.date || '-'}
                            </span>
                          </td>

                          {/* Vehicle, owner and mobile */}
                          <td className="px-3 2xl:px-4 py-3 2xl:py-4">
                            <div className="space-y-1">
                              <span className="flex items-center gap-2 whitespace-nowrap text-sm 2xl:text-[15px] font-bold text-ink">
                                <Truck aria-hidden="true" className="h-4 w-4 shrink-0 text-blue-800" strokeWidth={2.4} />
                                {spacedVehicleNo(record.vehicleNumber) || '-'}
                              </span>
                              <span className="flex items-center gap-2 text-sm text-slate-700">
                                <User aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                                {record.ownerName || 'N/A'}
                              </span>
                              {record.mobileNumber && (
                                <span className="flex items-center gap-2 text-sm text-slate-600">
                                  <Phone aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                                  {record.mobileNumber}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Tax period */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-3 2xl:py-4">
                            <div className="inline-flex flex-col gap-1.5">
                              <span title="Tax from" className="inline-flex items-center gap-1.5 rounded-lg bg-[#e3f5ec] px-2 2xl:px-2.5 py-1 text-sm font-semibold text-emerald-700">
                                <ArrowUp aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
                                {record.taxFrom || '-'}
                              </span>
                              <span title="Tax to" className="inline-flex items-center gap-1.5 rounded-lg bg-[#fbe9ec] px-2 2xl:px-2.5 py-1 text-sm font-semibold text-rose-700">
                                <ArrowDown aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
                                {record.taxTo || '-'}
                              </span>
                            </div>
                          </td>

                          {/* Payment details: total, paid and balance, one per line */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-3 2xl:py-4">
                            <dl className="grid w-max grid-cols-[auto_auto] items-baseline gap-x-3 gap-y-1">
                              <dt className="text-xs text-slate-500">Total Fee</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-bold tabular-nums text-ink">{inr(record.totalAmount)}</dd>
                              <dt className="text-xs text-slate-500">Paid</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-semibold tabular-nums text-emerald-700">{inr(record.paidAmount)}</dd>
                              <dt className="text-xs text-slate-500">Balance</dt>
                              <dd className={`text-right text-sm 2xl:text-[15px] font-semibold tabular-nums ${due ? 'text-rose-600' : 'text-slate-500'}`}>{inr(record.balanceAmount)}</dd>
                            </dl>
                          </td>

                          {/* Status */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-3 2xl:py-4 text-center">
                            {pill ? (
                              <span className={`inline-flex items-center gap-2 rounded-lg px-2.5 2xl:px-3 py-1.5 text-xs 2xl:text-[13px] font-semibold ring-1 ${pill.cls}`}>
                                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${pill.dot}`} />
                                {getStatusText(record.status)}
                              </span>
                            ) : (
                              <span className={`inline-flex items-center rounded-lg px-2.5 2xl:px-3 py-1.5 text-xs 2xl:text-[13px] font-semibold ${getStatusColor(record.status)}`}>
                                {getStatusText(record.status)}
                              </span>
                            )}
                          </td>

                          {/* Actions (same as the Fitness page): view, then a menu with the record's other actions */}
                          <td className="whitespace-nowrap py-3 2xl:py-4 pl-3 2xl:pl-4 pr-5 2xl:pr-6">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleViewClick(record)}
                                title="View green tax details"
                                aria-label="View green tax details"
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-blue-700 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-blue-200 hover:bg-blue-50"
                              >
                                <Eye className="h-[18px] w-[18px]" strokeWidth={2.2} />
                              </button>
                              <RowActionsMenu
                                size="h-9 w-9"
                                actions={[
                                  shouldShowWhatsAppButton(record) && { key: 'whatsapp', label: 'WhatsApp Reminder', icon: MessageCircle, onClick: () => handleWhatsAppClick(record) },
                                  record.greenTaxDocument && { key: 'doc', label: 'View Document', icon: FileText, onClick: () => handlePreviewDoc(record) },
                                  due && { key: 'paid', label: 'Mark as Paid', icon: CircleCheck, onClick: () => handleMarkAsPaid(record) },
                                  { key: 'edit', label: 'Edit', icon: Pencil, onClick: () => handleEditClick(record) },
                                  { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => handleDeleteRecord(record), danger: true },
                                ].filter(Boolean)}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan="6" className="h-full px-4 py-12 text-center align-middle">
                        <p className="text-sm font-semibold text-slate-600">No green tax records found</p>
                        <p className="mt-1 text-xs text-slate-500">{searchQuery || statusFilter !== 'all' ? 'Try a different search or filter.' : 'Click "New Green Tax Record" to add your first record.'}</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

          </div>

          {/* Pagination */}
          {!loading && records.length > 0 && (
            <div className="mt-4 lg:mt-3 flex shrink-0 flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">
                Showing {(pagination.currentPage - 1) * pagination.limit + 1} to {(pagination.currentPage - 1) * pagination.limit + records.length} of {pagination.totalRecords} records
              </p>
              <nav aria-label="Pagination" className="flex items-center gap-2">
                <button type="button" onClick={() => handlePageChange(pagination.currentPage - 1)} disabled={pagination.currentPage <= 1} aria-label="Previous page" className="flex h-10 min-w-10 items-center justify-center rounded-xl border px-3 text-sm font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition disabled:cursor-not-allowed disabled:opacity-40 border-slate-200 bg-white text-ink hover:bg-slate-50">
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
                      className={`flex h-10 min-w-10 items-center justify-center rounded-xl border px-3 text-sm font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition disabled:cursor-not-allowed disabled:opacity-40 ${n === pagination.currentPage ? 'border-[#14666b] bg-[#14666b] text-white shadow-[0_6px_14px_-8px_rgba(20,102,107,0.8)]' : 'border-slate-200 bg-white text-ink hover:bg-slate-50'}`}
                    >
                      {n}
                    </button>
                  )
                )}
                <button type="button" onClick={() => handlePageChange(pagination.currentPage + 1)} disabled={pagination.currentPage >= pagination.totalPages} aria-label="Next page" className="flex h-10 min-w-10 items-center justify-center rounded-xl border px-3 text-sm font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition disabled:cursor-not-allowed disabled:opacity-40 border-slate-200 bg-white text-ink hover:bg-slate-50">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </nav>
            </div>
          )}
        </main>
      </div>

      {isAddModalOpen && <AddGreenTaxModal isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} onSubmit={handleAddRecord} />}
      {isEditModalOpen && <AddGreenTaxModal isOpen={isEditModalOpen} onClose={() => { setIsEditModalOpen(false); setSelectedRecord(null) }} onSubmit={handleEditRecord} initialData={selectedRecord} isEditMode={true} />}
      {isDetailModalOpen && <GreenTaxDetailModal isOpen={isDetailModalOpen} onClose={() => { setIsDetailModalOpen(false); setSelectedRecord(null) }} record={selectedRecord} />}
      {previewDoc && <DocumentPreviewModal isOpen={!!previewDoc} onClose={() => setPreviewDoc(null)} docField={previewDoc} title='Green Tax Document' />}
    </>
  )
}

export default GreenTax
