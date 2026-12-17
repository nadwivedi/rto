import { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import axios from "axios";
import { toast } from "react-toastify";
import AddSpeedGovernorModal from "./components/AddSpeedGovernorModal";
import EditSpeedGovernorModal from "./components/EditSpeedGovernorModal";
import MobileCardView from "../../components/MobileCardView";
import { PageWaves } from "../../components/Waves";
import RowActionsMenu from "../../components/RowActionsMenu";
import { CalendarDays, ChevronLeft, ChevronRight, CircleCheck, Gauge, Hourglass, IndianRupee, MessageSquareText, Pencil, Phone, Plus, Trash2, Truck, User, Wallet, Search } from "lucide-react";
import { getVehicleNumberParts } from "../../utils/vehicleNoCheck";

const API_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:8080";

// Page numbers to show: all when few, else first, last and two around the current page, with gaps (same as Fitness)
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

const SpeedGovernor = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [records, setRecords] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [loading, setLoading] = useState(false);
  const [pagination, setPagination] = useState({
    currentPage: 1,
    totalPages: 1,
    totalRecords: 0,
    limit: 20,
  });

  useEffect(() => {
    if (!location.state?.openAddModal) return;
    setIsAddModalOpen(true);
    navigate(location.pathname, { replace: true, state: {} });
  }, [location.pathname, location.state, navigate]);

  const fetchRecords = async (page = pagination.currentPage) => {
    setLoading(true);
    try {
      const response = await axios.get(`${API_URL}/api/speed-governor`, {
        params: { page, limit: pagination.limit, search: searchQuery },
        withCredentials: true,
      });

      if (response.data.success) {
        const transformed = response.data.data.map((r) => ({
          id: r._id,
          _id: r._id,
          date: r.date,
          vehicleNumber: r.vehicleNumber,
          ownerName: r.ownerName,
          mobileNumber: r.mobileNumber,
          totalFee: r.totalFee || 0,
          paid: r.paid || 0,
          balance: r.balance || 0,
          remark: r.remark || '',
        }));
        setRecords(transformed);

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
      console.error("Error fetching records:", error);
      toast.error("Failed to fetch records. Check if the backend server is running.", {
        position: "top-right", autoClose: 3000,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecords(1);
  }, [searchQuery]);

  const handlePageChange = (newPage) => {
    fetchRecords(newPage);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleAdd = async () => {
    await fetchRecords();
  };

  const handleEdit = async (formData) => {
    setLoading(true);
    try {
      const id = selectedRecord._id || selectedRecord.id;
      const response = await axios.put(
        `${API_URL}/api/speed-governor/${id}`,
        {
          date: formData.date,
          vehicleNumber: formData.vehicleNumber,
          ownerName: formData.ownerName,
          mobileNumber: formData.mobileNumber,
          totalFee: parseFloat(formData.totalFee),
          paid: parseFloat(formData.paid),
          balance: parseFloat(formData.balance),
          remark: formData.remark,
        },
        { withCredentials: true }
      );

      if (response.data.success) {
        toast.success("Record updated successfully!", { position: "top-right", autoClose: 3000 });
        await fetchRecords();
        setIsEditModalOpen(false);
        setSelectedRecord(null);
      }
    } catch (error) {
      toast.error(error.response?.data?.message || "Failed to update record", {
        position: "top-right", autoClose: 3000,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleEditClick = (record) => {
    setSelectedRecord(record);
    setIsEditModalOpen(true);
  };

  const handleDelete = async (record) => {
    const confirmDelete = window.confirm(
      `Are you sure you want to delete this record?\n\nVehicle: ${record.vehicleNumber}\nDate: ${record.date}\n\nThis action cannot be undone.`
    );
    if (!confirmDelete) return;

    setLoading(true);
    try {
      const response = await axios.delete(`${API_URL}/api/speed-governor/${record.id}`, { withCredentials: true });
      if (response.data.success) {
        toast.success("Record deleted successfully!", { position: "top-right", autoClose: 3000 });
        await fetchRecords();
      }
    } catch (error) {
      toast.error(`Failed to delete: ${error.message}`, { position: "top-right", autoClose: 3000 });
    } finally {
      setLoading(false);
    }
  };

  const handleMarkAsPaid = async (record) => {
    const confirmPaid = window.confirm(
      `Mark as PAID?\n\nVehicle: ${record.vehicleNumber}\nTotal: ₹${(record.totalFee || 0).toLocaleString('en-IN')}\nBalance: ₹${(record.balance || 0).toLocaleString('en-IN')}`
    );
    if (!confirmPaid) return;

    setLoading(true);
    try {
      const response = await axios.patch(`${API_URL}/api/speed-governor/${record.id}/mark-paid`, {}, { withCredentials: true });
      if (response.data.success) {
        toast.success('Payment marked as paid!', { position: 'top-right', autoClose: 3000 });
        await fetchRecords();
      }
    } catch (error) {
      toast.error(`Failed: ${error.message}`, { position: 'top-right', autoClose: 3000 });
    } finally {
      setLoading(false);
    }
  };

  const totalStats = records.reduce((acc, r) => ({
    totalFee: acc.totalFee + (r.totalFee || 0),
    totalPaid: acc.totalPaid + (r.paid || 0),
    totalBalance: acc.totalBalance + (r.balance || 0),
  }), { totalFee: 0, totalPaid: 0, totalBalance: 0 });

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
                    <linearGradient id="sgHex" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#14666b" />
                      <stop offset="1" stopColor="#0f5559" />
                    </linearGradient>
                  </defs>
                  <path d="M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z" fill="url(#sgHex)" />
                </svg>
                <Gauge className="relative h-7 w-7 text-white sm:h-8 sm:w-8" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">Speed Governor Records</h1>
                <p className="mt-0.5 text-sm text-slate-600 sm:text-[17px]">Manage and track vehicle speed governor details</p>
              </div>
            </div>
          </div>

          {/* Summary cards: totals of the records on this page (same figures as before) */}
          <div className="mb-5 lg:mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-4">
            {[
              { key: 'fee', title: 'Total Fee', value: inr(totalStats.totalFee), icon: IndianRupee, color: '#115e59', soft: '#e3f5ef', wave: '#c9ede1' },
              { key: 'paid', title: 'Total Paid', value: inr(totalStats.totalPaid), icon: Wallet, color: '#047857', soft: '#e3f5ec', wave: '#c8ecd8' },
              { key: 'balance', title: 'Balance', value: inr(totalStats.totalBalance), icon: Hourglass, color: '#6d28d9', soft: '#eeeafb', wave: '#ddd5f6' },
            ].map((c) => {
              const Icon = c.icon
              return (
                <div
                  key={c.key}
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
                </div>
              )
            })}
          </div>

          {/* Speed Governor Table (same card and toolbar as the Fitness page) */}
          <div className="flex min-h-[420px] flex-1 flex-col lg:min-h-[240px] bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden">
            {/* New record */}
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

                {/* New Speed Governor Record (primary) */}
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(true)}
                  className="flex h-10 items-center justify-center gap-2 rounded-[11px] bg-[#14666b] px-4 text-[13px] font-medium text-white shadow-[0_8px_18px_-10px_rgba(20,102,107,0.7)] transition duration-150 hover:bg-[#0f5559] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/25 focus-visible:ring-offset-2 cursor-pointer"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.4} />
                  New Speed Governor Record
                </button>
              </div>
            </div>

            {/* Loading Indicator */}
            {loading && (
              <div className="p-8 text-center">
                <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-[#14666b]"></div>
                <p className="mt-4 text-gray-600 font-semibold">
                  Loading records...
                </p>
              </div>
            )}

            <MobileCardView
              records={records}
              headerGradient='from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef]'
              avatarGradient='from-[#14666b] to-teal-600'
              emptyIconGradient='from-[#e3f5ef] to-[#c9ede1]'
              emptyIconColor='text-teal-700'
              emptyMessage={{
                title: 'No Speed Governor records found',
                description: 'Click "Add Speed Governor" to add your first record',
              }}
              loadingMessage='Loading records...'
              cardConfig={{
                header: {
                  title: (r) => r.vehicleNumber,
                  subtitle: (r) => r.mobileNumber ? (
                    <a href={`tel:${r.mobileNumber}`} className='flex items-center mt-1 text-blue-600 font-semibold hover:text-blue-700 underline decoration-blue-400 underline-offset-2'>
                      <svg className='w-3.5 h-3.5 mr-1 text-blue-600' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z' />
                      </svg>
                      {r.mobileNumber}
                    </a>
                  ) : null,
                  showVehicleParts: true,
                },
                body: {
                  showStatus: false,
                  showPayment: true,
                  showValidity: false,
                },
              }}
              actions={[
                {
                  title: 'Mark Paid',
                  condition: (r) => (r.balance || 0) > 0,
                  onClick: handleMarkAsPaid,
                  bgColor: 'bg-emerald-50',
                  textColor: 'text-emerald-600',
                  hoverBgColor: 'bg-emerald-100',
                  icon: (
                    <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z' />
                    </svg>
                  ),
                },
                {
                  title: 'Edit',
                  onClick: (r) => { setSelectedRecord(r); setIsEditModalOpen(true); },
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
            <div className="hidden lg:flex lg:min-h-0 lg:flex-1 lg:flex-col overflow-x-auto lg:overflow-y-auto record-table">
              <table className={`w-full !min-w-0 ${records.length === 0 ? 'h-full flex-1' : ''}`}>
                <thead className="sticky top-0 z-10 bg-[#eef2f8]">
                  <tr>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink pl-6 text-left">Date</th>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink text-left">Vehicle / Owner</th>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink text-left">Payment Details</th>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink text-left">Remark</th>
                    <th className="px-3 2xl:px-4 py-4 text-xs 2xl:text-[13px] font-bold uppercase tracking-wide text-ink pr-6 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {records.length > 0 ? (
                    records.map((record) => {
                      const due = (record.balance || 0) > 0;
                      return (
                        <tr key={record.id} className="transition-colors hover:bg-[#f6f9fd]">
                          {/* Date */}
                          <td className="whitespace-nowrap py-3 2xl:py-4 pl-5 2xl:pl-6 pr-3 2xl:pr-4">
                            <span className="flex items-center gap-2.5 text-sm 2xl:text-[15px] text-ink">
                              <CalendarDays aria-hidden="true" className="h-[18px] w-[18px] text-slate-400" />
                              {record.date || '-'}
                            </span>
                          </td>

                          {/* Vehicle / Owner / Mobile */}
                          <td className="px-3 2xl:px-4 py-3 2xl:py-4">
                            <div className="space-y-1">
                              <span className="flex items-center gap-2 whitespace-nowrap text-sm 2xl:text-[15px] font-bold text-ink">
                                <Truck aria-hidden="true" className="h-4 w-4 shrink-0 text-blue-800" strokeWidth={2.4} />
                                {spacedVehicleNo(record.vehicleNumber)}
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

                          {/* Payment details: total, paid and balance, one per line */}
                          <td className="whitespace-nowrap px-3 2xl:px-4 py-3 2xl:py-4">
                            <dl className="grid w-max grid-cols-[auto_auto] items-baseline gap-x-3 gap-y-1">
                              <dt className="text-xs text-slate-500">Total Fee</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-bold tabular-nums text-ink">{inr(record.totalFee)}</dd>
                              <dt className="text-xs text-slate-500">Paid</dt>
                              <dd className="text-right text-sm 2xl:text-[15px] font-semibold tabular-nums text-emerald-700">{inr(record.paid)}</dd>
                              <dt className="text-xs text-slate-500">Balance</dt>
                              <dd className={`text-right text-sm 2xl:text-[15px] font-semibold tabular-nums ${due ? 'text-rose-600' : 'text-slate-500'}`}>{inr(record.balance)}</dd>
                            </dl>
                          </td>

                          {/* Remark */}
                          <td className="px-3 2xl:px-4 py-3 2xl:py-4">
                            {record.remark ? (
                              <span title={record.remark} className="flex max-w-[260px] items-start gap-2 text-sm text-slate-700">
                                <MessageSquareText aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                                <span className="line-clamp-2">{record.remark}</span>
                              </span>
                            ) : <span className="text-sm text-slate-400">-</span>}
                          </td>

                          {/* Actions (same buttons as the Fitness page): edit, then a menu with the other actions */}
                          <td className="whitespace-nowrap py-3 2xl:py-4 pl-3 2xl:pl-4 pr-5 2xl:pr-6">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleEditClick(record)}
                                title="Edit record"
                                aria-label="Edit record"
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-blue-700 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-blue-200 hover:bg-blue-50"
                              >
                                <Pencil className="h-[17px] w-[17px]" strokeWidth={2.2} />
                              </button>
                              <RowActionsMenu
                                size="h-9 w-9"
                                actions={[
                                  due && { key: 'paid', label: 'Mark as Paid', icon: CircleCheck, onClick: () => handleMarkAsPaid(record) },
                                  { key: 'edit', label: 'Edit', icon: Pencil, onClick: () => handleEditClick(record) },
                                  { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => handleDelete(record), danger: true },
                                ].filter(Boolean)}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan="5" className="h-full px-4 py-12 text-center align-middle">
                        <p className="text-sm font-semibold text-slate-600">No speed governor records found</p>
                        <p className="mt-1 text-xs text-slate-500">{searchQuery ? 'Try a different search.' : 'Click "New Speed Governor Record" to add your first record.'}</p>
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

      {isAddModalOpen && (
        <AddSpeedGovernorModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onSubmit={handleAdd}
        />
      )}

      {isEditModalOpen && (
        <EditSpeedGovernorModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSubmit={handleEdit}
          record={selectedRecord}
        />
      )}
    </>
  );
};

export default SpeedGovernor;
