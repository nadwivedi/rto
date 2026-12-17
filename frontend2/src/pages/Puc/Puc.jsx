import { useState, useEffect, useRef } from "react";
import OrderBadge from '../../components/OrderBadge'
import { useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { useAuth } from "../../context/AuthContext";
import { toast } from "react-toastify";
import * as XLSX from "xlsx";
import AddPucModal from "./components/AddPucModal";
import EditPucModal from "./components/EditPucModal";
import PucDetailModal from "./components/PucDetailModal";
import PreviewPucImportModal from "./components/PreviewPucImportModal";
import MobileCardView from "../../components/MobileCardView";
import { PageWaves } from "../../components/Waves";
import { usePageAlerts } from "../../layout/notificationsContext";
import RowActionsMenu from "../../components/RowActionsMenu";
import { ArrowDown, ArrowUp, CalendarDays, CarFront, ChartPie, ChevronDown, ChevronLeft, ChevronRight, Clock, Download, Eye, Hourglass, IndianRupee, ListFilter, LoaderCircle, Pencil, Phone, Plus, ShieldAlert, Trash2, Truck, Upload, User, Wind, X, Search } from "lucide-react";

const API_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:8080";

import { getStatusColor, getStatusText } from "../../utils/statusUtils";
import { getVehicleNumberParts } from "../../utils/vehicleNoCheck";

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

// "CG04NE6107" -> "CG 04 NE 6107"; anything that does not parse is shown as stored
const spacedVehicleNo = (no) => {
  const p = getVehicleNumberParts(no);
  return p ? [p.stateCode, p.districtCode, p.series, p.last4Digits].filter(Boolean).join(' ') : no;
};

const Puc = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [pucRecords, setPucRecords] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedPuc, setSelectedPuc] = useState(null);
  const [selectedDetailPuc, setSelectedDetailPuc] = useState(null);
  const [loading, setLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [previewData, setPreviewData] = useState([]);
  const fileInputRef = useRef(null);
  const [statusFilter, setStatusFilter] = useState("all"); // 'all', 'expiring_soon', 'expired', 'pending'
  const [showFilters, setShowFilters] = useState(false);
  const [draftStatus, setDraftStatus] = useState("all");
  const [exporting, setExporting] = useState(false);
  const [pagination, setPagination] = useState({
    currentPage: 1,
    totalPages: 1,
    totalRecords: 0,
    limit: 20,
  });
  const [statistics, setStatistics] = useState({
    total: 0,
    expiring: 0,
    expired: 0,
    pendingPaymentCount: 0,
    pendingPaymentAmount: 0,
  });

  useEffect(() => {
    if (!location.state?.openAddModal) return;

    setIsAddModalOpen(true);
    navigate(location.pathname, { replace: true, state: {} });
  }, [location.pathname, location.state, navigate]);

  // Fetch PUC statistics from API
  const fetchStatistics = async () => {
    try {
      const response = await axios.get(`${API_URL}/api/puc/statistics`, { withCredentials: true });
      if (response.data.success) {
        setStatistics({
          total: response.data.data.total,
          expiring: response.data.data.expiringSoon,
          expired: response.data.data.expired,
          pendingPaymentCount: response.data.data.pendingPaymentCount,
          pendingPaymentAmount: response.data.data.pendingPaymentAmount,
        });
      }
    } catch (error) {
      console.error("Error fetching statistics:", error);
    }
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const params = {
        ...(statusFilter !== "all" ? { status: statusFilter } : {}),
        ...(searchQuery ? { search: searchQuery } : {}),
      };

      const response = await axios.get(`${API_URL}/api/puc/export`, {
        params,
        withCredentials: true,
      });

      if (!response.data.success) {
        toast.error("Failed to export PUC data", { position: "top-right", autoClose: 3000 });
        return;
      }

      const data = response.data.data;

      if (!data || data.length === 0) {
        toast.info("No PUC records to export", { position: "top-right", autoClose: 3000 });
        return;
      }

      const mappedData = data.map((item) => ({
        "Vehicle Number": item.vehicleNumber,
        "Owner Name": item.ownerName,
        "Mobile Number": item.mobileNumber,
        "Vehicle Model": item.vehicleModel || "",
        "Date": item.date,
        "Valid From": item.validFrom,
        "Valid To": item.validTo,
        "Total Fee": item.totalFee || 0,
        "Paid": item.paid || 0,
        "Balance": item.balance || 0,
        "Status": item.status,
      }));

      const worksheet = XLSX.utils.json_to_sheet(mappedData);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "PUC");
      XLSX.writeFile(workbook, `PUC_${new Date().toISOString().split("T")[0]}.xlsx`);

      toast.success(`Exported ${data.length} PUC records`, { position: "top-right", autoClose: 3000 });
    } catch (error) {
      console.error("Error exporting PUC:", error);
      toast.error("Failed to export PUC data", { position: "top-right", autoClose: 3000 });
    } finally {
      setExporting(false);
    }
  };

  // Fetch PUC records from API
  const fetchPucRecords = async (page = pagination.currentPage) => {
    setLoading(true);
    let url = `${API_URL}/api/puc`;
    const params = {
      page,
      limit: pagination.limit,
      search: searchQuery,
    };

    if (statusFilter !== "all") {
      // Convert underscore to hyphen for API endpoints
      const filterPath = statusFilter.replace("_", "-");
      url = `${API_URL}/api/puc/${filterPath}`;
    }

    try {
      const response = await axios.get(url, { params, withCredentials: true });

      if (response.data.success) {
        // Transform the data to match the display format
        const transformedRecords = response.data.data.map((record) => ({
          id: record._id,
          _id: record._id, // Keep _id for edit/delete operations
          date: record.date,
          vehicleNumber: record.vehicleNumber,
          ownerName: record.ownerName,
          mobileNumber: record.mobileNumber,
          vehicleModel: record.vehicleModel || '',
          validFrom: record.validFrom,
          validTo: record.validTo,
          totalFee: record.totalFee || 0,
          paid: record.paid || 0,
          balance: record.balance || 0,
          status: record.status,
          pucDocument: record.pucDocument || '',
          pucDocumentType: record.pucDocumentType || '',
          pucDocumentName: record.pucDocumentName || '',
        }));

        setPucRecords(transformedRecords);

        // Update pagination state
        if (response.data.pagination) {
          setPagination({
            currentPage: response.data.pagination.currentPage,
            totalPages: response.data.pagination.totalPages,
            totalRecords: response.data.pagination.totalRecords,
            limit: pagination.limit,
          });
        }
      }
    } catch (error) {
      console.error("Error fetching PUC records:", error);
      toast.error(
        "Failed to fetch PUC records. Please check if the backend server is running.",
        {
          position: "top-right",
          autoClose: 3000,
        }
      );
    } finally {
      setLoading(false);
    }
  };

  // Load PUC records and statistics on component mount and when filters change
  useEffect(() => {
    fetchPucRecords(1); // Reset to page 1 when filters change
    fetchStatistics(); // Fetch fresh statistics
  }, [searchQuery, statusFilter]);

  const parseExcelDate = (excelDate) => {
    if (!excelDate && excelDate !== 0) return "";
    if (typeof excelDate === 'number') {
      try {
        const dateObj = XLSX.SSF.parse_date_code(excelDate);
        if (dateObj && dateObj.y && dateObj.m && dateObj.d) {
          const day = String(dateObj.d).padStart(2, '0');
          const month = String(dateObj.m).padStart(2, '0');
          const year = dateObj.y;
          return `${day}-${month}-${year}`;
        }
      } catch (err) {
        console.warn("SSF date parse error:", err);
      }
    }
    const str = String(excelDate).trim();
    if (!str) return "";
    if (str.includes('-') || str.includes('/')) {
      const parts = str.split(/[-/]/);
      if (parts.length === 3) {
        if (parts[0].length === 4) {
          return `${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}-${parts[0]}`;
        }
        if (parts[2].length === 4) {
          return `${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}-${parts[2]}`;
        }
      }
    }
    return str;
  };

  const handleExcelUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const reader = new FileReader();
      reader.onload = async (e) => {
        try {
          const data = new Uint8Array(e.target.result);
          const workbook = XLSX.read(data, { type: 'array' });
          const sheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[sheetName];
          
          const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
          if (!rawRows || rawRows.length === 0) {
            toast.error('Excel file is empty');
            setIsUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
            return;
          }

          // Detect header row (check first 15 rows)
          let headerRowIndex = -1;
          for (let i = 0; i < Math.min(15, rawRows.length); i++) {
            const row = rawRows[i];
            if (!Array.isArray(row)) continue;
            const rowStr = row.map(cell => String(cell || '').toLowerCase()).join(' ');
            
            const hasReg = rowStr.includes('registration') || rowStr.includes('vehicle') || rowStr.includes('reg') || rowStr.includes('vehicleno');
            const hasDate = rowStr.includes('pucc') || rowStr.includes('valid') || rowStr.includes('testdate') || rowStr.includes('from') || rowStr.includes('upto');
            
            if (hasReg && hasDate) {
              headerRowIndex = i;
              break;
            }
          }

          if (headerRowIndex === -1) {
            headerRowIndex = 0;
          }

          const headers = rawRows[headerRowIndex].map(h => String(h || '').trim());

          let regIdx = -1, fromIdx = -1, uptoIdx = -1, mobileIdx = -1, modelIdx = -1, ownerIdx = -1;

          headers.forEach((h, idx) => {
            const lower = h.toLowerCase().replace(/[^a-z0-9]/g, '');
            
            if (regIdx === -1 && ['registrationnumber', 'registrationno', 'regno', 'vehicleno', 'vehiclenumber', 'vehicle', 'vehiclenum'].some(k => lower.includes(k))) {
              regIdx = idx;
            }
            if (fromIdx === -1 && ['puccfrom', 'validfrom', 'testdate', 'fromdate', 'issuedate', 'puccstartdate'].some(k => lower.includes(k))) {
              fromIdx = idx;
            }
            if (uptoIdx === -1 && ['puccupto', 'puccvalidupto', 'validto', 'validupto', 'validdate', 'todate', 'expdate', 'expirydate'].some(k => lower.includes(k))) {
              uptoIdx = idx;
            }
            if (mobileIdx === -1 && ['mobileno', 'mobile', 'phone', 'phoneno', 'contact', 'contactno'].some(k => lower.includes(k))) {
              mobileIdx = idx;
            }
            if (modelIdx === -1 && ['model', 'vehiclemodel', 'makermodel'].some(k => lower.includes(k))) {
              modelIdx = idx;
            }
            if (ownerIdx === -1 && ['ownername', 'owner', 'insuredname', 'partyname', 'name', 'pucccentrename', 'centrename'].some(k => lower.includes(k))) {
              ownerIdx = idx;
            }
          });

          const formattedRecords = [];
          for (let i = headerRowIndex + 1; i < rawRows.length; i++) {
            const row = rawRows[i];
            if (!row || row.length === 0) continue;

            const rawVeh = regIdx !== -1 && row[regIdx] !== undefined ? String(row[regIdx]).trim() : '';
            const vehicleNumber = rawVeh.replace(/\s+/g, '').toUpperCase();

            if (!vehicleNumber || vehicleNumber.toLowerCase().includes('registration') || vehicleNumber.toLowerCase().includes('vehicle')) {
              continue;
            }

            const validFrom = fromIdx !== -1 ? parseExcelDate(row[fromIdx]) : '';
            const validTo = uptoIdx !== -1 ? parseExcelDate(row[uptoIdx]) : '';
            const mobileNumber = mobileIdx !== -1 && row[mobileIdx] !== undefined ? String(row[mobileIdx]).trim() : '';
            const vehicleModel = modelIdx !== -1 && row[modelIdx] !== undefined ? String(row[modelIdx]).trim() : '';
            const ownerName = ownerIdx !== -1 && row[ownerIdx] !== undefined ? String(row[ownerIdx]).trim() : '';

            if (vehicleNumber && validFrom && validTo) {
              formattedRecords.push({
                vehicleNumber,
                validFrom,
                validTo,
                mobileNumber,
                vehicleModel,
                ownerName
              });
            }
          }

          if (formattedRecords.length === 0) {
            toast.error('No valid records found in Excel. Please ensure columns match Registration No, PUCC From, and PUCC Upto.');
            setIsUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
            return;
          }

          setPreviewData(formattedRecords);
          setIsPreviewModalOpen(true);
          setIsUploading(false);
          if (fileInputRef.current) fileInputRef.current.value = '';
        } catch (err) {
          console.error('Error parsing excel:', err);
          toast.error('Error parsing Excel file. Please ensure it is correctly formatted.');
          setIsUploading(false);
          if (fileInputRef.current) fileInputRef.current.value = '';
        }
      };
      reader.readAsArrayBuffer(file);
    } catch (err) {
      console.error('File read error:', err);
      toast.error('Could not read the file.');
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmImport = async () => {
    setIsUploading(true);
    try {
      const response = await axios.post(`${API_URL}/api/puc/import/bulk`, {
        records: previewData
      }, { withCredentials: true });

      if (response.data.success) {
        toast.success(response.data.message);
        fetchPucRecords();
        fetchStatistics();
        setIsPreviewModalOpen(false);
        setPreviewData([]);
      } else {
        toast.error(response.data.message || 'Import failed');
      }
    } catch (error) {
      console.error('Error importing bulk data:', error);
      toast.error(error.response?.data?.message || 'Error saving data.');
    } finally {
      setIsUploading(false);
    }
  };

  // Page change handler
  const handlePageChange = (newPage) => {
    fetchPucRecords(newPage);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleAddPuc = async () => {
    // Modal handles API call internally, just refresh data
    await fetchPucRecords();
    await fetchStatistics();
  };

  const handleEditPuc = async (formData) => {
    setLoading(true);
    try {
      // Use _id if available, fallback to id
      const pucId = selectedPuc._id || selectedPuc.id;

      const response = await axios.put(
        `${API_URL}/api/puc/id/${pucId}`,
        {
          date: formData.date,
          vehicleNumber: formData.vehicleNumber,
          ownerName: formData.ownerName,
          mobileNumber: formData.mobileNumber,
          validFrom: formData.validFrom,
          validTo: formData.validTo,
          totalFee: parseFloat(formData.totalFee),
          paid: parseFloat(formData.paid),
          balance: parseFloat(formData.balance),
          pucDocumentBase64: formData.pucDocumentBase64 || undefined,
          pucDocumentName: formData.pucDocumentName || undefined,
          removePucDocument: formData.removePucDocument || undefined,
        },
        { withCredentials: true }
      );

      if (response.data.success) {
        toast.success("PUC certificate updated successfully!", {
          position: "top-right",
          autoClose: 3000,
        });

        // Refresh the list and statistics from the server
        await fetchPucRecords();
        await fetchStatistics();

        // Close modal and reset
        setIsEditModalOpen(false);
        setSelectedPuc(null);
      } else {
        toast.error(`Error: ${response.data.message}`, {
          position: "top-right",
          autoClose: 3000,
        });
      }
    } catch (error) {
      console.error("Error updating PUC record:", error);

      const errorMessage = error.response?.data?.message || "Failed to update PUC certificate.";

      toast.error(errorMessage, {
        position: "top-right",
        autoClose: 3000,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleEditClick = (record) => {
    setSelectedPuc(record);
    setIsEditModalOpen(true);
  };

  const handleViewClick = (record) => {
    setSelectedDetailPuc(record);
    setIsDetailModalOpen(true);
  };

  const handleDeletePuc = async (record) => {
    // Show confirmation dialog
    const confirmDelete = window.confirm(
      `Are you sure you want to delete this PUC certificate?\n\n` +
        `Vehicle Number: ${record.vehicleNumber}\n` +
        `Valid From: ${record.validFrom}\n` +
        `Valid To: ${record.validTo}\n\n` +
        `This action cannot be undone.`
    );

    if (!confirmDelete) {
      return;
    }

    setLoading(true);
    try {
      const response = await axios.delete(
        `${API_URL}/api/puc/id/${record.id}`,
        { withCredentials: true }
      );

      if (response.data.success) {
        toast.success("PUC certificate deleted successfully!", {
          position: "top-right",
          autoClose: 3000,
        });
        // Refresh the list and statistics
        await fetchPucRecords();
        await fetchStatistics();
      } else {
        throw new Error(
          response.data.message || "Failed to delete PUC certificate"
        );
      }
    } catch (error) {
      console.error("Error deleting PUC certificate:", error);
      toast.error(`Failed to delete PUC certificate: ${error.message}`, {
        position: "top-right",
        autoClose: 3000,
      });
    } finally {
      setLoading(false);
    }
  };

  // Mark PUC as paid
  const handleMarkAsPaid = async (record) => {
    // Show confirmation dialog
    const confirmPaid = window.confirm(
      `Are you sure you want to mark this payment as PAID?\n\n` +
      `Vehicle Number: ${record.vehicleNumber}\n` +
      `Total Fee: ₹${(record.totalFee || 0).toLocaleString('en-IN')}\n` +
      `Current Balance: ₹${(record.balance || 0).toLocaleString('en-IN')}\n\n` +
      `This will set Paid = ₹${(record.totalFee || 0).toLocaleString('en-IN')} and Balance = ₹0`
    );

    if (!confirmPaid) {
      return;
    }

    setLoading(true);
    try {
      // Make PATCH request to backend
      const response = await axios.patch(`${API_URL}/api/puc/id/${record.id}/mark-as-paid`, {}, { withCredentials: true });

      if (!response.data.success) {
        throw new Error(response.data.message || 'Failed to mark payment as paid');
      }

      // Show success message
      toast.success('Payment marked as paid successfully!', {
        position: 'top-right',
        autoClose: 3000
      });

      // Refresh the PUC records list and statistics
      await fetchPucRecords();
      await fetchStatistics();
    } catch (error) {
      console.error('Error marking payment as paid:', error);
      toast.error(`Failed to mark payment as paid: ${error.message}`, {
        position: 'top-right',
        autoClose: 3000
      });
    } finally {
      setLoading(false);
    }
  };

  // Helper function to open WhatsApp with custom message (expiring only)
  const handleWhatsAppClick = (record) => {
    if (!record.mobileNumber || record.mobileNumber === 'N/A') {
      toast.error('Mobile number not available for this record', {
        position: 'top-right',
        autoClose: 3000
      });
      return;
    }

    // Format mobile number (remove spaces, dashes, etc.)
    let phoneNumber = record.mobileNumber.replace(/\D/g, '');

    // Add +91 country code if not already present
    if (!phoneNumber.startsWith('91')) {
      phoneNumber = '91' + phoneNumber;
    }

    // Create custom message for expiring PUC only
    let message = `Hello,\n\n`;

    if (record.status === 'expiring_soon' || record.status === 'expired') {
      const statusText = record.status === 'expired' ? 'has expired' : 'is going to expire';
      message += `Your PUC certificate ${statusText} on ${record.validTo}.\n`;
      message += `Vehicle Number: ${record.vehicleNumber}\n`;
      message += `Please renew your PUC at the earliest.\n\n`;
    }

    message += `Thank you for your cooperation.`;

    // Open WhatsApp directly (not web)
    const whatsappURL = `whatsapp://send?phone=${phoneNumber}&text=${encodeURIComponent(message)}`;
    window.location.href = whatsappURL;
  };

  // Open the phone's SMS app with a preloaded expiry message (user just taps Send)
  const handleSmsClick = (record) => {
    if (!record.mobileNumber || record.mobileNumber === 'N/A') {
      toast.error('Mobile number not available for this record', { position: 'top-right', autoClose: 3000 });
      return;
    }

    const phoneNumber = record.mobileNumber.replace(/\D/g, '').slice(-10);
    const statusText = record.status === 'expired' ? 'has expired' : 'will expire';
    // Office name and address, same as the WhatsApp alert footer
    const officeName = user?.billName || user?.name || 'RTO Services';
    const officeAddress = user?.address?.trim() || '';
    const smsFooter = `\n\n- ${officeName}${officeAddress ? `\n${officeAddress}` : ''}`;

    const message = `Dear Customer, your vehicle ${record.vehicleNumber} PUC certificate ${statusText} on ${record.validTo}. Please renew it at the earliest.${smsFooter}`;

    // iOS uses "&body=", Android uses "?body="
    const separator = /iPhone|iPad|iPod/i.test(navigator.userAgent) ? '&' : '?';
    window.location.href = `sms:${phoneNumber}${separator}body=${encodeURIComponent(message)}`;
  };

  // SMS icon only for expiring soon / expired records
  const shouldShowSmsButton = (record) => {
    return record.status === 'expiring_soon' || record.status === 'expired';
  };

  // Determine if WhatsApp button should be shown (expiring only)
  const shouldShowWhatsAppButton = (record) => {
    return (record.status === 'expiring_soon' || record.status === 'expired');
  };

  // Bell alerts, shown by the sidebar's Notifications button
  const pageAlerts = [
    statistics.expiring > 0 && { id: `puc-expiring-${statistics.expiring}`, icon: Clock, title: `${statistics.expiring} PUC expiring soon`, text: 'Within the next 30 days', onClick: () => setStatusFilter('expiring_soon') },
    statistics.expired > 0 && { id: `puc-expired-${statistics.expired}`, icon: ShieldAlert, tone: 'danger', title: `${statistics.expired} PUC expired`, text: 'Renew to keep vehicles legal', onClick: () => setStatusFilter('expired') },
  ].filter(Boolean);
  usePageAlerts(pageAlerts, 'puc', 'count');

  return (
    <>
      <div className="relative isolate min-h-screen bg-canvas">
        <PageWaves palette="teal" />
        <main className="mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8">

          {/* Page heading */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <span className="relative flex h-[60px] w-[60px] shrink-0 items-center justify-center sm:h-16 sm:w-16">
                <svg viewBox="0 0 64 64" aria-hidden="true" className="absolute inset-0 h-full w-full drop-shadow-[0_8px_14px_rgba(20,102,107,0.3)]">
                  <defs>
                    <linearGradient id="pucHex" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#14666b" />
                      <stop offset="1" stopColor="#0f5559" />
                    </linearGradient>
                  </defs>
                  <path d="M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z" fill="url(#pucHex)" />
                </svg>
                <Wind className="relative h-7 w-7 text-white sm:h-8 sm:w-8" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">PUC Records</h1>
                <p className="mt-0.5 text-sm text-slate-600 sm:text-[17px]">Manage and track vehicle PUC details</p>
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
          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            {[
              { key: 'all', title: 'Total PUC', value: statistics.total, icon: CarFront, color: '#115e59', soft: '#e3f5ef', wave: '#c9ede1',
                onClick: () => setStatusFilter('all') },
              { key: 'expiring_soon', title: 'Expiring Soon', value: statistics.expiring, sub: 'Within 30 days', icon: ChartPie, color: '#1e40af', soft: '#e6effb', wave: '#cfe0f6',
                onClick: () => setStatusFilter(statusFilter === 'expiring_soon' ? 'all' : 'expiring_soon') },
              { key: 'expired', title: 'Expired', value: statistics.expired, sub: 'Expired PUC', icon: Hourglass, color: '#6d28d9', soft: '#eeeafb', wave: '#ddd5f6',
                onClick: () => setStatusFilter(statusFilter === 'expired' ? 'all' : 'expired') },
              { key: 'pending', title: 'Pending Payment', value: statistics.pendingPaymentCount, amount: `₹${statistics.pendingPaymentAmount.toLocaleString('en-IN')}`, icon: IndianRupee, color: '#047857', soft: '#e3f5ec', wave: '#c8ecd8',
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

          {/* PUC Table (same card and toolbar as the Fitness page) */}
          <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden">
            {/* New record, filters and exports */}
            <div className="border-b border-slate-100 bg-white px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Search (was in the top bar) */}
                <label className="group relative flex h-10 w-full min-w-0 items-center rounded-[11px] border border-[#b9dcd4] bg-[#eef6f4] shadow-[inset_0_1px_2px_rgba(15,85,89,0.06)] transition duration-150 hover:border-[#9fd8cb] hover:bg-[#e6f3ef] focus-within:border-[#14666b] focus-within:bg-[#e3f5ef] focus-within:ring-4 focus-within:ring-[#14666b]/15 sm:w-auto sm:min-w-[220px] sm:max-w-[400px] sm:flex-1">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#14666b] transition group-hover:text-[#0f5559] group-focus-within:text-[#0f5559]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by vehicle number or owner name..."
                    aria-label="Search by vehicle number or owner name"
                    className="h-full w-full min-w-0 rounded-[11px] bg-transparent pl-10 pr-3 text-[13px] font-medium text-ink placeholder:font-normal placeholder:text-slate-600 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
                  />
                </label>

                {/* New PUC Record (primary) */}
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(true)}
                  className="flex h-10 items-center justify-center gap-2 rounded-[11px] bg-[#14666b] px-4 text-[13px] font-medium text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition duration-150 hover:bg-[#0f5559] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/25 focus-visible:ring-offset-2 cursor-pointer"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.4} />
                  New PUC Record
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

                {/* Excel import and export, grouped at the right end */}
                <div className="flex flex-wrap items-center gap-2.5 lg:ml-auto">
                  <input type="file" accept=".xlsx, .xls" className="hidden" ref={fileInputRef} onChange={handleExcelUpload} />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    className="flex h-10 items-center justify-center gap-2 rounded-[11px] border px-3.5 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition duration-150 hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/25 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 border-slate-200 bg-white"
                  >
                    {isUploading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" strokeWidth={2.1} />}
                    {isUploading ? 'Uploading...' : 'Import Excel'}
                  </button>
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
                  Loading PUC records...
                </p>
              </div>
            )}

            {/* Mobile Card View */}
            <MobileCardView
              records={pucRecords}
              headerGradient='from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef]'
              avatarGradient='from-[#14666b] to-teal-600'
              emptyIconGradient='from-[#e3f5ef] to-[#c9ede1]'
              emptyIconColor='text-teal-700'
              emptyMessage={{
                title: 'No PUC records found',
                description: 'Click "Add New" to add your first record',
              }}
              loadingMessage='Loading PUC records...'
              cardConfig={{
                header: {
                  avatar: null,
                  title: (record) => record.vehicleNumber,
                  subtitle: (record) => (
                    <div className="flex flex-col">
                      {record.vehicleModel && (
                        <span className="text-gray-500 font-medium text-[11px] mt-0.5">{record.vehicleModel}</span>
                      )}
                      {record.mobileNumber && (
                        <a
                          href={`tel:${record.mobileNumber}`}
                          className='flex items-center mt-1 text-blue-600 font-semibold hover:text-blue-700 active:text-blue-800 transition-all cursor-pointer underline decoration-blue-400 underline-offset-2'
                        >
                          <svg className='w-3.5 h-3.5 mr-1 text-blue-600' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                            <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z' />
                          </svg>
                          {record.mobileNumber}
                        </a>
                      )}
                    </div>
                  ),
                  extraInfo: null,
                  showVehicleParts: true,
                },
                body: {
                  showStatus: true,
                  showPayment: true,
                  showValidity: true,
                },
              }}
              actions={[
                {
                  title: 'SMS Reminder',
                  condition: shouldShowSmsButton,
                  onClick: handleSmsClick,
                  bgColor: 'bg-sky-50',
                  textColor: 'text-sky-600',
                  hoverBgColor: 'bg-sky-100',
                  icon: (
                    <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M8 10h.01M12 10h.01M16 10h.01M21 12c0 4.418-4.03 8-9 8a9.86 9.86 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z' />
                    </svg>
                  ),
                },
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
                  title: 'View',
                  onClick: (record) => {
                    setSelectedDetailPuc(record);
                    setIsDetailModalOpen(true);
                  },
                  bgColor: 'bg-purple-100',
                  textColor: 'text-purple-600',
                  hoverBgColor: 'bg-purple-200',
                  icon: (
                    <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M15 12a3 3 0 11-6 0 3 3 0 016 0z' />
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z' />
                    </svg>
                  ),
                },
                {
                  title: 'Edit',
                  onClick: (record) => {
                    setSelectedPuc(record);
                    setIsEditModalOpen(true);
                  },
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
                  title: 'Delete',
                  onClick: handleDeletePuc,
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
                <thead className="bg-[#eef2f8]">
                  <tr>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink pl-6 text-left">Date</th>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink text-left">Vehicle / Owner</th>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink text-left">Validity</th>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink text-left">Payment Details</th>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink text-center">Status</th>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink pr-6 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pucRecords.length > 0 ? (
                    pucRecords.map((record) => {
                      const due = (record.balance || 0) > 0;
                      const pill = STATUS_PILL[record.status];
                      return (
                        <tr key={record.id} className="transition-colors hover:bg-[#f6f9fd]">
                          {/* Date */}
                          <td className="whitespace-nowrap py-4 pl-5 2xl:pl-6 pr-3 2xl:pr-4">
                            <span className="flex items-center gap-2.5 text-sm 2xl:text-[15px] text-ink">
                              <CalendarDays aria-hidden="true" className="h-[18px] w-[18px] text-slate-400" />
                              {record.date || '-'}
                            </span>
                          </td>

                          {/* Vehicle / Owner / Mobile */}
                          <td className="px-3 2xl:px-4 py-4">
                            <div className="space-y-1">
                              <span className="flex items-center gap-2 whitespace-nowrap text-sm 2xl:text-[15px] font-bold text-ink">
                                <Truck aria-hidden="true" className="h-4 w-4 shrink-0 text-blue-800" strokeWidth={2.4} />
                                {spacedVehicleNo(record.vehicleNumber)}
                              </span>
                              {record.vehicleModel && (
                                <span className="block pl-6 text-xs font-semibold text-slate-500">{record.vehicleModel}</span>
                              )}
                              {record.ownerName && (
                                <span className="flex items-center gap-2 text-sm text-slate-700">
                                  <User aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                                  {record.ownerName}
                                </span>
                              )}
                              {record.mobileNumber && (
                                <span className="flex items-center gap-2 text-sm text-slate-600">
                                  <Phone aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                                  {record.mobileNumber}
                                </span>
                              )}
                              <OrderBadge number={record.orderNumber} />
                            </div>
                          </td>

                          {/* Validity */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4">
                            <div className="inline-flex flex-col gap-1.5">
                              <span title="Valid from" className="inline-flex items-center gap-1.5 rounded-lg bg-[#e3f5ec] px-2 2xl:px-2.5 py-1 text-sm font-semibold text-emerald-700">
                                <ArrowUp aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
                                {record.validFrom || '-'}
                              </span>
                              <span title="Valid to" className="inline-flex items-center gap-1.5 rounded-lg bg-[#fbe9ec] px-2 2xl:px-2.5 py-1 text-sm font-semibold text-rose-700">
                                <ArrowDown aria-hidden="true" className="h-4 w-4" strokeWidth={2.4} />
                                {record.validTo || '-'}
                              </span>
                            </div>
                          </td>

                          {/* Payment details: total, paid and balance, one per line */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4">
                            <dl className="grid w-max grid-cols-[auto_auto] items-baseline gap-x-3 gap-y-1">
                              <dt className="text-xs text-slate-500">Total Fee</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-bold tabular-nums text-ink">{inr(record.totalFee)}</dd>
                              <dt className="text-xs text-slate-500">Paid</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-semibold tabular-nums text-emerald-700">{inr(record.paid)}</dd>
                              <dt className="text-xs text-slate-500">Balance</dt>
                              <dd className={`text-right text-sm 2xl:text-[15px] font-semibold tabular-nums ${due ? 'text-rose-600' : 'text-slate-500'}`}>{inr(record.balance)}</dd>
                            </dl>
                          </td>

                          {/* Status */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4 text-center">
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

                          {/* Actions (same as the Insurance page): view, then a menu with edit and delete */}
                          <td className="whitespace-nowrap py-4 pl-3 2xl:pl-4 pr-5 2xl:pr-6">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleViewClick(record)}
                                title="View PUC details"
                                aria-label="View PUC details"
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-blue-700 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-blue-200 hover:bg-blue-50"
                              >
                                <Eye className="h-[18px] w-[18px]" strokeWidth={2.2} />
                              </button>
                              <RowActionsMenu
                                size="h-9 w-9"
                                actions={[
                                  { key: 'edit', label: 'Edit', icon: Pencil, onClick: () => handleEditClick(record) },
                                  { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => handleDeletePuc(record), danger: true },
                                ]}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan="6" className="px-4 py-12 text-center">
                        <p className="text-sm font-semibold text-slate-600">No PUC records found</p>
                        <p className="mt-1 text-xs text-slate-500">{searchQuery || statusFilter !== 'all' ? 'Try a different search or filter.' : 'Click "New PUC Record" to add your first record.'}</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

          </div>

          {/* Pagination */}
          {!loading && pucRecords.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">
                Showing {(pagination.currentPage - 1) * pagination.limit + 1} to {(pagination.currentPage - 1) * pagination.limit + pucRecords.length} of {pagination.totalRecords} records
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

      {/* Add PUC Modal - Lazy Loaded */}
      {isAddModalOpen && (
        <AddPucModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onSubmit={handleAddPuc}
        />
      )}

      {/* Edit PUC Modal - Lazy Loaded */}
      {isEditModalOpen && (
        <EditPucModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSubmit={handleEditPuc}
          puc={selectedPuc}
        />
      )}

      {/* PUC Detail Modal - Lazy Loaded */}
      {isDetailModalOpen && (
        <PucDetailModal
          isOpen={isDetailModalOpen}
          onClose={() => {
            setIsDetailModalOpen(false);
            setSelectedDetailPuc(null);
          }}
          puc={selectedDetailPuc}
        />
      )}

      {/* Preview Modal */}
      <PreviewPucImportModal
        isOpen={isPreviewModalOpen}
        onClose={() => setIsPreviewModalOpen(false)}
        data={previewData}
        onSave={handleConfirmImport}
        isSaving={isUploading}
      />

    </>
  );
};

export default Puc;
