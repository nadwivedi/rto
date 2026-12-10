import { useEffect, useMemo, useState } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { X, Plus, Trash2, Upload, FileCheck2, Loader2, Search, Check, PenLine } from 'lucide-react'
import {
  API_URL, WORK_BY_KEY, WORK_CATALOG, workName, rupees,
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
      <div className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}>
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
export const OrderFormModal = ({ order, onClose, onSaved }) => {
  const editing = Boolean(order)
  const [parties, setParties] = useState([])
  const [form, setForm] = useState(() => ({
    partyId: order?.partyId || '',
    vehicleNumber: order?.vehicleNumber || '',
    ownerName: order?.ownerName || '',
    mobileNumber: order?.mobileNumber || '',
    orderDate: order?.orderDate ? toInput(order.orderDate) : todayIso(),
    received: order ? String(order.received || 0) : '',
    remarks: order?.remarks || '',
  }))
  const [items, setItems] = useState(() => (order?.items?.length
    ? order.items.map((i) => ({ _id: i._id, type: i.type, label: i.label || '', amount: String(i.amount), status: i.status }))
    : []))
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    axios.get(`${API_URL}/api/parties`, { params: { all: 'true' }, withCredentials: true })
      .then((res) => setParties(res.data?.data || []))
      .catch(() => {})
  }, [])

  const total = useMemo(() => items.reduce((s, i) => s + (Number(i.amount) || 0), 0), [items])
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const setItem = (idx, k, v) => setItems((list) => list.map((it, i) => (i === idx ? { ...it, [k]: v } : it)))

  const pickParty = (e) => {
    const id = e.target.value
    const p = parties.find((x) => x._id === id)
    setForm((f) => ({
      ...f,
      partyId: id,
      ownerName: f.ownerName || p?.partyName || '',
      mobileNumber: f.mobileNumber || p?.mobile || '',
    }))
  }

  const save = async () => {
    if (!form.vehicleNumber.trim()) return toast.error('Enter the vehicle number')
    if (items.length === 0) return toast.error('Add at least one work')
    if (items.some((i) => i.amount === '' || Number(i.amount) < 0)) return toast.error('Enter the amount for every work')
    if (items.some((i) => i.type === 'other' && !i.label.trim())) return toast.error('Write the name of the "Other work"')
    if ((Number(form.received) || 0) > total) return toast.error('Received cannot be more than the order total')

    const body = {
      ...form,
      vehicleNumber: form.vehicleNumber.replace(/[\s-]/g, '').toUpperCase(),
      orderDate: fromInput(form.orderDate),
      received: Number(form.received) || 0,
      partyId: form.partyId || null,
      items: items.map((i) => ({ ...(i._id ? { _id: i._id } : {}), type: i.type, label: i.label.trim(), amount: Number(i.amount) })),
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

  return (
    <Modal
      wide
      title={editing ? `Edit order ${order.orderNumber}` : 'New order'}
      subtitle='All work you took for one vehicle'
      onClose={onClose}
      footer={(
        <>
          <Btn kind='secondary' onClick={onClose}>Cancel</Btn>
          <Btn onClick={save} loading={saving}>{editing ? 'Save changes' : 'Create order'}</Btn>
        </>
      )}
    >
      <div className='grid gap-3 sm:grid-cols-2'>
        <label className='block sm:col-span-2'>
          <span className={labelCls}>Party</span>
          <select value={form.partyId} onChange={pickParty} className={inputCls}>
            <option value=''>— No party —</option>
            {parties.map((p) => (
              <option key={p._id} value={p._id}>{p.partyName}{p.mobile ? ` · ${p.mobile}` : ''}</option>
            ))}
          </select>
        </label>
        <label className='block'>
          <span className={labelCls}>Vehicle number *</span>
          <input
            value={form.vehicleNumber}
            onChange={(e) => setForm((f) => ({ ...f, vehicleNumber: e.target.value.toUpperCase() }))}
            placeholder='CG04AB1234'
            className={`${inputCls} font-mono font-bold tracking-widest`}
          />
        </label>
        <label className='block'>
          <span className={labelCls}>Order date</span>
          <input type='date' value={form.orderDate} onChange={set('orderDate')} className={inputCls} />
        </label>
        <label className='block'>
          <span className={labelCls}>Owner name</span>
          <input value={form.ownerName} onChange={set('ownerName')} placeholder='Vehicle owner' className={inputCls} />
        </label>
        <label className='block'>
          <span className={labelCls}>Mobile</span>
          <input value={form.mobileNumber} onChange={(e) => setForm((f) => ({ ...f, mobileNumber: e.target.value.replace(/\D/g, '').slice(0, 10) }))} inputMode='numeric' placeholder='10-digit mobile' className={inputCls} />
        </label>
      </div>

      <div className='mt-5'>
        <div className='mb-2 flex items-center justify-between'>
          <h4 className='text-sm font-bold text-ink'>Work in this order</h4>
          <span className='text-sm font-bold text-ink'>Total {rupees(total)}</span>
        </div>
        {items.length === 0 && (
          <p className='rounded-xl border border-dashed border-slate-300 px-3 py-4 text-center text-sm text-slate-400'>No work added yet</p>
        )}
        <div className='space-y-2'>
          {items.map((it, idx) => {
            const locked = it.status === 'done'
            const work = WORK_BY_KEY[it.type] || WORK_BY_KEY.other
            const Icon = work.icon
            return (
              <div key={it._id || idx} className='grid grid-cols-[1fr_110px_36px] items-center gap-2 rounded-xl border border-slate-200 p-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_120px_36px]'>
                {it.type === 'other' ? (
                  <span className='relative'>
                    <Icon className='pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400' />
                    <input
                      value={it.label}
                      onChange={(e) => setItem(idx, 'label', e.target.value)}
                      placeholder='Work name *'
                      className={`${inputCls} pl-8 font-semibold`}
                    />
                  </span>
                ) : (
                  <span className={`flex h-[38px] items-center gap-2 rounded-lg px-2.5 text-sm font-semibold ring-1 ring-inset ${work.tone}`}>
                    <Icon className='h-4 w-4 shrink-0' />
                    <span className='truncate'>{work.label}</span>
                  </span>
                )}
                {it.type === 'other' ? <span className='hidden sm:block' /> : (
                  <input
                    value={it.label}
                    onChange={(e) => setItem(idx, 'label', e.target.value)}
                    placeholder='Note (optional)'
                    className={`${inputCls} col-span-3 row-start-2 sm:col-span-1 sm:row-start-auto`}
                  />
                )}
                <input
                  value={it.amount}
                  disabled={locked}
                  onChange={(e) => setItem(idx, 'amount', e.target.value.replace(/[^\d.]/g, ''))}
                  inputMode='decimal'
                  placeholder='₹ Amount'
                  className={`${inputCls} text-right`}
                />
                <button
                  type='button'
                  disabled={locked}
                  onClick={() => setItems((list) => list.filter((_, i) => i !== idx))}
                  title={locked ? 'Finished work stays in the order' : 'Remove'}
                  className='flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30 disabled:hover:bg-transparent'
                >
                  <Trash2 className='h-4 w-4' />
                </button>
              </div>
            )
          })}
        </div>
        <AddWorkPicker
          added={items}
          onPick={(w) => setItems((list) => [...list, { type: w.type, label: w.type === 'other' ? w.label : '', amount: '' }])}
        />
      </div>

      <div className='mt-5 grid gap-3 sm:grid-cols-2'>
        <label className='block'>
          <span className={labelCls}>Received from party (₹)</span>
          <input value={form.received} onChange={(e) => setForm((f) => ({ ...f, received: e.target.value.replace(/[^\d.]/g, '') }))} inputMode='decimal' placeholder='0' className={inputCls} />
          <span className='mt-1 block text-[11px] text-slate-400'>Balance {rupees(Math.max(0, total - (Number(form.received) || 0)))}</span>
        </label>
        <label className='block'>
          <span className={labelCls}>Remarks</span>
          <input value={form.remarks} onChange={set('remarks')} placeholder='Optional' className={inputCls} />
        </label>
      </div>
    </Modal>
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
      subtitle={`${order.orderNumber} · ${order.vehicleNumber}`}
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
      subtitle={`${order.orderNumber} · ${order.vehicleNumber} · ${rupees(item.amount)}`}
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
      </div>
    </Modal>
  )
}
