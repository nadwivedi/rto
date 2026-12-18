import { useEffect, useState } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { CalendarDays, Phone, Plus, Receipt, Truck, User, Users } from 'lucide-react'
import AddMoneyReceivedModal from '../Party/components/AddMoneyReceivedModal'
import { PageWaves, NavbarBand } from '../../components/Waves'
import PageTopBar from '../../layout/PageTopBar'
import { navSections } from '../../layout/navConfig'
import { getVehicleNumberParts } from '../../utils/vehicleNoCheck'
import { PaymentModeBadge } from '../../components/PaymentModePicker'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

const formatINR = (value) => `₹${Number(value || 0).toLocaleString('en-IN')}`

const formatDate = (value) => {
  if (!value) return '-'
  return String(value)
}

// "CG04NE6107" -> "CG 04 NE 6107", as on the National Permit page
const spacedVehicleNo = (no) => {
  const p = getVehicleNumberParts(no)
  return p ? [p.stateCode, p.districtCode, p.series, p.last4Digits].filter(Boolean).join(' ') : no
}

// The sidebar's own Money Received icon, so the heading shows the same logo
const MoneyReceivedIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/money-received').icon

const MoneyReceived = () => {
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)

  const fetchRecords = async () => {
    try {
      setLoading(true)
      const res = await axios.get(`${API_URL}/api/parties/money-received`, { withCredentials: true })
      if (res.data.success) setRecords(res.data.data || [])
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to load money received records')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchRecords()
  }, [])

  const totalAmount = records.reduce((sum, r) => sum + (Number(r.amount) || 0), 0)

  // Summary cards: the page's existing three figures (National Permit card design, Party colours)
  const summaryCards = [
    { key: 'entries', title: 'Entries', value: records.length, icon: MoneyReceivedIcon },
    { key: 'total', title: 'Total Amount', value: formatINR(totalAmount), icon: Receipt, valueClass: 'text-emerald-600' },
    { key: 'parties', title: 'Parties', value: new Set(records.map(r => r.party?._id).filter(Boolean)).size, icon: Users },
  ]

  return (
    <>
      <div className="relative isolate min-h-screen bg-canvas">
        {/* National Permit waves and navbar band, in the Party section's Party blue */}
        <PageWaves palette="blue" />
        <NavbarBand palette="blue" compact />
        <main className="mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8">
          <PageTopBar
            current="Money Received"
            scope="moneyReceived"
            boxedMenu
            badge="count"
            divider
            className="mb-5"
          />

          {/* Page heading */}
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <span className="relative flex h-[60px] w-[60px] shrink-0 items-center justify-center sm:h-16 sm:w-16">
                <svg viewBox="0 0 64 64" aria-hidden="true" className="absolute inset-0 h-full w-full drop-shadow-[0_8px_14px_rgba(11,63,168,0.25)]">
                  <defs>
                    <linearGradient id="mrHex" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#0b3fa8" />
                      <stop offset="1" stopColor="#082f7e" />
                    </linearGradient>
                  </defs>
                  <path d="M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z" fill="url(#mrHex)" />
                </svg>
                <MoneyReceivedIcon className="relative h-7 w-7 text-white sm:h-8 sm:w-8" strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <h1 className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">Money Received</h1>
                <p className="mt-0.5 text-sm text-slate-500 sm:text-[17px]">All money received entries</p>
              </div>
            </div>
          </div>

          {/* Summary cards: National Permit card design and size, Party blue */}
          <div className="mb-5 grid grid-cols-1 gap-3 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-3 min-[1340px]:grid-cols-5">
            {summaryCards.map((c) => {
              const Icon = c.icon
              return (
                <div
                  key={c.key}
                  className="relative flex h-full min-h-[86px] items-center gap-3 overflow-hidden rounded-2xl border border-blue-100 bg-[#f2f6ff] px-3.5 py-3 text-left min-[1340px]:gap-2.5 min-[1340px]:px-3 2xl:gap-3 2xl:px-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]"
                >
                  {/* soft wave in the bottom-right corner */}
                  <svg aria-hidden="true" viewBox="0 0 160 70" preserveAspectRatio="none" className="pointer-events-none absolute bottom-0 right-0 h-[62%] w-[58%] text-[#93c5fd]">
                    <path d="M0 70 C 30 66, 45 40, 72 44 S 118 30, 132 14 S 152 2, 160 0 L160 70 Z" fill="currentColor" fillOpacity="0.25" />
                    <path d="M20 70 C 48 68, 66 52, 92 54 S 132 40, 160 22 L160 70 Z" fill="currentColor" fillOpacity="0.35" />
                  </svg>
                  <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#dbeafe] text-[#0b3fa8] min-[1340px]:h-9 min-[1340px]:w-9 2xl:h-11 2xl:w-11">
                    <Icon className="h-[22px] w-[22px] min-[1340px]:h-5 min-[1340px]:w-5 2xl:h-[22px] 2xl:w-[22px]" strokeWidth={2.2} />
                  </span>
                  <span className="relative min-w-0">
                    <span className="block text-[13px] font-semibold leading-snug text-ink">{c.title}</span>
                    <span className={`mt-1 block whitespace-nowrap text-[22px] font-bold leading-none tracking-tight ${c.valueClass || 'text-ink'}`}>{c.value}</span>
                  </span>
                </div>
              )
            })}
          </div>

          {/* Records (National Permit card and toolbar) */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]">
            {/* Add money received */}
            <div className="border-b border-slate-100 bg-white px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowAddModal(true)}
                  className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] bg-[#0b3fa8] px-4 text-[13px] font-medium text-white shadow-lg shadow-[#0b3fa8]/25 transition duration-150 hover:-translate-y-px hover:bg-[#082f7e] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0b3fa8]/15"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.4} />
                  Add Money Received
                </button>
              </div>
            </div>

            {loading ? (
              <div className="p-12 text-center">
                <div className="inline-block h-12 w-12 animate-spin rounded-full border-4 border-[#0b3fa8] border-r-transparent"></div>
                <p className="mt-4 text-sm text-slate-400">Loading money received entries...</p>
              </div>
            ) : records.length === 0 ? (
              <div className="px-4 py-12 text-center">
                <p className="text-sm font-semibold text-slate-600">No money received entries yet</p>
                <p className="mt-1 text-xs text-slate-500">Click "Add Money Received" to record the first entry.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-[#eef3fc]">
                    <tr>
                      <th className="whitespace-nowrap px-3 2xl:px-4 py-4 pl-6 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Date</th>
                      <th className="whitespace-nowrap px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Party</th>
                      <th className="whitespace-nowrap px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Vehicle Number</th>
                      <th className="whitespace-nowrap px-3 2xl:px-4 py-4 text-right text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Amount</th>
                      <th className="whitespace-nowrap px-3 2xl:px-4 py-4 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Mode</th>
                      <th className="whitespace-nowrap px-3 2xl:px-4 py-4 pr-6 text-left text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500">Remark</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {records.map((record) => (
                      <tr key={record._id} className="transition-colors hover:bg-[#f8faff]">
                        {/* Date */}
                        <td className="whitespace-nowrap py-4 pl-5 2xl:pl-6 pr-3 2xl:pr-4">
                          <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                            <CalendarDays aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                            {formatDate(record.moneyReceivedDate)}
                          </span>
                        </td>

                        {/* Party name and mobile */}
                        <td className="px-3 2xl:px-4 py-4">
                          <div className="space-y-1.5">
                            <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                              <User aria-hidden="true" className="h-4 w-4 shrink-0 text-[#0b3fa8]" strokeWidth={2.2} />
                              {record.party?.partyName || '-'}
                            </span>
                            {record.party?.mobile && (
                              <span className="flex items-center gap-2 text-sm text-slate-500">
                                <Phone aria-hidden="true" className="h-4 w-4 shrink-0 text-slate-400" />
                                {record.party.mobile}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Vehicle Number */}
                        <td className="whitespace-nowrap px-3 2xl:px-4 py-4">
                          {record.vehicleNumber ? (
                            <span className="flex items-center gap-2 text-sm 2xl:text-[15px] font-bold text-ink">
                              <Truck aria-hidden="true" className="h-4 w-4 shrink-0 text-[#0b3fa8]" strokeWidth={2.4} />
                              {spacedVehicleNo(record.vehicleNumber)}
                            </span>
                          ) : (
                            <span className="text-sm text-slate-400">-</span>
                          )}
                        </td>

                        {/* Amount */}
                        <td className="whitespace-nowrap px-3 2xl:px-4 py-4 text-right text-sm 2xl:text-[15px] font-bold tabular-nums text-emerald-600">
                          {formatINR(record.amount)}
                        </td>

                        {/* Payment mode; old entries saved without one show a dash */}
                        <td className="whitespace-nowrap px-3 2xl:px-4 py-4 text-sm text-slate-400">
                          {record.paymentMode ? <PaymentModeBadge mode={record.paymentMode} /> : '-'}
                        </td>

                        {/* Remark */}
                        <td className="py-4 pl-3 2xl:pl-4 pr-5 2xl:pr-6 text-sm text-slate-500">{record.remark || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-[#dbeafe] bg-[#f5f8fe]">
                      <td colSpan="3" className="px-3 2xl:px-4 py-4 text-right text-sm font-bold uppercase tracking-wider text-slate-600">
                        Total
                      </td>
                      <td className="whitespace-nowrap px-3 2xl:px-4 py-4 text-right text-[15px] font-bold tabular-nums text-emerald-600">
                        {formatINR(totalAmount)}
                      </td>
                      <td colSpan="2"></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </main>
      </div>

      {showAddModal && (
        <AddMoneyReceivedModal
          isOpen={true}
          onClose={() => setShowAddModal(false)}
          onSuccess={() => { setShowAddModal(false); fetchRecords() }}
        />
      )}
    </>
  )
}

export default MoneyReceived
