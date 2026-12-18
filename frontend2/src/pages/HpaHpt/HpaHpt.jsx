import { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Eye, FileMinus2, FilePlus2, IndianRupee, ListFilter, Pencil, Phone, Plus, Trash2, Truck, User, X, Search } from "lucide-react";
import AddHpaHptModal from "./components/AddHpaHptModal";
import EditHpaHptModal from "./components/EditHpaHptModal";
import HpaHptDetailModal from "./components/HpaHptDetailModal";
import MobileCardView from "../../components/MobileCardView";
import { PageWaves } from "../../components/Waves";
import { usePageAlerts } from "../../layout/notificationsContext";
import RowActionsMenu from "../../components/RowActionsMenu";
import { navSections } from "../../layout/navConfig";

const API_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

import { getVehicleNumberParts } from "../../utils/vehicleNoCheck";

// Record filters: the page's existing card filters (header dropdown and Filters panel)
const STATUS_FILTERS = [
  { value: 'all', label: 'All Records' },
  { value: 'hpa', label: 'HPA (Addition)' },
  { value: 'hpt', label: 'HPT (Termination)' },
  { value: 'pending', label: 'Pending Payment' },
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

// The sidebar's own HPA / HPT icon, so the heading shows the same logo
const HpaHptIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/hpa-hpt').icon

const HpaHpt = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [hpaHptRecords, setHpaHptRecords] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [selectedDetailRecord, setSelectedDetailRecord] = useState(null);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all"); // 'all', 'pending', 'hpa', 'hpt'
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
    hpaCount: 0,
    hptCount: 0,
    pendingPaymentCount: 0,
    pendingPaymentAmount: 0,
  });

  useEffect(() => {
    if (!location.state?.openAddModal) return;

    setIsAddModalOpen(true);
    navigate(location.pathname, { replace: true, state: {} });
  }, [location.pathname, location.state, navigate]);

  // Fetch HPA/HPT statistics from API
  const fetchStatistics = async () => {
    try {
      const response = await axios.get(`${API_URL}/api/hpa-hpt/statistics`, { withCredentials: true });
      if (response.data.success) {
        setStatistics({
          total: response.data.data.total,
          hpaCount: response.data.data.hpaCount,
          hptCount: response.data.data.hptCount,
          pendingPaymentCount: response.data.data.pendingPaymentCount,
          pendingPaymentAmount: response.data.data.pendingPaymentAmount,
        });
      }
    } catch (error) {
      console.error("Error fetching statistics:", error);
    }
  };

  // Fetch HPA/HPT records from API
  const fetchHpaHptRecords = async (page = pagination.currentPage) => {
    setLoading(true);
    let url = `${API_URL}/api/hpa-hpt`;
    const params = {
      page,
      limit: pagination.limit,
      search: searchQuery,
    };

    if (statusFilter === "pending") {
      url = `${API_URL}/api/hpa-hpt/pending`;
    } else if (statusFilter === "hpa" || statusFilter === "hpt") {
      params.type = statusFilter;
    }

    try {
      const response = await axios.get(url, { params, withCredentials: true });

      if (response.data.success) {
        const transformedRecords = response.data.data.map((record) => ({
          id: record._id,
          _id: record._id,
          date: record.date,
          vehicleNumber: record.vehicleNumber,
          ownerName: record.ownerName,
          mobileNumber: record.mobileNumber,
          type: record.type,
          totalFee: record.totalFee || 0,
          paid: record.paid || 0,
          balance: record.balance || 0,
          feeBreakup: record.feeBreakup || [],
          remarks: record.remarks || '',
          createdAt: record.createdAt,
        }));

        setHpaHptRecords(transformedRecords);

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
      console.error("Error fetching HPA/HPT records:", error);
      toast.error(
        "Failed to fetch HPA/HPT records. Please check if the backend server is running.",
        {
          position: "top-right",
          autoClose: 3000,
        }
      );
    } finally {
      setLoading(false);
    }
  };

  // Load HPA/HPT records and statistics on component mount and when filters change
  useEffect(() => {
    fetchHpaHptRecords(1);
    fetchStatistics();
  }, [searchQuery, statusFilter]);

  // Page change handler
  const handlePageChange = (newPage) => {
    fetchHpaHptRecords(newPage);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleAddSuccess = async () => {
    await fetchHpaHptRecords();
    await fetchStatistics();
  };

  const handleEditSuccess = async () => {
    await fetchHpaHptRecords();
    await fetchStatistics();
    setSelectedRecord(null);
  };

  const handleViewClick = (record) => {
    setSelectedDetailRecord(record);
    setIsDetailModalOpen(true);
  };

  const handleEditClick = (record) => {
    setSelectedRecord(record);
    setIsEditModalOpen(true);
  };

  const handleDeleteRecord = async (record) => {
    const confirmDelete = window.confirm(
      `Are you sure you want to delete this HPA/HPT record?\n\n` +
        `Vehicle Number: ${record.vehicleNumber}\n` +
        `Type: ${record.type === 'hpa' ? 'HPA' : 'HPT'}\n\n` +
        `This action cannot be undone.`
    );

    if (!confirmDelete) return;

    setLoading(true);
    try {
      const response = await axios.delete(
        `${API_URL}/api/hpa-hpt/id/${record.id}`,
        { withCredentials: true }
      );

      if (response.data.success) {
        toast.success("HPA/HPT record deleted successfully!", {
          position: "top-right",
          autoClose: 3000,
        });
        await fetchHpaHptRecords();
        await fetchStatistics();
      } else {
        throw new Error(response.data.message || "Failed to delete record");
      }
    } catch (error) {
      console.error("Error deleting HPA/HPT record:", error);
      toast.error(`Failed to delete record: ${error.message}`, {
        position: "top-right",
        autoClose: 3000,
      });
    } finally {
      setLoading(false);
    }
  };

  // Mark HPA/HPT as paid
  const handleMarkAsPaid = async (record) => {
    const confirmPaid = window.confirm(
      `Are you sure you want to mark this payment as PAID?\n\n` +
      `Vehicle Number: ${record.vehicleNumber}\n` +
      `Total Fee: ₹${(record.totalFee || 0).toLocaleString('en-IN')}\n` +
      `Current Balance: ₹${(record.balance || 0).toLocaleString('en-IN')}\n\n` +
      `This will set Paid = ₹${(record.totalFee || 0).toLocaleString('en-IN')} and Balance = ₹0`
    );

    if (!confirmPaid) return;

    setLoading(true);
    try {
      const response = await axios.patch(
        `${API_URL}/api/hpa-hpt/id/${record.id}/mark-as-paid`,
        {},
        { withCredentials: true }
      );

      if (!response.data.success) {
        throw new Error(response.data.message || 'Failed to mark payment as paid');
      }

      toast.success('Payment marked as paid successfully!', {
        position: 'top-right',
        autoClose: 3000
      });

      await fetchHpaHptRecords();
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


  // Summary cards: the page's existing figures and filters (same card design as Driving Licence)
  const summaryCards = [
    { key: 'all', title: 'Total HPA+HPT', value: statistics.total, icon: HpaHptIcon, box: 'bg-blue-100 text-brand' },
    { key: 'hpa', title: 'HPA (Addition)', value: statistics.hpaCount, icon: FilePlus2, box: 'bg-gradient-to-br from-violet-500 to-purple-600 text-white' },
    { key: 'hpt', title: 'HPT (Termination)', value: statistics.hptCount, icon: FileMinus2, box: 'bg-orange-100 text-orange-500' },
    { key: 'pending', title: 'Pending Payment', value: statistics.pendingPaymentCount, amount: inr(statistics.pendingPaymentAmount), icon: IndianRupee, box: 'bg-rose-100 text-rose-600' },
  ]

  // Bell alerts, shown by the sidebar's Notifications button
  const pageAlerts = [
    statistics.pendingPaymentCount > 0 && { id: `hpa-pending-${statistics.pendingPaymentCount}`, icon: IndianRupee, tone: 'danger', title: `${statistics.pendingPaymentCount} record${statistics.pendingPaymentCount === 1 ? '' : 's'} with pending payment`, text: `${inr(statistics.pendingPaymentAmount)} to collect`, onClick: () => setStatusFilter('pending') },
  ].filter(Boolean);
  usePageAlerts(pageAlerts, 'hpaHpt', 'count');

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
                    <linearGradient id="hpaHex" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#0b3fa8" />
                      <stop offset="1" stopColor="#082f7e" />
                    </linearGradient>
                  </defs>
                  <path d="M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z" fill="url(#hpaHex)" />
                </svg>
                <HpaHptIcon className="relative h-7 w-7 text-white sm:h-8 sm:w-8" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">HPA / HPT Records</h1>
                <p className="mt-0.5 text-sm text-slate-500 sm:text-[17px]">Manage hypothecation addition and termination records</p>
              </div>
            </div>
            {/* Header dropdown: the page's existing record filter */}
            <label className="relative flex h-11 shrink-0 items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white pl-3.5 pr-3 text-[15px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_-8px_rgba(15,23,42,0.2)] transition hover:border-slate-300 focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10">
              <CalendarDays aria-hidden="true" className="h-[18px] w-[18px] text-slate-700" />
              <span>{(STATUS_FILTERS.find((v) => v.value === statusFilter) || STATUS_FILTERS[0]).label}</span>
              <ChevronDown aria-hidden="true" className="h-4 w-4 text-slate-400" />
              <select
                aria-label="Record type"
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

          {/* HPA/HPT Table (Driving Licence card and toolbar) */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]">
            {/* Add record and filters */}
            <div className="border-b border-slate-100 bg-white px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Search (was in the top bar) */}
                <label className="group relative flex h-10 w-full min-w-0 items-center rounded-[11px] border border-[#c3d3f0] bg-[#eef3fb] shadow-[inset_0_1px_2px_rgba(11,63,168,0.06)] transition duration-150 hover:border-[#a9c0ea] hover:bg-[#e8eefa] focus-within:border-brand focus-within:bg-[#e6eefc] focus-within:ring-4 focus-within:ring-brand/15 sm:w-auto sm:min-w-[220px] sm:max-w-[400px] sm:flex-1">
                  <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 h-4 w-4 text-brand transition group-hover:text-brand-dark group-focus-within:text-brand-dark" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by vehicle number or name..."
                    aria-label="Search by vehicle number or name"
                    className="h-full w-full min-w-0 rounded-[11px] bg-transparent pl-10 pr-3 text-[13px] font-medium text-ink placeholder:font-normal placeholder:text-slate-600 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
                  />
                </label>

                {/* Add HPA / HPT (primary) */}
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(true)}
                  className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] bg-brand px-4 text-[13px] font-medium text-white shadow-lg shadow-brand/25 transition duration-150 hover:-translate-y-px hover:bg-brand-dark focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/10"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.4} />
                  Add HPA / HPT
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

                        {/* Record Filter */}
                        <div>
                          <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-500">Show</label>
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
                <p className="mt-4 text-sm text-slate-400">Loading records...</p>
              </div>
            )}

            {/* Mobile Card View */}
            <MobileCardView
              records={hpaHptRecords}
              emptyMessage={{
                title: 'No HPA/HPT records found',
                description: 'Click "Add HPA / HPT" to add your first record',
              }}
              loadingMessage='Loading HPA/HPT records...'
              headerGradient='from-[#f2f6ff] via-brand-soft to-[#f7f3ff]'
              avatarGradient='from-brand to-brand-dark'
              emptyIconGradient='from-brand-soft to-[#f2f6ff]'
              emptyIconColor='text-brand'
              cardConfig={{
                header: {
                  avatar: null,
                  title: (record) => record.vehicleNumber,
                  subtitle: (record) => (
                    <div>
                      <p className="font-semibold text-gray-800">{record.ownerName || 'N/A'}</p>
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
                  showStatus: false,
                  showPayment: true,
                  showValidity: false,
                  customFields: [
                    {
                      render: (record) => (
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-xs text-gray-500 font-semibold uppercase">Type</span>
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            record.type === 'hpa'
                              ? 'bg-rose-100 text-rose-700 border border-rose-200'
                              : 'bg-pink-100 text-pink-700 border border-pink-200'
                          }`}>
                            {record.type === 'hpa' ? 'HPA' : 'HPT'}
                          </span>
                        </div>
                      )
                    }
                  ]
                },
                footer: null,
              }}
              actions={[
                {
                  title: 'View',
                  onClick: handleViewClick,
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
                  title: 'Delete',
                  onClick: handleDeleteRecord,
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
                    <th className="px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Vehicle Number</th>
                    <th className="px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Owner Details</th>
                    <th className="px-3 2xl:px-4 py-4 text-center text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Type</th>
                    <th className="px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Payment Details</th>
                    <th className="px-3 2xl:px-4 py-4 text-center text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Payment Status</th>
                    <th className="px-3 2xl:px-4 py-4 pr-6 text-center text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {!loading && hpaHptRecords.length > 0 ? (
                    hpaHptRecords.map((record) => {
                      const due = (record.balance || 0) > 0
                      return (
                        <tr key={record.id} className="transition-colors hover:bg-[#f8faff]">
                          {/* Date */}
                          <td className="whitespace-nowrap py-4 pl-5 2xl:pl-6 pr-3 2xl:pr-4">
                            <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                              <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                              {record.date || '-'}
                            </span>
                          </td>

                          {/* Vehicle Number */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4">
                            <span className="flex items-center gap-2 text-sm 2xl:text-[15px] font-bold text-ink">
                              <Truck aria-hidden="true" className="h-4 w-4 shrink-0 text-brand" strokeWidth={2.4} />
                              {spacedVehicleNo(record.vehicleNumber)}
                            </span>
                          </td>

                          {/* Owner name and mobile */}
                          <td className="px-3 2xl:px-4 py-4">
                            <div className="space-y-1.5">
                              <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                                <User aria-hidden="true" className="h-4 w-4 shrink-0 text-brand" strokeWidth={2.2} />
                                {record.ownerName || 'N/A'}
                              </span>
                              <span className="flex items-center gap-2 text-sm text-slate-500">
                                <Phone aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                                {record.mobileNumber || '-'}
                              </span>
                            </div>
                          </td>

                          {/* Type: HPA or HPT */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4 text-center">
                            <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs 2xl:text-[13px] font-semibold ring-1 ${record.type === 'hpa' ? 'bg-violet-50 text-violet-700 ring-violet-100' : 'bg-orange-50 text-orange-600 ring-orange-100'}`}>
                              {record.type === 'hpa' ? <FilePlus2 aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.4} /> : <FileMinus2 aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.4} />}
                              {record.type === 'hpa' ? 'HPA' : 'HPT'}
                            </span>
                          </td>

                          {/* Payment details: total, paid and balance, one per line */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-4">
                            <dl className="grid w-max grid-cols-[auto_auto] items-baseline gap-x-3 gap-y-1">
                              <dt className="text-xs text-slate-500">Total Fee</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-bold tabular-nums text-ink">{inr(record.totalFee)}</dd>
                              <dt className="text-xs text-slate-500">Paid</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-semibold tabular-nums text-emerald-600">{inr(record.paid)}</dd>
                              <dt className="text-xs text-slate-500">Balance</dt>
                              <dd className={`text-right text-sm 2xl:text-[15px] font-semibold tabular-nums ${due ? 'text-rose-600' : 'text-slate-500'}`}>{inr(record.balance)}</dd>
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
                                onClick={() => handleViewClick(record)}
                                title="View Details"
                                aria-label="View record details"
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-brand shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-blue-200 hover:bg-brand-soft"
                              >
                                <Eye className="h-[18px] w-[18px]" strokeWidth={2.2} />
                              </button>
                              <RowActionsMenu
                                size="h-9 w-9"
                                actions={[
                                  { key: 'edit', label: 'Edit', icon: Pencil, onClick: () => handleEditClick(record) },
                                  { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => handleDeleteRecord(record), danger: true },
                                ]}
                              />
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  ) : !loading ? (
                    <tr>
                      <td colSpan="7" className="px-4 py-12 text-center">
                        <p className="text-sm font-semibold text-slate-600">No HPA/HPT records found</p>
                        <p className="mt-1 text-xs text-slate-500">{searchQuery || statusFilter !== 'all' ? 'Try a different search or filter.' : 'Click "Add HPA / HPT" to add your first record.'}</p>
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          {!loading && hpaHptRecords.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-500">
                Showing {(pagination.currentPage - 1) * pagination.limit + 1} to {(pagination.currentPage - 1) * pagination.limit + hpaHptRecords.length} of {pagination.totalRecords} records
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

      {/* Add HpaHpt Modal */}
      {isAddModalOpen && (
        <AddHpaHptModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onSubmit={handleAddSuccess}
        />
      )}

      {/* Edit HpaHpt Modal */}
      {isEditModalOpen && (
        <EditHpaHptModal
          isOpen={isEditModalOpen}
          onClose={() => {
            setIsEditModalOpen(false);
            setSelectedRecord(null);
          }}
          onSubmit={handleEditSuccess}
          record={selectedRecord}
        />
      )}

      {/* HpaHpt Detail Modal */}
      {isDetailModalOpen && (
        <HpaHptDetailModal
          isOpen={isDetailModalOpen}
          onClose={() => {
            setIsDetailModalOpen(false);
            setSelectedDetailRecord(null);
          }}
          record={selectedDetailRecord}
          onEdit={handleEditClick}
          onDelete={handleDeleteRecord}
          onMarkAsPaid={handleMarkAsPaid}
        />
      )}
    </>
  );
};

export default HpaHpt;
