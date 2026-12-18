import { useState, useMemo, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { ArrowDown, ArrowUp, BadgeCheck, CalendarDays, CarFront, ChevronDown, ChevronLeft, ChevronRight, Clock, Eye, FileText, Hourglass, IndianRupee, ListFilter, MessageCircle, Pencil, Phone, Plus, Trash2, TrendingUp, User, X, Search } from 'lucide-react'
import QuickDLApplicationForm from './components/QuickDLApplicationForm'
import ApplicationDetailModal from './components/ApplicationDetailModal'
import MobileCardView from '../../components/MobileCardView'
import LicenseClassFilter from '../../components/LicenseClassFilter'
import { PageWaves } from '../../components/Waves'
import { usePageAlerts } from '../../layout/notificationsContext'
import RowActionsMenu from '../../components/RowActionsMenu'
import { navSections } from '../../layout/navConfig'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

// Application types: the page's existing filter, also shown in the header dropdown
const APPLICATION_TYPES = [
  { value: 'All', label: 'All Types' },
  { value: 'New DL', label: 'New DL' },
  { value: 'DL Renewal', label: 'DL Renewal' },
]

// Page numbers to show: all when few, else first, last and two around the current page, with gaps
const pageList = (current, total) => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  const set = new Set([1, total, current - 1, current, current + 1].filter((n) => n >= 1 && n <= total))
  const pages = [...set].sort((a, b) => a - b)
  return pages.flatMap((n, i) => (i && n - pages[i - 1] > 1 ? ['gap-' + n, n] : [n]))
}

const inr = (n) => `₹${(n || 0).toLocaleString('en-IN')}`

// The sidebar's own Driving Licence icon, so the heading shows the same logo
const DrivingLicenceIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/driving').icon

const DrivingLicence = () => {
  const [applications, setApplications] = useState([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [isEditFormOpen, setIsEditFormOpen] = useState(false)
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)
  const [selectedApplication, setSelectedApplication] = useState(null)
  const [typeFilter, setTypeFilter] = useState('All')
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('All')
  const [llEligibleForDLFilter, setLlEligibleForDLFilter] = useState('All')
  const [llExpiryFilter, setLlExpiryFilter] = useState('All')
  const [showFilterPanel, setShowFilterPanel] = useState(false)
  const [applicationTypeFilter, setApplicationTypeFilter] = useState('All')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [llExpiringCount, setLlExpiringCount] = useState(0)
  const [llEligibleForDLCount, setLlEligibleForDLCount] = useState(0)
  const [pendingPaymentCount, setPendingPaymentCount] = useState(0)
  const [totalPendingAmount, setTotalPendingAmount] = useState(0)
  const [profitTotal, setProfitTotal] = useState(0)
  const [pagination, setPagination] = useState({
    currentPage: 1,
    totalPages: 1,
    totalRecords: 0,
    limit: 20
  })

  // Fetch applications from backend
  useEffect(() => {
    fetchApplications(1)
  }, [searchQuery, typeFilter, paymentStatusFilter, llEligibleForDLFilter, llExpiryFilter, applicationTypeFilter, dateFrom, dateTo])

  // Fetch statistics on component mount and when date filter changes
  useEffect(() => {
    fetchStatistics()
  }, [dateFrom, dateTo])

  const fetchStatistics = async () => {
    try {
      const params = {}
      if (dateFrom) params.dateFrom = dateFrom
      if (dateTo) params.dateTo = dateTo
      const response = await axios.get(`${API_URL}/api/driving-licenses/statistics`, {
        params,
        withCredentials: true
      })
      if (response.data.success) {
        const data = response.data.data
        setLlExpiringCount(data.llExpiringCount || 0)
        setLlEligibleForDLCount(data.llEligibleForDLCount || 0)
        setProfitTotal(data.profitTotal || 0)
        setPendingPaymentCount(data.pendingPaymentCount || 0)
        setTotalPendingAmount(data.pendingPaymentAmount || 0)
      }
    } catch (error) {
      console.error('Error fetching statistics:', error)
      setProfitTotal(0)
      setLlExpiringCount(0)
      setLlEligibleForDLCount(0)
      setPendingPaymentCount(0)
      setTotalPendingAmount(0)
    }
  }

  const fetchApplications = async (page = pagination.currentPage) => {
    try {
      setLoading(true)
      const params = {
        page,
        limit: pagination.limit
      }

      if (searchQuery) params.search = searchQuery
      if (typeFilter !== 'All') params.licenseClass = typeFilter
      if (paymentStatusFilter !== 'All') params.paymentStatus = paymentStatusFilter
      if (applicationTypeFilter !== 'All') params.applicationType = applicationTypeFilter
      if (dateFrom) params.dateFrom = dateFrom
      if (dateTo) params.dateTo = dateTo
      if (llEligibleForDLFilter !== 'All') params.llEligibleForDL = 'true'
      if (llExpiryFilter !== 'All') params.llExpiringSoon = llExpiryFilter

      const response = await axios.get(`${API_URL}/api/driving-licenses`, { params, withCredentials: true })

      const transformedData = (response.data.data || []).map(app => {

        // Safely handle date
        let formattedDate = '-'
        try {
          if (app.createdAt) {
            const d = new Date(app.createdAt);
            const day = String(d.getDate()).padStart(2, '0');
            const month = String(d.getMonth() + 1).padStart(2, '0');
            const year = d.getFullYear();
            formattedDate = `${day}-${month}-${year}`;
          }
        } catch (err) {
          console.error('Date parsing error:', err)
        }

        // Format license issue date (prioritize new field, fallback to old field)
        let formattedIssueDate = '-'
        try {
          const issueDate = app.LicenseIssueDate || app.drivingLicenseIssueDate
          if (issueDate) {
            const d = new Date(issueDate);
            if (!isNaN(d.getTime())) {
              const day = String(d.getDate()).padStart(2, '0');
              const month = String(d.getMonth() + 1).padStart(2, '0');
              const year = d.getFullYear();
              formattedIssueDate = `${day}-${month}-${year}`;
            }
          }
        } catch (err) {
          console.error('Issue date parsing error:', err)
        }

        // Format license expiry date (prioritize new field, fallback to old field)
        let formattedExpiryDate = '-'
        try {
          const expiryDate = app.LicenseExpiryDate || app.drivingLicenseExpiryDate
          if (expiryDate) {
            const d = new Date(expiryDate);
            if (!isNaN(d.getTime())) {
              const day = String(d.getDate()).padStart(2, '0');
              const month = String(d.getMonth() + 1).padStart(2, '0');
              const year = d.getFullYear();
              formattedExpiryDate = `${day}-${month}-${year}`;
            }
          }
        } catch (err) {
          console.error('Expiry date parsing error:', err)
        }

        return {
          id: app._id,
          name: app.name || '-',
          type: app.licenseClass || '-',
          date: app.date || '-',
          licenseNumber: app.LicenseNumber || app.drivingLicenseNumber || '-',
          issueDate: formattedIssueDate,
          expiryDate: formattedExpiryDate,
          licenseClass: app.licenseClass || '-',
          totalAmount: app.totalAmount || 0,
          paidAmount: app.paidAmount || 0,
          balanceAmount: app.balanceAmount || 0,
          profit: app.profit || 0,
          mobile: app.mobileNumber || '-',
          email: app.email || '-',
          fullData: app
        }
      })

      setApplications(transformedData)

      // Update pagination state
      if (response.data.pagination) {
        setPagination({
          currentPage: response.data.pagination.currentPage,
          totalPages: response.data.pagination.totalPages,
          totalRecords: response.data.pagination.totalItems,
          limit: pagination.limit
        })
      }
    } catch (error) {
      console.error('Error fetching applications:', error)
      toast.error('Failed to fetch applications. Please try again.', { autoClose: 700 })
      setApplications([])
      setPagination({
        currentPage: 1,
        totalPages: 1,
        totalRecords: 0,
        limit: pagination.limit
      })
    } finally {
      setLoading(false)
    }
  }


  // No client-side LL expiry filtering needed — handled server-side via llExpiringSoon param
  const currentApplications = useMemo(() => applications, [applications])

  // Helper: get days until a Date object expires (returns null if invalid)
  const getDaysUntilExpiry = (isoDateStr) => {
    if (!isoDateStr) return null
    try {
      const expiry = new Date(isoDateStr)
      if (isNaN(expiry.getTime())) return null
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      expiry.setHours(0, 0, 0, 0)
      return Math.ceil((expiry - today) / (1000 * 60 * 60 * 24))
    } catch { return null }
  }

  // Helper: render a days-remaining urgency badge — only shown when within 30 days
  const renderDaysBadge = (days) => {
    if (days === null || days < 0 || days > 30) return null
    let bg, text
    if (days <= 7) { bg = 'bg-red-500'; text = 'text-white' }
    else if (days <= 15) { bg = 'bg-orange-400'; text = 'text-white' }
    else { bg = 'bg-yellow-400'; text = 'text-gray-900' }
    return (
      <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-bold ${bg} ${text} whitespace-nowrap`}>
        <svg className='w-2.5 h-2.5' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2.5} d='M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' /></svg>
        {days === 0 ? 'Expires Today!' : `${days} days left`}
      </span>
    )
  }

  // Count active filters (excluding search and stat-card filters)
  const activeFilterCount = useMemo(() => {
    let count = 0
    if (typeFilter !== 'All') count++
    if (paymentStatusFilter !== 'All') count++
    if (applicationTypeFilter !== 'All') count++
    if (dateFrom || dateTo) count++
    return count
  }, [typeFilter, paymentStatusFilter, applicationTypeFilter, dateFrom, dateTo])

  // Calculate statistics
  const stats = useMemo(() => {
    const total = pagination.totalRecords

    // Use the fetched counts instead of calculating from current page
    const llEligibleForDL = llEligibleForDLCount
    const llExpiringSoon = llExpiringCount

    return {
      total,
      llEligibleForDL,
      llExpiringSoon,
      totalPending: totalPendingAmount,
      pendingCount: pendingPaymentCount,
      profit: profitTotal
    }
  }, [pagination.totalRecords, llEligibleForDLCount, llExpiringCount, totalPendingAmount, pendingPaymentCount, profitTotal])

  // Page change handler
  const handlePageChange = (newPage) => {
    fetchApplications(newPage)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleViewDetails = (app) => {
    setSelectedApplication(app)
    setIsDetailModalOpen(true)
  }

  const handleEdit = (app) => {
    setSelectedApplication(app)
    setIsEditFormOpen(true)
  }

  const handleDelete = async (app) => {
    // Show confirmation dialog
    const confirmDelete = window.confirm(
      `Are you sure you want to delete this driving license application?\n\n` +
      `License Number: ${app.licenseNumber || 'N/A'}\n` +
      `Name: ${app.name}\n` +
      `License Class: ${app.licenseClass}\n\n` +
      `This action cannot be undone.`
    )

    if (!confirmDelete) {
      return
    }

    try {
      const response = await axios.delete(`${API_URL}/api/driving-licenses/${app.id}`, { withCredentials: true })

      if (response.data.success) {
        toast.success('Application deleted successfully!', { autoClose: 700 })
        fetchApplications() // Refresh the list
        fetchStatistics() // Refresh the statistics
      }
    } catch (error) {
      console.error('Error deleting application:', error)
      toast.error('Failed to delete application. Please try again.', { autoClose: 700 })
    }
  }

  // Mark driving license as paid
  // Helper function to open WhatsApp with custom message (expiring only)
  const handleWhatsAppClick = (app) => {
    if (!app.mobileNumber || app.mobileNumber === 'N/A') {
      toast.error('Mobile number not available for this application', {
        position: 'top-right',
        autoClose: 3000
      });
      return;
    }

    // Format mobile number (remove spaces, dashes, etc.)
    let phoneNumber = app.mobileNumber.replace(/\D/g, '');

    // Add +91 country code if not already present
    if (!phoneNumber.startsWith('91')) {
      phoneNumber = '91' + phoneNumber;
    }

    // Create custom message for expiring licenses only
    let message = `Hello ${app.name || ''},\n\n`;

    // Check if LL is expiring
    if (app.llExpiryDate && isExpiringSoon(app.llExpiryDate)) {
      message += `Your Learner's License is expiring on ${app.llExpiryDate}.\n`;
      message += `Please renew your license at the earliest.\n\n`;
    }

    // Check if DL is expiring
    if (app.dlExpiryDate && isExpiringSoon(app.dlExpiryDate)) {
      message += `Your Driving License is expiring on ${app.dlExpiryDate}.\n`;
      message += `Please renew your license at the earliest.\n\n`;
    }

    message += `Thank you for your cooperation.`;

    // Open WhatsApp directly (not web)
    const whatsappURL = `whatsapp://send?phone=${phoneNumber}&text=${encodeURIComponent(message)}`;
    window.location.href = whatsappURL;
  };

  // Helper function to check if date is expiring soon (within 30 days)
  const isExpiringSoon = (dateStr) => {
    if (!dateStr || dateStr === 'N/A') return false;

    // Parse date string (DD-MM-YYYY format)
    const parts = dateStr.split('-');
    if (parts.length !== 3) return false;

    const expiryDate = new Date(parts[2], parts[1] - 1, parts[0]);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const daysRemaining = Math.ceil((expiryDate - today) / (1000 * 60 * 60 * 24));
    return daysRemaining <= 30 && daysRemaining >= 0;
  };

  // Determine if WhatsApp button should be shown (expiring licenses only)
  const shouldShowWhatsAppButton = (app) => {
    return (
      (app.llExpiryDate && isExpiringSoon(app.llExpiryDate)) ||
      (app.dlExpiryDate && isExpiringSoon(app.dlExpiryDate))
    );
  };

  const handleFormSubmit = async (formData) => {
    try {
      // Helper function to convert DD-MM-YYYY to ISO date format
      const convertDateToISO = (dateStr) => {
        if (!dateStr) return null
        const [day, month, year] = dateStr.split('-')
        return `${year}-${month}-${day}` // Convert to YYYY-MM-DD format
      }

      // Transform form data to match backend schema
      const applicationData = {
        name: formData.name,
        dateOfBirth: convertDateToISO(formData.dateOfBirth),
        gender: formData.gender,
        fatherName: formData.fatherName,
        mobileNumber: formData.mobileNumber,
        email: formData.email,
        address: formData.address,
        city: formData.city,
        state: formData.state,
        pincode: formData.pincode,
        date: formData.date,
        licenseClass: formData.licenseClass,
        licenseNumber: formData.licenseNumber,
        licenseIssueDate: formData.licenseIssueDate,
        licenseExpiryDate: formData.licenseExpiryDate,
        learningLicenseApplicationNumber: formData.learningLicenseApplicationNumber,
        learningLicenseNumber: formData.learningLicenseNumber,
        learningLicenseIssueDate: formData.learningLicenseIssueDate,
        learningLicenseExpiryDate: formData.learningLicenseExpiryDate,
        panNumber: formData.panNumber,
        emergencyContact: formData.emergencyContact,
        emergencyRelation: formData.emergencyRelation,
        totalAmount: parseFloat(formData.totalAmount) || 0,
        paidAmount: parseFloat(formData.paidAmount) || 0,
        balanceAmount: parseFloat(formData.balanceAmount) || 0,
        profit: parseFloat(formData.profit) || 0,
        expenseBreakup: formData.expenseBreakup || [],
        applicationStatus: 'pending',
        documents: formData.documents
      }

      const response = await axios.post(`${API_URL}/api/driving-licenses`, applicationData, { withCredentials: true })

      if (response.data.success) {
        toast.success('Application submitted successfully!', { autoClose: 700 })
        fetchApplications() // Refresh the list
        fetchStatistics() // Refresh the statistics
      }
    } catch (error) {
      console.error('Error submitting application:', error)
      toast.error(error.response?.data?.message || 'Failed to submit application. Please try again.', { autoClose: 700 })
    }
  }

  const handleEditSubmit = async (formData) => {
    try {
      // Helper function to convert DD-MM-YYYY to ISO date format
      const convertDateToISO = (dateStr) => {
        if (!dateStr) return null
        const [day, month, year] = dateStr.split('-')
        return `${year}-${month}-${day}` // Convert to YYYY-MM-DD format
      }

      // Transform form data to match backend schema
      const applicationData = {
        name: formData.name,
        dateOfBirth: convertDateToISO(formData.dateOfBirth),
        gender: formData.gender,
        fatherName: formData.fatherName,
        mobileNumber: formData.mobileNumber,
        email: formData.email,
        address: formData.address,
        city: formData.city,
        state: formData.state,
        pincode: formData.pincode,
        date: formData.date,
        licenseClass: formData.licenseClass,
        licenseNumber: formData.licenseNumber,
        licenseIssueDate: formData.licenseIssueDate,
        licenseExpiryDate: formData.licenseExpiryDate,
        learningLicenseApplicationNumber: formData.learningLicenseApplicationNumber,
        learningLicenseNumber: formData.learningLicenseNumber,
        learningLicenseIssueDate: formData.learningLicenseIssueDate,
        learningLicenseExpiryDate: formData.learningLicenseExpiryDate,
        drivingLicenseNumber: formData.drivingLicenseNumber,
        drivingLicenseIssueDate: convertDateToISO(formData.drivingLicenseIssueDate),
        drivingLicenseExpiryDate: convertDateToISO(formData.drivingLicenseExpiryDate),
        panNumber: formData.panNumber,
        emergencyContact: formData.emergencyContact,
        emergencyRelation: formData.emergencyRelation,
        totalAmount: parseFloat(formData.totalAmount) || 0,
        paidAmount: parseFloat(formData.paidAmount) || 0,
        balanceAmount: parseFloat(formData.balanceAmount) || 0,
        profit: parseFloat(formData.profit) || 0,
        expenseBreakup: formData.expenseBreakup || [],
        applicationStatus: formData.applicationStatus,
        notes: formData.notes,
        documents: formData.documents
      }

      const response = await axios.put(`${API_URL}/api/driving-licenses/${selectedApplication.id}`, applicationData, { withCredentials: true })

      if (response.data.success) {
        toast.success('Application updated successfully!', { autoClose: 700 })
        setIsEditFormOpen(false)
        fetchApplications() // Refresh the list
        fetchStatistics() // Refresh the statistics
      }
    } catch (error) {
      console.error('Error updating application:', error)
      toast.error(error.response?.data?.message || 'Failed to update application. Please try again.', { autoClose: 700 })
    }
  }

  // Summary cards: the page's existing figures and card filters
  const resetCardFilters = () => {
    setPaymentStatusFilter('All')
    setLlEligibleForDLFilter('All')
    setLlExpiryFilter('All')
  }
  const summaryCards = [
    { key: 'all', title: 'Total Applications', value: stats.total, icon: DrivingLicenceIcon, box: 'bg-blue-100 text-brand',
      active: paymentStatusFilter === 'All' && llEligibleForDLFilter === 'All' && llExpiryFilter === 'All',
      onClick: resetCardFilters },
    { key: 'profit', title: 'Total Profit', value: inr(stats.profit), icon: TrendingUp, box: 'bg-emerald-100 text-emerald-600' },
    { key: 'eligible', title: 'Eligible for DL', value: stats.llEligibleForDL, sub: 'LL completed 30 days', icon: BadgeCheck, box: 'bg-gradient-to-br from-violet-500 to-violet-600 text-white shadow-md shadow-violet-500/25',
      active: llEligibleForDLFilter === 'eligible',
      onClick: () => {
        if (llEligibleForDLFilter === 'eligible') {
          setLlEligibleForDLFilter('All')
        } else {
          setLlEligibleForDLFilter('eligible')
          setLlExpiryFilter('All')
          setPaymentStatusFilter('All')
        }
      } },
    { key: 'llExpiring', title: 'LL Expiring Soon', value: stats.llExpiringSoon, sub: 'Within 30 days', icon: Hourglass, box: 'bg-orange-100 text-orange-600',
      active: llExpiryFilter === '30',
      onClick: () => {
        if (llExpiryFilter === '30') {
          setLlExpiryFilter('All')
        } else {
          setLlExpiryFilter('30')
          setLlEligibleForDLFilter('All')
          setPaymentStatusFilter('All')
        }
      } },
    { key: 'pending', title: 'Pending Payment', value: stats.pendingCount, amount: inr(stats.totalPending), icon: IndianRupee, box: 'bg-rose-100 text-rose-600',
      active: paymentStatusFilter === 'Pending',
      onClick: () => {
        if (paymentStatusFilter === 'Pending') {
          setPaymentStatusFilter('All')
        } else {
          setPaymentStatusFilter('Pending')
          setLlEligibleForDLFilter('All')
          setLlExpiryFilter('All')
        }
      } },
  ]

  const anyFilterActive = typeFilter !== 'All' || searchQuery || paymentStatusFilter !== 'All' || applicationTypeFilter !== 'All' || dateFrom || dateTo || llEligibleForDLFilter !== 'All' || llExpiryFilter !== 'All'
  const panelField = 'w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/10'
  const panelLabel = 'mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-500'
  const llDate = (iso) => {
    if (!iso) return null
    const d = new Date(iso)
    if (isNaN(d.getTime())) return null
    return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`
  }

  // Bell alerts, shown by the sidebar's Notifications button
  const pageAlerts = [
    stats.llExpiringSoon > 0 && { id: `dl-ll-expiring-${stats.llExpiringSoon}`, icon: Clock, title: `${stats.llExpiringSoon} learning licence${stats.llExpiringSoon === 1 ? '' : 's'} expiring soon`, text: 'Within the next 30 days', onClick: () => { setLlExpiryFilter('30'); setLlEligibleForDLFilter('All'); setPaymentStatusFilter('All') } },
    stats.pendingCount > 0 && { id: `dl-pending-${stats.pendingCount}`, icon: IndianRupee, tone: 'danger', title: `${stats.pendingCount} application${stats.pendingCount === 1 ? '' : 's'} with pending payment`, text: `${inr(stats.totalPending)} to collect`, onClick: () => { setPaymentStatusFilter('Pending'); setLlEligibleForDLFilter('All'); setLlExpiryFilter('All') } },
  ].filter(Boolean);
  usePageAlerts(pageAlerts, 'drivingLicence', 'count');

  return (
    <>
      <div className="relative isolate min-h-screen bg-canvas">
        {/* Same waves and navbar band as National Permit, in soft blue */}
        <PageWaves palette="sky" />
        <main className="mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8">

          {/* Page heading */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <span className="relative flex h-[60px] w-[60px] shrink-0 items-center justify-center sm:h-16 sm:w-16">
                <svg viewBox="0 0 64 64" aria-hidden="true" className="absolute inset-0 h-full w-full drop-shadow-[0_8px_14px_rgba(11,63,168,0.25)]">
                  <defs>
                    <linearGradient id="dlHex" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#0b3fa8" />
                      <stop offset="1" stopColor="#082f7e" />
                    </linearGradient>
                  </defs>
                  <path d="M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z" fill="url(#dlHex)" />
                </svg>
                <DrivingLicenceIcon className="relative h-7 w-7 text-white sm:h-8 sm:w-8" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">Driving Licence Records</h1>
                <p className="mt-0.5 text-sm text-slate-500 sm:text-[17px]">Manage and track driving licence applications</p>
              </div>
            </div>
            {/* Header dropdown: the page's existing application type filter */}
            <label className="relative flex h-11 shrink-0 items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white pl-3.5 pr-3 text-[15px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_-8px_rgba(15,23,42,0.2)] transition hover:border-slate-300 focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10">
              <CalendarDays aria-hidden="true" className="h-[18px] w-[18px] text-slate-700" />
              <span>{(APPLICATION_TYPES.find((v) => v.value === applicationTypeFilter) || APPLICATION_TYPES[0]).label}</span>
              <ChevronDown aria-hidden="true" className="h-4 w-4 text-slate-400" />
              <select
                aria-label="Application type"
                value={applicationTypeFilter}
                onChange={(e) => setApplicationTypeFilter(e.target.value)}
                className="absolute inset-0 cursor-pointer opacity-0"
              >
                {APPLICATION_TYPES.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
              </select>
            </label>
          </div>

          {/* Summary cards: National Permit card design on a soft blue gradient; click one to filter the table */}
          <div className="mb-5 grid grid-cols-1 gap-3 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-3 min-[1340px]:grid-cols-5">
            {summaryCards.map((c) => {
              const Icon = c.icon
              const Tag = c.onClick ? 'button' : 'div'
              return (
                <Tag
                  key={c.key}
                  {...(c.onClick ? { type: 'button', onClick: c.onClick, 'aria-pressed': c.active } : {})}
                  className={`group relative flex h-full min-h-[86px] items-center gap-3 overflow-hidden rounded-2xl border border-blue-100 bg-gradient-to-br from-[#f7faff] via-[#eef4ff] to-[#e3edfd] px-3.5 py-3 text-left min-[1340px]:gap-2.5 min-[1340px]:px-3 2xl:gap-3 2xl:px-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)] transition duration-200 ${c.active ? 'ring-2 ring-brand ring-offset-2 ring-offset-canvas' : c.onClick ? 'hover:-translate-y-px hover:shadow-[0_10px_24px_-14px_rgba(15,23,42,0.35)]' : ''}`}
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
                    {c.sub && <span className="mt-0.5 block whitespace-nowrap text-[11px] text-slate-500">{c.sub}</span>}
                  </span>
                </Tag>
              )
            })}
          </div>

          {/* Applications Table (National Permit card and toolbar) */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]">
            {/* New application, filters and clear */}
            <div className="border-b border-slate-100 bg-white px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Search (was in the top bar) */}
                <label className="group relative flex h-10 w-full min-w-0 items-center rounded-[11px] border border-[#c3d3f0] bg-[#eef3fb] shadow-[inset_0_1px_2px_rgba(11,63,168,0.06)] transition duration-150 hover:border-[#a9c0ea] hover:bg-[#e8eefa] focus-within:border-brand focus-within:bg-[#e6eefc] focus-within:ring-4 focus-within:ring-brand/15 sm:w-auto sm:min-w-[220px] sm:max-w-[400px] sm:flex-1">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 h-4 w-4 text-brand transition group-hover:text-brand-dark group-focus-within:text-brand-dark" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by DL number or name..."
                    aria-label="Search by DL number or name"
                    className="h-full w-full min-w-0 rounded-[11px] bg-transparent pl-10 pr-3 text-[13px] font-medium text-ink placeholder:font-normal placeholder:text-slate-600 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
                  />
                </label>

                {/* New Application (primary) */}
                <button
                  type="button"
                  onClick={() => setIsFormOpen(true)}
                  className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] bg-brand px-4 text-[13px] font-medium text-white shadow-lg shadow-brand/25 transition duration-150 hover:-translate-y-px hover:bg-brand-dark focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/10"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.4} />
                  New Application
                </button>

                {/* Filter Button with Dropdown: the page's existing filters, applied as you change them */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowFilterPanel(!showFilterPanel)}
                    aria-expanded={showFilterPanel}
                    className={`flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] border px-3.5 text-[13px] font-medium shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition duration-150 hover:border-slate-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/10 ${
                      activeFilterCount > 0 ? 'border-blue-200 bg-brand-soft text-brand' : 'border-slate-200 bg-white text-ink hover:bg-slate-50'
                    }`}
                  >
                    <ListFilter className="h-4 w-4" strokeWidth={2.1} />
                    Filters
                    {activeFilterCount > 0 && (
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold text-white">{activeFilterCount}</span>
                    )}
                    <ChevronDown className={`h-4 w-4 text-slate-400 transition ${showFilterPanel ? 'rotate-180' : ''}`} />
                  </button>

                  {showFilterPanel && (
                    <>
                      <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" onClick={() => setShowFilterPanel(false)}></div>
                      <div className="popup-surface absolute left-0 z-50 mt-2 w-[min(20rem,calc(100vw-2.5rem))] space-y-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_16px_32px_-12px_rgba(15,23,42,0.25)]">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-slate-700">Filters</span>
                          <button onClick={() => setShowFilterPanel(false)} aria-label="Close filters" className="cursor-pointer rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600">
                            <X className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          {/* Date From */}
                          <div>
                            <label className={panelLabel}>Date From</label>
                            <input
                              type="date"
                              value={dateFrom ? dateFrom.split('-').reverse().join('-') : ''}
                              onChange={(e) => {
                                const val = e.target.value
                                if (!val) { setDateFrom(''); return }
                                const [y, m, d] = val.split('-')
                                setDateFrom(`${d}-${m}-${y}`)
                              }}
                              className={panelField}
                            />
                          </div>
                          {/* Date To */}
                          <div>
                            <label className={panelLabel}>Date To</label>
                            <input
                              type="date"
                              value={dateTo ? dateTo.split('-').reverse().join('-') : ''}
                              onChange={(e) => {
                                const val = e.target.value
                                if (!val) { setDateTo(''); return }
                                const [y, m, d] = val.split('-')
                                setDateTo(`${d}-${m}-${y}`)
                              }}
                              className={panelField}
                            />
                          </div>
                        </div>

                        {/* Application Type */}
                        <div>
                          <label className={panelLabel}>Application Type</label>
                          <select value={applicationTypeFilter} onChange={(e) => setApplicationTypeFilter(e.target.value)} className={panelField}>
                            {APPLICATION_TYPES.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
                          </select>
                        </div>

                        {/* License Class */}
                        <div>
                          <label className={panelLabel}>License Class</label>
                          <LicenseClassFilter value={typeFilter} onChange={setTypeFilter} className={panelField} />
                        </div>

                        {/* Payment Status */}
                        <div>
                          <label className={panelLabel}>Payment Status</label>
                          <select value={paymentStatusFilter} onChange={(e) => setPaymentStatusFilter(e.target.value)} className={panelField}>
                            <option value="All">All Status</option>
                            <option value="Paid">Paid</option>
                            <option value="Pending">Pending</option>
                          </select>
                        </div>

                        <div className="flex gap-2 border-t border-slate-100 pt-2">
                          <button
                            onClick={() => setShowFilterPanel(false)}
                            className="flex-1 cursor-pointer rounded-xl bg-brand py-2 text-xs font-bold text-white transition hover:bg-brand-dark"
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Clear: resets search and every filter (as before) */}
                {anyFilterActive && (
                  <button
                    type="button"
                    onClick={() => {
                      setTypeFilter('All')
                      setSearchQuery('')
                      setPaymentStatusFilter('All')
                      setApplicationTypeFilter('All')
                      setDateFrom('')
                      setDateTo('')
                      setShowFilterPanel(false)
                      setLlEligibleForDLFilter('All')
                      setLlExpiryFilter('All')
                    }}
                    className="flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-[11px] border border-rose-200 bg-rose-50 px-3.5 text-[13px] font-medium text-rose-600 shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition duration-150 hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-rose-500/10"
                  >
                    <X className="h-4 w-4" strokeWidth={2.2} />
                    Clear
                  </button>
                )}
              </div>

              {/* Active filters */}
              {(llEligibleForDLFilter !== 'All' || llExpiryFilter !== 'All' || typeFilter !== 'All' || paymentStatusFilter !== 'All' || applicationTypeFilter !== 'All' || dateFrom || dateTo) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {[
                    llEligibleForDLFilter !== 'All' && { key: 'eligible', label: 'Eligible for DL (LL completed 30+ days)', clear: () => setLlEligibleForDLFilter('All') },
                    llExpiryFilter !== 'All' && { key: 'llExpiry', label: `LL Expiring in ${llExpiryFilter} days`, clear: () => setLlExpiryFilter('All') },
                    typeFilter !== 'All' && { key: 'class', label: `Class: ${typeFilter}`, clear: () => setTypeFilter('All') },
                    paymentStatusFilter !== 'All' && { key: 'payment', label: `Payment: ${paymentStatusFilter}`, clear: () => setPaymentStatusFilter('All') },
                    applicationTypeFilter !== 'All' && { key: 'type', label: `Type: ${applicationTypeFilter}`, clear: () => setApplicationTypeFilter('All') },
                    (dateFrom || dateTo) && { key: 'date', label: `Date: ${dateFrom || 'Any'} - ${dateTo || 'Any'}`, clear: () => { setDateFrom(''); setDateTo('') } },
                  ].filter(Boolean).map((f) => (
                    <span key={f.key} className="inline-flex items-center gap-1.5 rounded-lg bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand ring-1 ring-blue-100">
                      <ListFilter aria-hidden="true" className="h-3.5 w-3.5" />
                      {f.label}
                      <button type="button" onClick={(e) => { e.stopPropagation(); f.clear() }} aria-label={`Remove filter ${f.label}`} className="cursor-pointer rounded-full p-0.5 transition hover:bg-blue-100">
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Loading Indicator */}
            {loading && (
              <div className="p-8 text-center">
                <div className="inline-block h-12 w-12 animate-spin rounded-full border-4 border-brand border-r-transparent"></div>
                <p className="mt-4 text-sm text-slate-400">Loading applications...</p>
              </div>
            )}

            {/* Mobile Card View */}
            <MobileCardView
              loading={loading}
              records={currentApplications}
              emptyMessage={{
                title: 'No applications found',
                description: 'Click "New Application" to add your first application',
              }}
              loadingMessage='Loading applications...'
              headerGradient='from-[#f2f6ff] via-brand-soft to-[#f7f3ff]'
              avatarGradient='from-brand to-brand-dark'
              emptyIconGradient='from-brand-soft to-[#f2f6ff]'
              emptyIconColor='text-brand'
              cardConfig={{
                header: {
                  avatar: (record) => record.name?.charAt(0) || 'A',
                  title: (record) => record.name,
                  subtitle: (record) => record.mobile,
                  subtitleIcon: (
                    <svg className='w-3 h-3 mr-1' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z' />
                    </svg>
                  ),
                },
                body: {
                  showStatus: false,
                  showPayment: false,
                  showValidity: false,
                  customFields: [
                    {
                      render: (record) => (
                        <div className='flex items-center justify-between pb-2 border-b border-gray-100'>
                          <div>
                            <p className='text-[10px] text-gray-500 font-semibold uppercase'>Date of Work</p>
                            <p className='text-xs font-bold text-gray-800 mt-1'>{record.date || '-'}</p>
                          </div>
                          <div className='text-right'>
                            <p className='text-[10px] text-gray-500 font-semibold uppercase'>License Class</p>
                            <span className='inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200 mt-1'>
                              <svg className='w-3 h-3 mr-1' fill='currentColor' viewBox='0 0 20 20'>
                                <path d='M8 16.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0zM15 16.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z' />
                                <path d='M3 4a1 1 0 00-1 1v10a1 1 0 001 1h1.05a2.5 2.5 0 014.9 0H10a1 1 0 001-1V5a1 1 0 00-1-1H3zM14 7a1 1 0 00-1 1v6.05A2.5 2.5 0 0115.95 16H17a1 1 0 001-1v-5a1 1 0 00-.293-.707l-2-2A1 1 0 0015 7h-1z' />
                              </svg>
                              {record.type}
                            </span>
                          </div>
                        </div>
                      ),
                    },
                    {
                      render: (record) => (
                        <div className='flex items-center justify-between pb-2 border-b border-gray-100'>
                          <div>
                            <p className='text-[10px] text-gray-500 font-semibold uppercase'>LL Number</p>
                            <div className='text-xs font-mono font-semibold text-gray-900 bg-gray-100 px-2 py-1 rounded-lg border border-gray-200 mt-1'>
                              {record.fullData?.learningLicenseNumber || '-'}
                            </div>
                          </div>
                        </div>
                      ),
                    },
                    {
                      render: (record) => (
                        <div className='flex items-center justify-between'>
                          <span className='text-xs text-gray-500 font-semibold uppercase'>Payment Status</span>
                          {record.balanceAmount === 0 ? (
                            <span className='inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200'>
                              <svg className='w-3 h-3 mr-1' fill='currentColor' viewBox='0 0 20 20'>
                                <path fillRule='evenodd' d='M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z' clipRule='evenodd' />
                              </svg>
                              Paid
                            </span>
                          ) : (
                            <span className='inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200'>
                              <svg className='w-3 h-3 mr-1' fill='currentColor' viewBox='0 0 20 20'>
                                <path fillRule='evenodd' d='M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z' clipRule='evenodd' />
                              </svg>
                              Pending
                            </span>
                          )}
                        </div>
                      ),
                    },
                    {
                      render: (record) => (
                        <div className='grid grid-cols-4 gap-2 pt-2 border-t border-gray-100'>
                          <div>
                            <p className='text-[10px] text-gray-500 font-semibold uppercase'>Total Amount</p>
                            <p className='text-sm font-bold text-gray-800'>₹{record.totalAmount.toLocaleString('en-IN')}</p>
                          </div>
                          <div>
                            <p className='text-[10px] text-gray-500 font-semibold uppercase'>Paid</p>
                            <p className='text-sm font-bold text-emerald-600'>₹{record.paidAmount.toLocaleString('en-IN')}</p>
                          </div>
                          <div>
                            <p className='text-[10px] text-gray-500 font-semibold uppercase'>Balance</p>
                            <p className={`text-sm font-bold ${record.balanceAmount > 0 ? 'text-orange-600' : 'text-gray-500'}`}>
                              ₹{record.balanceAmount.toLocaleString('en-IN')}
                            </p>
                          </div>
                          <div>
                            <p className='text-[10px] text-gray-500 font-semibold uppercase'>Profit</p>
                            <p className='text-sm font-bold text-amber-600'>₹{record.profit.toLocaleString('en-IN')}</p>
                          </div>
                        </div>
                      ),
                    },
                    {
                      render: (record) => (
                        <div className='grid grid-cols-2 gap-2 pt-2 border-t border-gray-100'>
                          <div>
                            <p className='text-[10px] text-gray-500 font-semibold uppercase flex items-center gap-1'>
                              <svg className='w-3 h-3 text-green-500' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' />
                              </svg>
                              LL Issue Date
                            </p>
                            <p className='text-[10px] font-semibold text-gray-700'>
                              {(() => {
                                const llIssueDate = record.fullData?.learningLicenseIssueDate;
                                if (!llIssueDate) return '-';
                                try {
                                  const d = new Date(llIssueDate);
                                  const day = String(d.getDate()).padStart(2, '0');
                                  const month = String(d.getMonth() + 1).padStart(2, '0');
                                  const year = d.getFullYear();
                                  return `${day}-${month}-${year}`;
                                } catch (e) {
                                  return '-';
                                }
                              })()}
                            </p>
                          </div>
                          <div>
                            <p className='text-[10px] text-gray-500 font-semibold uppercase flex items-center gap-1'>
                              <svg className='w-3 h-3 text-red-500' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' />
                              </svg>
                              LL Expiry Date
                            </p>
                            <div className='flex flex-col gap-1 mt-0.5'>
                              <p className='text-[10px] font-semibold text-gray-700'>
                                {(() => {
                                  const llExpiryDate = record.fullData?.learningLicenseExpiryDate;
                                  if (!llExpiryDate) return '-';
                                  try {
                                    const d = new Date(llExpiryDate);
                                    const day = String(d.getDate()).padStart(2, '0');
                                    const month = String(d.getMonth() + 1).padStart(2, '0');
                                    const year = d.getFullYear();
                                    return `${day}-${month}-${year}`;
                                  } catch (e) {
                                    return '-';
                                  }
                                })()}
                              </p>
                              {(() => {
                                const llExpiryDate = record.fullData?.learningLicenseExpiryDate;
                                const days = getDaysUntilExpiry(llExpiryDate);
                                return days !== null && days >= 0 ? renderDaysBadge(days) : null;
                              })()}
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
                  title: 'WhatsApp Reminder',
                  condition: shouldShowWhatsAppButton,
                  onClick: handleWhatsAppClick,
                  bgColor: 'bg-green-50',
                  textColor: 'text-green-600',
                  hoverBgColor: 'bg-green-100',
                  icon: (
                    <svg className='w-4 h-4' fill='currentColor' viewBox='0 0 24 24'>
                      <path d='M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z'/>
                    </svg>
                  ),
                },
                {
                  title: 'View Details',
                  onClick: handleViewDetails,
                  bgColor: 'bg-indigo-100',
                  textColor: 'text-indigo-600',
                  hoverBgColor: 'bg-indigo-200',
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
                  onClick: handleDelete,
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
                    <th className="px-3 2xl:px-4 py-4 pl-6 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Date</th>
                    <th className="px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Applicant Details</th>
                    <th className="px-3 2xl:px-4 py-4 text-center text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">License Class</th>
                    <th className="px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Learning Licence</th>
                    <th className="px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Payment Details</th>
                    <th className="px-3 2xl:px-4 py-4 pr-6 text-center text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {!loading && currentApplications.length > 0 ? (
                    currentApplications.map((app) => {
                      const llIssue = llDate(app.fullData?.learningLicenseIssueDate)
                      const llExpiry = llDate(app.fullData?.learningLicenseExpiryDate)
                      const llDays = llExpiry ? getDaysUntilExpiry(app.fullData?.learningLicenseExpiryDate) : null
                      const due = app.balanceAmount > 0
                      return (
                        <tr key={app.id} className="transition-colors hover:bg-[#f8faff]">
                          {/* Date */}
                          <td className="whitespace-nowrap py-4 pl-5 2xl:pl-6 pr-3 2xl:pr-4">
                            <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                              <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                              {app.date || '-'}
                            </span>
                          </td>

                          {/* Applicant: name and mobile */}
                          <td className="px-3 2xl:px-4 py-4">
                            <div className="space-y-1">
                              <span className="flex items-center gap-2 text-sm 2xl:text-[15px] font-bold text-ink">
                                <User aria-hidden="true" className="h-4 w-4 shrink-0 text-brand" strokeWidth={2.4} />
                                {app.name}
                              </span>
                              <span className="flex items-center gap-2 text-sm text-slate-600">
                                <Phone aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                                {app.mobile}
                              </span>
                            </div>
                          </td>

                          {/* License Class */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4 text-center">
                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1 text-xs 2xl:text-[13px] font-semibold text-brand ring-1 ring-blue-100">
                              <CarFront aria-hidden="true" className="h-3.5 w-3.5" />
                              {app.type}
                            </span>
                          </td>

                          {/* Learning licence: number, issue (green) and expiry (red) dates */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4">
                            <div className="inline-flex flex-col gap-1.5">
                              <span className="flex items-center gap-2 font-mono text-sm font-semibold text-slate-700">
                                <FileText aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                                {app.fullData?.learningLicenseNumber || '-'}
                              </span>
                              {llIssue && (
                                <span title="LL issue date" className="inline-flex w-max items-center gap-1.5 rounded-lg bg-emerald-50 px-2 2xl:px-2.5 py-1 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-100">
                                  <ArrowUp aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
                                  {llIssue}
                                </span>
                              )}
                              {llExpiry && (
                                <span className="flex items-center gap-1.5">
                                  <span title="LL expiry date" className="inline-flex w-max items-center gap-1.5 rounded-lg bg-rose-50 px-2 2xl:px-2.5 py-1 text-sm font-semibold text-rose-700 ring-1 ring-rose-100">
                                    <ArrowDown aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
                                    {llExpiry}
                                  </span>
                                  {llDays !== null && llDays >= 0 && renderDaysBadge(llDays)}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Payment details: total, paid, balance and profit, one per line */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4">
                            <dl className="grid w-max grid-cols-[auto_auto] items-baseline gap-x-3 gap-y-1">
                              <dt className="text-xs text-slate-500">Total Amount</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-bold tabular-nums text-ink">{inr(app.totalAmount)}</dd>
                              <dt className="text-xs text-slate-500">Paid</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-semibold tabular-nums text-emerald-600">{inr(app.paidAmount)}</dd>
                              <dt className="text-xs text-slate-500">Balance</dt>
                              <dd className={`text-right text-sm 2xl:text-[15px] font-semibold tabular-nums ${due ? 'text-rose-600' : 'text-slate-500'}`}>{inr(app.balanceAmount)}</dd>
                              <dt className="text-xs text-slate-500">Profit</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-semibold tabular-nums text-amber-600">{inr(app.profit)}</dd>
                            </dl>
                          </td>

                          {/* Actions: view, then a menu with the application's other actions */}
                          <td className="whitespace-nowrap py-4 pl-3 2xl:pl-4 pr-5 2xl:pr-6">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleViewDetails(app)}
                                title="View Details"
                                aria-label="View application details"
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-brand shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-blue-200 hover:bg-brand-soft"
                              >
                                <Eye className="h-[18px] w-[18px]" strokeWidth={2.2} />
                              </button>
                              <RowActionsMenu
                                size="h-9 w-9"
                                actions={[
                                  shouldShowWhatsAppButton(app) && { key: 'whatsapp', label: 'WhatsApp Reminder', icon: MessageCircle, onClick: () => handleWhatsAppClick(app) },
                                  { key: 'edit', label: 'Edit', icon: Pencil, onClick: () => handleEdit(app) },
                                  { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => handleDelete(app), danger: true },
                                ].filter(Boolean)}
                              />
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  ) : !loading ? (
                    <tr>
                      <td colSpan="6" className="px-4 py-12 text-center">
                        <p className="text-sm font-semibold text-slate-600">No applications found</p>
                        <p className="mt-1 text-xs text-slate-500">{anyFilterActive ? 'Try a different search or filter.' : 'Click "New Application" to add your first application.'}</p>
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          {!loading && currentApplications.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-500">
                Showing {(pagination.currentPage - 1) * pagination.limit + 1} to {(pagination.currentPage - 1) * pagination.limit + currentApplications.length} of {pagination.totalRecords} records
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

      {/* Quick DL Application Form */}
      {isFormOpen && (
        <QuickDLApplicationForm
          isOpen={isFormOpen}
          onClose={() => {
            setIsFormOpen(false)
            fetchApplications()
            fetchStatistics()
          }}
        />
      )}

      {/* Edit DL Application Form - uses same unified form */}
      {isEditFormOpen && (
        <QuickDLApplicationForm
          isOpen={isEditFormOpen}
          onClose={() => {
            setIsEditFormOpen(false)
            fetchApplications()
            fetchStatistics()
          }}
          application={selectedApplication}
        />
      )}

      {/* Application Detail Modal */}
      {isDetailModalOpen && (
        <ApplicationDetailModal
          isOpen={isDetailModalOpen}
          onClose={() => setIsDetailModalOpen(false)}
          application={selectedApplication}
        />
      )}
    </>
  )
}

export default DrivingLicence
