import { useState, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import axios from 'axios'
import { CalendarDays, ChevronLeft, ChevronRight, Download, Eye, FileText, Pencil, Plus, Search, Share2, Trash2, User } from 'lucide-react'
import AddDealerBillModal from '../components/AddDealerBillModal'
import EditDealerBillModal from '../components/EditDealerBillModal'
import { PageWaves } from '../components/Waves'
import RowActionsMenu from '../components/RowActionsMenu'
import { navSections } from '../layout/navConfig'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'
console.log(API_URL);

// Page numbers to show: all when few, else first, last and two around the current page, with gaps
const pageList = (current, total) => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const set = new Set([1, total, current - 1, current, current + 1].filter((n) => n >= 1 && n <= total))
  const pages = [...set].sort((a, b) => a - b)
  return pages.flatMap((n, i) => (i && n - pages[i - 1] > 1 ? ['gap-' + n, n] : [n]))
}

// The sidebar's own Dealer Bill icon, so the heading shows the same logo
const DealerBillIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/dealer-bill').icon


const DealerBill = () => {
  const location = useLocation()
  const navigate = useNavigate()
  const [dealerBills, setDealerBills] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [totalPages, setTotalPages] = useState(0)
  const [totalItems, setTotalItems] = useState(0)
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [editBill, setEditBill] = useState(null)
  const [previewBill, setPreviewBill] = useState(null)
  const [isPreviewOpen, setIsPreviewOpen] = useState(false)
  const itemsPerPage = 10

  // Fetch dealer bills
  useEffect(() => {
    fetchDealerBills()
  }, [currentPage, searchQuery])

  useEffect(() => {
    if (!location.state?.openAddModal) return

    setIsAddModalOpen(true)
    navigate(location.pathname, { replace: true, state: {} })
  }, [location.pathname, location.state, navigate])

  const fetchDealerBills = async () => {
    try {
      setLoading(true)
      const params = {
        page: currentPage,
        limit: itemsPerPage,
        search: searchQuery,
        sortBy: 'createdAt',
        sortOrder: 'desc'
      }

      const response = await axios.get(`${API_URL}/api/custom-bills`, { params, withCredentials: true })

      setDealerBills(response.data.data || [])
      setTotalPages(response.data.pagination?.totalPages || 0)
      setTotalItems(response.data.pagination?.totalItems || 0)
    } catch (error) {
      console.error('Error fetching bills:', error)
      setDealerBills([])
    } finally {
      setLoading(false)
    }
  }

  const handlePageChange = (page) => {
    setCurrentPage(page)
  }

  const handleEditBill = (bill) => {
    setEditBill(bill)
    setIsEditModalOpen(true)
  }

  const handlePreviewBill = (bill) => {
    setPreviewBill(bill)
    setIsPreviewOpen(true)
  }

  const handleDownloadBill = async (billId, billNumber) => {
    try {
      const response = await axios.get(`${API_URL}/api/custom-bills/${billId}/download`, {
        responseType: 'blob',
        withCredentials: true
      })

      const url = window.URL.createObjectURL(new Blob([response.data]))
      const a = document.createElement('a')
      a.href = url
      a.download = `${billNumber}.pdf`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      window.URL.revokeObjectURL(url)
    } catch (error) {
      console.error('Error downloading bill:', error)
      alert('Failed to download bill. Please try again.')
    }
  }

  const handleDeleteBill = async (billId) => {
    if (!confirm('Are you sure you want to delete this bill?')) {
      return
    }

    try {
      const response = await axios.delete(`${API_URL}/api/custom-bills/${billId}`, { withCredentials: true })

      if (response.data.success) {
        alert('Bill deleted successfully')
        fetchDealerBills()
      } else {
        throw new Error(response.data.message || 'Failed to delete bill')
      }
    } catch (error) {
      console.error('Error deleting bill:', error)
      alert('Failed to delete bill. Please try again.')
    }
  }

  const handleShareBill = async (bill) => {
    try {
      // Fetch the PDF file as a blob
      const response = await axios.get(`${API_URL}/api/custom-bills/${bill._id}/download`, {
        responseType: 'blob',
        withCredentials: true
      })

      // Create a file from the blob
      const pdfFile = new File(
        [response.data],
        `${bill.billNumber}.pdf`,
        { type: 'application/pdf' }
      )

      const shareData = {
        title: `Bill ${bill.billNumber}`,
        text: `Bill for ${bill.customerName} - Amount: ₹${bill.totalAmount?.toLocaleString('en-IN')}`,
        files: [pdfFile]
      }

      // Check if Web Share API is supported and can share files
      if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
        await navigator.share(shareData)
      } else {
        // Fallback: Download the file if sharing is not supported
        const url = window.URL.createObjectURL(new Blob([response.data]))
        const a = document.createElement('a')
        a.href = url
        a.download = `${bill.billNumber}.pdf`
        document.body.appendChild(a)
        a.click()
        document.body.removeChild(a)
        window.URL.revokeObjectURL(url)
        alert('File sharing not supported on this device. PDF downloaded instead.')
      }
    } catch (error) {
      if (error.name !== 'AbortError') {
        console.error('Error sharing bill:', error)
        alert('Failed to share bill. Please try again.')
      }
    }
  }

  const getIncludedItems = (items) => {
    if (!items || !Array.isArray(items)) return []
    return items.map(item => item.description).filter(desc => desc && desc.trim() !== '')
  }

  const formatDate = (dateString) => {
    const date = new Date(dateString)
    return date.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    })
  }

  return (
    <>
      <div className="relative isolate min-h-screen bg-canvas">
        {/* National Permit waves and navbar band, in the Party section's Party blue */}
        <PageWaves palette="blue" />
        <main className="mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8">
          {/* Page heading */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <span className="relative flex h-[60px] w-[60px] shrink-0 items-center justify-center sm:h-16 sm:w-16">
                <svg viewBox="0 0 64 64" aria-hidden="true" className="absolute inset-0 h-full w-full drop-shadow-[0_8px_14px_rgba(11,63,168,0.25)]">
                  <defs>
                    <linearGradient id="dbHex" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#0b3fa8" />
                      <stop offset="1" stopColor="#082f7e" />
                    </linearGradient>
                  </defs>
                  <path d="M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z" fill="url(#dbHex)" />
                </svg>
                <DealerBillIcon className="relative h-7 w-7 text-white sm:h-8 sm:w-8" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">Dealer Bills</h1>
                <p className="mt-0.5 text-sm text-slate-500 sm:text-[17px]">Create, share and download dealer bills</p>
              </div>
            </div>
          </div>

          {/* Summary card: National Permit card design and size, Party blue */}
          <div className="mb-5 grid grid-cols-1 gap-3 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-3 min-[1340px]:grid-cols-5">
            <div className="relative flex h-full min-h-[86px] items-center gap-3 overflow-hidden rounded-2xl border border-blue-100 bg-[#f2f6ff] px-3.5 py-3 text-left min-[1340px]:gap-2.5 min-[1340px]:px-3 2xl:gap-3 2xl:px-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]">
              {/* soft wave in the bottom-right corner */}
              <svg aria-hidden="true" viewBox="0 0 160 70" preserveAspectRatio="none" className="pointer-events-none absolute bottom-0 right-0 h-[62%] w-[58%] text-[#93c5fd]">
                <path d="M0 70 C 30 66, 45 40, 72 44 S 118 30, 132 14 S 152 2, 160 0 L160 70 Z" fill="currentColor" fillOpacity="0.25" />
                <path d="M20 70 C 48 68, 66 52, 92 54 S 132 40, 160 22 L160 70 Z" fill="currentColor" fillOpacity="0.35" />
              </svg>
              <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#dbeafe] text-[#0b3fa8] min-[1340px]:h-9 min-[1340px]:w-9 2xl:h-11 2xl:w-11">
                <DealerBillIcon className="h-[22px] w-[22px] min-[1340px]:h-5 min-[1340px]:w-5 2xl:h-[22px] 2xl:w-[22px]" strokeWidth={2.2} />
              </span>
              <span className="relative min-w-0">
                <span className="block text-[13px] font-semibold leading-snug text-ink">Total Bills</span>
                <span className="mt-1 block text-[22px] font-bold leading-none tracking-tight text-ink">{totalItems}</span>
              </span>
            </div>
          </div>

          {/* Bills (National Permit card and toolbar) */}
          <div className="mb-5 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)] md:mb-0">
            {/* Search and add dealer bill */}
            <div className="border-b border-slate-100 bg-white px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Search (was in the top bar): bill number or customer name */}
                <label className="group relative flex h-10 w-full min-w-0 items-center rounded-[11px] border border-[#c3d3f0] bg-[#eef3fb] shadow-[inset_0_1px_2px_rgba(11,63,168,0.06)] transition duration-150 hover:border-[#a9c0ea] hover:bg-[#e8eefa] focus-within:border-brand focus-within:bg-[#e6eefc] focus-within:ring-4 focus-within:ring-brand/15 sm:w-auto sm:min-w-[220px] sm:max-w-[400px] sm:flex-1">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 h-4 w-4 text-brand transition group-hover:text-brand-dark group-focus-within:text-brand-dark" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Search by bill number or customer name..."
                    aria-label="Search by bill number or customer name"
                    className="h-full w-full min-w-0 rounded-[11px] bg-transparent pl-10 pr-3 text-[13px] font-medium text-ink placeholder:font-normal placeholder:text-slate-600 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(true)}
                  className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] bg-[#0b3fa8] px-4 text-[13px] font-medium text-white shadow-lg shadow-[#0b3fa8]/25 transition duration-150 hover:-translate-y-px hover:bg-[#082f7e] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0b3fa8]/15"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.4} />
                  Add Dealer Bill
                </button>
              </div>
            </div>

            {/* Mobile Card View */}
            <div className="space-y-4 p-4 md:hidden">
          {loading ? (
            <div className='p-8'>
              <div className='text-center'>
                <svg className='animate-spin mx-auto h-8 w-8 mb-3 text-[#0b3fa8]' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z' />
                </svg>
                <p className='text-sm font-semibold text-gray-600'>Loading bills...</p>
              </div>
            </div>
          ) : dealerBills.length > 0 ? (
            dealerBills.map((bill, index) => (
              <div key={bill._id} className='bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]'>
                {/* Card Header */}
                <div className='px-3 py-2 bg-gradient-to-r from-[#f2f6ff] via-brand-soft to-[#f7f3ff] border-b border-[#dbeafe]'>
                  <div className='text-sm font-mono font-bold text-[#0b3fa8]'>
                    Bill No - {bill.billNumber || 'N/A'}
                  </div>
                </div>

                {/* Card Body */}
                <div className='p-3 space-y-2'>
                  {/* Customer Name and Date */}
                  <div className='flex items-start justify-between gap-2'>
                    <div>
                      <p className='text-xs text-gray-500 font-medium'>Customer Name</p>
                      <p className='text-sm font-bold text-gray-900'>{bill.customerName || 'N/A'}</p>
                    </div>
                    <div className='text-right'>
                      <p className='text-xs text-gray-500 font-medium'>Date</p>
                      <div className='text-sm text-gray-600'>
                        {bill.billDate || (bill.createdAt ? formatDate(bill.createdAt) : 'N/A')}
                      </div>
                    </div>
                  </div>

                  {/* Items */}
                  {getIncludedItems(bill.items).length > 0 && (
                    <div>
                      <p className='text-xs text-gray-500 font-medium mb-1.5'>Items</p>
                      <div className='flex flex-wrap gap-1'>
                        {getIncludedItems(bill.items).map((item, idx) => (
                          <div key={idx} className='text-xs font-semibold text-slate-700 bg-slate-50 px-2 py-1 rounded-lg border border-slate-200'>
                            {item}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Total Amount */}
                  <div className='pt-2 border-t border-gray-100'>
                    <p className='text-xs text-gray-500 font-medium'>Total Amount</p>
                    <div className='text-lg font-bold text-ink'>
                      ₹{bill.totalAmount ? bill.totalAmount.toLocaleString('en-IN') : '0'}
                    </div>
                  </div>
                </div>

                {/* Card Actions */}
                <div className='px-3 py-2 bg-[#f8faff] border-t border-[#dbeafe]'>
                  <div className='grid grid-cols-5 gap-2'>
                    {/* Preview Button */}
                    <button
                      onClick={() => handlePreviewBill(bill)}
                      className='p-2 bg-blue-100 text-blue-600 rounded-lg hover:bg-blue-200 transition-all'
                      title='Preview'
                    >
                      <svg className='w-5 h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M15 12a3 3 0 11-6 0 3 3 0 016 0z' />
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z' />
                      </svg>
                    </button>

                    {/* Edit Button */}
                    <button
                      onClick={() => handleEditBill(bill)}
                      className='p-2 bg-orange-100 text-orange-600 rounded-lg hover:bg-orange-200 transition-all'
                      title='Edit'
                    >
                      <svg className='w-5 h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z' />
                      </svg>
                    </button>

                    {/* Share Button */}
                    <button
                      onClick={() => handleShareBill(bill)}
                      className='p-2 bg-purple-100 text-purple-600 rounded-lg hover:bg-purple-200 transition-all'
                      title='Share'
                    >
                      <svg className='w-5 h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z' />
                      </svg>
                    </button>

                    {/* Download Button */}
                    <button
                      onClick={() => handleDownloadBill(bill._id, bill.billNumber)}
                      className='p-2 bg-green-100 text-green-600 rounded-lg hover:bg-green-200 transition-all'
                      title='Download'
                    >
                      <svg className='w-5 h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' />
                      </svg>
                    </button>

                    {/* Delete Button */}
                    <button
                      onClick={() => handleDeleteBill(bill._id)}
                      className='p-2 bg-red-100 text-red-600 rounded-lg hover:bg-red-200 transition-all'
                      title='Delete'
                    >
                      <svg className='w-5 h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16' />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            ))
          ) : (
            <div className='p-12'>
              <div className='text-center text-gray-400'>
                <svg className='mx-auto h-12 w-12 mb-3 text-gray-300' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' />
                </svg>
                <p className='text-sm font-semibold text-gray-600'>No bills found</p>
                <p className='text-xs text-gray-500 mt-1'>Click "Add Dealer Bill" to create your first bill</p>
              </div>
            </div>
          )}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full">
                <thead className="bg-[#eef3fc]">
                  <tr>
                    <th className="whitespace-nowrap px-3 2xl:px-4 py-4 pl-6 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Bill Number</th>
                    <th className="whitespace-nowrap px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Customer Name</th>
                    <th className="whitespace-nowrap px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Items</th>
                    <th className="whitespace-nowrap px-3 2xl:px-4 py-4 text-right text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Total Amount</th>
                    <th className="whitespace-nowrap px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Date</th>
                    <th className="whitespace-nowrap px-3 2xl:px-4 py-4 pr-6 text-center text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan="6" className="px-4 py-12 text-center">
                        <div className="inline-block h-12 w-12 animate-spin rounded-full border-4 border-[#0b3fa8] border-r-transparent"></div>
                        <p className="mt-4 text-sm text-slate-400">Loading bills...</p>
                      </td>
                    </tr>
                  ) : dealerBills.length > 0 ? (
                    dealerBills.map((bill) => (
                      <tr key={bill._id} className="transition-colors hover:bg-[#f8faff]">
                        {/* Bill number */}
                        <td className="whitespace-nowrap py-4 pl-5 2xl:pl-6 pr-3 2xl:pr-4">
                          <span className="inline-flex items-center gap-2 rounded-lg bg-[#eaf0fb] px-2.5 py-1 font-mono text-sm font-bold text-[#0b3fa8] ring-1 ring-[#dbeafe]">
                            <FileText aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2.2} />
                            {bill.billNumber || 'N/A'}
                          </span>
                        </td>

                        {/* Customer name */}
                        <td className="px-3 2xl:px-4 py-4">
                          <span className="flex items-center gap-2 text-sm 2xl:text-[15px] font-bold text-ink">
                            <User aria-hidden="true" className="h-4 w-4 shrink-0 text-[#0b3fa8]" strokeWidth={2.2} />
                            {bill.customerName || 'N/A'}
                          </span>
                        </td>

                        {/* Items */}
                        <td className="px-3 2xl:px-4 py-4">
                          <div className="flex flex-wrap gap-1.5">
                            {getIncludedItems(bill.items).map((item, index) => (
                              <span key={index} className="rounded-lg bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
                                {item}
                              </span>
                            ))}
                          </div>
                        </td>

                        {/* Total amount */}
                        <td className="whitespace-nowrap px-3 2xl:px-4 py-4 text-right text-sm 2xl:text-[15px] font-bold tabular-nums text-ink">
                          ₹{bill.totalAmount ? bill.totalAmount.toLocaleString('en-IN') : '0'}
                        </td>

                        {/* Date */}
                        <td className="whitespace-nowrap px-3 2xl:px-4 py-4">
                          <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                            <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                            {bill.billDate || (bill.createdAt ? formatDate(bill.createdAt) : 'N/A')}
                          </span>
                        </td>

                        {/* Actions: preview, then a menu with the rest */}
                        <td className="whitespace-nowrap py-4 pl-3 2xl:pl-4 pr-5 2xl:pr-6">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handlePreviewBill(bill)}
                              title="Preview Bill"
                              aria-label="Preview bill"
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-[#0b3fa8] shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-[#bfdbfe] hover:bg-[#eef3fc]"
                            >
                              <Eye className="h-[18px] w-[18px]" strokeWidth={2.2} />
                            </button>
                            <RowActionsMenu
                              size="h-9 w-9"
                              actions={[
                                { key: 'edit', label: 'Edit', icon: Pencil, onClick: () => handleEditBill(bill) },
                                { key: 'share', label: 'Share', icon: Share2, onClick: () => handleShareBill(bill) },
                                { key: 'download', label: 'Download', icon: Download, onClick: () => handleDownloadBill(bill._id, bill.billNumber) },
                                { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => handleDeleteBill(bill._id), danger: true },
                              ]}
                            />
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="6" className="px-4 py-12 text-center">
                        <p className="text-sm font-semibold text-slate-600">No bills found</p>
                        <p className="mt-1 text-xs text-slate-500">Click "Add Dealer Bill" to create your first bill</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-500">
                Showing {(currentPage - 1) * itemsPerPage + 1} to {(currentPage - 1) * itemsPerPage + dealerBills.length} of {totalItems} bills
              </p>
              <nav aria-label="Pagination" className="flex items-center gap-2">
                <button type="button" onClick={() => handlePageChange(currentPage - 1)} disabled={currentPage === 1} aria-label="Previous page" className="flex h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                {pageList(currentPage, totalPages).map((n) =>
                  typeof n === 'string' ? (
                    <span key={n} className="px-1 text-slate-400">...</span>
                  ) : (
                    <button
                      key={n}
                      type="button"
                      onClick={() => n !== currentPage && handlePageChange(n)}
                      aria-current={n === currentPage ? 'page' : undefined}
                      className={`flex h-10 min-w-10 items-center justify-center rounded-xl border px-3 text-sm font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition ${n === currentPage ? 'border-[#0b3fa8] bg-[#0b3fa8] text-white shadow-lg shadow-[#0b3fa8]/25' : 'border-slate-200 bg-white text-ink hover:bg-slate-50'}`}
                    >
                      {n}
                    </button>
                  )
                )}
                <button type="button" onClick={() => handlePageChange(currentPage + 1)} disabled={currentPage === totalPages} aria-label="Next page" className="flex h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </nav>
            </div>
          )}
        </main>
      </div>

      {/* Popups sit outside the page background so they cover the sidebar, as before */}
        {/* Add Modal */}
        {isAddModalOpen && (
          <AddDealerBillModal
            isOpen={isAddModalOpen}
            onClose={() => setIsAddModalOpen(false)}
            onSuccess={() => {
              fetchDealerBills()
            }}
          />
        )}

        {/* Edit Modal */}
        {isEditModalOpen && editBill && (
          <EditDealerBillModal
            isOpen={isEditModalOpen}
            onClose={() => {
              setIsEditModalOpen(false)
              setEditBill(null)
            }}
            onSuccess={() => {
              fetchDealerBills()
            }}
            billData={editBill}
          />
        )}

        {/* Preview Modal */}
        {isPreviewOpen && previewBill && (
          <div className='fixed inset-0 bg-black/70  flex items-center justify-center z-[70] p-4'>
            <div className='popup-surface bg-white rounded-3xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden'>
              {/* Header */}
              <div className='bg-gradient-to-r from-[#0b3fa8] to-[#082f7e] px-6 py-4 text-white flex justify-between items-center'>
                <div>
                  <h2 className='text-xl font-bold'>Bill Preview - {previewBill.billNumber}</h2>
                  <p className='text-sm text-white/80 mt-1'>{previewBill.customerName}</p>
                </div>
                <button
                  onClick={() => setIsPreviewOpen(false)}
                  className='w-10 h-10 bg-white/20 hover:bg-white/30 rounded-lg flex items-center justify-center transition-all'
                >
                  <svg className='w-6 h-6' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                    <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M6 18L18 6M6 6l12 12' />
                  </svg>
                </button>
              </div>

              {/* PDF Preview */}
              <div className='p-4 bg-gray-100 overflow-auto' style={{ height: 'calc(90vh - 100px)' }}>
                {previewBill.billPdfPath ? (
                  <iframe
                    src={`${API_URL}${previewBill.billPdfPath}`}
                    className='w-full h-full rounded-lg border-2 border-gray-300'
                    title='Bill Preview'
                  />
                ) : (
                  <div className='flex items-center justify-center h-full'>
                    <div className='text-center text-gray-500'>
                      <svg className='mx-auto h-16 w-16 mb-4 text-gray-400' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' />
                      </svg>
                      <p className='text-lg font-semibold'>PDF not available</p>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer with Action Buttons */}
              <div className='px-6 py-4 bg-gray-50 border-t border-gray-200 flex gap-3'>
                <button
                  onClick={() => handleDownloadBill(previewBill._id, previewBill.billNumber)}
                  className='flex-1 px-6 py-3 bg-[#0b3fa8] hover:bg-[#082f7e] text-white rounded-xl hover:shadow-lg transition-all font-semibold flex items-center justify-center gap-2'
                >
                  <svg className='w-5 h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                    <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' />
                  </svg>
                  Download PDF
                </button>
                <button
                  onClick={() => setIsPreviewOpen(false)}
                  className='px-6 py-3 bg-gray-200 text-gray-700 rounded-xl hover:bg-gray-300 transition-all font-semibold'
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
    </>
  )
}

export default DealerBill
