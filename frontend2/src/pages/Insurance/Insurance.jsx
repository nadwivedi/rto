import { useState, useEffect, useRef } from "react";
import OrderBadge from '../../components/OrderBadge'
import { useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { useAuth } from "../../context/AuthContext";
import { toast } from "react-toastify";
import * as XLSX from "xlsx";
import AddInsuranceModal from "./components/AddInsuranceModal";
import InsuranceDetailModal from "./components/InsuranceDetailModal";
import PreviewInsuranceImportModal from "./components/PreviewInsuranceImportModal";
import { PageWaves } from "../../components/Waves";
import { usePageAlerts } from "../../layout/notificationsContext";
import RowActionsMenu from "../../components/RowActionsMenu";
import { productTypeLabel } from "./productTypes";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock, ShieldAlert, FileText, Hourglass, ShieldCheck, Wallet, Eye, Pencil, Trash2, Plus, ListFilter, Upload, Download, LoaderCircle, Search } from "lucide-react";
import MobileCardView from "../../components/MobileCardView";
import { getVehicleNumberDesign } from "../../context/ThemeContext";

const API_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

import { getStatusColor, getStatusText, getEffectiveStatus } from "../../utils/statusUtils";
import { getVehicleNumberParts } from "../../utils/vehicleNoCheck";

// Status chips in the Vehicle Registration palette: Active green, Expiring Soon amber, Expired rose
const STATUS_PILL = {
  active: { cls: 'bg-[#e3f5ec] text-emerald-800', dot: 'bg-emerald-500' },
  expiring_soon: { cls: 'bg-amber-50 text-amber-800', dot: 'bg-amber-500' },
  expired: { cls: 'bg-[#fbe9ec] text-rose-700', dot: 'bg-rose-500' },
};

// Page numbers with gaps: 1 2 3 … 8 (same as Vehicle Registration)
const pageNumbers = (page, total) => {
  const want = new Set([1, total, page - 1, page, page + 1]);
  const nums = [...want].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const out = [];
  nums.forEach((n, k) => {
    if (k && n - nums[k - 1] > 1) out.push(`gap-${n}`);
    out.push(n);
  });
  return out;
};


// Header expiry window; values are the ones the Filters panel's "Validity Period" already uses
const EXPIRY_WINDOWS = [
  { value: '', label: 'All Records' },
  { value: '7', label: 'Next 7 Days' },
  { value: '30', label: 'Next 30 Days' },
  { value: '45', label: 'Next 45 Days' },
  { value: '60', label: 'Next 60 Days' },
  { value: 'expired', label: 'Expired' },
]

const Insurance = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const vehicleDesign = getVehicleNumberDesign();
  const [insurances, setInsurances] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedInsurance, setSelectedInsurance] = useState(null);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [companyFilter, setCompanyFilter] = useState("");
  const [companies, setCompanies] = useState([]);
  const [productFilter, setProductFilter] = useState("");
  const [products, setProducts] = useState([]);
  const [validityFilter, setValidityFilter] = useState("");
  const [agentFilter, setAgentFilter] = useState("");
  const [agents, setAgents] = useState([]);
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [draftCompanyFilter, setDraftCompanyFilter] = useState("");
  const [draftProductFilter, setDraftProductFilter] = useState("");
  const [draftValidityFilter, setDraftValidityFilter] = useState("");
  const [draftAgentFilter, setDraftAgentFilter] = useState("");
  const fileInputRef = useRef(null);
  const [isUploading, setIsUploading] = useState(false);
  const [previewData, setPreviewData] = useState([]);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [pagination, setPagination] = useState({
    currentPage: 1,
    totalPages: 1,
    totalRecords: 0,
    limit: 20,
  });
  const [stats, setStats] = useState({
    total: 0,
    active: 0,
    expiringSoon: 0,
    expired: 0,
    pendingPaymentCount: 0,
    pendingPaymentAmount: 0,
  });

  useEffect(() => {
    if (!location.state?.openAddModal) return;

    setIsAddModalOpen(true);
    navigate(location.pathname, { replace: true, state: {} });
  }, [location.pathname, location.state, navigate]);

  const fetchStatistics = async () => {
    try {
      const response = await axios.get(`${API_URL}/api/insurance/statistics`, { withCredentials: true });
      if (response.data.success) {
        const { insurance, pendingPayments } = response.data.data;
        setStats({
          total: insurance.total,
          active: insurance.active,
          expiringSoon: insurance.expiringSoon,
          expired: insurance.expired,
          pendingPaymentCount: pendingPayments.count,
          pendingPaymentAmount: pendingPayments.amount,
        });
      }
    } catch (error) {
      console.error("Error fetching statistics:", error);
    }
  };

  const fetchCompanies = async () => {
    try {
      const res = await axios.get(`${API_URL}/api/insurance/companies`, { withCredentials: true });
      if (res.data.success) setCompanies(res.data.data);
    } catch (e) {
      console.error('Error fetching companies:', e);
    }
  };

  const fetchAgents = async () => {
    try {
      const res = await axios.get(`${API_URL}/api/agents?all=true`, { withCredentials: true });
      if (res.data.success) setAgents(res.data.data);
    } catch (e) {
      console.error('Error fetching agents:', e);
    }
  };

  // Toggle filter dropdown and seed drafts from applied filters when opening
  const handleToggleFilterDropdown = () => {
    if (!showFilterDropdown) {
      setDraftCompanyFilter(companyFilter);
      setDraftProductFilter(productFilter);
      setDraftValidityFilter(validityFilter);
      setDraftAgentFilter(agentFilter);
    }
    setShowFilterDropdown(!showFilterDropdown);
  };

  // Apply draft filters, then close the dropdown
  const handleApplyFilters = () => {
    setCompanyFilter(draftCompanyFilter);
    setProductFilter(draftProductFilter);
    setValidityFilter(draftValidityFilter);
    setAgentFilter(draftAgentFilter);
    if (draftValidityFilter) setStatusFilter('all');
    setShowFilterDropdown(false);
  };

  const handleExportExcel = async () => {
    try {
      const params = {
        ...(statusFilter !== "all" ? { status: statusFilter } : {}),
        ...(companyFilter ? { company: companyFilter } : {}),
        ...(productFilter ? { product: productFilter } : {}),
        ...(agentFilter ? { agentId: agentFilter } : {}),
        ...(debouncedSearchQuery ? { search: debouncedSearchQuery } : {}),
      };

      const response = await axios.get(`${API_URL}/api/insurance/export`, {
        params,
        withCredentials: true,
      });

      if (!response.data.success) {
        toast.error("Failed to export insurance data", { position: "top-right", autoClose: 3000 });
        return;
      }

      const data = response.data.data;

      if (!data || data.length === 0) {
        toast.info("No insurance records to export", { position: "top-right", autoClose: 3000 });
        return;
      }

      const mappedData = data.map((item) => ({
        "Policy Number": item.policyNumber,
        "Insurance Company": item.insuranceCompany,
        "Product Type": item.productType,
        "Policy Holder": item.policyHolderName,
        "Vehicle Number": item.vehicleNumber,
        "Mobile Number": item.mobileNumber,
        "Valid From": item.validFrom,
        "Valid To": item.validTo,
        "TP Valid From": item.thirdPartyValidFrom || '',
        "TP Valid To": item.thirdPartyValidTo || '',
        "Total Fee": item.totalFee || 0,
        "Paid": item.paid || 0,
        "Balance": item.balance || 0,
        "Profit": item.profit || 0,
        "Status": item.status,
        "Our Commission": item.ourCommission || 0,
        "Our Commission %": item.ourCommissionPercent || 0,
        "Agent Commission": item.commission || 0,
        "Commission Basis": item.commissionBasis ? (item.commissionBasis === 'od' ? 'OD' : item.commissionBasis === 'tp' ? 'TP' : item.commissionBasis === 'net' ? 'Net' : item.commissionBasis === 'gross' ? 'Gross' : item.commissionBasis) : '',
        "Agent Commission %": item.commissionPercent || 0,
        "Remarks": item.remarks || "",
      }));

      const worksheet = XLSX.utils.json_to_sheet(mappedData);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Insurance");
      XLSX.writeFile(workbook, `Insurance_${new Date().toISOString().split("T")[0]}.xlsx`);

      toast.success(`Exported ${data.length} insurance records`, { position: "top-right", autoClose: 3000 });
    } catch (error) {
      console.error("Error exporting insurance:", error);
      toast.error("Failed to export insurance data", { position: "top-right", autoClose: 3000 });
    }
  };

  // ---------- Excel import ----------
  const parseExcelDate = (excelDate) => {
    if (!excelDate && excelDate !== 0) return "";
    if (typeof excelDate === "number") {
      try {
        const d = XLSX.SSF.parse_date_code(excelDate);
        if (d && d.y && d.m && d.d) {
          return `${String(d.d).padStart(2, "0")}-${String(d.m).padStart(2, "0")}-${d.y}`;
        }
      } catch (err) {
        console.warn("SSF date parse error:", err);
      }
    }
    const str = String(excelDate).trim();
    if (!str) return "";
    const parts = str.split(/[-/.]/);
    if (parts.length === 3) {
      if (parts[0].length === 4) {
        return `${parts[2].padStart(2, "0")}-${parts[1].padStart(2, "0")}-${parts[0]}`;
      }
      if (parts[2].length === 4) {
        return `${parts[0].padStart(2, "0")}-${parts[1].padStart(2, "0")}-${parts[2]}`;
      }
    }
    return str;
  };

  // Normalized header -> record field. Columns not listed here
  // (Registration Date, Vehicle Type, Fuel Type, Days, Expiry Status, Notification) are skipped.
  const INSURANCE_IMPORT_COLUMNS = {
    date: ["date", "workdate", "entrydate"],
    customerName: ["customername", "customer", "name", "ownername", "policyholdername", "insuredname"],
    mobileNumber: ["mobilenumber", "mobileno", "mobile", "phone", "phoneno", "contactno"],
    vehicleNumber: ["vehicleno", "vehiclenumber", "registrationno", "registrationnumber", "regno"],
    serviceType: ["servicetype", "service", "producttype", "policytype"],
    validTo: ["expirydate", "expiry", "expdate", "validupto", "validto"],
    referralName: ["referralname", "referral", "referredby", "agentname", "brokername"],
    premiumAmount: ["premiumamt", "premiumamount", "premium"],
    discountAmount: ["discountamount", "discountamt", "discount"],
    paidAmount: ["paidamount", "paidamt", "paid"],
    remainingAmount: ["remainingamount", "remainingamt", "remaining", "balance", "balanceamount"],
  };

  const handleExcelUpload = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const resetInput = () => {
      if (fileInputRef.current) fileInputRef.current.value = "";
    };

    setIsUploading(true);
    const reader = new FileReader();
    reader.onerror = () => {
      toast.error("Could not read the file.");
      setIsUploading(false);
      resetInput();
    };
    reader.onload = (e) => {
      try {
        const workbook = XLSX.read(new Uint8Array(e.target.result), { type: "array" });
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "" });
        if (!rawRows || rawRows.length === 0) {
          toast.error("Excel file is empty");
          return;
        }

        const norm = (h) => String(h || "").toLowerCase().replace(/[^a-z0-9]/g, "");

        // Header row = first row (within first 15) that has a vehicle column and an expiry column
        let headerRowIndex = 0;
        for (let i = 0; i < Math.min(15, rawRows.length); i++) {
          const cells = (rawRows[i] || []).map(norm);
          if (
            cells.some((c) => INSURANCE_IMPORT_COLUMNS.vehicleNumber.includes(c)) &&
            cells.some((c) => INSURANCE_IMPORT_COLUMNS.validTo.includes(c))
          ) {
            headerRowIndex = i;
            break;
          }
        }

        const headers = (rawRows[headerRowIndex] || []).map(norm);
        const idx = {};
        Object.entries(INSURANCE_IMPORT_COLUMNS).forEach(([field, aliases]) => {
          idx[field] = headers.findIndex((h) => aliases.includes(h));
        });

        if (idx.vehicleNumber === -1 || idx.validTo === -1) {
          toast.error("Could not find 'Vehicle No' and 'Expiry Date' columns in the Excel file.");
          return;
        }

        const cell = (row, field) =>
          idx[field] !== -1 && row[idx[field]] !== undefined ? String(row[idx[field]]).trim() : "";

        const records = [];
        for (let i = headerRowIndex + 1; i < rawRows.length; i++) {
          const row = rawRows[i];
          if (!row || row.length === 0) continue;

          const vehicleNumber = cell(row, "vehicleNumber").replace(/\s+/g, "").toUpperCase();
          const validTo = idx.validTo !== -1 ? parseExcelDate(row[idx.validTo]) : "";
          if (!vehicleNumber || !validTo) continue;

          records.push({
            date: idx.date !== -1 ? parseExcelDate(row[idx.date]) : "",
            customerName: cell(row, "customerName"),
            mobileNumber: cell(row, "mobileNumber"),
            vehicleNumber,
            serviceType: cell(row, "serviceType"),
            validTo,
            referralName: cell(row, "referralName"),
            premiumAmount: cell(row, "premiumAmount"),
            discountAmount: cell(row, "discountAmount"),
            paidAmount: cell(row, "paidAmount"),
            remainingAmount: cell(row, "remainingAmount"),
          });
        }

        if (records.length === 0) {
          toast.error("No valid records found. Each row needs a Vehicle No and an Expiry Date.");
          return;
        }

        setPreviewData(records);
        setIsPreviewModalOpen(true);
      } catch (err) {
        console.error("Error parsing excel:", err);
        toast.error("Error parsing Excel file. Please ensure it is correctly formatted.");
      } finally {
        setIsUploading(false);
        resetInput();
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleConfirmImport = async () => {
    setIsUploading(true);
    try {
      const response = await axios.post(
        `${API_URL}/api/insurance/import/bulk`,
        { records: previewData },
        { withCredentials: true }
      );
      if (response.data.success) {
        toast.success(response.data.message);
        fetchInsurances(1);
        fetchStatistics();
        setIsPreviewModalOpen(false);
        setPreviewData([]);
      } else {
        toast.error(response.data.message || "Import failed");
      }
    } catch (error) {
      console.error("Error importing bulk data:", error);
      toast.error(error.response?.data?.message || "Error saving data.");
    } finally {
      setIsUploading(false);
    }
  };

  // Fetch insurance records from API
  const fetchInsurances = async (page = pagination.currentPage) => {
    setLoading(true);
    try {
      let url = `${API_URL}/api/insurance`;
      const params = {
        page,
        limit: pagination.limit,
        search: debouncedSearchQuery,
        ...(companyFilter ? { company: companyFilter } : {}),
        ...(productFilter ? { product: productFilter } : {}),
        ...(agentFilter ? { agentId: agentFilter } : {}),
        ...(validityFilter ? { validity: validityFilter } : {}),
      };

      if (statusFilter !== "all") {
        // Convert underscore to hyphen for API endpoints
        const filterPath = statusFilter.replace("_", "-");
        url = `${API_URL}/api/insurance/${filterPath}`;
      }

      const response = await axios.get(url, { params, withCredentials: true });

      if (response.data.success) {
        setInsurances(response.data.data);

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
      console.error("Error fetching insurance records:", error);
      toast.error(
        "Failed to fetch insurance records. Please check if the backend server is running.",
        {
          position: "top-right",
          autoClose: 3000,
        }
      );
    } finally {
      setLoading(false);
    }
  };

  // Debounce search query to avoid losing focus on every keystroke
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 500); // 500ms delay

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Load insurance records on component mount and when filters change
  useEffect(() => {
    if (debouncedSearchQuery.length === 0 || debouncedSearchQuery.length >= 4) {
      fetchInsurances(1);
      fetchStatistics();
    }
  }, [debouncedSearchQuery, statusFilter, companyFilter, productFilter, validityFilter, agentFilter]);

  const fetchProducts = async () => {
    try {
      const res = await axios.get(`${API_URL}/api/insurance/products`, { withCredentials: true });
      if (res.data.success) setProducts(res.data.data);
    } catch (e) {
      console.error('Error fetching products:', e);
    }
  };

  useEffect(() => { fetchCompanies(); fetchProducts(); fetchAgents(); }, []);

  // Close filter dropdown on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setShowFilterDropdown(false);
    };
    if (showFilterDropdown) {
      document.addEventListener('keydown', handleKeyDown);
      return () => document.removeEventListener('keydown', handleKeyDown);
    }
  }, [showFilterDropdown]);

  // Page change handler
  const handlePageChange = (newPage) => {
    fetchInsurances(newPage);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // No need for client-side filtering anymore - server handles it
  const filteredInsurances = insurances;

  const handleAddInsurance = async () => {
    // Modal handles API call internally, just refresh data
    await fetchInsurances();
    await fetchStatistics();
  };

  const handleEditClick = (insurance) => {
    setSelectedInsurance(insurance);
    setIsEditModalOpen(true);
  };

  const handleViewClick = (insurance) => {
    setSelectedInsurance(insurance);
    setIsDetailModalOpen(true);
  };

  const handleEditInsurance = async () => {
    // Modal handles API call internally, just refresh data
    await fetchInsurances();
    await fetchStatistics();
    setIsEditModalOpen(false);
    setSelectedInsurance(null);
  };

  const handleDeleteInsurance = async (insurance) => {
    // Show confirmation dialog
    const confirmDelete = window.confirm(
      `Are you sure you want to delete this insurance?\n\n` +
        `Vehicle Number: ${insurance.vehicleNumber}\n` +
        `Policy Number: ${insurance.policyNumber}\n\n` +
        `This action cannot be undone.`
    );

    if (!confirmDelete) {
      return;
    }

    try {
      const response = await axios.delete(
        `${API_URL}/api/insurance/${insurance._id}`,
        { withCredentials: true }
      );

      if (response.data.success) {
        toast.success("Insurance record deleted successfully!", {
          position: "top-right",
          autoClose: 3000,
        });
        await fetchInsurances();
      } else {
        toast.error(
          response.data.message || "Failed to delete insurance record",
          {
            position: "top-right",
            autoClose: 3000,
          }
        );
      }
    } catch (error) {
      toast.error("Error deleting insurance record. Please try again.", {
        position: "top-right",
        autoClose: 3000,
      });
      console.error("Error:", error);
    }
  };

  // Mark insurance as paid
  const handleMarkAsPaid = async (insurance) => {
    const confirmPaid = window.confirm(
      `Are you sure you want to mark this payment as PAID?\n\n` +
      `Vehicle Number: ${insurance.vehicleNumber}\n` +
      `Policy Number: ${insurance.policyNumber}\n` +
      `Total Fee: ₹${(insurance.totalFee || 0).toLocaleString('en-IN')}\n` +
      `Current Balance: ₹${(insurance.balance || 0).toLocaleString('en-IN')}\n\n` +
      `This will set Paid = ₹${(insurance.totalFee || 0).toLocaleString('en-IN')} and Balance = ₹0`
    );

    if (!confirmPaid) return;

    try {
      const response = await axios.patch(`${API_URL}/api/insurance/${insurance._id}/mark-as-paid`, {}, { withCredentials: true });
      if (!response.data.success) throw new Error(response.data.message || 'Failed to mark payment as paid');

      toast.success('Payment marked as paid successfully!', { position: 'top-right', autoClose: 3000 });
      await fetchInsurances();
    } catch (error) {
      console.error('Error marking payment as paid:', error);
      toast.error(`Failed to mark payment as paid: ${error.message}`, { position: 'top-right', autoClose: 3000 });
    }
  };


  // Helper function to open WhatsApp with custom message
  const handleWhatsAppClick = async (insurance) => {
    if (!insurance.mobileNumber || insurance.mobileNumber === 'N/A') {
      toast.error('Mobile number not available for this record', {
        position: 'top-right',
        autoClose: 3000
      });
      return;
    }

    try {
      // Increment WhatsApp message count in backend
      const response = await axios.patch(
        `${API_URL}/api/insurance/${insurance._id}/whatsapp-increment`,
        {},
        { withCredentials: true }
      );

      if (response.data.success) {
        // Update the local state with new count and last sent time
        setInsurances(prevInsurances =>
          prevInsurances.map(ins =>
            ins._id === insurance._id
              ? {
                  ...ins,
                  whatsappMessageCount: response.data.data.whatsappMessageCount,
                  lastWhatsappSentAt: response.data.data.lastWhatsappSentAt
                }
              : ins
          )
        );
      }
    } catch (error) {
      console.error('Error incrementing WhatsApp count:', error);
      // Continue with WhatsApp even if count update fails
    }

    // Format mobile number (remove spaces, dashes, etc.)
    let phoneNumber = insurance.mobileNumber.replace(/\D/g, '');

    // Add +91 country code if not already present
    if (!phoneNumber.startsWith('91')) {
      phoneNumber = '91' + phoneNumber;
    }

    // Create custom message
    let message = `Hello,\n\n`;

    if ((insurance.balance || 0) > 0) {
      message += `Your payment of ₹${(insurance.balance || 0).toLocaleString('en-IN')} is pending for Insurance.\n`;
      message += `Vehicle Number: ${insurance.vehicleNumber}\n`;
      message += `Policy Number: ${insurance.policyNumber}\n\n`;
    }

    const effectiveStatus = getEffectiveStatus(insurance);
    if (effectiveStatus === 'expiring_soon' || effectiveStatus === 'expired') {
      const isThirdParty = effectiveStatus !== insurance.status;
      const statusText = effectiveStatus === 'expired' ? 'has expired' : 'is going to expire';
      const expiryField = isThirdParty ? 'Third Party Insurance' : 'Insurance';
      const expiryDate = isThirdParty ? insurance.thirdPartyValidTo : insurance.validTo;
      message += `Your ${expiryField} ${statusText} on ${expiryDate}.\n`;
      message += `Vehicle Number: ${insurance.vehicleNumber}\n`;
      message += `Policy Number: ${insurance.policyNumber}\n`;
      message += `Please renew your insurance at the earliest.\n\n`;
    }

    message += `Thank you for your cooperation.`;

    // Open WhatsApp directly (not web)
    const whatsappURL = `whatsapp://send?phone=${phoneNumber}&text=${encodeURIComponent(message)}`;
    window.location.href = whatsappURL;
  };

  // Determine if WhatsApp button should be shown
  const shouldShowWhatsAppButton = (insurance) => {
    const effStatus = getEffectiveStatus(insurance);
    return (effStatus === 'expiring_soon' || effStatus === 'expired' || (insurance.balance || 0) > 0);
  };

  // Handler to send insurance document via WhatsApp
  const handleSendDocumentWhatsApp = (insurance) => {
    if (!insurance.mobileNumber || insurance.mobileNumber === 'N/A') {
      toast.error('Mobile number not available for this record', {
        position: 'top-right',
        autoClose: 3000
      });
      return;
    }

    if (!insurance.insuranceDocument) {
      toast.error('No insurance document available to send', {
        position: 'top-right',
        autoClose: 3000
      });
      return;
    }

    // Format mobile number (remove spaces, dashes, etc.)
    let phoneNumber = insurance.mobileNumber.replace(/\D/g, '');

    // Add country code if not present (assuming India +91)
    if (!phoneNumber.startsWith('91') && phoneNumber.length === 10) {
      phoneNumber = '91' + phoneNumber;
    }

    // Create WhatsApp message with document link
    const documentURL = `${API_URL}${insurance.insuranceDocument}`;

    let message = `Hello,\n\n`;
    message += `Here is your Insurance Document for vehicle *${insurance.vehicleNumber}*\n\n`;
    message += `📋 *Policy Details:*\n`;
    message += `Policy Number: ${insurance.policyNumber}\n`;
    message += `Valid From: ${insurance.validFrom}\n`;
    message += `Valid To: ${insurance.validTo}\n\n`;
    message += `📄 *Document Link:*\n${documentURL}\n\n`;
    message += `Thank you!`;

    // Open WhatsApp directly (not web)
    const whatsappURL = `whatsapp://send?phone=${phoneNumber}&text=${encodeURIComponent(message)}`;
    window.location.href = whatsappURL;
  };

  // Open the phone's SMS app with a preloaded expiry message (user just taps Send)
  const handleSmsClick = (insurance) => {
    if (!insurance.mobileNumber || insurance.mobileNumber === 'N/A') {
      toast.error('Mobile number not available for this record', { position: 'top-right', autoClose: 3000 });
      return;
    }

    const phoneNumber = insurance.mobileNumber.replace(/\D/g, '').slice(-10);
    const effectiveStatus = getEffectiveStatus(insurance);
    const isThirdParty = effectiveStatus !== insurance.status;
    const expiryField = isThirdParty ? 'Third Party Insurance' : 'Insurance';
    const expiryDate = isThirdParty ? insurance.thirdPartyValidTo : insurance.validTo;
    const statusText = effectiveStatus === 'expired' ? 'has expired' : 'will expire';

    // Office name and address, same as the WhatsApp alert footer
    const officeName = user?.billName || user?.name || 'RTO Services';
    const officeAddress = user?.address?.trim() || '';
    const smsFooter = `\n\n- ${officeName}${officeAddress ? `\n${officeAddress}` : ''}`;

    const message = `Dear Customer, your vehicle ${insurance.vehicleNumber} ${expiryField} ${statusText} on ${expiryDate}. Please renew it at the earliest.${smsFooter}`;

    // iOS uses "&body=", Android uses "?body="
    const separator = /iPhone|iPad|iPod/i.test(navigator.userAgent) ? '&' : '?';
    window.location.href = `sms:${phoneNumber}${separator}body=${encodeURIComponent(message)}`;
  };

  // SMS icon only for expiring soon / expired insurance
  const shouldShowSmsButton = (insurance) => {
    const effStatus = getEffectiveStatus(insurance);
    return effStatus === 'expiring_soon' || effStatus === 'expired';
  };

  // Determine if document WhatsApp button should be shown
  const shouldShowDocumentWhatsAppButton = (insurance) => {
    return insurance.insuranceDocument && insurance.insuranceDocument.trim() !== '';
  };

  // Bell alerts, shown by the sidebar's Notifications button
  const pageAlerts = [
    stats.expiringSoon > 0 && { id: `ins-soon-${stats.expiringSoon}`, title: `${stats.expiringSoon} insurance expiring soon`, text: 'Within 30 days', tone: 'warning', icon: Clock, onClick: () => { setValidityFilter(''); setStatusFilter('expiring_soon') } },
    stats.expired > 0 && { id: `ins-expired-${stats.expired}`, title: `${stats.expired} insurance expired`, text: 'Renew them', tone: 'danger', icon: ShieldAlert, onClick: () => { setValidityFilter(''); setStatusFilter('expired') } },
  ].filter(Boolean);
  usePageAlerts(pageAlerts, 'insurance', 'dot');

  return (
    <>
      <div className="relative isolate min-h-screen bg-canvas">
        {/* Soft pale blue / lavender / icy waves: large ones behind the header, gentler ones further down */}
        <PageWaves palette='teal' />
        {/* Same container as the Dashboard */}
        <main className="mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8">
          {/* Page header */}
          <header className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <svg className="h-14 w-14 shrink-0 drop-shadow-[0_8px_14px_rgba(11,27,63,0.28)] sm:h-16 sm:w-16" viewBox="0 0 64 64" aria-hidden="true">
                <path d="M32 4 L54 11.5 C 55.3 12 56 13.1 56 14.4 V 30 C 56 44.5 46.2 55.2 33.2 59.7 C 32.4 60 31.6 60 30.8 59.7 C 17.8 55.2 8 44.5 8 30 V 14.4 C 8 13.1 8.7 12 10 11.5 Z" fill="#14666b" />
                <path d="M32 9.5 L50.5 15.8 V 30 C 50.5 41.6 42.8 50.6 32 54.6 C 21.2 50.6 13.5 41.6 13.5 30 V 15.8 Z" fill="none" stroke="#ffffff" strokeOpacity="0.18" strokeWidth="1.5" />
                <path d="M22.5 31.5 L29 38 L42 24.5" fill="none" stroke="#ffffff" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <div className="min-w-0">
                <h1 className="text-[26px] font-extrabold leading-tight tracking-tight text-ink sm:text-[32px]">Insurance Records</h1>
                <p className="mt-0.5 text-[15px] text-slate-600 sm:text-base">Manage and track vehicle insurance details</p>
              </div>
            </div>
            {/* Expiry window: the same filter as "Validity Period" in Filters */}
            <label className="relative flex h-11 shrink-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-white/90 pl-3.5 pr-3 text-[15px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-10px_rgba(15,23,42,0.25)] backdrop-blur transition hover:border-slate-300 focus-within:border-blue-400 focus-within:ring-4 focus-within:ring-blue-500/10">
              <span className="sr-only">Expiry window</span>
              <CalendarDays aria-hidden="true" className="h-[18px] w-[18px] text-slate-700" />
              <span aria-hidden="true" className="whitespace-nowrap">{(EXPIRY_WINDOWS.find((w) => w.value === validityFilter) || EXPIRY_WINDOWS[0]).label}</span>
              <ChevronDown aria-hidden="true" className="h-4 w-4 text-slate-600" />
              <select value={validityFilter} onChange={(e) => setValidityFilter(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0">
                {EXPIRY_WINDOWS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
              </select>
            </label>
          </header>

          {/* Summary cards (Fitness page design): click one to filter the table (same filters as before) */}
          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            {[
              { key: 'all', title: 'Total Insurance', value: stats.total, icon: FileText, color: '#115e59', soft: '#e3f5ef', wave: '#c9ede1',
                onClick: () => { setStatusFilter('all'); setValidityFilter('') } },
              { key: 'expiring_soon', title: 'Expiring Soon', value: stats.expiringSoon, sub: '(within 30 days)', icon: Hourglass, color: '#1e40af', soft: '#e6effb', wave: '#cfe0f6',
                onClick: () => { setValidityFilter(''); setStatusFilter(statusFilter === 'expiring_soon' ? 'all' : 'expiring_soon') } },
              { key: 'expired', title: 'Expired', value: stats.expired, icon: ShieldCheck, color: '#6d28d9', soft: '#eeeafb', wave: '#ddd5f6',
                onClick: () => { setValidityFilter(''); setStatusFilter(statusFilter === 'expired' ? 'all' : 'expired') } },
              { key: 'pending', title: 'Pending Payment', value: stats.pendingPaymentCount, amount: `₹${stats.pendingPaymentAmount.toLocaleString('en-IN')}`, icon: Wallet, color: '#047857', soft: '#e3f5ec', wave: '#c8ecd8',
                onClick: () => { setValidityFilter(''); setStatusFilter(statusFilter === 'pending' ? 'all' : 'pending') } },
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

          {/* Loading State */}
          {loading && (
            <div className="flex flex-col justify-center items-center py-20">
              <div className="relative">
                <div className="w-16 h-16 bg-[#14666b] rounded-2xl animate-pulse shadow-lg"></div>
                <div className="absolute inset-0 w-16 h-16 border-4 border-[#0f5559] border-t-transparent rounded-2xl animate-spin"></div>
              </div>
              <div className="mt-6 text-center">
                <p className="text-xl font-black text-[#14666b] mb-1">
                  Loading Insurance Records
                </p>
                <p className="text-sm text-gray-600">
                  Please wait while we fetch your data...
                </p>
              </div>
            </div>
          )}

          {!loading && (
            <>
              {/* Insurance Table */}
              <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden">
                {/* Search and Filters Header */}
                <div className="border-b border-slate-100 bg-white px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    {/* Search (was in the top bar): vehicle no, policy no or owner name */}
                    <label className="group relative flex h-10 w-full min-w-0 items-center rounded-[11px] border border-[#b9dcd4] bg-[#eef6f4] shadow-[inset_0_1px_2px_rgba(15,85,89,0.06)] transition duration-150 hover:border-[#9fd8cb] hover:bg-[#e6f3ef] focus-within:border-[#14666b] focus-within:bg-[#e3f5ef] focus-within:ring-4 focus-within:ring-[#14666b]/15 sm:w-auto sm:min-w-[220px] sm:max-w-[400px] sm:flex-1">
                      <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#14666b] transition group-hover:text-[#0f5559] group-focus-within:text-[#0f5559]" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value.toUpperCase())}
                        placeholder="Search by Vehicle No, Policy No, or Owner Name..."
                        aria-label="Search by Vehicle No, Policy No, or Owner Name"
                        className="h-full w-full min-w-0 rounded-[11px] bg-transparent pl-10 pr-3 text-[13px] font-medium text-ink placeholder:font-normal placeholder:text-slate-600 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
                      />
                    </label>

                    {/* New Insurance Record (primary) */}
                    <button
                      type="button"
                      onClick={() => setIsAddModalOpen(true)}
                      className="flex h-10 items-center justify-center gap-2 rounded-[11px] bg-[#14666b] px-4 text-[13px] font-medium text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition duration-150 hover:bg-[#0f5559] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/25 focus-visible:ring-offset-2 cursor-pointer"
                    >
                      <Plus className="h-4 w-4" strokeWidth={2.4} />
                      New Insurance Record
                    </button>

                    {/* Filter Button with Dropdown */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={handleToggleFilterDropdown}
                        aria-expanded={showFilterDropdown}
                        className={`flex h-10 items-center justify-center gap-2 rounded-[11px] border px-3.5 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition duration-150 hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/25 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                          companyFilter || productFilter || validityFilter || agentFilter
                            ? 'border-teal-300 bg-[#e3f5ef]'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <ListFilter className="h-4 w-4" strokeWidth={2.1} />
                        Filters
                        {(companyFilter || productFilter || validityFilter || agentFilter) && (
                          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#14666b] px-1 text-[10px] font-semibold text-white">
                            {(companyFilter ? 1 : 0) + (productFilter ? 1 : 0) + (validityFilter ? 1 : 0) + (agentFilter ? 1 : 0)}
                          </span>
                        )}
                        <ChevronDown className={`h-4 w-4 text-slate-500 transition ${showFilterDropdown ? 'rotate-180' : ''}`} />
                      </button>

                      {showFilterDropdown && (
                        <>
                          <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" onClick={() => setShowFilterDropdown(false)}></div>
                          <div className="popup-surface absolute left-0 mt-2 w-72 bg-white rounded-2xl shadow-2xl border border-gray-200 z-50 p-4 space-y-4">
                            <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">Filters</span>
                              </div>
                              <button onClick={() => setShowFilterDropdown(false)} className="p-1 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-all cursor-pointer">
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                              </button>
                              {(draftCompanyFilter || draftProductFilter || draftValidityFilter || draftAgentFilter) && (
                                <button
                                  onClick={() => { setDraftCompanyFilter(''); setDraftProductFilter(''); setDraftValidityFilter(''); setDraftAgentFilter(''); }}
                                  className="text-[10px] font-semibold text-red-500 hover:text-red-600 cursor-pointer"
                                >
                                  Clear All
                                </button>
                              )}
                            </div>

                            {/* Company Filter */}
                            <div>
                              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1.5 block">Insurance Company</label>
                              <select
                                value={draftCompanyFilter}
                                onChange={(e) => setDraftCompanyFilter(e.target.value)}
                                className='w-full px-3 py-2 border border-gray-300 rounded-xl bg-white text-xs font-semibold text-gray-700 focus:ring-4 focus:ring-teal-600/10 focus:border-teal-500 focus:outline-none cursor-pointer'
                              >
                                <option value=''>All Companies</option>
                                {companies.map((company) => (
                                  <option key={company} value={company}>{company}</option>
                                ))}
                              </select>
                            </div>

                            {/* Product Type Filter */}
                            <div>
                              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1.5 block">Product Type</label>
                              <select
                                value={draftProductFilter}
                                onChange={(e) => setDraftProductFilter(e.target.value)}
                                className='w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-xs font-semibold text-gray-700 focus:ring-4 focus:ring-teal-600/10 focus:border-teal-500 focus:outline-none cursor-pointer'
                              >
                                <option value=''>All Products</option>
                                {products.map((product) => (
                                  <option key={product} value={product}>{productTypeLabel(product)}</option>
                                ))}
                              </select>
                            </div>

                            {/* Validity Period Filter */}
                            <div>
                              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1.5 block">Validity Period</label>
                              <select
                                value={draftValidityFilter}
                                onChange={(e) => setDraftValidityFilter(e.target.value)}
                                className='w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-xs font-semibold text-gray-700 focus:ring-4 focus:ring-teal-600/10 focus:border-teal-500 focus:outline-none cursor-pointer'
                              >
                                <option value=''>All</option>
                                <option value='7'>Expires in 7 Days</option>
                                <option value='30'>Expires in 30 Days</option>
                                <option value='45'>Expires in 45 Days</option>
                                <option value='60'>Expires in 60 Days</option>
                                <option value='expired'>Expired</option>
                              </select>
                            </div>

                            {/* Broker/Agent Filter */}
                            <div>
                              <label className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1.5 block">Broker/Agent</label>
                              <select
                                value={draftAgentFilter}
                                onChange={(e) => setDraftAgentFilter(e.target.value)}
                                className='w-full px-3 py-2 border border-gray-200 rounded-xl bg-white text-xs font-semibold text-gray-700 focus:ring-4 focus:ring-teal-600/10 focus:border-teal-500 focus:outline-none cursor-pointer'
                              >
                                <option value=''>All Agents</option>
                                {agents.map((agent) => (
                                  <option key={agent._id} value={agent._id}>{agent.name}</option>
                                ))}
                              </select>
                            </div>

                            {/* Apply / Cancel */}
                            <div className='flex gap-2 pt-2 border-t border-gray-100'>
                              <button
                                onClick={handleApplyFilters}
                                className='flex-1 py-2 rounded-xl bg-[#14666b] text-white text-xs font-bold hover:bg-[#0f5559] transition cursor-pointer'
                              >
                                Apply Filters
                              </button>
                              <button
                                onClick={() => setShowFilterDropdown(false)}
                                className='flex-1 py-2 rounded-xl border border-gray-300 text-gray-600 text-xs font-bold hover:bg-gray-50 transition cursor-pointer'
                              >
                                Cancel
                              </button>
                            </div>

                            {/* Future filters can be added here */}
                          </div>
                        </>
                      )}
                    </div>

                    {/* Excel import / export, grouped at the right end */}
                    <input
                      type="file"
                      accept=".xlsx, .xls"
                      className="hidden"
                      ref={fileInputRef}
                      onChange={handleExcelUpload}
                    />
                    <div className="flex flex-wrap items-center gap-2.5 lg:ml-auto">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isUploading}
                        className="flex h-10 items-center justify-center gap-2 rounded-[11px] border px-3.5 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition duration-150 hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/25 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 border-slate-200 bg-white"
                      >
                        {isUploading ? (
                          <>
                            <LoaderCircle className="h-4 w-4 animate-spin" />
                            Uploading...
                          </>
                        ) : (
                          <>
                            <Upload className="h-4 w-4" strokeWidth={2.1} />
                            Import Excel
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleExportExcel}
                        className="flex h-10 items-center justify-center gap-2 rounded-[11px] border px-3.5 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition duration-150 hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/25 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 border-slate-200 bg-white"
                      >
                        <Download className="h-4 w-4" strokeWidth={2.1} />
                        Export Excel
                      </button>
                    </div>
                  </div>
                </div>

                {/* Mobile Card View */}
                <MobileCardView
                  records={filteredInsurances}
                  loading={loading}
                  searchQuery={searchQuery}
                  emptyMessage={{
                    title: 'No Insurance Records Found',
                    description: 'Get started by adding your first insurance record.',
                  }}
                  loadingMessage='Loading insurance records...'
                  headerGradient='from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef]'
                  avatarGradient='from-[#14666b] to-teal-600'
                  emptyIconGradient='from-[#e3f5ef] to-[#c9ede1]'
                  emptyIconColor='text-teal-700'
                  cardConfig={{
                    header: {
                      avatar: null,
                      title: (record) => record.vehicleNumber,
                      subtitle: (record) => (
                        record.mobileNumber && (
                          <a
                            href={`tel:${record.mobileNumber}`}
                            className='flex items-center mt-1 text-blue-600 font-semibold hover:text-blue-700 active:text-blue-800 transition-all cursor-pointer underline decoration-blue-400 underline-offset-2'
                          >
                            <svg className='w-3.5 h-3.5 mr-1 text-blue-600' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                              <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z' />
                            </svg>
                            {record.mobileNumber}
                          </a>
                        )
                      ),
                      extraInfo: null,
                      showVehicleParts: true,
                    },
                    body: {
                      showStatus: false,
                      showPayment: true,
                      showValidity: true,
                      customFields: [
                        {
                          render: (record, { getStatusColor, getStatusText }) => {
                            const effStatus = getEffectiveStatus(record);
                            return (
                            <div className='flex items-center justify-between gap-2 pb-2.5 border-b border-gray-100'>
                              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${getStatusColor(effStatus)}`}>
                                {getStatusText(effStatus)}
                              </span>
                              <div className='flex items-center gap-1.5'>
                                <svg className='w-3.5 h-3.5 text-teal-700 flex-shrink-0' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                  <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' />
                                </svg>
                                <span className='text-xs font-medium text-gray-700'>{record.policyNumber}</span>
                              </div>
                            </div>
                            );
                          },
                        },
                        {
                          render: (record) => record.productType ? (
                            <div className='flex items-center gap-2 pt-2'>
                              <span title={record.productType} className='inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#e6effb] text-blue-800 border border-[#e6effb]'>
                                {productTypeLabel(record.productType)}
                              </span>
                            </div>
                          ) : null,
                        },
                        {
                          render: (record) => record.thirdPartyValidTo ? (
                            <div className='flex items-center gap-2 pt-2'>
                              <span className='inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#eeeafb] text-violet-700 border border-[#eeeafb]'>
                                TP: {record.thirdPartyValidFrom || '—'} → {record.thirdPartyValidTo}
                              </span>
                            </div>
                          ) : null,
                        },
                      ],
                    },
                    footer: (record) => {
                      const count = record.whatsappMessageCount || 0;
                      if (count === 0) return null;

                      // Format last sent time
                      const formatLastSent = (date) => {
                        if (!date) return '';

                        const sentDate = new Date(date);
                        const now = new Date();
                        const diffMs = now - sentDate;
                        const diffMins = Math.floor(diffMs / 60000);
                        const diffHours = Math.floor(diffMs / 3600000);
                        const diffDays = Math.floor(diffMs / 86400000);

                        if (diffMins < 1) return 'Just now';
                        if (diffMins < 60) return `${diffMins} min${diffMins > 1 ? 's' : ''} ago`;
                        if (diffHours < 24) return `${diffHours} hr${diffHours > 1 ? 's' : ''} ago`;
                        if (diffDays === 1) return 'Yesterday';
                        if (diffDays < 7) return `${diffDays} days ago`;

                        // Format as date if older than a week
                        return sentDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
                      };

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
                                  {formatLastSent(record.lastWhatsappSentAt)}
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
                      title: 'Send Document',
                      condition: shouldShowDocumentWhatsAppButton,
                      onClick: handleSendDocumentWhatsApp,
                      bgColor: 'bg-blue-50',
                      textColor: 'text-blue-600',
                      hoverBgColor: 'bg-blue-100',
                      icon: (
                        <svg className='w-4 h-4' fill='currentColor' viewBox='0 0 24 24'>
                          <path d='M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z'/>
                        </svg>
                      ),
                    },
                    {
                      title: 'Mark as Paid',
                      condition: (insurance) => (insurance.balance || 0) > 0,
                      onClick: handleMarkAsPaid,
                      bgColor: 'bg-green-100',
                      textColor: 'text-green-600',
                      hoverBgColor: 'bg-green-200',
                      icon: (
                        <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                          <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z' />
                        </svg>
                      ),
                    },
                    {
                      title: 'Edit Insurance',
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
                      title: 'Delete Insurance',
                      onClick: handleDeleteInsurance,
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
                  pagination={{
                    currentPage: pagination.currentPage,
                    totalPages: pagination.totalPages,
                    onPageChange: handlePageChange,
                    totalRecords: pagination.totalRecords,
                    limit: pagination.limit,
                  }}
                />

                {/* Desktop Table View */}
                <div className="hidden lg:block overflow-x-auto record-table">
                  {/* Fits the card on laptop screens; scrolls sideways only if the columns truly cannot fit */}
                  <table className="w-full !min-w-0">
                    <thead className="bg-[#eef2f8]">
                      <tr>
                        <th className="px-2 2xl:px-2.5 py-3 2xl:py-4 text-left text-[10px] 2xl:text-xs font-bold text-ink uppercase tracking-wider">
                          Issue Date
                        </th>
                        <th className="px-2 2xl:px-2.5 py-3 2xl:py-4 text-left text-[10px] 2xl:text-xs font-bold text-ink uppercase tracking-wider">
                          Client Info
                        </th>
                        <th className="px-2 2xl:px-2.5 py-3 2xl:py-4 text-left text-[10px] 2xl:text-xs font-bold text-ink uppercase tracking-wider">
                          Insurance Company
                        </th>
                        <th className="px-2 2xl:px-2.5 py-3 2xl:py-4 text-left text-[10px] 2xl:text-xs font-bold text-ink uppercase tracking-wider">
                          Validity
                        </th>
                        <th className="px-2 2xl:px-2.5 py-3 2xl:py-4 text-left text-[10px] 2xl:text-xs font-bold text-ink uppercase tracking-wider">
                          TP Validity
                        </th>
                        <th className="px-2 2xl:px-2.5 py-3 2xl:py-4 text-center text-[10px] 2xl:text-xs font-bold text-ink uppercase tracking-wider">
                          Payment
                        </th>
                        <th className="px-2 2xl:px-2.5 py-3 2xl:py-4 text-center text-[10px] 2xl:text-xs font-bold text-ink uppercase tracking-wider">
                          Status
                        </th>
                        <th className="px-2 2xl:px-2.5 py-3 2xl:py-4 text-center text-[10px] 2xl:text-xs font-bold text-ink uppercase tracking-wider">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {filteredInsurances.length > 0 ? (
                        filteredInsurances.map((insurance) => (
                          <tr
                            key={insurance.id}
                            className="hover:bg-[#f6f9fd] transition-colors group"
                          >
                            {/* Issue Date */}
                            <td className="px-2 2xl:px-2.5 py-3 2xl:py-5 whitespace-nowrap">
                              {insurance.issueDate ? (
                                <span className="inline-flex items-center px-2 py-1 2xl:px-3 2xl:py-1.5 rounded-lg bg-[#e6effb] text-ink font-semibold border border-[#e6effb] text-[11px] 2xl:text-[13.8px] whitespace-nowrap">
                                  <svg className="w-3 h-3 2xl:w-4 2xl:h-4 mr-1 2xl:mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                                  </svg>
                                  {insurance.issueDate}
                                </span>
                              ) : (
                                <span className="text-[11px] text-gray-400">—</span>
                              )}
                            </td>

                            {/* Client Info Column */}
                            <td className="px-2 2xl:px-2.5 py-3 2xl:py-5">
                              <div className='flex flex-col gap-1.5'>
                                <span className='text-[11px] 2xl:text-[13px] font-bold text-gray-900 truncate max-w-[200px] block'>
                                  {insurance.policyHolderName || 'N/A'}
                                </span>
                                <OrderBadge number={insurance.orderNumber} />
                                {insurance.vehicleNumber && (
                                  <div className='flex items-center gap-2'>
                                    <svg className='w-4 h-4 text-gray-500 flex-shrink-0 mr-0.5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z' />
                                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 004 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0' />
                                    </svg>
                                    {(() => {
                                      const parts = getVehicleNumberParts(insurance.vehicleNumber);
                                      if (!parts) return <span className='text-[12px] 2xl:text-[14px] font-bold text-blue-900'>{insurance.vehicleNumber}</span>;
                                      return (
                                        <div className={vehicleDesign.container + " scale-90 -ml-2 origin-left"}>
                                          <span className={vehicleDesign.stateCode}>{parts.stateCode}</span>
                                          <span className={vehicleDesign.districtCode}>{parts.districtCode}</span>
                                          <span className={vehicleDesign.series}>{parts.series}</span>
                                          <span className={vehicleDesign.last4Digits}>{parts.last4Digits}</span>
                                        </div>
                                      );
                                    })()}
                                  </div>
                                )}
                                {insurance.mobileNumber && (
                                  <div className='flex items-center gap-1.5'>
                                    <svg className='w-3 h-3 text-gray-400' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z' />
                                    </svg>
                                    <span className='text-[10px] 2xl:text-[12px] font-semibold text-gray-500'>{insurance.mobileNumber}</span>
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* Insurance Company Column */}
                            <td className='px-2 2xl:px-2.5 py-3 2xl:py-5'>
                              <div className='flex flex-col gap-1'>
                                <div className='flex items-center gap-1.5'>
                                  <div className='bg-[#e6effb] p-1 rounded-md'>
                                    <svg className='w-3 h-3 text-blue-800' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4' />
                                    </svg>
                                  </div>
                                  <span className='text-[10px] 2xl:text-[12px] font-medium text-gray-600 truncate max-w-[110px]'>
                                    {insurance.insuranceCompany || 'N/A'}
                                  </span>
                                </div>
                                {insurance.productType && (
                                  <span title={insurance.productType} className='inline-flex items-center px-2 py-0.5 rounded-md text-[9px] 2xl:text-[10px] font-bold leading-tight bg-[#e6effb] text-blue-800 border border-[#e6effb] w-fit whitespace-nowrap'>
                                    {productTypeLabel(insurance.productType)}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Validity (Valid From green top / Valid To red bottom) */}
                            <td className="px-2 2xl:px-2.5 py-3 2xl:py-5 whitespace-nowrap">
                              <div className="flex flex-col text-[11px] 2xl:text-[13px]">
                                <span className="inline-flex items-center px-2 py-0.5 rounded-t-lg bg-[#e3f5ec] text-emerald-700 font-semibold border border-[#e3f5ec] whitespace-nowrap">
                                  <svg className="w-3 h-3 2xl:w-3.5 2xl:h-3.5 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                                  </svg>
                                  {insurance.validFrom}
                                </span>
                                <span className="inline-flex items-center px-2 py-0.5 rounded-b-lg bg-[#fbe9ec] text-rose-700 font-semibold border border-[#fbe9ec] whitespace-nowrap -mt-px">
                                  <svg className="w-3 h-3 2xl:w-3.5 2xl:h-3.5 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                                  </svg>
                                  {insurance.validTo}
                                </span>
                              </div>
                            </td>
                            {/* TP Validity (violet) */}
                            <td className="px-2 2xl:px-2.5 py-3 2xl:py-5 whitespace-nowrap">
                              {insurance.thirdPartyValidTo ? (
                                <div className="flex flex-col text-[11px] 2xl:text-[13px]">
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-t-lg bg-[#eeeafb] text-violet-700 font-semibold border border-[#eeeafb] whitespace-nowrap">
                                    <svg className="w-3 h-3 2xl:w-3.5 2xl:h-3.5 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                                    </svg>
                                    {insurance.thirdPartyValidFrom || '—'}
                                  </span>
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-b-lg bg-[#eeeafb] text-violet-700 font-semibold border border-[#eeeafb] whitespace-nowrap -mt-px">
                                    <svg className="w-3 h-3 2xl:w-3.5 2xl:h-3.5 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                                    </svg>
                                    {insurance.thirdPartyValidTo}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-[11px] 2xl:text-[13px] text-gray-400">—</span>
                              )}
                            </td>
                            {/* Payment (Total / Paid / Balance) */}
                            <td className="px-2 py-3 2xl:py-4 ">
                              {/* One line each: amount on the left, its label on the right; never wraps */}
                              <div className="mx-auto grid w-max grid-cols-[auto_auto] items-baseline gap-x-2 gap-y-0.5 whitespace-nowrap">
                                <span className="text-right text-[11px] 2xl:text-sm font-bold tabular-nums text-gray-900">₹{(insurance.totalFee || 0).toLocaleString("en-IN")}</span>
                                <span className="text-[9px] 2xl:text-[10px] text-gray-500">Total</span>
                                <span className="text-right text-[11px] 2xl:text-sm font-bold tabular-nums text-emerald-700">₹{(insurance.paid || 0).toLocaleString("en-IN")}</span>
                                <span className="text-[9px] 2xl:text-[10px] text-emerald-700">Paid</span>
                                <span className={`text-right text-[11px] 2xl:text-sm font-bold tabular-nums ${(insurance.balance || 0) > 0 ? 'text-rose-600' : 'text-gray-500'}`}>
                                  ₹{(insurance.balance || 0).toLocaleString("en-IN")}
                                </span>
                                <span className={`text-[9px] 2xl:text-[10px] ${(insurance.balance || 0) > 0 ? 'text-rose-600' : 'text-gray-500'}`}>
                                  {(insurance.balance || 0) > 0 ? 'Due' : 'Cleared'}
                                </span>
                              </div>
                            </td>
                            <td className="px-2 2xl:px-2.5 py-3 2xl:py-5">
                              <div className="flex items-center justify-center">
                                <span
                                  className={`inline-flex items-center gap-1.5 whitespace-nowrap px-2 py-1 2xl:px-3 2xl:py-1.5 rounded-full text-[10px] 2xl:text-xs font-bold ${(STATUS_PILL[getEffectiveStatus(insurance)] || {}).cls || getStatusColor(getEffectiveStatus(insurance))}`}
                                >
                                  {STATUS_PILL[getEffectiveStatus(insurance)] && <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${STATUS_PILL[getEffectiveStatus(insurance)].dot}`} />}
                                  {getStatusText(getEffectiveStatus(insurance))}
                                </span>
                              </div>
                            </td>
                            <td className="px-2 2xl:px-2.5 py-3 2xl:py-5">
                              <div className="flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleViewClick(insurance)}
                                  title="View insurance details"
                                  aria-label="View insurance details"
                                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-blue-700 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-blue-200 hover:bg-blue-50"
                                >
                                  <Eye className="h-[18px] w-[18px]" strokeWidth={2.2} />
                                </button>
                                <RowActionsMenu
                                  size="h-9 w-9"
                                  actions={[
                                    { key: 'edit', label: 'Edit', icon: Pencil, onClick: () => handleEditClick(insurance) },
                                    { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => handleDeleteInsurance(insurance), danger: true },
                                  ]}
                                />
                              </div>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan="8" className="px-6 py-16">
                            <div className="flex flex-col items-center justify-center">
                              <div className="w-24 h-24 bg-gradient-to-br from-[#e3f5ef] to-[#c9ede1] rounded-full flex items-center justify-center mb-6 shadow-lg">
                                <svg
                                  className="w-12 h-12 text-teal-700"
                                  fill="none"
                                  stroke="currentColor"
                                  viewBox="0 0 24 24"
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth={2}
                                    d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                                  />
                                </svg>
                              </div>
                              <h3 className="text-xl font-black text-gray-700 mb-2">
                                No Insurance Records Found
                              </h3>
                              <p className="text-sm text-gray-500 mb-6 max-w-md text-center">
                                {searchQuery
                                  ? "No insurance records match your search criteria. Try adjusting your search terms."
                                  : "Get started by adding your first insurance record."}
                              </p>
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                {!loading && filteredInsurances.length > 0 && (
                  <div className='flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3.5 sm:px-5'>
                    <p className='text-[15px] font-semibold text-ink'>
                      Showing {filteredInsurances.length} of {pagination.totalRecords} records
                    </p>
                    <nav aria-label='Pages' className='flex items-center gap-1.5'>
                      <button type='button' onClick={() => handlePageChange(pagination.currentPage - 1)} disabled={pagination.currentPage <= 1} aria-label='Previous page' className='flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-slate-300 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40'>
                        <ChevronLeft className='h-4 w-4' />
                      </button>
                      {pageNumbers(pagination.currentPage, Math.max(1, pagination.totalPages)).map((n) => (typeof n === 'string' ? (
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
                )}
              </div>
            </>
          )}

          {/* Add Insurance Modal - Lazy Loaded */}
          {isAddModalOpen && (
                          <AddInsuranceModal
                isOpen={isAddModalOpen}
                onClose={() => {
                  setIsAddModalOpen(false);
                }}
                onSubmit={handleAddInsurance}
              />
          )}

          {/* Edit Insurance Modal - Lazy Loaded */}
          {isEditModalOpen && (
                          <AddInsuranceModal
                isOpen={isEditModalOpen}
                onClose={() => {
                  setIsEditModalOpen(false);
                  setSelectedInsurance(null); // Clear selected insurance when closing
                }}
                onSubmit={handleEditInsurance}
                initialData={selectedInsurance} // Pass selected insurance data for editing
                isEditMode={true}
              />
          )}

          {/* Insurance Detail Modal */}
          {isDetailModalOpen && (
            <InsuranceDetailModal
              isOpen={isDetailModalOpen}
              onClose={() => {
                setIsDetailModalOpen(false);
                setSelectedInsurance(null);
              }}
              insurance={selectedInsurance}
            />
          )}

          {/* Excel Import Preview Modal */}
          <PreviewInsuranceImportModal
            isOpen={isPreviewModalOpen}
            onClose={() => setIsPreviewModalOpen(false)}
            data={previewData}
            onSave={handleConfirmImport}
            isSaving={isUploading}
          />
        </main>
      </div>
    </>
  );
};

export default Insurance;

