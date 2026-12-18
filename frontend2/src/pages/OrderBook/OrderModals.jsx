import { useEffect, useMemo, useRef, useState } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { X, Plus, Trash2, Upload, FileCheck2, Loader2, Search, Check, PenLine, ClipboardList } from 'lucide-react'
import PartyPicker from '../../components/PartyPicker'
import PaymentModePicker from '../../components/PaymentModePicker'
import { SectionTitle } from '../../components/FormSection'
import { formInputCls, formLabelCls } from '../../utils/formStyles'
import {
  API_URL, WORK_BY_KEY, WORK_CATALOG, workName, rupees, itemVehicle,
  toInput, fromInput, todayIso, addMonthsIso, readFileAsDataUrl,
} from './orderBookUtils'

const MAX_FILE = 8 * 1024 * 1024 // sent as base64; the server takes up to 12 MB
const inputCls = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/10 disabled:bg-slate-50 disabled:text-slate-500'
const labelCls = 'mb-1 block text-xs font-semibold text-slate-600'

export const Modal = ({ title, subtitle, onClose, children, footer, wide }) => {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className='fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4' role='dialog' aria-modal='true'>
      <div className={`popup-surface flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}>
        <div className='flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4'>
          <div>
            <h3 className='text-base font-bold text-ink'>{title}</h3>
            {subtitle && <p className='text-xs text-slate-500'>{subtitle}</p>}
          </div>
          <button type='button' onClick={onClose} className='rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700' aria-label='Close'>
            <X className='h-5 w-5' />
          </button>
        </div>
        <div className='flex-1 overflow-y-auto px-5 py-4'>{children}</div>
        {footer && <div className='flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3'>{footer}</div>}
      </div>
    </div>
  )
}

const Btn = ({ kind = 'primary', loading, children, ...props }) => (
  <button
    type='button'
    disabled={loading || props.disabled}
    {...props}
    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
      kind === 'primary' ? 'bg-brand text-white hover:bg-brand-dark' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
    }`}
  >
    {loading && <Loader2 className='h-4 w-4 animate-spin' />}
    {children}
  </button>
)

const errorOf = (err, fallback) => err?.response?.data?.message || fallback

// "+ Add work": one button that opens every kind of work in the software, with a search
const AddWorkPicker = ({ added, onPick }) => {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const isAdded = (w) => added.some((i) => i.type === w.type && (w.type !== 'other' || i.label === w.label))
  const groups = WORK_CATALOG
    .map((g) => ({ ...g, items: g.items.filter((w) => !needle || w.label.toLowerCase().includes(needle)) }))
    .filter((g) => g.items.length > 0)

  const pick = (w) => {
    onPick(w)
    setOpen(false)
    setQ('')
  }

  if (!open) {
    return (
      <button
        type='button'
        onClick={() => setOpen(true)}
        className='mt-2 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-brand/40 bg-brand-soft/40 py-2.5 text-sm font-semibold text-brand transition hover:border-brand hover:bg-brand-soft'
      >
        <Plus className='h-4 w-4' /> Add work
      </button>
    )
  }

  return (
    <div className='mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg'>
      <div className='flex items-center gap-2 border-b border-slate-100 p-2'>
        <span className='relative flex-1'>
          <Search className='pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400' />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) }
              if (e.key === 'Enter') {
                e.preventDefault()
                const first = groups[0]?.items[0]
                if (first) pick(first)
                else if (q.trim()) pick({ type: 'other', label: q.trim() })
              }
            }}
            placeholder='Search work: PUC, permit, transfer…'
            className={`${inputCls} pl-9`}
          />
        </span>
        <button type='button' onClick={() => { setOpen(false); setQ('') }} className='rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700' aria-label='Close list'>
          <X className='h-4 w-4' />
        </button>
      </div>
      <div className='max-h-72 overflow-y-auto p-2'>
        {groups.map((g) => (
          <div key={g.group} className='mb-2'>
            <p className='px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.15em] text-slate-400'>{g.group}</p>
            <div className='grid grid-cols-2 gap-1 sm:grid-cols-3'>
              {g.items.map((w) => {
                const work = WORK_BY_KEY[w.type] || WORK_BY_KEY.other
                const Icon = work.icon
                const already = isAdded(w)
                return (
                  <button
                    key={`${w.type}-${w.label}`}
                    type='button'
                    onClick={() => pick(w)}
                    className='flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] font-medium text-slate-700 transition hover:bg-slate-100'
                  >
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ring-1 ring-inset ${work.tone}`}>
                      <Icon className='h-3.5 w-3.5' />
                    </span>
                    <span className='min-w-0 flex-1 truncate'>{w.label}</span>
                    {already && <Check className='h-3.5 w-3.5 shrink-0 text-emerald-600' />}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        <button
          type='button'
          onClick={() => pick({ type: 'other', label: q.trim() })}
          className='flex w-full items-center gap-2 rounded-lg border border-dashed border-slate-300 px-2 py-2 text-left text-[13px] font-semibold text-slate-600 hover:border-brand hover:text-brand'
        >
          <PenLine className='h-4 w-4' />
          {q.trim() ? `Add "${q.trim()}" as other work` : 'Other work (write its name)'}
        </button>
      </div>
    </div>
  )
}

// ---------- New / edit order ----------
// Vehicle Registration search returns registrationNumber, and partyId as a populated party
const plateOf = (v) => v.registrationNumber || v.vehicleNumber || ''
const partyIdOf = (v) => (v?.partyId && typeof v.partyId === 'object' ? v.partyId._id : v?.partyId) || ''
const QUICK_WORK = WORK_CATALOG[0].items

export const OrderFormModal = ({ order, onClose, onSaved }) => {
  const editing = Boolean(order)
  const [parties, setParties] = useState([])
  const [form, setForm] = useState(() => ({
    partyId: partyIdOf(order),
    vehicleNumber: order?.vehicleNumber || '',
    ownerName: order?.ownerName || '',
    mobileNumber: order?.mobileNumber || '',
    orderDate: order?.orderDate ? toInput(order.orderDate) : todayIso(),
    received: order ? String(order.received || '') : '',
    paymentMode: order?.paymentMode || 'Cash',
    remarks: order?.remarks || '',
  }))
  const [items, setItems] = useState(() => (order?.items?.length
    ? order.items.map((i) => ({ _id: i._id, type: i.type, label: i.label || '', amount: String(i.amount), status: i.status, vehicleNumber: i.vehicleNumber && i.vehicleNumber !== order.vehicleNumber ? i.vehicleNumber : '' }))
    : []))
  const [saving, setSaving] = useState(false)
  // Vehicle lookup in Vehicle Registration (new orders only): fills owner, mobile and party
  const [lookup, setLookup] = useState({ state: editing ? 'done' : 'idle', matches: [], index: 0 })
  const amountRefs = useRef({})

  useEffect(() => {
    axios.get(`${API_URL}/api/parties`, { params: { all: 'true' }, withCredentials: true })
      .then((res) => setParties(res.data?.data || []))
      .catch(() => {})
  }, [])

  const applyVehicle = (v) => {
    const pid = partyIdOf(v)
    setForm((f) => ({
      ...f,
      vehicleNumber: plateOf(v) || f.vehicleNumber,
      ownerName: v.ownerName || f.ownerName,
      mobileNumber: v.mobileNumber || f.mobileNumber,
      partyId: f.partyId || pid,
    }))
    setLookup({ state: 'found', matches: [], index: 0 })
  }

  useEffect(() => {
    const q = form.vehicleNumber.replace(/[\s-]/g, '')
    if (lookup.state === 'found' || lookup.state === 'done') return
    if (q.length < 4) { setLookup({ state: 'idle', matches: [], index: 0 }); return }
    const t = setTimeout(async () => {
      setLookup((l) => ({ ...l, state: 'loading' }))
      try {
        const res = await axios.get(`${API_URL}/api/vehicle-registrations/search/${encodeURIComponent(q)}`, { withCredentials: true })
        if (res.data?.multiple) setLookup({ state: 'many', matches: res.data.data || [], index: 0 })
        else if (res.data?.data) applyVehicle(res.data.data)
      } catch {
        setLookup({ state: 'none', matches: [], index: 0 })
      }
    }, 350)
    return () => clearTimeout(t)
  }, [form.vehicleNumber]) // eslint-disable-line react-hooks/exhaustive-deps

  const total = useMemo(() => items.reduce((s, i) => s + (Number(i.amount) || 0), 0), [items])
  const received = Number(form.received) || 0
  const balance = Math.max(0, total - received)
  const receivedTooMuch = received > total
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const setItem = (idx, k, v) => setItems((list) => list.map((it, i) => (i === idx ? { ...it, [k]: v } : it)))
  const isAdded = (w) => items.some((i) => i.type === w.type && (w.type !== 'other' || i.label === w.label))

  const addWork = (w) => {
    const idx = items.length
    setItems((list) => [...list, { type: w.type, label: w.type === 'other' ? w.label : '', amount: '', vehicleNumber: '' }])
    setTimeout(() => amountRefs.current[idx]?.focus(), 0)
  }

  const pickParty = (p) => setForm((f) => (p
    ? { ...f, partyId: p._id, ownerName: f.ownerName || p.partyName || '', mobileNumber: f.mobileNumber || p.mobile || '' }
    : { ...f, partyId: '' }))
  const selectedParty = parties.find((p) => p._id === form.partyId)

  const save = async () => {
    if (!form.vehicleNumber.trim()) return toast.error('Enter the vehicle number')
    if (items.length === 0) return toast.error('Add at least one work')
    if (items.some((i) => i.amount === '' || Number(i.amount) < 0)) return toast.error('Enter the amount for every work')
    if (items.some((i) => i.type === 'other' && !i.label.trim())) return toast.error('Write the name of the "Other work"')
    if (receivedTooMuch) return toast.error('Received cannot be more than the order total')

    const body = {
      ...form,
      vehicleNumber: form.vehicleNumber.replace(/[\s-]/g, '').toUpperCase(),
      orderDate: fromInput(form.orderDate),
      received,
      paymentMode: received > 0 ? form.paymentMode : undefined,
      partyId: form.partyId || null,
      items: items.map((i) => ({ ...(i._id ? { _id: i._id } : {}), type: i.type, label: i.label.trim(), amount: Number(i.amount), vehicleNumber: i.vehicleNumber.replace(/[\s-]/g, '') })),
    }
    setSaving(true)
    try {
      const res = editing
        ? await axios.put(`${API_URL}/api/orders/${order._id}`, body, { withCredentials: true })
        : await axios.post(`${API_URL}/api/orders`, body, { withCredentials: true })
      toast.success(res.data?.message || 'Saved')
      onSaved(res.data.data)
    } catch (err) {
      toast.error(errorOf(err, 'Could not save the order'))
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (lookup.state === 'many') setLookup((l) => ({ ...l, state: 'idle', matches: [] }))
        else onClose()
      }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  const onVehicleKey = (e) => {
    if (lookup.state !== 'many' || !lookup.matches.length) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setLookup((l) => ({ ...l, index: Math.min(l.index + 1, l.matches.length - 1) })) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setLookup((l) => ({ ...l, index: Math.max(l.index - 1, 0) })) }
    if (e.key === 'Enter' && !e.ctrlKey) { e.preventDefault(); applyVehicle(lookup.matches[lookup.index]) }
  }

  return (
    <div className='fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-2 md:p-4' role='dialog' aria-modal='true'>
      <div className='flex max-h-[95vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl md:rounded-2xl'>
        {/* Header */}
        <div className='flex-shrink-0 bg-gradient-to-r from-blue-600 to-indigo-600 p-2 text-white md:p-3'>
          <div className='flex items-center justify-between gap-3'>
            <div className='flex min-w-0 items-center gap-3'>
              <span className='hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/30 sm:flex'>
                <ClipboardList className='h-5 w-5' />
              </span>
              <div className='min-w-0'>
                <h2 className='truncate text-lg font-bold md:text-2xl'>{editing ? `Edit Order ${order.orderNumber}` : 'Add New Order'}</h2>
                <p className='mt-0.5 truncate text-xs text-blue-100 md:text-sm'>Work for one party, one or more vehicles</p>
              </div>
            </div>
            <button type='button' onClick={onClose} className='rounded-lg p-1.5 text-white transition hover:bg-white/20 md:p-2' aria-label='Close'>
              <X className='h-5 w-5 md:h-6 md:w-6' />
            </button>
          </div>
        </div>

        <div className='flex-1 overflow-y-auto p-3 md:p-6'>
          {/* 1. Vehicle & party */}
          <div className='mb-4 rounded-xl border-2 border-indigo-200 bg-gradient-to-r from-blue-50 to-indigo-50 p-3 md:mb-6 md:p-6'>
            <SectionTitle n='1' color='bg-indigo-600'>Vehicle &amp; Party</SectionTitle>
            <div className='grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-4'>
              <div className='relative'>
                <label className={formLabelCls}>Main Vehicle Number <span className='text-red-500'>*</span></label>
                <div className='relative'>
                  <input
                    value={form.vehicleNumber}
                    autoFocus={!editing}
                    autoComplete='off'
                    onChange={(e) => {
                      setForm((f) => ({ ...f, vehicleNumber: e.target.value.toUpperCase().replace(/\s+/g, '') }))
                      if (!editing) setLookup((l) => ({ ...l, state: 'idle' }))
                    }}
                    onKeyDown={onVehicleKey}
                    placeholder='e.g. CG04AB1234'
                    className={`${formInputCls('focus:ring-indigo-500')} pr-9 font-mono font-bold uppercase tracking-wider ${lookup.state === 'found' ? '!border-green-500' : ''}`}
                  />
                  <span className='pointer-events-none absolute right-3 top-1/2 -translate-y-1/2'>
                    {lookup.state === 'loading' && <Loader2 className='h-4 w-4 animate-spin text-indigo-500' />}
                    {lookup.state === 'found' && <Check className='h-5 w-5 text-green-600' />}
                  </span>
                </div>
                {lookup.state === 'found' && <p className='mt-1 text-xs font-semibold text-green-600'>✓ Vehicle found — owner details filled</p>}
                {lookup.state === 'none' && <p className='mt-1 text-xs font-semibold text-amber-600'>Not in Vehicle Registration — enter details below</p>}
                {(lookup.state === 'idle' || lookup.state === 'done') && <p className='mt-1 text-xs text-gray-500'>Works use this vehicle; type another number on a work for a different vehicle</p>}
                {lookup.state === 'many' && lookup.matches.length > 0 && (
                  <div className='absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-indigo-200 bg-white shadow-xl'>
                    <p className='sticky top-0 bg-indigo-50 px-3 py-1.5 text-[11px] font-semibold text-indigo-700'>{lookup.matches.length} vehicles match · ↑↓ and Enter to pick</p>
                    {lookup.matches.map((v, idx) => (
                      <button
                        key={v._id}
                        type='button'
                        onMouseEnter={() => setLookup((l) => ({ ...l, index: idx }))}
                        onClick={() => applyVehicle(v)}
                        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm ${idx === lookup.index ? 'bg-indigo-50' : 'hover:bg-gray-50'}`}
                      >
                        <span className='font-mono font-bold text-gray-800'>{plateOf(v)}</span>
                        <span className='truncate text-xs text-gray-500'>{v.ownerName || 'N/A'}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className={formLabelCls}>Order Date</label>
                <input type='date' value={form.orderDate} onChange={set('orderDate')} className={formInputCls('focus:ring-indigo-500')} />
              </div>
              <div className='md:col-span-2'>
                <label className={formLabelCls}>Party <span className='font-normal text-gray-400'>(optional)</span></label>
                <div className='flex gap-2'>
                  <div className='flex-1'>
                    <PartyPicker parties={parties} value={selectedParty ? { partyId: selectedParty._id, partyName: selectedParty.partyName } : null} onPick={pickParty} />
                  </div>
                  {form.partyId && (
                    <button type='button' onClick={() => pickParty(null)} className='shrink-0 rounded-lg border border-gray-300 bg-white px-3 text-xs font-semibold text-gray-600 hover:bg-gray-100'>
                      No party
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className={formLabelCls}>Owner Name</label>
                <input value={form.ownerName} onChange={set('ownerName')} placeholder='Vehicle owner' className={`${formInputCls('focus:ring-indigo-500')} font-semibold`} />
              </div>
              <div>
                <label className={formLabelCls}>Mobile</label>
                <input
                  value={form.mobileNumber}
                  onChange={(e) => setForm((f) => ({ ...f, mobileNumber: e.target.value.replace(/\D/g, '').slice(0, 10) }))}
                  inputMode='numeric'
                  placeholder='10-digit mobile'
                  className={`${formInputCls('focus:ring-indigo-500', Boolean(form.mobileNumber) && form.mobileNumber.length !== 10)} font-mono`}
                />
              </div>
            </div>
          </div>

          {/* 2. Work */}
          <div className='mb-4 rounded-xl border-2 border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-3 md:mb-6 md:p-6'>
            <SectionTitle
              n='2'
              color='bg-amber-500'
              right={<span className='rounded-full bg-white px-3 py-1 text-sm font-bold text-gray-800 ring-1 ring-amber-200'>{items.length} work · {rupees(total)}</span>}
            >
              Work in this Order
            </SectionTitle>

            <div className='mb-3 flex flex-wrap gap-2'>
              {QUICK_WORK.map((w) => {
                const work = WORK_BY_KEY[w.type]
                const Icon = work.icon
                const added = isAdded(w)
                return (
                  <button
                    key={w.type}
                    type='button'
                    onClick={() => addWork(w)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset transition ${added ? 'bg-amber-500 text-white ring-amber-500' : 'bg-white text-gray-700 ring-amber-200 hover:bg-amber-100'}`}
                  >
                    {added ? <Check className='h-3.5 w-3.5' /> : <Icon className='h-3.5 w-3.5' />}
                    {w.label}
                  </button>
                )
              })}
            </div>

            {items.length > 0 ? (
              <div className='overflow-hidden rounded-xl border border-amber-200 bg-white'>
                <div className='hidden grid-cols-[150px_minmax(0,1.1fr)_minmax(0,1fr)_120px_40px] gap-2 border-b border-amber-100 bg-amber-50/60 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500 md:grid'>
                  <span>Vehicle</span><span>Work</span><span>Note</span><span className='text-right'>Amount (₹)</span><span />
                </div>
                <ul className='divide-y divide-gray-100'>
                  {items.map((it, idx) => {
                    const locked = it.status === 'done'
                    const work = WORK_BY_KEY[it.type] || WORK_BY_KEY.other
                    const Icon = work.icon
                    return (
                      <li key={it._id || idx} className='grid grid-cols-[minmax(0,1fr)_120px_40px] items-center gap-2 px-3 py-2 md:grid-cols-[150px_minmax(0,1.1fr)_minmax(0,1fr)_120px_40px]'>
                        {/* Vehicle: blank means the main vehicle, shown as the placeholder. On phones it sits under the work. */}
                        <input
                          value={it.vehicleNumber}
                          disabled={locked}
                          onChange={(e) => setItem(idx, 'vehicleNumber', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                          placeholder={form.vehicleNumber || 'Vehicle no.'}
                          aria-label={`Vehicle for ${workName(it)}`}
                          title='Leave as it is for the main vehicle, or type another vehicle number'
                          className={`${formInputCls('focus:ring-amber-500')} row-start-2 font-mono text-sm font-bold uppercase tracking-wide placeholder:font-bold placeholder:text-gray-600 disabled:bg-gray-50 disabled:text-gray-500 disabled:placeholder:text-gray-500 md:row-start-auto`}
                        />
                        {it.type === 'other' ? (
                          <span className='relative'>
                            <Icon className='pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400' />
                            <input value={it.label} onChange={(e) => setItem(idx, 'label', e.target.value)} placeholder='Work name *' className={`${formInputCls('focus:ring-amber-500', !it.label.trim())} pl-8 font-semibold`} />
                          </span>
                        ) : (
                          <span className={`flex h-[42px] items-center gap-2 rounded-lg px-2.5 text-sm font-semibold ring-1 ring-inset ${work.tone}`}>
                            <Icon className='h-4 w-4 shrink-0' />
                            <span className='truncate'>{work.label}</span>
                            {locked && <span className='ml-auto rounded bg-emerald-100 px-1.5 text-[10px] font-bold text-emerald-700'>Done</span>}
                          </span>
                        )}
                        {it.type === 'other' ? <span className='hidden md:block' /> : (
                          <input
                            value={it.label}
                            onChange={(e) => setItem(idx, 'label', e.target.value)}
                            placeholder='Note (optional)'
                            className={`${formInputCls('focus:ring-amber-500')} col-span-2 row-start-2 md:col-span-1 md:row-start-auto`}
                          />
                        )}
                        <input
                          ref={(el) => { amountRefs.current[idx] = el }}
                          value={it.amount}
                          disabled={locked}
                          onChange={(e) => setItem(idx, 'amount', e.target.value.replace(/[^\d.]/g, ''))}
                          onFocus={(e) => e.target.select()}
                          inputMode='decimal'
                          placeholder='0'
                          className={`${formInputCls('focus:ring-amber-500', it.amount === '')} text-right font-bold disabled:bg-gray-50 disabled:text-gray-500`}
                        />
                        <button
                          type='button'
                          disabled={locked}
                          onClick={() => setItems((list) => list.filter((_, i) => i !== idx))}
                          title={locked ? 'Finished work stays in the order' : 'Remove'}
                          className='flex h-9 w-9 items-center justify-center rounded-lg text-gray-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 disabled:hover:bg-transparent'
                        >
                          <Trash2 className='h-4 w-4' />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ) : (
              <p className='rounded-xl border-2 border-dashed border-amber-200 bg-white/70 px-3 py-5 text-center text-sm text-gray-400'>Tap a work above or use "Add work" for permits, transfer, DL and more</p>
            )}
            <AddWorkPicker added={items} onPick={addWork} />
          </div>

          {/* 3. Payment */}
          <div className='mb-4 rounded-xl border-2 border-purple-200 bg-gradient-to-r from-purple-50 to-pink-50 p-3 md:mb-6 md:p-6'>
            <SectionTitle n='3' color='bg-purple-600'>Payment</SectionTitle>
            <div className='grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-4'>
              <div>
                <label className={formLabelCls}>Order Total (₹) <span className='text-xs text-gray-500'>(Auto)</span></label>
                <div className='rounded-lg border border-purple-200 bg-white px-3 py-2 font-bold text-gray-800'>{rupees(total)}</div>
              </div>
              <div>
                <label className={formLabelCls}>Received from Party (₹)</label>
                <div className='flex gap-1.5'>
                  <input
                    value={form.received}
                    onChange={(e) => setForm((f) => ({ ...f, received: e.target.value.replace(/[^\d.]/g, '') }))}
                    onFocus={(e) => e.target.select()}
                    inputMode='decimal'
                    placeholder='0'
                    className={`${formInputCls('focus:ring-purple-500', receivedTooMuch)} font-semibold`}
                  />
                  {total > 0 && received !== total && (
                    <button type='button' onClick={() => setForm((f) => ({ ...f, received: String(total) }))} className='shrink-0 rounded-lg bg-white px-2.5 text-xs font-semibold text-purple-700 ring-1 ring-purple-200 hover:bg-purple-600 hover:text-white'>
                      Full
                    </button>
                  )}
                </div>
                {receivedTooMuch && <p className='mt-1 text-xs font-semibold text-red-600'>More than the order total!</p>}
              </div>
              <div>
                <label className={formLabelCls}>Balance (₹) <span className='text-xs text-gray-500'>(Auto)</span></label>
                <div className={`rounded-lg border px-3 py-2 font-bold ${balance > 0 ? 'border-orange-200 bg-orange-50 text-orange-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>
                  {rupees(balance)}
                  {total > 0 && <span className='ml-2 text-xs font-semibold'>{balance > 0 ? 'pending' : 'fully paid'}</span>}
                </div>
              </div>
            </div>
            {received > 0 && (
              <PaymentModePicker
                label='How was it received?'
                value={form.paymentMode}
                onChange={(paymentMode) => setForm((f) => ({ ...f, paymentMode }))}
                className='mt-3 md:mt-4'
              />
            )}
          </div>

          {/* 4. Remarks */}
          <div className='rounded-xl border-2 border-sky-200 bg-gradient-to-r from-sky-50 to-blue-50 p-3 md:p-6'>
            <SectionTitle n='4' color='bg-sky-600'>Remarks</SectionTitle>
            <textarea value={form.remarks} onChange={set('remarks')} rows={2} placeholder='Anything to remember about this order (optional)' className={`${formInputCls('focus:ring-sky-500')} resize-none`} />
          </div>
        </div>

        {/* Footer */}
        <div className='flex flex-shrink-0 flex-col items-center justify-between gap-3 border-t border-gray-200 bg-gray-50 p-3 md:flex-row md:p-4'>
          <div className='text-xs text-gray-600 md:text-sm'>
            <kbd className='rounded bg-gray-200 px-2 py-1 font-mono text-xs'>Ctrl+Enter</kbd> to save quickly
          </div>
          <div className='flex w-full gap-2 md:w-auto md:gap-3'>
            <button type='button' onClick={onClose} className='flex-1 rounded-lg border border-gray-300 bg-white px-4 py-2 font-semibold text-gray-700 transition hover:bg-gray-100 md:flex-none md:px-6'>
              Cancel
            </button>
            <button
              type='button'
              onClick={save}
              disabled={saving}
              className='flex flex-1 items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-2 font-semibold text-white transition hover:shadow-lg disabled:cursor-not-allowed disabled:opacity-50 md:flex-none md:px-8'
            >
              {saving ? <Loader2 className='h-5 w-5 animate-spin' /> : <Check className='h-5 w-5' />}
              {saving ? 'Saving...' : editing ? 'Save Changes' : `Create Order${total ? ` · ${rupees(total)}` : ''}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------- Forward document to RTO ----------
export const DispatchModal = ({ order, item, onClose, onSaved }) => {
  const [date, setDate] = useState(todayIso())
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    try {
      const res = await axios.patch(`${API_URL}/api/orders/${order._id}/items/${item._id}/dispatch`, { dispatched: true, dispatchDate: fromInput(date), note }, { withCredentials: true })
      toast.success(`${workName(item)} documents forwarded to RTO`)
      onSaved(res.data.data)
    } catch (err) {
      toast.error(errorOf(err, 'Could not save'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={`Forward document · ${workName(item)}`}
      subtitle={`${order.orderNumber} · ${itemVehicle(order, item)}`}
      onClose={onClose}
      footer={(
        <>
          <Btn kind='secondary' onClick={onClose}>Cancel</Btn>
          <Btn onClick={save} loading={saving}>Mark forwarded</Btn>
        </>
      )}
    >
      <div className='space-y-3'>
        <label className='block'>
          <span className={labelCls}>Forward date</span>
          <input type='date' value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </label>
        <label className='block'>
          <span className={labelCls}>Note</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder='Sent with / application no. (optional)' className={inputCls} />
        </label>
      </div>
    </Modal>
  )
}

// ---------- Work done: document + expiry ----------
export const DoneModal = ({ order, item, onClose, onSaved }) => {
  const work = WORK_BY_KEY[item.type]
  const needsDates = item.type !== 'other'
  const [validFrom, setValidFrom] = useState(todayIso())
  const [validTo, setValidTo] = useState(work?.months ? addMonthsIso(todayIso(), work.months) : '')
  const [file, setFile] = useState(null)
  const [extra, setExtra] = useState({ policyNumber: '', insuranceCompany: '', receiptNo: '' })
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  const pickFile = (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (!(f.type === 'application/pdf' || /^image\/(jpeg|jpg|png|webp)$/.test(f.type))) return toast.error('Upload a PDF, JPG, PNG or WEBP')
    if (f.size > MAX_FILE) return toast.error('File is larger than 8 MB')
    setFile(f)
  }

  const save = async () => {
    if (needsDates && (!validFrom || !validTo)) return toast.error('Enter valid from and expiry date')
    if (needsDates && validTo < validFrom) return toast.error('Expiry date is before valid from')
    setSaving(true)
    try {
      const documentBase64 = file ? await readFileAsDataUrl(file) : undefined
      const res = await axios.patch(`${API_URL}/api/orders/${order._id}/items/${item._id}/done`, {
        validFrom: fromInput(validFrom) || undefined,
        validTo: fromInput(validTo) || undefined,
        documentBase64,
        documentName: file?.name,
        note,
        ...extra,
      }, { withCredentials: true })
      toast.success(res.data?.message || 'Work done')
      onSaved(res.data.data)
    } catch (err) {
      toast.error(errorOf(err, 'Could not save'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={`${workName(item)} — work done`}
      subtitle={`${order.orderNumber} · ${itemVehicle(order, item)} · ${rupees(item.amount)}`}
      onClose={onClose}
      footer={(
        <>
          <Btn kind='secondary' onClick={onClose}>Cancel</Btn>
          <Btn onClick={save} loading={saving}>Save work done</Btn>
        </>
      )}
    >
      <div className='space-y-3'>
        {work?.section && (
          <p className='rounded-lg bg-brand-soft px-3 py-2 text-xs text-brand'>
            This will be added to <b>{work.label}</b> with order number <b>{order.orderNumber}</b>, so its expiry is tracked there.
          </p>
        )}
        <div className='grid grid-cols-2 gap-3'>
          <label className='block'>
            <span className={labelCls}>Valid from{needsDates ? ' *' : ''}</span>
            <input
              type='date'
              value={validFrom}
              onChange={(e) => {
                setValidFrom(e.target.value)
                if (work?.months) setValidTo(addMonthsIso(e.target.value, work.months))
              }}
              className={inputCls}
            />
          </label>
          <label className='block'>
            <span className={labelCls}>Expiry date{needsDates ? ' *' : ''}</span>
            <input type='date' value={validTo} onChange={(e) => setValidTo(e.target.value)} className={inputCls} />
          </label>
        </div>
        {needsDates && (
          <div className='flex flex-wrap gap-1.5'>
            {[3, 6, 12, 24, 60].map((m) => (
              <button key={m} type='button' onClick={() => setValidTo(addMonthsIso(validFrom, m))} className='rounded-full border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:border-brand hover:text-brand'>
                {m < 12 ? `${m} months` : `${m / 12} year${m > 12 ? 's' : ''}`}
              </button>
            ))}
          </div>
        )}

        {item.type === 'insurance' && (
          <div className='grid grid-cols-2 gap-3'>
            <label className='block'>
              <span className={labelCls}>Policy number</span>
              <input value={extra.policyNumber} onChange={(e) => setExtra((x) => ({ ...x, policyNumber: e.target.value }))} className={inputCls} />
            </label>
            <label className='block'>
              <span className={labelCls}>Company</span>
              <input value={extra.insuranceCompany} onChange={(e) => setExtra((x) => ({ ...x, insuranceCompany: e.target.value }))} className={inputCls} />
            </label>
          </div>
        )}
        {item.type === 'tax' && (
          <label className='block'>
            <span className={labelCls}>Receipt number</span>
            <input value={extra.receiptNo} onChange={(e) => setExtra((x) => ({ ...x, receiptNo: e.target.value }))} className={inputCls} />
          </label>
        )}

        <div>
          <span className={labelCls}>Document</span>
          <label className='flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-slate-300 p-3 transition hover:border-brand hover:bg-brand-soft/40'>
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${file ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500'}`}>
              {file ? <FileCheck2 className='h-5 w-5' /> : <Upload className='h-5 w-5' />}
            </span>
            <span className='min-w-0 flex-1'>
              <span className='block truncate text-sm font-semibold text-slate-700'>{file ? file.name : 'Upload PDF or photo'}</span>
              <span className='block text-[11px] text-slate-400'>{file ? `${(file.size / 1024).toFixed(0)} KB · tap to change` : 'Up to 8 MB'}</span>
            </span>
            <input type='file' accept='application/pdf,image/jpeg,image/png,image/webp' className='hidden' onChange={pickFile} />
          </label>
        </div>

        <label className='block'>
          <span className={labelCls}>Note</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder='Received from / remarks (optional)' className={inputCls} />
        </label>
      </div>
    </Modal>
  )
}
