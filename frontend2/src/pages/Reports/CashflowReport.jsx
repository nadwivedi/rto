import { useState, useEffect } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { CalendarDays, ListFilter, TrendingDown, TrendingUp, Wallet, X } from 'lucide-react'
import { PageWaves, NavbarBand } from '../../components/Waves'
import PageTopBar from '../../layout/PageTopBar'
import { navSections } from '../../layout/navConfig'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

// The sidebar's own Cashflow Report icon, so the heading shows the same logo
const CashflowIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/cashflow-report').icon

const CashflowReport = () => {
  const [expenseData, setExpenseData] = useState([])
  const [incomeData, setIncomeData] = useState([])
  const [expenseGrandTotal, setExpenseGrandTotal] = useState(0)
  const [incomeGrandTotal, setIncomeGrandTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [employees, setEmployees] = useState([])
  const [employeeFilter, setEmployeeFilter] = useState('')

  useEffect(() => {
    axios.get(`${API_URL}/api/employees`, { withCredentials: true })
      .then(res => setEmployees(res.data.data || []))
      .catch(() => {})
  }, [])

  const fetchData = async () => {
    setLoading(true)
    try {
      const params = {}
      if (fromDate) params.fromDate = fromDate
      if (toDate) params.toDate = toDate
      if (employeeFilter) params.employee = employeeFilter

      const [expensesRes, incomeRes] = await Promise.all([
        axios.get(`${API_URL}/api/reports/expenses`, { params, withCredentials: true }),
        axios.get(`${API_URL}/api/reports/income`, { params, withCredentials: true })
      ])
      if (expensesRes.data.success) {
        setExpenseData(expensesRes.data.data)
        setExpenseGrandTotal(expensesRes.data.grandTotal)
      }
      if (incomeRes.data.success) {
        setIncomeData(incomeRes.data.data)
        setIncomeGrandTotal(incomeRes.data.grandTotal)
      }
    } catch {
      toast.error('Failed to fetch data')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchData() }, [])

  const handleFilter = () => { fetchData() }

  const toDateKey = (dateStr) => {
    if (!dateStr) return ''
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr
    if (/^\d{2}-\d{2}-\d{4}$/.test(dateStr)) {
      const [d, m, y] = dateStr.split('-')
      return `${y}-${m}-${d}`
    }
    try {
      const d = new Date(dateStr)
      if (!isNaN(d.getTime())) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      }
    } catch {}
    return dateStr
  }

  const formatDate = (dateStr) => {
    if (!dateStr) return '-'
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      const [y, m, d] = dateStr.split('-')
      return `${d}-${m}-${y}`
    }
    if (/^\d{2}-\d{2}-\d{4}$/.test(dateStr)) return dateStr
    try {
      const d = new Date(dateStr)
      if (!isNaN(d.getTime())) {
        return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`
      }
    } catch {}
    return dateStr
  }

  const renderCashflowDateGroups = () => {
    const dateMap = {}

    expenseData.forEach(group => {
      const key = toDateKey(group.date)
      if (!dateMap[key]) dateMap[key] = { income: null, expense: null, displayDate: group.date }
      dateMap[key].expense = group
    })

    incomeData.forEach(group => {
      const key = toDateKey(group.date)
      if (!dateMap[key]) dateMap[key] = { income: null, expense: null, displayDate: group.date }
      dateMap[key].income = group
    })

    const sortedDates = Object.keys(dateMap).sort((a, b) => b.localeCompare(a))

    if (sortedDates.length === 0) {
      return (
        <div className='rounded-2xl border border-slate-200/80 bg-white px-4 py-12 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]'>
          <CashflowIcon aria-hidden='true' className='mx-auto mb-3 h-10 w-10 text-[#93c5fd]' strokeWidth={1.8} />
          <p className='text-sm font-semibold text-slate-600'>No data found</p>
        </div>
      )
    }

    return sortedDates.map(date => {
      const { income, expense } = dateMap[date]
      const incomeTotal = income?.total || 0
      const expenseTotal = expense?.total || 0
      const netTotal = incomeTotal - expenseTotal

      return (
        <div key={date} className='overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]'>
          {/* Date header */}
          <div className='flex flex-wrap items-center justify-between gap-2 border-b border-[#dbeafe] bg-gradient-to-r from-[#f2f6ff] via-brand-soft to-[#f7f3ff] px-4 py-3 sm:px-5'>
            <span className='flex items-center gap-2 text-[15px] font-bold text-ink'>
              <CalendarDays aria-hidden='true' className='h-4 w-4 text-[#0b3fa8]' strokeWidth={2.2} />
              {formatDate(date)}
            </span>
            <span className='text-xs font-medium text-slate-500'>
              {income?.items?.length || 0} income / {expense?.items?.length || 0} expenses
            </span>
          </div>

          <div className='grid grid-cols-1 gap-3 p-3 sm:p-4 md:grid-cols-2'>
            {/* Income */}
            <div className='overflow-hidden rounded-xl border border-emerald-100'>
              <div className='flex items-center justify-between border-b border-emerald-100 bg-emerald-50/70 px-3 py-2'>
                <span className='flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700'>
                  <TrendingUp aria-hidden='true' className='h-3.5 w-3.5' strokeWidth={2.4} />
                  Income
                </span>
                <span className='text-[11px] font-semibold text-emerald-600'>{income?.items?.length || 0} entries · ₹{incomeTotal.toLocaleString('en-IN')}</span>
              </div>
              {income?.items?.length > 0 ? (
                <div className='overflow-x-auto'>
                  <table className='w-full text-xs'>
                    <thead>
                      <tr className='bg-[#f7fcfa]'>
                        <th className='px-2.5 py-2 align-bottom text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'>Work</th>
                        <th className='px-2.5 py-2 align-bottom text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'>Customer</th>
                        <th className='px-2.5 py-2 align-bottom text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'>Payment</th>
                        <th className='px-2.5 py-2 align-bottom text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'>Received By</th>
                        <th className='px-2.5 py-2 align-bottom text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500'>Amount</th>
                        <th className='px-2.5 py-2 align-bottom text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'>Remarks</th>
                      </tr>
                    </thead>
                    <tbody className='divide-y divide-slate-100'>
                      {income.items.map((item, idx) => (
                        <tr key={item._id || idx} className='transition-colors hover:bg-[#f8faff]'>
                          <td className='px-2.5 py-2.5'>
                            <span className='inline-flex items-center rounded-lg bg-[#eaf0fb] px-2 py-0.5 text-[11px] font-semibold text-[#0b3fa8] ring-1 ring-[#dbeafe]'>{item.workTypeLabel}</span>
                          </td>
                          <td className='px-2.5 py-2.5 font-medium text-slate-700'>{item.customerName || '-'}</td>
                          <td className='px-2.5 py-2.5'>
                            <span className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-semibold ring-1 ${
                              item.paymentMode === 'Cash' ? 'bg-emerald-50 text-emerald-700 ring-emerald-100' :
                              item.paymentMode === 'Bank' ? 'bg-blue-50 text-blue-700 ring-blue-100' :
                              'bg-violet-50 text-violet-700 ring-violet-100'
                            }`}>{item.paymentMode || 'Cash'}</span>
                          </td>
                          <td className='px-2.5 py-2.5 font-medium text-slate-700'>{item.receivedBy || '-'}</td>
                          <td className='whitespace-nowrap px-2.5 py-2.5 text-right font-bold tabular-nums text-emerald-600'>₹{(item.amount || 0).toLocaleString('en-IN')}</td>
                          <td className='max-w-[110px] truncate px-2.5 py-2.5 text-slate-500' title={item.remark || ''}>{item.remark || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className='px-3 py-6 text-center'>
                  <p className='text-xs italic text-slate-400'>No income entries</p>
                </div>
              )}
            </div>

            {/* Expense */}
            <div className='overflow-hidden rounded-xl border border-rose-100'>
              <div className='flex items-center justify-between border-b border-rose-100 bg-rose-50/70 px-3 py-2'>
                <span className='flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-rose-700'>
                  <TrendingDown aria-hidden='true' className='h-3.5 w-3.5' strokeWidth={2.4} />
                  Expense
                </span>
                <span className='text-[11px] font-semibold text-rose-600'>{expense?.items?.length || 0} entries · ₹{expenseTotal.toLocaleString('en-IN')}</span>
              </div>
              {expense?.items?.length > 0 ? (
                <div className='overflow-x-auto'>
                  <table className='w-full text-xs'>
                    <thead>
                      <tr className='bg-[#fffafa]'>
                        <th className='px-2.5 py-2 align-bottom text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'>Work</th>
                        <th className='px-2.5 py-2 align-bottom text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'>Customer</th>
                        <th className='px-2.5 py-2 align-bottom text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'>Type</th>
                        <th className='px-2.5 py-2 align-bottom text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500'>Amount</th>
                        <th className='px-2.5 py-2 align-bottom text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500'>Remarks</th>
                      </tr>
                    </thead>
                    <tbody className='divide-y divide-slate-100'>
                      {expense.items.map((item, idx) => (
                        <tr key={item._id || idx} className='transition-colors hover:bg-[#f8faff]'>
                          <td className='px-2.5 py-2.5'>
                            <span className='inline-flex items-center rounded-lg bg-[#eaf0fb] px-2 py-0.5 text-[11px] font-semibold text-[#0b3fa8] ring-1 ring-[#dbeafe]'>{item.workTypeLabel}</span>
                          </td>
                          <td className='px-2.5 py-2.5 font-medium text-slate-700'>{item.customerName || '-'}</td>
                          <td className='px-2.5 py-2.5 font-semibold text-ink'>{item.name}</td>
                          <td className='whitespace-nowrap px-2.5 py-2.5 text-right font-bold tabular-nums text-rose-600'>₹{(item.amount || 0).toLocaleString('en-IN')}</td>
                          <td className='max-w-[110px] truncate px-2.5 py-2.5 text-slate-500' title={item.remark || ''}>{item.remark || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className='px-3 py-6 text-center'>
                  <p className='text-xs italic text-slate-400'>No expense entries</p>
                </div>
              )}
            </div>
          </div>

          {/* Day totals */}
          <div className='flex flex-wrap items-center justify-between gap-2 border-t border-[#dbeafe] bg-[#f8faff] px-4 py-3 text-sm sm:px-5'>
            <span className='font-semibold text-emerald-600'>Income: ₹{incomeTotal.toLocaleString('en-IN')}</span>
            <span className='font-semibold text-rose-600'>Expense: ₹{expenseTotal.toLocaleString('en-IN')}</span>
            <span className={`font-bold ${netTotal >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
              Net: ₹{netTotal.toLocaleString('en-IN')}
            </span>
          </div>
        </div>
      )
    })
  }

  // Summary cards: the page's existing totals (National Permit card design, Party blue)
  const net = incomeGrandTotal - expenseGrandTotal
  const summaryCards = [
    { key: 'income', title: 'Total Income', value: `₹${incomeGrandTotal.toLocaleString('en-IN')}`, icon: TrendingUp, box: 'bg-emerald-100 text-emerald-600', valueClass: 'text-emerald-700' },
    { key: 'expense', title: 'Total Expense', value: `₹${expenseGrandTotal.toLocaleString('en-IN')}`, icon: TrendingDown, box: 'bg-rose-100 text-rose-600', valueClass: 'text-rose-700' },
    { key: 'net', title: 'Net Cashflow', value: `₹${net.toLocaleString('en-IN')}`, icon: Wallet, box: 'bg-[#dbeafe] text-[#0b3fa8]', valueClass: net >= 0 ? 'text-emerald-700' : 'text-rose-700' },
  ]

  const fieldClass = 'h-10 rounded-[11px] border border-slate-200 bg-white px-3 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] outline-none transition focus:border-[#0b3fa8] focus:ring-4 focus:ring-[#0b3fa8]/15'

  return (
    <div className='relative isolate min-h-screen bg-canvas'>
      {/* National Permit waves and navbar band, in the Party section's Party blue */}
      <PageWaves palette='blue' />
      <NavbarBand palette='blue' compact />
      <main className='mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8'>
        <PageTopBar
          current='Cashflow Report'
          scope='cashflowReport'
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
                  <linearGradient id='cfHex' x1='0' y1='0' x2='1' y2='1'>
                    <stop offset='0' stopColor='#0b3fa8' />
                    <stop offset='1' stopColor='#082f7e' />
                  </linearGradient>
                </defs>
                <path d='M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z' fill='url(#cfHex)' />
              </svg>
              <CashflowIcon className='relative h-7 w-7 text-white sm:h-8 sm:w-8' strokeWidth={2.2} />
            </span>
            <div className='min-w-0'>
              <h1 className='text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]'>Cashflow Report</h1>
              <p className='mt-0.5 text-sm text-slate-500 sm:text-[17px]'>Income, expenses and net cashflow by date</p>
            </div>
          </div>
        </div>

        {/* Summary cards: National Permit card design and size */}
        <div className='mb-5 grid grid-cols-1 gap-3 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-3 min-[1340px]:grid-cols-5'>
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
                <span className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl min-[1340px]:h-9 min-[1340px]:w-9 2xl:h-11 2xl:w-11 ${c.box}`}>
                  <Icon className='h-[22px] w-[22px] min-[1340px]:h-5 min-[1340px]:w-5 2xl:h-[22px] 2xl:w-[22px]' strokeWidth={2.2} />
                </span>
                <span className='relative min-w-0'>
                  <span className='block text-[13px] font-semibold leading-snug text-ink'>{c.title}</span>
                  <span className={`mt-1 block whitespace-nowrap text-[22px] font-bold leading-none tracking-tight ${c.valueClass}`}>{c.value}</span>
                </span>
              </div>
            )
          })}
        </div>

        {/* Filters (National Permit toolbar card) */}
        <div className='mb-5 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]'>
          <div className='flex flex-wrap items-end gap-2.5 px-4 py-3.5 sm:px-5'>
            <label className='flex flex-col gap-1'>
              <span className='text-[10px] font-bold uppercase tracking-wider text-slate-500'>From</span>
              <input
                type='date'
                value={fromDate}
                onChange={e => setFromDate(e.target.value)}
                className={fieldClass}
              />
            </label>
            <label className='flex flex-col gap-1'>
              <span className='text-[10px] font-bold uppercase tracking-wider text-slate-500'>To</span>
              <input
                type='date'
                value={toDate}
                onChange={e => setToDate(e.target.value)}
                className={fieldClass}
              />
            </label>
            <label className='flex flex-col gap-1'>
              <span className='text-[10px] font-bold uppercase tracking-wider text-slate-500'>Employee</span>
              <select
                value={employeeFilter}
                onChange={e => setEmployeeFilter(e.target.value)}
                className={`${fieldClass} min-w-[150px] cursor-pointer`}
              >
                <option value=''>All</option>
                {employees.filter(e => e.isActive !== false).map(emp => (
                  <option key={emp._id} value={emp.name}>{emp.name}</option>
                ))}
              </select>
            </label>
            <button
              type='button'
              onClick={handleFilter}
              className='flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[11px] bg-[#0b3fa8] px-4 text-[13px] font-medium text-white shadow-lg shadow-[#0b3fa8]/25 transition duration-150 hover:-translate-y-px hover:bg-[#082f7e] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0b3fa8]/15'
            >
              <ListFilter className='h-4 w-4' strokeWidth={2.2} />
              Apply Filter
            </button>
            {(fromDate || toDate || employeeFilter) && (
              <button
                type='button'
                onClick={() => { setFromDate(''); setToDate(''); setEmployeeFilter(''); handleFilter() }}
                className='flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-[11px] border border-rose-200 bg-rose-50 px-3.5 text-[13px] font-medium text-rose-600 transition hover:bg-rose-100'
              >
                <X className='h-4 w-4' />
                Clear
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className='rounded-2xl border border-slate-200/80 bg-white p-12 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]'>
            <div className='inline-block h-12 w-12 animate-spin rounded-full border-4 border-[#0b3fa8] border-r-transparent'></div>
            <p className='mt-4 text-sm text-slate-400'>Loading...</p>
          </div>
        ) : (
          <>
            <p className='mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500'>Date-wise Breakdown</p>
            <div className='space-y-4'>
              {renderCashflowDateGroups()}
            </div>
          </>
        )}
      </main>
    </div>
  )
}

export default CashflowReport
