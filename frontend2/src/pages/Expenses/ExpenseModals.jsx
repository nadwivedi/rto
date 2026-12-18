import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { CalendarDays, Check, IndianRupee, LoaderCircle, MessageSquareText, Pencil, Plus, ReceiptIndianRupee, Tag, Tags, Trash2, X } from 'lucide-react'
import { TextField } from '../../components/PopupFormUI'
import SearchPicker from '../../components/SearchPicker'
import PaymentModePicker from '../../components/PaymentModePicker'
import { API_URL, SUGGESTED_TYPES, errorOf, todayIso } from './expenseUtils'

// Popup frame shared by the expense popups: header, scrolling body, footer. Escape closes it.
const PopupShell = ({ title, subtitle, icon, onClose, busy, children, footer, width = 'max-w-[560px]' }) => {
  const Icon = icon
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !busy) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])
  return createPortal(
    <div className='fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-2 sm:p-4'>
      <div role='dialog' aria-modal='true' aria-label={title} className={`flex max-h-[96vh] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-[0_30px_80px_-20px_rgba(30,58,138,0.65)] ${width}`}>
        <div className='relative shrink-0 overflow-hidden bg-gradient-to-r from-[#0a2a8c] via-[#1d4fd8] to-[#7c3aed] px-4 py-3.5 text-white sm:px-6 sm:py-4'>
          <Icon aria-hidden='true' className='pointer-events-none absolute -bottom-6 right-20 hidden h-28 w-28 text-white/10 sm:block' strokeWidth={1.5} />
          <div className='relative flex items-center gap-3 sm:gap-4'>
            <span className='flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/30 sm:h-12 sm:w-12'>
              <Icon className='h-6 w-6' />
            </span>
            <div className='min-w-0 flex-1'>
              <h2 className='truncate text-lg font-bold tracking-tight sm:text-[22px]'>{title}</h2>
              <p className='mt-0.5 text-xs text-blue-100 sm:text-sm'>{subtitle}</p>
            </div>
            <button type='button' onClick={onClose} disabled={busy} aria-label='Close' className='flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/20 ring-1 ring-white/30 transition hover:bg-white/30 sm:h-10 sm:w-10'>
              <X className='h-5 w-5' />
            </button>
          </div>
        </div>
        {children}
        {footer}
      </div>
    </div>,
    document.body
  )
}

const footerCls = 'flex shrink-0 gap-2.5 border-t border-blue-100 bg-gradient-to-r from-[#eaf1ff] to-[#f1ecff] px-4 py-3 sm:justify-end sm:px-6'
const cancelCls = 'h-11 flex-1 cursor-pointer rounded-full border border-slate-200 bg-white px-7 text-sm font-bold text-ink shadow-sm transition hover:bg-slate-50 disabled:opacity-60 sm:flex-none'
const saveCls = 'flex h-11 flex-[1.5] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-[#1546c0] to-[#5b21d6] px-7 text-sm font-bold text-white shadow-[0_10px_22px_-10px_rgba(67,56,202,0.8)] transition hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none'

// Adds one expense type; returns the saved type, or null when it failed
const createType = async (name) => {
  try {
    const res = await axios.post(`${API_URL}/api/expenses/types`, { name }, { withCredentials: true })
    toast.success(res.data?.message || 'Expense type added')
    return res.data.data
  } catch (err) {
    toast.error(errorOf(err, 'Could not add the expense type'))
    return null
  }
}

// ---------- Add / edit expense ----------
export const ExpenseFormModal = ({ expense, types, onTypeAdded, onClose, onSaved }) => {
  const editing = Boolean(expense)
  const [form, setForm] = useState({
    amount: editing ? String(expense.amount) : '',
    typeId: expense?.typeId || '',
    paymentMode: expense?.paymentMode || 'Cash',
    date: expense?.date || todayIso(),
    note: expense?.note || '',
  })
  const [newType, setNewType] = useState(null) // null: hidden; '': box open
  const [saving, setSaving] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const addType = async () => {
    const name = (newType || '').trim()
    if (!name) return toast.error('Write the name of the expense type')
    const type = await createType(name)
    if (!type) return
    onTypeAdded(type)
    setForm((f) => ({ ...f, typeId: type._id }))
    setNewType(null)
  }

  const save = async (e) => {
    e.preventDefault()
    if (saving) return
    const amount = Number(form.amount)
    if (!Number.isFinite(amount) || amount <= 0) return toast.error('Enter the amount')
    if (!form.typeId) return toast.error('Choose the expense type, or add one with +')
    if (!form.date) return toast.error('Pick the date')
    setSaving(true)
    try {
      const body = { ...form, amount }
      const res = editing
        ? await axios.put(`${API_URL}/api/expenses/${expense._id}`, body, { withCredentials: true })
        : await axios.post(`${API_URL}/api/expenses`, body, { withCredentials: true })
      toast.success(res.data?.message || 'Saved')
      onSaved()
    } catch (err) {
      toast.error(errorOf(err, 'Could not save the expense'))
      setSaving(false)
    }
  }

  return (
    <PopupShell
      title={editing ? 'Edit Expense' : 'Add Expense'}
      subtitle='Money spent by the office'
      icon={ReceiptIndianRupee}
      onClose={onClose}
      busy={saving}
    >
      <form onSubmit={save} className='flex min-h-0 flex-1 flex-col'>
        <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6'>
          {/* Amount: the main thing, so it is the biggest box */}
          <div>
            <label htmlFor='popup-amount' className='mb-1.5 block text-sm font-semibold text-ink'>Amount spent <span className='text-red-500'>*</span></label>
            <div className='flex h-16 items-center rounded-2xl border border-rose-300 bg-rose-50/60 px-4 transition focus-within:border-rose-500 focus-within:ring-4 focus-within:ring-rose-500/10'>
              <IndianRupee aria-hidden='true' className='h-7 w-7 shrink-0 text-rose-700' strokeWidth={2.4} />
              <input
                id='popup-amount'
                type='number'
                value={form.amount}
                onChange={set('amount')}
                onWheel={(e) => e.currentTarget.blur()}
                min='0'
                step='any'
                placeholder='0'
                autoFocus
                required
                className='h-full w-full min-w-0 bg-transparent pl-2 text-3xl font-bold tracking-tight text-rose-800 outline-none placeholder:text-rose-800/25 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'
              />
            </div>
          </div>

          {/* Type, with + to add a new one without leaving the popup */}
          <div>
            <div className='flex items-end gap-2'>
              <div className='min-w-0 flex-1'>
                <SearchPicker
                  label='Expense Type'
                  name='typeId'
                  icon={Tag}
                  required
                  options={types.map((t) => ({ value: t._id, title: t.name }))}
                  value={form.typeId}
                  onChange={(typeId) => setForm((f) => ({ ...f, typeId }))}
                  placeholder='Search expense type'
                  emptyText='No expense types yet. Add one with +'
                />
              </div>
              <button
                type='button'
                onClick={() => setNewType((v) => (v === null ? '' : null))}
                aria-label='Add a new expense type'
                title='Add a new expense type'
                className='flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm transition hover:bg-blue-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30'
              >
                <Plus className='h-5 w-5' strokeWidth={2.5} />
              </button>
            </div>
            {newType !== null && (
              <div className='mt-2 flex gap-2 rounded-xl border border-blue-100 bg-[#f7faff] p-2.5'>
                <input
                  autoFocus
                  value={newType}
                  onChange={(e) => setNewType(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); addType() }
                    if (e.key === 'Escape') { e.preventDefault(); setNewType(null) }
                  }}
                  placeholder='New type, e.g. Office Rent'
                  aria-label='New expense type'
                  className='h-10 min-w-0 flex-1 rounded-lg border border-[#d7e0ef] bg-white px-3 text-sm text-ink outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
                />
                <button type='button' onClick={addType} className='h-10 shrink-0 cursor-pointer rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700'>Add</button>
              </div>
            )}
          </div>

          <PaymentModePicker
            label='Paid from'
            value={form.paymentMode}
            onChange={(paymentMode) => setForm((f) => ({ ...f, paymentMode }))}
            required
          />

          <TextField label='Date' name='date' icon={CalendarDays} type='date' value={form.date} onChange={set('date')} required />

          <TextField
            label='Note'
            note='(Optional)'
            name='note'
            icon={MessageSquareText}
            value={form.note}
            onChange={set('note')}
            maxLength={300}
            placeholder='What it was for, bill no., paid to'
          />
        </div>

        <div className={footerCls}>
          <button type='button' onClick={onClose} disabled={saving} className={cancelCls}>Cancel</button>
          <button type='submit' disabled={saving} className={saveCls}>
            {saving ? <LoaderCircle className='h-4 w-4 animate-spin' /> : <Check className='h-4 w-4' strokeWidth={3} />}
            {saving ? 'Saving…' : editing ? 'Update Expense' : 'Save Expense'}
          </button>
        </div>
      </form>
    </PopupShell>
  )
}

// ---------- Manage expense types ----------
export const ExpenseTypesModal = ({ types, onChanged, onClose }) => {
  const [name, setName] = useState('')
  const [editing, setEditing] = useState(null) // { id, name }
  const [busy, setBusy] = useState(false)
  const have = new Set(types.map((t) => t.name.toLowerCase()))
  const suggestions = SUGGESTED_TYPES.filter((s) => !have.has(s.toLowerCase()))

  const add = async (value) => {
    const n = String(value || '').trim()
    if (!n) return toast.error('Write the name of the expense type')
    setBusy(true)
    const type = await createType(n)
    setBusy(false)
    if (type) { setName(''); onChanged() }
  }

  const rename = async () => {
    const n = editing.name.trim()
    if (!n) return toast.error('Write the name of the expense type')
    setBusy(true)
    try {
      await axios.put(`${API_URL}/api/expenses/types/${editing.id}`, { name: n }, { withCredentials: true })
      toast.success('Expense type renamed')
      setEditing(null)
      onChanged()
    } catch (err) {
      toast.error(errorOf(err, 'Could not rename the expense type'))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (type) => {
    if (!window.confirm(`Delete the expense type "${type.name}"?`)) return
    setBusy(true)
    try {
      await axios.delete(`${API_URL}/api/expenses/types/${type._id}`, { withCredentials: true })
      toast.success(`"${type.name}" deleted`)
      onChanged()
    } catch (err) {
      toast.error(errorOf(err, 'Could not delete the expense type'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <PopupShell
      title='Expense Types'
      subtitle='The kinds of expenses you keep track of'
      icon={Tags}
      onClose={onClose}
      busy={busy}
      footer={<div className={footerCls}><button type='button' onClick={onClose} className={cancelCls}>Done</button></div>}
    >
      <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6'>
        <form onSubmit={(e) => { e.preventDefault(); add(name) }} className='flex items-end gap-2'>
          <div className='min-w-0 flex-1'>
            <TextField label='New expense type' name='newType' icon={Tag} value={name} onChange={(e) => setName(e.target.value)} placeholder='e.g. Office Rent' maxLength={60} autoFocus />
          </div>
          <button type='submit' disabled={busy} className='flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60'>
            <Plus className='h-4 w-4' strokeWidth={2.5} /> Add
          </button>
        </form>

        {suggestions.length > 0 && (
          <div>
            <p className='mb-1.5 text-xs font-medium text-slate-500'>Quick add</p>
            <div className='flex flex-wrap gap-2'>
              {suggestions.map((s) => (
                <button key={s} type='button' disabled={busy} onClick={() => add(s)} className='inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 disabled:opacity-60'>
                  <Plus className='h-3 w-3' /> {s}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className='overflow-hidden rounded-xl border border-slate-200'>
          {types.length === 0 ? (
            <p className='px-4 py-8 text-center text-sm text-slate-500'>No expense types yet. Add one above.</p>
          ) : (
            <ul className='divide-y divide-slate-100'>
              {types.map((t) => (
                <li key={t._id} className='flex items-center gap-2 px-3 py-2'>
                  {editing?.id === t._id ? (
                    <>
                      <input
                        autoFocus
                        value={editing.name}
                        onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') { e.preventDefault(); rename() }
                          if (e.key === 'Escape') { e.preventDefault(); setEditing(null) }
                        }}
                        aria-label={`New name for ${t.name}`}
                        maxLength={60}
                        className='h-9 min-w-0 flex-1 rounded-lg border border-blue-300 px-3 text-sm outline-none focus:ring-4 focus:ring-blue-500/10'
                      />
                      <button type='button' onClick={rename} disabled={busy} className='h-9 cursor-pointer rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700'>Save</button>
                      <button type='button' onClick={() => setEditing(null)} className='h-9 cursor-pointer rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-100'>Cancel</button>
                    </>
                  ) : (
                    <>
                      <Tag aria-hidden='true' className='h-4 w-4 shrink-0 text-slate-400' />
                      <span className='min-w-0 flex-1 truncate text-sm font-semibold text-ink'>{t.name}</span>
                      <span className='shrink-0 text-xs text-slate-500'>{t.count} expense{t.count === 1 ? '' : 's'}</span>
                      <button type='button' onClick={() => setEditing({ id: t._id, name: t.name })} aria-label={`Rename ${t.name}`} title='Rename' className='cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-blue-50 hover:text-blue-600'>
                        <Pencil className='h-4 w-4' />
                      </button>
                      <button
                        type='button'
                        onClick={() => remove(t)}
                        disabled={busy || t.count > 0}
                        aria-label={`Delete ${t.name}`}
                        title={t.count > 0 ? 'Used by expenses, so it cannot be deleted' : 'Delete'}
                        className='cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent'
                      >
                        <Trash2 className='h-4 w-4' />
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </PopupShell>
  )
}
