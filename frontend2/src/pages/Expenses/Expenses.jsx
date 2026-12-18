import { useCallback, useEffect, useState } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { Banknote, CalendarDays, ChevronLeft, ChevronRight, Landmark, Pencil, Plus, ReceiptIndianRupee, Search, Smartphone, Tags, Trash2 } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { PageWaves } from '../../components/Waves'
import StatCard from '../Dashboard/StatCard'
import { PaymentModeBadge } from '../../components/PaymentModePicker'
import { ExpenseFormModal, ExpenseTypesModal } from './ExpenseModals'
import { API_URL, PERIODS, errorOf, periodRange, rupees, showDate } from './expenseUtils'

const PAGE_SIZE = 50
const selectCls = 'h-10 cursor-pointer rounded-[11px] border border-slate-200 bg-white px-3 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04)] outline-none transition hover:border-slate-300 focus:border-brand focus:ring-4 focus:ring-brand/15'

const Expenses = () => {
  const { user } = useAuth()
  const isStaff = user?.type === 'staff'
  const canAdd = !isStaff || user?.permissions?.add !== false
  const canEdit = !isStaff || Boolean(user?.permissions?.edit)
  const canDelete = !isStaff || Boolean(user?.permissions?.delete)

  const [types, setTypes] = useState([])
  const [rows, setRows] = useState([])
  const [summary, setSummary] = useState(null)
  const [pages, setPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [period, setPeriod] = useState('month')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const [typeId, setTypeId] = useState('')
  const [mode, setMode] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [modal, setModal] = useState(null) // { kind: 'form', expense? } | { kind: 'types' } | { kind: 'delete', expense }

  const loadTypes = useCallback(async () => {
    try {
      const res = await axios.get(`${API_URL}/api/expenses/types`, { withCredentials: true })
      setTypes(res.data?.data || [])
    } catch (err) {
      toast.error(errorOf(err, 'Could not load expense types'))
    }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { from, to } = periodRange(period, custom)
      const params = { from, to, typeId, mode, search: search.trim(), page, limit: PAGE_SIZE }
      const res = await axios.get(`${API_URL}/api/expenses`, { params, withCredentials: true })
      setRows(res.data?.data || [])
      setSummary(res.data?.summary || null)
      setPages(res.data?.pagination?.pages || 1)
    } catch (err) {
      toast.error(errorOf(err, 'Could not load expenses'))
    } finally {
      setLoading(false)
    }
  }, [period, custom, typeId, mode, search, page])

  useEffect(() => { loadTypes() }, [loadTypes])
  // Typing in the search waits a moment before asking the server
  useEffect(() => {
    const t = setTimeout(load, search ? 300 : 0)
    return () => clearTimeout(t)
  }, [load, search])

  const filtered = (fn) => (value) => { fn(value); setPage(1) }
  const refresh = () => { load(); loadTypes() }

  const deleteExpense = async () => {
    const { expense } = modal
    try {
      await axios.delete(`${API_URL}/api/expenses/${expense._id}`, { withCredentials: true })
      toast.success('Expense deleted')
      setModal(null)
      refresh()
    } catch (err) {
      toast.error(errorOf(err, 'Could not delete the expense'))
    }
  }

  const by = summary?.byMode || {}
  const cards = [
    { label: `Total spent · ${summary?.count ?? 0} entr${summary?.count === 1 ? 'y' : 'ies'}`, value: rupees(summary?.total), icon: ReceiptIndianRupee, accent: 'rose' },
    { label: 'Paid in Cash', value: rupees(by.Cash), icon: Banknote, accent: 'emerald', mode: 'Cash' },
    { label: 'Paid by UPI', value: rupees(by.UPI), icon: Smartphone, accent: 'violet', mode: 'UPI' },
    { label: 'Paid from Bank', value: rupees(by.Bank), icon: Landmark, accent: 'blue', mode: 'Bank' },
  ]
  const topTypes = (summary?.byType || []).slice(0, 6)
  const periodLabel = PERIODS.find((p) => p.key === period)?.label

  return (
    <div className='relative isolate min-h-screen bg-canvas'>
      <PageWaves palette='blue' />
      <main className='mx-auto max-w-[1400px] space-y-5 px-3 py-4 sm:px-5 md:py-6 lg:px-8'>
        {/* Page header */}
        <section className='flex flex-col gap-4 pt-2 sm:flex-row sm:items-center sm:justify-between'>
          <div className='flex min-w-0 items-center gap-4'>
            <span className='flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand to-brand-dark text-white shadow-lg shadow-brand/25 sm:h-14 sm:w-14'>
              <ReceiptIndianRupee className='h-6 w-6 sm:h-7 sm:w-7' />
            </span>
            <div className='min-w-0'>
              <h1 className='text-2xl font-extrabold tracking-tight text-ink sm:text-[28px] sm:leading-9'>Expenses</h1>
              <p className='mt-0.5 text-sm text-slate-500'>Everything the office spends, and whether it went out as cash, UPI or from the bank</p>
            </div>
          </div>
          <div className='flex flex-wrap items-center gap-2.5'>
            <button type='button' onClick={() => setModal({ kind: 'types' })} className='inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-ink shadow-sm transition hover:bg-slate-50'>
              <Tags className='h-4 w-4 text-brand' /> Expense Types
            </button>
            {canAdd && (
              <button type='button' onClick={() => setModal({ kind: 'form' })} className='inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white shadow-lg shadow-brand/25 transition hover:-translate-y-px hover:bg-brand-dark'>
                <Plus className='h-4 w-4' strokeWidth={2.5} /> Add Expense
              </button>
            )}
          </div>
        </section>

        {/* Totals for the period and filters chosen; a mode card filters by that mode */}
        <section className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
          {cards.map((c) => (
            <StatCard
              key={c.accent}
              label={c.label}
              icon={c.icon}
              accent={c.accent}
              value={summary ? c.value : '…'}
              active={Boolean(c.mode) && mode === c.mode}
              onClick={() => filtered(setMode)(c.mode && mode !== c.mode ? c.mode : '')}
            />
          ))}
        </section>

        {/* Filters */}
        <section className='flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between'>
          <div className='flex flex-wrap items-center gap-2'>
            <select aria-label='Period' value={period} onChange={(e) => filtered(setPeriod)(e.target.value)} className={selectCls}>
              {PERIODS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
            {period === 'custom' && (
              <>
                <input type='date' aria-label='From date' value={custom.from} onChange={(e) => filtered(setCustom)({ ...custom, from: e.target.value })} className={selectCls} />
                <span className='text-xs text-slate-500'>to</span>
                <input type='date' aria-label='To date' value={custom.to} onChange={(e) => filtered(setCustom)({ ...custom, to: e.target.value })} className={selectCls} />
              </>
            )}
            <select aria-label='Expense type' value={typeId} onChange={(e) => filtered(setTypeId)(e.target.value)} className={selectCls}>
              <option value=''>All types</option>
              {types.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
            </select>
            <select aria-label='Paid from' value={mode} onChange={(e) => filtered(setMode)(e.target.value)} className={selectCls}>
              <option value=''>Cash, UPI and Bank</option>
              <option value='Cash'>Cash only</option>
              <option value='UPI'>UPI only</option>
              <option value='Bank'>Bank only</option>
            </select>
          </div>
          <label className='relative flex h-10 w-full items-center lg:w-[300px]'>
            <Search aria-hidden='true' className='pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400' />
            <input
              type='search'
              value={search}
              onChange={(e) => filtered(setSearch)(e.target.value)}
              placeholder='Search type or note'
              aria-label='Search expenses by type or note'
              className='h-full w-full rounded-[11px] border border-slate-200 bg-white pl-10 pr-3 text-[13px] text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04)] outline-none placeholder:text-slate-500 focus:border-brand focus:ring-4 focus:ring-brand/15'
            />
          </label>
        </section>

        {/* Where the money went, biggest first */}
        {topTypes.length > 1 && (
          <section className='flex flex-wrap gap-2'>
            {topTypes.map((t) => (
              <button
                key={t.typeId}
                type='button'
                onClick={() => filtered(setTypeId)(typeId === String(t.typeId) ? '' : String(t.typeId))}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${typeId === String(t.typeId) ? 'border-brand bg-brand text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50'}`}
              >
                {t.name}
                <span className={typeId === String(t.typeId) ? 'text-white/90' : 'text-rose-600'}>{rupees(t.total)}</span>
              </button>
            ))}
          </section>
        )}

        {/* List */}
        <section className='overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)]'>
          {loading && !rows.length ? (
            <div className='p-12 text-center'>
              <div className='inline-block h-10 w-10 animate-spin rounded-full border-4 border-brand border-r-transparent' />
              <p className='mt-3 text-sm text-slate-500'>Loading expenses…</p>
            </div>
          ) : rows.length === 0 ? (
            <div className='px-4 py-14 text-center'>
              <ReceiptIndianRupee aria-hidden='true' className='mx-auto h-10 w-10 text-slate-300' />
              <p className='mt-3 text-sm font-semibold text-slate-700'>No expenses {period === 'all' ? 'yet' : `for ${periodLabel?.toLowerCase()}`}</p>
              <p className='mt-1 text-xs text-slate-500'>
                {types.length === 0 ? 'Start with "Expense Types" to add Rent, Salary, Petrol and the rest.' : canAdd ? 'Use "Add Expense" to record one.' : ''}
              </p>
            </div>
          ) : (
            <>
              {/* Phones: one card per expense */}
              <ul className='divide-y divide-slate-100 md:hidden'>
                {rows.map((e) => (
                  <li key={e._id} className='flex items-start gap-3 px-4 py-3'>
                    <div className='min-w-0 flex-1'>
                      <p className='truncate text-sm font-semibold text-ink'>{e.typeName}</p>
                      <p className='mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500'>
                        {showDate(e.date)} <PaymentModeBadge mode={e.paymentMode} />
                      </p>
                      {e.note && <p className='mt-1 line-clamp-2 text-xs text-slate-600'>{e.note}</p>}
                    </div>
                    <div className='shrink-0 text-right'>
                      <p className='text-[15px] font-bold tabular-nums text-rose-600'>{rupees(e.amount)}</p>
                      <div className='mt-1 flex justify-end'>
                        {canEdit && (
                          <button type='button' onClick={() => setModal({ kind: 'form', expense: e })} aria-label={`Edit ${e.typeName} expense`} className='cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-blue-50 hover:text-blue-600'><Pencil className='h-4 w-4' /></button>
                        )}
                        {canDelete && (
                          <button type='button' onClick={() => setModal({ kind: 'delete', expense: e })} aria-label={`Delete ${e.typeName} expense`} className='cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600'><Trash2 className='h-4 w-4' /></button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
                <li className='flex items-center justify-between bg-[#f5f8fe] px-4 py-3 text-sm font-bold'>
                  <span className='uppercase tracking-wider text-slate-600'>Total</span>
                  <span className='tabular-nums text-rose-600'>{rupees(summary?.total)}</span>
                </li>
              </ul>

              {/* Larger screens: table */}
              <div className='hidden overflow-x-auto md:block'>
                <table className='w-full min-w-[720px]'>
                  <thead className='bg-[#eef3fc]'>
                    <tr className='text-left text-xs font-semibold uppercase tracking-wider text-slate-500'>
                      <th className='px-4 py-3.5 pl-5'>Date</th>
                      <th className='px-4 py-3.5'>Expense Type</th>
                      <th className='px-4 py-3.5'>Note</th>
                      <th className='px-4 py-3.5'>Paid From</th>
                      <th className='px-4 py-3.5 text-right'>Amount</th>
                      {(canEdit || canDelete) && <th className='px-4 py-3.5 pr-5 text-right'>Actions</th>}
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-slate-100'>
                    {rows.map((e) => (
                      <tr key={e._id} className='transition-colors hover:bg-[#f8faff]'>
                        <td className='whitespace-nowrap px-4 py-3 pl-5'>
                          <span className='flex items-center gap-2 text-sm font-semibold text-slate-700'>
                            <CalendarDays aria-hidden='true' className='h-4 w-4 text-slate-400' /> {showDate(e.date)}
                          </span>
                        </td>
                        <td className='px-4 py-3 text-sm font-semibold text-ink'>{e.typeName}</td>
                        <td className='max-w-[320px] truncate px-4 py-3 text-sm text-slate-500' title={e.note}>{e.note || '-'}</td>
                        <td className='px-4 py-3'><PaymentModeBadge mode={e.paymentMode} /></td>
                        <td className='whitespace-nowrap px-4 py-3 text-right text-[15px] font-bold tabular-nums text-rose-600'>{rupees(e.amount)}</td>
                        {(canEdit || canDelete) && (
                          <td className='whitespace-nowrap px-4 py-3 pr-5 text-right'>
                            {canEdit && (
                              <button type='button' onClick={() => setModal({ kind: 'form', expense: e })} aria-label={`Edit ${e.typeName} expense`} title='Edit' className='cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-blue-50 hover:text-blue-600'>
                                <Pencil className='h-4 w-4' />
                              </button>
                            )}
                            {canDelete && (
                              <button type='button' onClick={() => setModal({ kind: 'delete', expense: e })} aria-label={`Delete ${e.typeName} expense`} title='Delete' className='cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600'>
                                <Trash2 className='h-4 w-4' />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className='border-t border-[#dbeafe] bg-[#f5f8fe]'>
                      <td colSpan='4' className='px-4 py-3.5 text-right text-sm font-bold uppercase tracking-wider text-slate-600'>Total</td>
                      <td className='whitespace-nowrap px-4 py-3.5 text-right text-[15px] font-bold tabular-nums text-rose-600'>{rupees(summary?.total)}</td>
                      {(canEdit || canDelete) && <td />}
                    </tr>
                  </tfoot>
                </table>
              </div>
              {pages > 1 && (
                <div className='flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-600'>
                  <span>Page {page} of {pages}</span>
                  <div className='flex gap-2'>
                    <button type='button' disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label='Previous page' className='cursor-pointer rounded-lg border border-slate-200 p-2 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40'><ChevronLeft className='h-4 w-4' /></button>
                    <button type='button' disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label='Next page' className='cursor-pointer rounded-lg border border-slate-200 p-2 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40'><ChevronRight className='h-4 w-4' /></button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </main>

      {modal?.kind === 'form' && (
        <ExpenseFormModal
          expense={modal.expense}
          types={types}
          onTypeAdded={(t) => setTypes((list) => [...list, t].sort((a, b) => a.name.localeCompare(b.name)))}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); refresh() }}
        />
      )}
      {modal?.kind === 'types' && <ExpenseTypesModal types={types} onChanged={refresh} onClose={() => setModal(null)} />}
      {modal?.kind === 'delete' && (
        <div className='fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4' onClick={() => setModal(null)}>
          <div role='alertdialog' aria-modal='true' aria-label='Delete expense' onClick={(e) => e.stopPropagation()} className='w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl'>
            <h2 className='text-lg font-bold text-ink'>Delete this expense?</h2>
            <p className='mt-1 text-sm text-slate-600'>
              {modal.expense.typeName}, {rupees(modal.expense.amount)} on {showDate(modal.expense.date)} ({modal.expense.paymentMode}). This cannot be undone.
            </p>
            <div className='mt-5 flex justify-end gap-2'>
              <button type='button' onClick={() => setModal(null)} className='cursor-pointer rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50'>Cancel</button>
              <button type='button' onClick={deleteExpense} className='cursor-pointer rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700'>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Expenses
