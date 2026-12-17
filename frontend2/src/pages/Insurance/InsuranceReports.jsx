import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { ArrowLeft, BadgePercent, Building2, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, IndianRupee, ShieldCheck, Wallet, X } from 'lucide-react'
import { PageWaves, NavbarBand } from '../../components/Waves'
import PageTopBar from '../../layout/PageTopBar'
import { navSections } from '../../layout/navConfig'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

// The sidebar's own Insurance Reports icon, so the heading shows the same logo
const InsuranceReportIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/insurance/reports').icon

const InsuranceReports = () => {
  const navigate = useNavigate()
  const currentYear = new Date().getFullYear()
  const [year, setYear] = useState(currentYear)
  const [companyFilter, setCompanyFilter] = useState('')
  const [companies, setCompanies] = useState([])
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    fetchCompanies()
  }, [])

  useEffect(() => {
    fetchReport()
  }, [year, companyFilter])

  const fetchCompanies = async () => {
    try {
      const res = await axios.get(`${API_URL}/api/insurance/companies`, { withCredentials: true })
      if (res.data.success) setCompanies(res.data.data)
    } catch (e) {
      console.error('Error fetching companies:', e)
    }
  }

  const fetchReport = async () => {
    setLoading(true)
    try {
      const params = { year }
      if (companyFilter) params.company = companyFilter
      const response = await axios.get(`${API_URL}/api/insurance/monthly-report`, {
        params,
        withCredentials: true
      })
      if (response.data.success) {
        setData(response.data.data)
      }
    } catch (error) {
      console.error('Error fetching monthly report:', error)
      toast.error('Failed to load report')
    } finally {
      setLoading(false)
    }
  }

  const prevYear = () => setYear(y => y - 1)
  const nextYear = () => setYear(y => y + 1)

  const monthData = data?.months || []
  const totals = data?.totals || { count: 0, totalFee: 0, commission: 0, paid: 0 }
  const companyData = data?.companies || []

  // Summary cards: the page's existing yearly totals (National Permit card design, Party blue)
  const summaryCards = [
    { key: 'count', title: 'Total Policies', value: loading ? '...' : totals.count, icon: ShieldCheck },
    { key: 'premium', title: 'Total Premium', value: `₹${loading ? '...' : totals.totalFee.toLocaleString('en-IN')}`, icon: IndianRupee },
    { key: 'commission', title: 'Total Commission', value: `₹${loading ? '...' : totals.commission.toLocaleString('en-IN')}`, icon: BadgePercent },
    { key: 'paid', title: 'Total Collected', value: `₹${loading ? '...' : totals.paid.toLocaleString('en-IN')}`, icon: Wallet, valueClass: 'text-emerald-600' },
  ]

  const cardShell = 'overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]'
  const th = 'whitespace-nowrap px-4 py-4 text-xs 2xl:text-[13px] font-semibold uppercase tracking-wider text-slate-500'

  // Total row shared by both tables (same figures as before)
  const totalRow = (
    <tr className='border-t border-[#dbeafe] bg-[#f5f8fe]'>
      <td className='px-4 py-4 pl-6 text-sm font-bold uppercase tracking-wider text-slate-600'>Total</td>
      <td className='px-4 py-4 text-right text-[15px] font-bold tabular-nums text-ink'>{totals.count}</td>
      <td className='px-4 py-4 text-right text-[15px] font-bold tabular-nums text-ink'>₹{totals.totalFee.toLocaleString('en-IN')}</td>
      <td className='px-4 py-4 text-right text-[15px] font-bold tabular-nums text-[#0b3fa8]'>₹{totals.commission.toLocaleString('en-IN')}</td>
      <td className='px-4 py-4 pr-6 text-right text-[15px] font-bold tabular-nums text-emerald-600'>₹{totals.paid.toLocaleString('en-IN')}</td>
    </tr>
  )

  return (
    <>
      <div className='relative isolate min-h-screen bg-canvas'>
        {/* National Permit waves and navbar band, in the Party section's Party blue */}
        <PageWaves palette='blue' />
        <NavbarBand palette='blue' compact />
        <main className='mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8'>
          <PageTopBar
            current='Insurance Reports'
            scope='insuranceReports'
            boxedMenu
            badge='count'
            divider
            className='mb-5'
          />

          {/* Page heading */}
          <div className='mb-5 flex flex-wrap items-center justify-between gap-4'>
            <div className='flex min-w-0 items-center gap-4'>
              <span className='relative flex h-[60px] w-[60px] shrink-0 items-center justify-center sm:h-16 sm:w-16'>
                <svg viewBox='0 0 64 64' aria-hidden='true' className='absolute inset-0 h-full w-full drop-shadow-[0_8px_14px_rgba(11,63,168,0.25)]'>
                  <defs>
                    <linearGradient id='irHex' x1='0' y1='0' x2='1' y2='1'>
                      <stop offset='0' stopColor='#0b3fa8' />
                      <stop offset='1' stopColor='#082f7e' />
                    </linearGradient>
                  </defs>
                  <path d='M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z' fill='url(#irHex)' />
                </svg>
                <InsuranceReportIcon className='relative h-7 w-7 text-white sm:h-8 sm:w-8' strokeWidth={2.2} />
              </span>
              <div className='min-w-0'>
                <h1 className='text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]'>Monthly Insurance Report</h1>
                <p className='mt-0.5 text-sm text-slate-500 sm:text-[17px]'>Business summary by month based on date of work</p>
              </div>
            </div>
            <button
              type='button'
              onClick={() => navigate('/insurance')}
              className='flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-3.5 text-[15px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_-8px_rgba(15,23,42,0.2)] transition hover:border-slate-300'
            >
              <ArrowLeft aria-hidden='true' className='h-[18px] w-[18px] text-slate-700' />
              Back to Insurance
            </button>
          </div>

          {/* Summary cards: National Permit card design and size */}
          <div className='mb-5 grid grid-cols-1 gap-3 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-4 min-[1340px]:grid-cols-5'>
            {summaryCards.map((c) => {
              const Icon = c.icon
              return (
                <div
                  key={c.key}
                  className='relative flex h-full min-h-[86px] items-center gap-3 overflow-hidden rounded-2xl border border-blue-100 bg-[#f2f6ff] px-3.5 py-3 text-left min-[1340px]:gap-2.5 min-[1340px]:px-3 2xl:gap-3 2xl:px-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]'
                >
                  {/* soft wave in the bottom-right corner */}
                  <svg aria-hidden='true' viewBox='0 0 160 70' preserveAspectRatio='none' className='pointer-events-none absolute bottom-0 right-0 h-[62%] w-[58%] text-[#93c5fd]'>
                    <path d='M0 70 C 30 66, 45 40, 72 44 S 118 30, 132 14 S 152 2, 160 0 L160 70 Z' fill='currentColor' fillOpacity='0.25' />
                    <path d='M20 70 C 48 68, 66 52, 92 54 S 132 40, 160 22 L160 70 Z' fill='currentColor' fillOpacity='0.35' />
                  </svg>
                  <span className='relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#dbeafe] text-[#0b3fa8] min-[1340px]:h-9 min-[1340px]:w-9 2xl:h-11 2xl:w-11'>
                    <Icon className='h-[22px] w-[22px] min-[1340px]:h-5 min-[1340px]:w-5 2xl:h-[22px] 2xl:w-[22px]' strokeWidth={2.2} />
                  </span>
                  <span className='relative min-w-0'>
                    <span className='block text-[13px] font-semibold leading-snug text-ink'>{c.title}</span>
                    <span className={`mt-1 block whitespace-nowrap text-[22px] font-bold leading-none tracking-tight ${c.valueClass || 'text-ink'}`}>{c.value}</span>
                  </span>
                </div>
              )
            })}
          </div>

          {/* Year selector + company filter (National Permit toolbar card) */}
          <div className={`mb-5 ${cardShell}`}>
            <div className='flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5'>
              <div className='flex items-center gap-1 rounded-[11px] border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.05)]'>
                <button
                  type='button'
                  onClick={prevYear}
                  aria-label='Previous year'
                  className='flex h-10 w-10 cursor-pointer items-center justify-center rounded-l-[11px] text-slate-600 transition hover:bg-[#eef3fc] hover:text-[#0b3fa8]'
                >
                  <ChevronLeft className='h-4 w-4' />
                </button>
                <span className='min-w-[72px] text-center text-[17px] font-bold tabular-nums text-ink'>{year}</span>
                <button
                  type='button'
                  onClick={nextYear}
                  aria-label='Next year'
                  className='flex h-10 w-10 cursor-pointer items-center justify-center rounded-r-[11px] text-slate-600 transition hover:bg-[#eef3fc] hover:text-[#0b3fa8]'
                >
                  <ChevronRight className='h-4 w-4' />
                </button>
              </div>
              <label className='relative flex h-10 items-center gap-2 rounded-[11px] border border-slate-200 bg-white pl-3.5 pr-3 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:border-slate-300 focus-within:border-[#0b3fa8] focus-within:ring-4 focus-within:ring-[#0b3fa8]/15'>
                <Building2 aria-hidden='true' className='h-4 w-4 text-slate-500' />
                <span>{companyFilter || 'All Companies'}</span>
                <ChevronDown aria-hidden='true' className='h-4 w-4 text-slate-400' />
                <select
                  aria-label='Insurance company'
                  value={companyFilter}
                  onChange={(e) => setCompanyFilter(e.target.value)}
                  className='absolute inset-0 cursor-pointer opacity-0'
                >
                  <option value=''>All Companies</option>
                  {companies.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              {companyFilter && (
                <button
                  type='button'
                  onClick={() => setCompanyFilter('')}
                  className='flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-[11px] border border-rose-200 bg-rose-50 px-3.5 text-[13px] font-medium text-rose-600 transition hover:bg-rose-100'
                >
                  <X className='h-4 w-4' />
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Monthly Table */}
          <div className={`mb-5 ${cardShell}`}>
            <div className='flex items-center gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5'>
              <CalendarDays aria-hidden='true' className='h-[18px] w-[18px] text-[#0b3fa8]' strokeWidth={2.2} />
              <h2 className='text-[15px] font-bold text-ink'>Monthly Breakdown</h2>
            </div>
            {loading ? (
              <div className='p-12 text-center'>
                <div className='inline-block h-12 w-12 animate-spin rounded-full border-4 border-[#0b3fa8] border-r-transparent'></div>
                <p className='mt-4 text-sm text-slate-400'>Loading report...</p>
              </div>
            ) : monthData.length === 0 ? (
              <div className='px-4 py-12 text-center'>
                <p className='text-sm font-semibold text-slate-600'>No data for {year}</p>
                <p className='mt-1 text-xs text-slate-500'>Start adding insurance records to see your monthly report</p>
              </div>
            ) : (
              <div className='overflow-x-auto'>
                <table className='w-full'>
                  <thead className='bg-[#eef3fc]'>
                    <tr>
                      <th className={`${th} pl-6 text-left`}>Month</th>
                      <th className={`${th} text-right`}>Policies</th>
                      <th className={`${th} text-right`}>Total Premium</th>
                      <th className={`${th} text-right`}>Commission</th>
                      <th className={`${th} pr-6 text-right`}>Collected</th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-slate-100'>
                    {monthData.map((m) => (
                      <tr key={m.month} className='transition-colors hover:bg-[#f8faff]'>
                        <td className='px-4 py-4 pl-6 text-sm 2xl:text-[15px] font-bold text-ink'>{m.label}</td>
                        <td className='px-4 py-4 text-right text-sm 2xl:text-[15px] font-bold tabular-nums text-ink'>{m.count}</td>
                        <td className='px-4 py-4 text-right text-sm 2xl:text-[15px] font-semibold tabular-nums text-slate-700'>₹{m.totalFee.toLocaleString('en-IN')}</td>
                        <td className='px-4 py-4 text-right text-sm 2xl:text-[15px] font-bold tabular-nums text-[#0b3fa8]'>₹{m.commission.toLocaleString('en-IN')}</td>
                        <td className='px-4 py-4 pr-6 text-right text-sm 2xl:text-[15px] font-semibold tabular-nums text-emerald-600'>₹{m.paid.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>{totalRow}</tfoot>
                </table>
              </div>
            )}
          </div>

          {/* Company-wise Breakdown: click a company to filter the report by it */}
          {companyData.length > 0 && (
            <div className={cardShell}>
              <div className='flex items-center gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5'>
                <Building2 aria-hidden='true' className='h-[18px] w-[18px] text-[#0b3fa8]' strokeWidth={2.2} />
                <h2 className='text-[15px] font-bold text-ink'>Company-wise Breakdown — {year}</h2>
              </div>
              <div className='overflow-x-auto'>
                <table className='w-full'>
                  <thead className='bg-[#eef3fc]'>
                    <tr>
                      <th className={`${th} pl-6 text-left`}>Insurance Company</th>
                      <th className={`${th} text-right`}>Policies</th>
                      <th className={`${th} text-right`}>Total Premium</th>
                      <th className={`${th} text-right`}>Commission</th>
                      <th className={`${th} pr-6 text-right`}>Collected</th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-slate-100'>
                    {companyData.map((c) => (
                      <tr
                        key={c.company}
                        className={`cursor-pointer transition-colors ${c.company === companyFilter ? 'bg-[#eef3fc]' : 'hover:bg-[#f8faff]'}`}
                        onClick={() => setCompanyFilter(c.company === companyFilter ? '' : c.company)}
                        title={c.company === companyFilter ? 'Click to clear filter' : `Filter by ${c.company}`}
                      >
                        <td className='px-4 py-4 pl-6'>
                          <span className='flex items-center gap-2 text-sm 2xl:text-[15px] font-bold text-ink'>
                            {c.company === companyFilter && (
                              <Check aria-hidden='true' className='h-4 w-4 shrink-0 text-[#0b3fa8]' strokeWidth={2.8} />
                            )}
                            {c.company || 'Unknown'}
                          </span>
                        </td>
                        <td className='px-4 py-4 text-right text-sm 2xl:text-[15px] font-bold tabular-nums text-ink'>{c.count}</td>
                        <td className='px-4 py-4 text-right text-sm 2xl:text-[15px] font-semibold tabular-nums text-slate-700'>₹{c.totalFee.toLocaleString('en-IN')}</td>
                        <td className='px-4 py-4 text-right text-sm 2xl:text-[15px] font-bold tabular-nums text-[#0b3fa8]'>₹{c.commission.toLocaleString('en-IN')}</td>
                        <td className='px-4 py-4 pr-6 text-right text-sm 2xl:text-[15px] font-semibold tabular-nums text-emerald-600'>₹{c.paid.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>{totalRow}</tfoot>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>
    </>
  )
}

export default InsuranceReports
