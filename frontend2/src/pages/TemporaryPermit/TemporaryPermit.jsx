import { useState, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { ArrowDown, ArrowUp, CalendarDays, CarFront, ChartPie, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, Clock, Download, Eye, FileText, Hourglass, IndianRupee, ListFilter, MessageCircle, Paperclip, Pencil, Phone, Plus, ShieldAlert, Trash2, Truck, User, X, Search } from 'lucide-react'
import * as XLSX from 'xlsx'
import IssueTemporaryPermitModal from './components/IssueTemporaryPermitModal'
import { replacePaymentsForWork } from '../../utils/paymentReceivedApi'
import { replaceExpensesForWork } from '../../utils/expenseBreakdownApi'
import EditTemporaryPermitModal from './components/EditTemporaryPermitModal'
import MobileCardView from '../../components/MobileCardView'
import { PageWaves } from '../../components/Waves'
import { usePageAlerts } from '../../layout/notificationsContext'
import RowActionsMenu from '../../components/RowActionsMenu'
import { navSections } from '../../layout/navConfig'
import { getStatusColor, getStatusText } from '../../utils/statusUtils'
import { getVehicleNumberParts } from '../../utils/vehicleNoCheck'

const API_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000"

// Header dropdown: the page's existing status filters for expiry
const EXPIRY_VIEWS = [
  { value: 'all', label: 'All Permits' },
  { value: 'expiring_soon', label: 'Expiring Soon' },
  { value: 'expired', label: 'Expired' },
]

// Status choices in the Filters panel; the same filters (and API endpoints) as the summary cards
const STATUS_FILTERS = [
  { value: 'all', label: 'All Permits' },
  { value: 'expiring_soon', label: 'Expiring Soon' },
  { value: 'expired', label: 'Expired' },
  { value: 'pending', label: 'Pending Payment' },
]

// Status pill with a dot, in the Order Book colours: Active green, Expiring Soon orange, Expired rose
const STATUS_PILL = {
  active: { cls: 'bg-emerald-50 text-emerald-700 ring-emerald-100', dot: 'bg-emerald-500' },
  expiring_soon: { cls: 'bg-orange-50 text-orange-600 ring-orange-100', dot: 'bg-orange-500' },
  expired: { cls: 'bg-rose-50 text-rose-700 ring-rose-100', dot: 'bg-rose-600' },
}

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

// The sidebar's own Temporary Permit icon, so the heading shows the same logo
const TemporaryPermitIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/temporary-permit').icon

const TemporaryPermit = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [permits, setPermits] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPermit, setSelectedPermit] = useState(null);
  const [showIssuePermitModal, setShowIssuePermitModal] = useState(false);
  const [showEditPermitModal, setShowEditPermitModal] = useState(false);
  const [editingPermit, setEditingPermit] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all"); // 'all', 'active', 'expiring_soon', 'expired', 'pending'
  const [showFilters, setShowFilters] = useState(false);
  const [draftStatus, setDraftStatus] = useState("all");
  const [pagination, setPagination] = useState({
    currentPage: 1,
    totalPages: 1,
    totalRecords: 0,
    limit: 20,
  });
  const [statistics, setStatistics] = useState({
    total: 0,
    active: 0,
    expiringSoon: 0,
    expired: 0,
    pendingPaymentCount: 0,
    pendingPaymentAmount: 0,
  });

  // Fetch temporary permit statistics from API
  const fetchStatistics = async () => {
    try {
      const response = await axios.get(
        `${API_URL}/api/temporary-permits/statistics`,
        { withCredentials: true }
      );
      if (response.data.success) {
        setStatistics({
          total: response.data.data.permits.total,
          active: response.data.data.permits.active,
          expiringSoon: response.data.data.permits.expiringSoon,
          expired: response.data.data.permits.expired,
          pendingPaymentCount: response.data.data.pendingPaymentCount,
          pendingPaymentAmount: response.data.data.pendingPaymentAmount,
        });
      }
    } catch (error) {
      console.error("Error fetching temporary permit statistics:", error);
    }
  };

  const handleExportExcel = async () => {
    try {
      const params = {
        ...(statusFilter !== "all" ? { status: statusFilter } : {}),
        ...(searchQuery ? { search: searchQuery } : {}),
      };

      const response = await axios.get(`${API_URL}/api/temporary-permits/export`, {
        params,
        withCredentials: true,
      });

      if (!response.data.success) {
        toast.error("Failed to export temporary permits", { position: "top-right", autoClose: 3000 });
        return;
      }

      const data = response.data.data;

      if (!data || data.length === 0) {
        toast.info("No temporary permits to export", { position: "top-right", autoClose: 3000 });
        return;
      }

      const mappedData = data.map((item) => ({
        "Permit Number": item.permitNumber,
        "Permit Holder": item.permitHolder,
        "Vehicle Number": item.vehicleNumber,
        "Vehicle Type": item.vehicleType === "CV" ? "Commercial Vehicle" : "Passenger Vehicle",
        "Mobile Number": item.mobileNumber,
        "Valid From": item.validFrom,
        "Valid To": item.validTo,
        "Total Fee": item.totalFee || 0,
        "Paid": item.paid || 0,
        "Balance": item.balance || 0,
        "Status": item.status,
        "Notes": item.notes || "",
      }));

      const worksheet = XLSX.utils.json_to_sheet(mappedData);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "TemporaryPermit");
      XLSX.writeFile(workbook, `TemporaryPermit_${new Date().toISOString().split("T")[0]}.xlsx`);

      toast.success(`Exported ${data.length} temporary permits`, { position: "top-right", autoClose: 3000 });
    } catch (error) {
      console.error("Error exporting temporary permits:", error);
      toast.error("Failed to export temporary permits", { position: "top-right", autoClose: 3000 });
    }
  };

  // Fetch permits from backend on component mount and when filters change
  useEffect(() => {
    fetchPermits(1);
    fetchStatistics();
  }, [searchQuery, statusFilter]);

  useEffect(() => {
    if (!location.state?.openAddModal) return;

    setShowIssuePermitModal(true);
    navigate(location.pathname, { replace: true, state: {} });
  }, [location.pathname, location.state, navigate]);

  // Page change handler
  const handlePageChange = (newPage) => {
    fetchPermits(newPage);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const fetchPermits = async (page = pagination.currentPage) => {
    setLoading(true);
    setError(null);
    let url = `${API_URL}/api/temporary-permits`;
    const params = {
      page,
      limit: pagination.limit,
      search: searchQuery,
    };

    if (statusFilter !== "all") {
      // Convert underscore to hyphen for API endpoints if needed, e.g., 'expiring_soon' -> 'expiring-soon'
      const filterPath = statusFilter.replace("_", "-");
      url = `${API_URL}/api/temporary-permits/${filterPath}`;
    }

    try {
      const response = await axios.get(url, { params, withCredentials: true });

      // Transform backend data to match frontend structure
      const transformedPermits = response.data.data.map((permit) => ({
        id: permit._id,
        _id: permit._id, // Keep _id for operations
        permitNumber: permit.permitNumber,
        vehicleType: permit.vehicleType,
        vehicleTypeFull:
          permit.vehicleType === "CV"
            ? "Commercial Vehicle"
            : "Passenger Vehicle",
        validityPeriod: permit.validityPeriod,
        permitHolder: permit.permitHolder,
        vehicleNo: permit.vehicleNumber || "N/A",
        vehicleNumber: permit.vehicleNumber || "N/A",
        issueDate: permit.issueDate,
        validFrom: permit.validFrom,
        validTill: permit.validTo,
        status: permit.status,
        bill: permit.bill, // Include bill reference
        totalFee: permit.totalFee || 0,
        fees: permit.totalFee || 0,
        balance: permit.balance || 0,
        paid: permit.paid || 0,
        address: permit.address || "N/A",
        fatherName: permit.fatherName || "",
        email: permit.email || "",
        mobileNumber: permit.mobileNumber || "N/A",
        chassisNumber: permit.chassisNumber || "N/A",
        engineNumber: permit.engineNumber || "N/A",
        ladenWeight: permit.ladenWeight || "",
        unladenWeight: permit.unladenWeight || "",
        notes: permit.notes || "",
        route: permit.route || "N/A",
        isRenewed: permit.isRenewed || false, // IMPORTANT: Include isRenewed field
        whatsappMessageCount: permit.whatsappMessageCount || 0,
        lastWhatsappSentAt: permit.lastWhatsappSentAt || null,
        temporaryPermitDocument: permit.temporaryPermitDocument || '',
      }));

      setPermits(transformedPermits);

      // Update pagination state
      if (response.data.pagination) {
        setPagination({
          currentPage: response.data.pagination.currentPage,
          totalPages: response.data.pagination.totalPages,
          totalRecords: response.data.pagination.totalRecords,
          limit: pagination.limit,
        });
      }
    } catch (error) {
      console.error("Error fetching temporary permits:", error);
      toast.error(
        "Failed to fetch temporary permits. Please check if the backend server is running.",
        {
          position: "top-right",
          autoClose: 3000,
        }
      );
    } finally {
      setLoading(false);
    }
  };

  // Helper to convert DD-MM-YYYY to Date object
  const parseDate = (dateStr) => {
    if (!dateStr) return null;

    // If it's already a valid date string (YYYY-MM-DD or ISO format)
    const standardDate = new Date(dateStr);
    if (!isNaN(standardDate.getTime())) {
      return standardDate;
    }

    // Try DD-MM-YYYY format
    const parts = dateStr.split(/[/-]/);
    if (parts.length === 3) {
      const [day, month, year] = parts;
      const parsedDate = new Date(year, month - 1, day);
      if (!isNaN(parsedDate.getTime())) {
        return parsedDate;
      }
    }

    return null;
  };

  const handleEditClick = (permit) => {
    setEditingPermit(permit);
    setShowEditPermitModal(true);
  };

  const handleEditPermit = async (formData) => {
    try {
      // Prepare data to match backend model
      const permitData = {
        permitNumber: formData.permitNumber,
        permitHolder: formData.permitHolderName,
        vehicleNumber: formData.vehicleNumber,
        vehicleType: formData.vehicleType,
        validFrom: formData.validFrom,
        validTo: formData.validTo,
        fatherName: formData.fatherName || "",
        address: formData.address || "",
        mobileNumber: formData.mobileNumber || "",
        email: formData.email || "",
        chassisNumber: formData.chassisNumber || "",
        engineNumber: formData.engineNumber || "",
        ladenWeight: formData.ladenWeight ? Number(formData.ladenWeight) : 0,
        unladenWeight: formData.unladenWeight
          ? Number(formData.unladenWeight)
          : 0,
        totalFee: Number(formData.totalFee) || 1000,
        paid: Number(formData.paid) || 0,
        balance: Number(formData.balance) || 0,
      };

      // Make PUT request to backend to update the permit
      const response = await axios.put(
        `${API_URL}/api/temporary-permits/${editingPermit.id}`,
        permitData,
        { withCredentials: true }
      );
      // Show success message
      toast.success("Temporary Permit updated successfully!", {
        position: "top-right",
        autoClose: 3000,
      });

      // Close modal and refresh
      setShowEditPermitModal(false);
      setEditingPermit(null);
      await fetchPermits();
      await fetchStatistics();
    } catch (error) {
      console.error("Error updating temporary permit:", error);

      // Handle detailed error response from backend
      if (error.response?.data) {
        const errorData = error.response.data;

        // Show main error message
        const mainMessage =
          errorData.errorCount > 1
            ? `${errorData.message} (${errorData.errorCount} errors)`
            : errorData.message || "Failed to update temporary permit";

        toast.error(mainMessage, { position: "top-right", autoClose: 5000 });

        // Show each detailed error if available
        if (errorData.errors && Array.isArray(errorData.errors)) {
          errorData.errors.forEach((err, index) => {
            setTimeout(() => {
              toast.error(`• ${err}`, {
                position: "top-right",
                autoClose: 4000,
              });
            }, (index + 1) * 150);
          });
        }
      } else {
        // Network or other errors
        toast.error(`Failed to update temporary permit: ${error.message}`, {
          position: "top-right",
          autoClose: 5000,
        });
      }
    }
  };

  const handleDeletePermit = async (permit) => {
    // Show confirmation dialog
    const confirmDelete = window.confirm(
      `Are you sure you want to delete this temporary permit?\n\n` +
        `Permit Number: ${permit.permitNumber}\n` +
        `Vehicle Number: ${permit.vehicleNo}\n` +
        `Permit Holder: ${permit.permitHolder}\n\n` +
        `This action cannot be undone.`
    );

    if (!confirmDelete) {
      return;
    }

    try {
      // Make DELETE request to backend
      const response = await axios.delete(
        `${API_URL}/api/temporary-permits/${permit.id}`,
        { withCredentials: true }
      );

      if (!response.data.success) {
        throw new Error(
          response.data.message || "Failed to delete temporary permit"
        );
      }

      // Show success message
      toast.success("Temporary Permit deleted successfully!", {
        position: "top-right",
        autoClose: 3000,
      });

      // Refresh the permits list
      await fetchPermits();
    } catch (error) {
      console.error("Error deleting temporary permit:", error);
      toast.error(`Failed to delete temporary permit: ${error.message}`, {
        position: "top-right",
        autoClose: 3000,
      });
    }
  };

  // Mark temporary permit as paid
  const handleMarkAsPaid = async (permit) => {
    // Show confirmation dialog
    const confirmPaid = window.confirm(
      `Are you sure you want to mark this payment as PAID?\n\n` +
      `Permit Number: ${permit.permitNumber}\n` +
      `Vehicle Number: ${permit.vehicleNo}\n` +
      `Total Fee: ₹${(permit.totalFee || 0).toLocaleString('en-IN')}\n` +
      `Current Balance: ₹${(permit.balance || 0).toLocaleString('en-IN')}\n\n` +
      `This will set Paid = ₹${(permit.totalFee || 0).toLocaleString('en-IN')} and Balance = ₹0`
    );

    if (!confirmPaid) {
      return;
    }

    try {
      // Make PATCH request to backend
      const response = await axios.patch(`${API_URL}/api/temporary-permits/${permit.id}/mark-as-paid`, {}, { withCredentials: true });

      if (!response.data.success) {
        throw new Error(response.data.message || 'Failed to mark payment as paid');
      }

      // Show success message
      toast.success('Payment marked as paid successfully!', {
        position: 'top-right',
        autoClose: 3000
      });

      // Refresh the permits list
      await fetchPermits();
    } catch (error) {
      console.error('Error marking payment as paid:', error);
      toast.error(`Failed to mark payment as paid: ${error.message}`, {
        position: 'top-right',
        autoClose: 3000
      });
    }
  };

  // Helper function to open WhatsApp with custom message
  const handleWhatsAppClick = async (permit) => {
    if (!permit.mobileNumber || permit.mobileNumber === 'N/A') {
      toast.error('Mobile number not available for this permit', {
        position: 'top-right',
        autoClose: 3000
      });
      return;
    }

    // Format mobile number (remove spaces, dashes, etc.)
    let phoneNumber = permit.mobileNumber.replace(/\D/g, '');

    // Add +91 country code if not already present
    if (!phoneNumber.startsWith('91')) {
      phoneNumber = '91' + phoneNumber;
    }

    // Create custom message
    let message = `Hello ${permit.permitHolder || ''},\n\n`;

    if ((permit.balance || 0) > 0) {
      message += `Your payment of ₹${(permit.balance || 0).toLocaleString('en-IN')} is pending for Temporary Permit.\n`;
      message += `Permit Number: ${permit.permitNumber}\n`;
      message += `Vehicle Number: ${permit.vehicleNo}\n\n`;
    }

    if (permit.status === 'expiring_soon' || permit.status === 'expired') {
      const statusText = permit.status === 'expired' ? 'has expired' : 'is going to expire';
      message += `Your temporary permit ${statusText} on ${permit.validTill}.\n`;
      message += `Permit Number: ${permit.permitNumber}\n`;
      message += `Vehicle Number: ${permit.vehicleNo}\n`;
      message += `Please renew your permit at the earliest.\n\n`;
    }

    message += `Thank you for your cooperation.`;

    // Increment WhatsApp message count in backend
    try {
      const response = await axios.patch(
        `${API_URL}/api/temporary-permits/${permit.id}/whatsapp-increment`,
        {},
        { withCredentials: true }
      );

      // Update local state immediately to show the tracking strip
      if (response.data.success) {
        setPermits(prevPermits =>
          prevPermits.map(p =>
            p.id === permit.id
              ? {
                  ...p,
                  whatsappMessageCount: response.data.data.whatsappMessageCount,
                  lastWhatsappSentAt: response.data.data.lastWhatsappSentAt
                }
              : p
          )
        );
      }
    } catch (error) {
      console.error('Error incrementing WhatsApp count:', error);
      // Don't block the WhatsApp action if the increment fails
    }

    // Open WhatsApp directly (not web)
    const whatsappURL = `whatsapp://send?phone=${phoneNumber}&text=${encodeURIComponent(message)}`;
    window.location.href = whatsappURL;
  };

  // Determine if WhatsApp button should be shown
  const shouldShowWhatsAppButton = (permit) => {
    return (permit.status === 'expiring_soon' || permit.status === 'expired' || (permit.balance || 0) > 0);
  };

  // Helper function to format last WhatsApp sent date
  const formatWhatsAppDate = (dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;

    return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const handleIssuePermit = async (formData) => {
    try {
      // Prepare data to match backend model
      const permitData = {
        permitNumber: formData.permitNumber,
        permitHolder: formData.permitHolderName,
        vehicleNumber: formData.vehicleNumber,
        vehicleType: formData.vehicleType,
        validFrom: formData.validFrom,
        validTo: formData.validTo,
        issueDate: formData.validFrom,
        fatherName: formData.fatherName || "",
        address: formData.address || "",
        mobileNumber: formData.mobileNumber || "",
        email: formData.email || "",
        chassisNumber: formData.chassisNumber || "",
        engineNumber: formData.engineNumber || "",
        ladenWeight: formData.ladenWeight
          ? Number(formData.ladenWeight)
          : undefined,
        unladenWeight: formData.unladenWeight
          ? Number(formData.unladenWeight)
          : undefined,
        totalFee: Number(formData.totalFee) || 0,
        paid: Number(formData.paid) || 0,
        balance: Number(formData.balance) || 0,
        notes: formData.notes || "",
        temporaryPermitDocument: formData.temporaryPermitDocument || "",
      };

      // Make POST request to backend
      const response = await axios.post(
        `${API_URL}/api/temporary-permits`,
        permitData,
        { withCredentials: true }
      );

      // Save payment and expense breakdowns
      const recordId = response.data.data?._id;
      const paymentReceived = formData._paymentReceived || [];
      const expenseItems = formData._expenseItems || [];

      const validPayments = paymentReceived.filter(p => p.date && p.amount && parseFloat(p.amount) > 0);
      if (validPayments.length > 0 && recordId) {
        try {
          await replacePaymentsForWork('TP', recordId, validPayments);
        } catch (paymentErr) {
          console.error('Failed to save payment received entries:', paymentErr);
          toast.warn('Temporary Permit saved, but payment breakdown could not be saved.');
        }
      }

      const validExpenses = expenseItems.filter(e => e.date && e.name && e.amount && parseFloat(e.amount) > 0);
      if (recordId) {
        try {
          await replaceExpensesForWork('TP', recordId, validExpenses);
        } catch (expErr) {
          console.error('Failed to save expense entries:', expErr);
          toast.warn('Temporary Permit saved, but expense breakdown could not be saved.');
        }
      }

      // Show success message
      toast.success("Temporary Permit added successfully!", {
        position: "top-right",
        autoClose: 3000,
      });

      // Refresh the permits list and statistics
      await fetchPermits();
      await fetchStatistics();

      // Close the modal
      setShowIssuePermitModal(false);
    } catch (error) {
      console.error("Error creating temporary permit:", error);

      // Handle detailed error response from backend
      if (error.response?.data) {
        const errorData = error.response.data;

        // Show main error message
        const mainMessage =
          errorData.errorCount > 1
            ? `${errorData.message} (${errorData.errorCount} errors)`
            : errorData.message || "Failed to create temporary permit";

        toast.error(mainMessage, { position: "top-right", autoClose: 5000 });

        // Show each detailed error if available
        if (errorData.errors && Array.isArray(errorData.errors)) {
          errorData.errors.forEach((err, index) => {
            setTimeout(() => {
              toast.error(`• ${err}`, {
                position: "top-right",
                autoClose: 4000,
              });
            }, (index + 1) * 150);
          });
        }
      } else {
        // Network or other errors
        toast.error(`Failed to create temporary permit: ${error.message}`, {
          position: "top-right",
          autoClose: 5000,
        });
      }
    }
  };

  // Bell alerts, shown by the sidebar's Notifications button
  const pageAlerts = [
    statistics.expiringSoon > 0 && { id: `tp-expiring-${statistics.expiringSoon}`, icon: Clock, title: `${statistics.expiringSoon} temporary permit${statistics.expiringSoon === 1 ? '' : 's'} expiring soon`, text: 'Within the next 15 days', onClick: () => setStatusFilter('expiring_soon') },
    statistics.expired > 0 && { id: `tp-expired-${statistics.expired}`, icon: ShieldAlert, tone: 'danger', title: `${statistics.expired} temporary permit${statistics.expired === 1 ? '' : 's'} expired`, text: 'Renew to keep the permit valid', onClick: () => setStatusFilter('expired') },
  ].filter(Boolean);
  usePageAlerts(pageAlerts, 'temporaryPermit', 'count');

  return (
    <>
      <div className="relative isolate flex min-h-screen flex-col bg-canvas">
        {/* Order Book background: blue waves and navbar band */}
        <PageWaves palette="blue" />
        <main className="mx-auto flex w-full max-w-[1400px] flex-1 flex-col px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8">

          {/* Page heading */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <span className="relative flex h-[60px] w-[60px] shrink-0 items-center justify-center sm:h-16 sm:w-16">
                <svg viewBox="0 0 64 64" aria-hidden="true" className="absolute inset-0 h-full w-full drop-shadow-[0_8px_14px_rgba(15,118,110,0.35)]">
                  <defs>
                    <linearGradient id="tpHex" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#0f766e" />
                      <stop offset="1" stopColor="#155e75" />
                    </linearGradient>
                  </defs>
                  <path d="M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z" fill="url(#tpHex)" />
                </svg>
                <TemporaryPermitIcon className="relative h-7 w-7 text-white sm:h-8 sm:w-8" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">Temporary Permit Records</h1>
                <p className="mt-0.5 text-sm text-slate-500 sm:text-[17px]">Manage and track temporary permit details</p>
              </div>
            </div>
            {/* Header dropdown: the page's existing status filters for expiry */}
            <label className="relative flex h-11 shrink-0 items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white pl-3.5 pr-3 text-[15px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_-8px_rgba(15,23,42,0.2)] transition hover:border-slate-300 focus-within:border-teal-700 focus-within:ring-4 focus-within:ring-teal-700/10">
              <CalendarDays aria-hidden="true" className="h-[18px] w-[18px] text-teal-800" />
              <span>{(EXPIRY_VIEWS.find((v) => v.value === statusFilter) || { label: 'Pending Payment' }).label}</span>
              <ChevronDown aria-hidden="true" className="h-4 w-4 text-slate-400" />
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
          <div className="mb-5 grid grid-cols-1 gap-3 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-4">
            {[
              { key: 'all', title: 'Total Temporary Permits', value: statistics.total, icon: TemporaryPermitIcon,
                card: 'bg-[#f2f6ff] border-blue-100', box: 'bg-gradient-to-br from-teal-700 to-cyan-800 text-white shadow-md shadow-teal-800/30', wave: 'text-blue-300' },
              { key: 'expiring_soon', title: 'Expiring Soon', value: statistics.expiringSoon, sub: 'Within 15 days', icon: ChartPie,
                card: 'bg-[#fff7f0] border-orange-100', box: 'bg-gradient-to-br from-amber-700 to-orange-800 text-white shadow-md shadow-orange-800/30', wave: 'text-orange-300' },
              { key: 'expired', title: 'Expired', value: statistics.expired, sub: 'Expired permit', icon: Hourglass,
                card: 'bg-rose-50 border-rose-100', box: 'bg-gradient-to-br from-rose-700 to-pink-800 text-white shadow-md shadow-rose-800/30', wave: 'text-rose-300' },
              { key: 'pending', title: 'Pending Payment', value: statistics.pendingPaymentCount, amount: inr(statistics.pendingPaymentAmount), icon: IndianRupee,
                card: 'bg-[#effbf5] border-emerald-100', box: 'bg-gradient-to-br from-green-700 to-emerald-800 text-white shadow-md shadow-emerald-800/30', wave: 'text-emerald-300' },
            ].map((c) => {
              const Icon = c.icon
              const active = statusFilter === c.key
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setStatusFilter(c.key === 'all' || active ? 'all' : c.key)}
                  aria-pressed={active}
                  className={`group relative flex h-full min-h-[86px] items-center gap-3 overflow-hidden rounded-2xl border px-3.5 py-3 text-left min-[1340px]:gap-2.5 min-[1340px]:px-3 2xl:gap-3 2xl:px-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)] transition duration-200 ${c.card} ${active ? 'ring-2 ring-teal-700 ring-offset-2 ring-offset-canvas' : 'hover:-translate-y-px hover:shadow-[0_10px_24px_-14px_rgba(15,23,42,0.35)]'}`}
                >
                  {/* soft wave in the bottom-right corner */}
                  <svg aria-hidden="true" viewBox="0 0 160 70" preserveAspectRatio="none" className={`pointer-events-none absolute bottom-0 right-0 h-[62%] w-[58%] ${c.wave}`}>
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
                </button>
              )
            })}
          </div>

          {/* Temporary Permit Table (same card and toolbar as National Permit) */}
          <div className="flex flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]">
            {/* New permit and filters */}
            <div className="border-b border-slate-100 bg-white px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Search (was in the top bar) */}
                <label className="group relative flex h-10 w-full min-w-0 items-center rounded-[11px] border border-[#b9dcd4] bg-[#eef6f4] shadow-[inset_0_1px_2px_rgba(15,85,89,0.06)] transition duration-150 hover:border-[#9fd8cb] hover:bg-[#e6f3ef] focus-within:border-[#14666b] focus-within:bg-[#e3f5ef] focus-within:ring-4 focus-within:ring-[#14666b]/15 sm:w-auto sm:min-w-[220px] sm:max-w-[400px] sm:flex-1">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#14666b] transition group-hover:text-[#0f5559] group-focus-within:text-[#0f5559]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value.toUpperCase())}
                    placeholder="Search by vehicle number..."
                    aria-label="Search by vehicle number"
                    className="h-full w-full min-w-0 rounded-[11px] bg-transparent pl-10 pr-3 text-[13px] font-medium text-ink placeholder:font-normal placeholder:text-slate-600 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
                  />
                </label>

                {/* New Permit (primary) */}
                <button
                  type="button"
                  onClick={() => setShowIssuePermitModal(true)}
                  className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] bg-gradient-to-r from-teal-700 to-cyan-700 px-4 text-[13px] font-medium text-white shadow-[0_8px_18px_-10px_rgba(15,118,110,0.85)] transition duration-200 hover:-translate-y-px hover:from-teal-800 hover:to-cyan-800 hover:shadow-[0_12px_24px_-10px_rgba(15,118,110,0.9)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/20"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.4} />
                  New Temporary Permit
                </button>

                {/* Filter Button with Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => { setDraftStatus(statusFilter); setShowFilters((o) => !o) }}
                    aria-expanded={showFilters}
                    className={`flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] border px-3.5 text-[13px] font-medium shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition duration-150 hover:border-slate-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/10 ${
                      statusFilter !== 'all' ? 'border-teal-300 bg-teal-50 text-teal-800' : 'border-slate-200 bg-white text-ink hover:bg-slate-50'
                    }`}
                  >
                    <ListFilter className="h-4 w-4" strokeWidth={2.1} />
                    Filters
                    {statusFilter !== 'all' && (
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-gradient-to-r from-teal-700 to-cyan-700 px-1 text-[10px] font-semibold text-white shadow-sm shadow-teal-800/30">1</span>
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

                        {/* Status Filter */}
                        <div>
                          <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-500">Status</label>
                          <select
                            value={draftStatus}
                            onChange={(e) => setDraftStatus(e.target.value)}
                            className="w-full cursor-pointer rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-teal-700 focus:outline-none focus:ring-4 focus:ring-teal-700/10"
                          >
                            {STATUS_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                          </select>
                        </div>

                        {/* Apply / Cancel */}
                        <div className="flex gap-2 border-t border-slate-100 pt-2">
                          <button
                            onClick={() => { setStatusFilter(draftStatus); setShowFilters(false) }}
                            className="flex-1 cursor-pointer rounded-xl bg-gradient-to-r from-teal-700 to-cyan-700 py-2 text-xs font-bold text-white shadow-[0_8px_18px_-10px_rgba(15,118,110,0.85)] transition duration-200 hover:from-teal-800 hover:to-cyan-800 hover:shadow-lg"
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

                {/* Export Excel (secondary) */}
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition duration-150 hover:border-teal-200 hover:bg-teal-50 hover:text-teal-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-teal-700/10"
                >
                  <Download className="h-4 w-4" strokeWidth={2.1} />
                  Export Excel
                </button>
              </div>
            </div>

            {/* Loading Indicator */}
            {loading && (
              <div className="p-8 text-center">
                <div className="inline-block h-12 w-12 animate-spin rounded-full border-4 border-teal-700 border-r-transparent"></div>
                <p className="mt-4 text-sm text-slate-400">Loading temporary permits...</p>
              </div>
            )}

            {/* Mobile Card View */}
            <MobileCardView
              loading={loading}
              records={permits}
              emptyMessage={{
                title: 'No Temporary Permits Found',
                description: 'Get started by adding your first temporary permit.',
              }}
              loadingMessage='Loading permits...'
              headerGradient='from-[#f2f6ff] via-brand-soft to-[#f7f3ff]'
              avatarGradient='from-teal-700 to-cyan-800'
              emptyIconGradient='from-teal-50 to-cyan-100'
              emptyIconColor='text-teal-700'
              cardConfig={{
                header: {
                  avatar: null,
                  title: (record) => record.vehicleNo,
                  subtitle: (record) => record.permitHolder || '-',
                  extraInfo: (record) => (
                    record.mobileNumber && record.mobileNumber !== 'N/A' && (
                      <a
                        href={`tel:${record.mobileNumber}`}
                        className='flex items-center mt-1 text-teal-700 font-semibold hover:text-teal-800 active:text-cyan-900 transition-all cursor-pointer underline decoration-teal-400 underline-offset-2'
                      >
                        <svg className='w-3.5 h-3.5 mr-1 text-teal-700' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                          <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z' />
                        </svg>
                        {record.mobileNumber}
                      </a>
                    )
                  ),
                  showVehicleParts: true,
                },
                body: {
                  showStatus: false,
                  showPayment: true,
                  showValidity: true,
                  customFields: [
                    {
                      render: (record, { renderVehicleBadge, getStatusColor, getStatusText }) => (
                        <div className='flex items-center justify-between gap-2 pb-2.5 border-b border-gray-100'>
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${getStatusColor(record.status)}`}>
                            {getStatusText(record.status)}
                          </span>
                          <div className='flex items-center gap-1.5'>
                            <svg className='w-3.5 h-3.5 text-teal-800 flex-shrink-0' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                              <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' />
                            </svg>
                            <span className='text-xs font-medium text-gray-700'>{record.permitNumber}</span>
                          </div>
                        </div>
                      ),
                    },
                  ],
                },
                footer: (record) => {
                  const count = record.whatsappMessageCount || 0;
                  if (count === 0) return null;

                  return (
                    <div className='bg-green-50 border-t border-green-100 py-2.5 px-3 -mb-3 -mx-3 mt-2'>
                      <div className='flex items-center justify-between'>
                        <div className='flex items-center gap-1.5'>
                          <div className='flex items-center gap-0.5 bg-green-100 px-2.5 py-1 rounded-full border border-green-200'>
                            <svg className='w-3.5 h-3.5 text-green-600' fill='currentColor' viewBox='0 0 24 24'>
                              <path d='M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z'/>
                            </svg>
                            <span className='text-xs font-semibold text-green-700'>
                              {count === 1 && '✓'}
                              {count === 2 && '✓✓'}
                              {count >= 3 && '✓✓✓'}
                              {count > 3 && ` (${count})`}
                            </span>
                          </div>
                          <span className='text-[10px] text-gray-600 font-medium'>
                            {count === 1 ? '1 reminder sent' : `${count} reminders sent`}
                          </span>
                        </div>
                        {record.lastWhatsappSentAt && (
                          <div className='flex items-center gap-1'>
                            <svg className='w-3 h-3 text-gray-500' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                              <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' />
                            </svg>
                            <span className='text-[10px] text-gray-600 font-medium'>
                              {formatWhatsAppDate(record.lastWhatsappSentAt)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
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
                  title: 'Edit Permit',
                  onClick: handleEditClick,
                  bgColor: 'bg-amber-100',
                  textColor: 'text-amber-600',
                  hoverBgColor: 'bg-amber-200',
                  icon: (
                    <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z' />
                    </svg>
                  ),
                },
                {
                  title: 'Delete Permit',
                  onClick: handleDeletePermit,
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
            <div className="hidden lg:flex lg:flex-1 lg:flex-col overflow-x-auto record-table">
              <table className={`w-full !min-w-0 ${!loading && permits.length === 0 ? 'h-full flex-1' : ''}`}>
                <thead className="bg-brand-soft/60">
                  <tr>
                    <th className="px-3 2xl:px-4 py-4 pl-6 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Vehicle / Holder</th>
                    <th className="px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Validity</th>
                    <th className="px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Payment Details</th>
                    <th className="px-3 2xl:px-4 py-4 text-center text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Status</th>
                    <th className="px-3 2xl:px-4 py-4 pr-6 text-center text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {!loading && permits.length > 0 ? (
                    permits.map((permit) => {
                      const due = (permit.balance || 0) > 0
                      const pill = STATUS_PILL[String(permit.status || '').toLowerCase()]
                      return (
                        <tr key={permit.id} className="transition-colors hover:bg-[#f8faff]">
                          {/* Vehicle / Permit No. / Holder / Mobile */}
                          <td className="py-4 pl-5 2xl:pl-6 pr-3 2xl:pr-4">
                            <div className="space-y-1">
                              <span className="flex items-center gap-2 whitespace-nowrap text-sm 2xl:text-[15px] font-bold text-ink">
                                <Truck aria-hidden="true" className="h-4 w-4 shrink-0 text-teal-800" strokeWidth={2.4} />
                                {spacedVehicleNo(permit.vehicleNo)}
                              </span>
                              <span className="flex items-center gap-2 whitespace-nowrap font-mono text-sm font-semibold text-slate-700">
                                <FileText aria-hidden="true" className="h-4 w-4 shrink-0 text-teal-500" />
                                {permit.permitNumber || '-'}
                                {permit.temporaryPermitDocument && (
                                  <span title="Document uploaded" className="inline-flex items-center rounded-full bg-emerald-50 px-1.5 py-0.5 text-emerald-600 ring-1 ring-emerald-100">
                                    <Paperclip aria-hidden="true" className="h-3 w-3" />
                                  </span>
                                )}
                              </span>
                              <span className="flex items-center gap-2 text-sm text-slate-700">
                                <User aria-hidden="true" className="h-4 w-4 shrink-0 text-teal-500" />
                                {permit.permitHolder || '-'}
                              </span>
                              <span className="flex items-center gap-2 text-sm text-slate-600">
                                <Phone aria-hidden="true" className="h-4 w-4 shrink-0 text-teal-500" />
                                {permit.mobileNumber || 'N/A'}
                              </span>
                            </div>
                          </td>

                          {/* Validity: valid from / valid to */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4">
                            <div className="inline-flex flex-col gap-1.5">
                              <span title="Valid from" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2 2xl:px-2.5 py-1 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-100">
                                <ArrowUp aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
                                {permit.validFrom || 'N/A'}
                              </span>
                              <span title="Valid to" className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-2 2xl:px-2.5 py-1 text-sm font-semibold text-rose-700 ring-1 ring-rose-100">
                                <ArrowDown aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
                                {permit.validTill || 'N/A'}
                              </span>
                            </div>
                          </td>

                          {/* Payment details: total, paid and balance, one per line */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4">
                            <dl className="grid w-max grid-cols-[auto_auto] items-baseline gap-x-3 gap-y-1">
                              <dt className="text-xs text-slate-500">Total Fee</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-bold tabular-nums text-ink">{inr(permit.fees)}</dd>
                              <dt className="text-xs text-slate-500">Paid</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-semibold tabular-nums text-emerald-600">{inr(permit.paid)}</dd>
                              <dt className="text-xs text-slate-500">Balance</dt>
                              <dd className={`text-right text-sm 2xl:text-[15px] font-semibold tabular-nums ${due ? 'text-rose-600' : 'text-slate-500'}`}>{inr(permit.balance)}</dd>
                            </dl>
                          </td>

                          {/* Status */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4 text-center">
                            {pill ? (
                              <span className={`inline-flex items-center gap-2 rounded-lg px-2.5 2xl:px-3 py-1.5 text-xs 2xl:text-[13px] font-semibold ring-1 ${pill.cls}`}>
                                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${pill.dot}`} />
                                {getStatusText(permit.status)}
                              </span>
                            ) : (
                              <span className={`inline-flex items-center rounded-lg px-2.5 2xl:px-3 py-1.5 text-xs 2xl:text-[13px] font-semibold ${getStatusColor(permit.status)}`}>
                                {getStatusText(permit.status)}
                              </span>
                            )}
                          </td>

                          {/* Actions (Fitness layout): view, then a menu with the permit's other actions */}
                          <td className="whitespace-nowrap py-4 pl-3 2xl:pl-4 pr-5 2xl:pr-6">
                            <div className="flex items-center justify-center gap-1.5">
                              {/* View: the permit's uploaded document (this page has no details view) */}
                              {permit.temporaryPermitDocument ? (
                                <a
                                  href={`${API_URL}${permit.temporaryPermitDocument}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="View Document"
                                  aria-label="View Document"
                                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-teal-200 bg-gradient-to-br from-teal-50 to-cyan-100 text-teal-800 shadow-[0_2px_8px_-3px_rgba(15,118,110,0.3)] transition duration-200 hover:-translate-y-px hover:from-teal-100 hover:to-cyan-200 hover:shadow-md"
                                >
                                  <Eye className="h-[18px] w-[18px]" strokeWidth={2.2} />
                                </a>
                              ) : (
                                <span
                                  title="No document uploaded"
                                  aria-label="No document uploaded"
                                  className="flex h-9 w-9 shrink-0 cursor-not-allowed items-center justify-center rounded-full border border-slate-200 bg-white text-slate-300"
                                >
                                  <Eye className="h-[18px] w-[18px]" strokeWidth={2.2} />
                                </span>
                              )}
                              <RowActionsMenu
                                size="h-9 w-9"
                                actions={[
                                  shouldShowWhatsAppButton(permit) && { key: 'whatsapp', label: 'WhatsApp Reminder', icon: MessageCircle, onClick: () => handleWhatsAppClick(permit) },
                                  due && { key: 'paid', label: 'Mark as Paid', icon: CircleCheck, onClick: () => handleMarkAsPaid(permit) },
                                  { key: 'edit', label: 'Edit', icon: Pencil, onClick: () => handleEditClick(permit) },
                                  { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => handleDeletePermit(permit), danger: true },
                                ].filter(Boolean)}
                              />
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  ) : !loading ? (
                    <tr>
                      <td colSpan="5" className="h-full px-4 py-12 text-center align-middle">
                        <p className="text-sm font-semibold text-slate-600">No Temporary permits found</p>
                        <p className="mt-1 text-xs text-slate-500">{searchQuery || statusFilter !== 'all' ? 'Try a different search or filter.' : 'Click "New Temporary Permit" to add your first permit.'}</p>
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          {!loading && permits.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-500">
                Showing {(pagination.currentPage - 1) * pagination.limit + 1} to {(pagination.currentPage - 1) * pagination.limit + permits.length} of {pagination.totalRecords} records
              </p>
              <nav aria-label="Pagination" className="flex items-center gap-2">
                <button type="button" onClick={() => handlePageChange(pagination.currentPage - 1)} disabled={pagination.currentPage <= 1} aria-label="Previous page" className="flex h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:border-teal-200 hover:bg-teal-50 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-40">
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
                      className={`flex h-10 min-w-10 items-center justify-center rounded-xl border px-3 text-sm font-semibold shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition ${n === pagination.currentPage ? 'border-teal-800 bg-gradient-to-r from-teal-700 to-cyan-700 text-white shadow-[0_8px_18px_-10px_rgba(15,118,110,0.85)]' : 'border-slate-200 bg-white text-ink hover:bg-slate-50'}`}
                    >
                      {n}
                    </button>
                  )
                )}
                <button type="button" onClick={() => handlePageChange(pagination.currentPage + 1)} disabled={pagination.currentPage >= pagination.totalPages} aria-label="Next page" className="flex h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:border-teal-200 hover:bg-teal-50 hover:text-teal-800 disabled:cursor-not-allowed disabled:opacity-40">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </nav>
            </div>
          )}
        </main>
      </div>

      {/* Add New Temporary Permit Modal - Lazy Loaded */}
      {showIssuePermitModal && (
                      <IssueTemporaryPermitModal
            isOpen={showIssuePermitModal}
            onClose={() => setShowIssuePermitModal(false)}
            onSubmit={handleIssuePermit}
          />
      )}

      {/* Edit Temporary Permit Modal - Lazy Loaded */}
      {showEditPermitModal && (
                      <EditTemporaryPermitModal
            isOpen={showEditPermitModal}
            onClose={() => {
              setShowEditPermitModal(false);
              setEditingPermit(null); // Clear editing data when closing
            }}
            onSubmit={handleEditPermit}
            permitData={editingPermit} // Pass permit data for editing
          />
      )}
    </>
  )
}

export default TemporaryPermit
