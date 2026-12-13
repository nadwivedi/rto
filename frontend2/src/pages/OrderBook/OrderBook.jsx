import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import {
  Plus, Search, Send, CheckCircle2, Undo2, Pencil, Trash2, FileText, ExternalLink,
  PackageOpen, Truck, Clock, IndianRupee, ChevronLeft, ChevronRight, Receipt, Download, Eye,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { OrderFormModal, DispatchModal, DoneModal, Modal } from './OrderModals'
import { API_URL, WORK_BY_KEY, ITEM_STATUS, ORDER_STATUS, workName, rupees } from './orderBookUtils'
import { buildOrderInvoicePdf, orderInvoiceFileName } from './orderInvoicePdf'
import OrderDetailModal from './OrderDetailModal'

const ORDER_TABS = [
  { key: '', label: 'All orders' },
  { key: 'pending', label: 'Pending' },
  { key: 'in_progress', label: 'In progress' },
  { key: 'completed', label: 'Completed' },
]

const WORK_FILTERS = [
  { key: '', label: 'Any work' },
  { key: 'pending', label: 'Not forwarded' },
  { key: 'dispatched', label: 'At RTO' },
  { key: 'done', label: 'Done' },
]

const Plate = ({ number }) => (
  <span className='inline-block rounded-md border-2 border-slate-800 bg-amber-300 px-2 py-0.5 font-mono text-xs font-bold tracking-widest text-slate-900'>{number}</span>
)

const ItemRow = ({ order, item, onDispatch, onUndo, onDone }) => {
  const work = WORK_BY_KEY[item.type] || WORK_BY_KEY.other
  const Icon = work.icon
  const st = ITEM_STATUS[item.status]
  return (
    <li className='flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3 md:px-5'>
      <div className='flex min-w-0 flex-1 items-center gap-3'>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${work.tone}`}>
          <Icon className='h-[18px] w-[18px]' />
        </span>
        <div className='min-w-0 flex-1'>
          <div className='flex flex-wrap items-center gap-x-2 gap-y-0.5'>
            <span className='text-sm font-semibold text-slate-800'>{workName(item)}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${st.cls}`}>{st.label}</span>
          </div>
          <p className='truncate text-xs text-slate-500'>
            {item.type !== 'other' && item.label ? `${item.label} · ` : ''}
            {item.status === 'pending' && 'Papers not sent to RTO yet'}
            {item.status === 'dispatched' && `Forwarded ${item.dispatchDate || ''}${item.dispatchNote ? ` · ${item.dispatchNote}` : ''}`}
            {item.status === 'done' && (item.validTo ? `Valid ${item.validFrom} → ${item.validTo}` : 'Work done')}
          </p>
        </div>
        <span className='shrink-0 text-sm font-bold text-slate-800'>{rupees(item.amount)}</span>
      </div>

      <div className='flex flex-wrap items-center gap-1.5 sm:w-[250px] sm:justify-end'>
        {item.status === 'pending' && (
          <>
            <button type='button' onClick={() => onDispatch(order, item)} className='inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-600'>
              <Send className='h-3.5 w-3.5' /> Forward document
            </button>
            <button type='button' onClick={() => onDone(order, item)} className='inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100'>
              <CheckCircle2 className='h-3.5 w-3.5' /> Done
            </button>
          </>
        )}
        {item.status === 'dispatched' && (
          <>
            <button type='button' onClick={() => onDone(order, item)} className='inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700'>
              <CheckCircle2 className='h-3.5 w-3.5' /> Work done
            </button>
            <button type='button' onClick={() => onUndo(order, item)} title='Not forwarded' className='inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100'>
              <Undo2 className='h-3.5 w-3.5' />
            </button>
          </>
        )}
        {item.status === 'done' && (
          <>
            {item.document && (
              <a href={`${API_URL}${item.document}`} target='_blank' rel='noreferrer' className='inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100'>
                <FileText className='h-3.5 w-3.5' /> Document
              </a>
            )}
            {work.section && item.recordId && (
              <Link to={work.section} className='inline-flex items-center gap-1 rounded-lg bg-brand-soft px-2.5 py-1.5 text-xs font-semibold text-brand hover:bg-blue-100'>
                In {work.label} <ExternalLink className='h-3 w-3' />
              </Link>
            )}
          </>
        )}
      </div>
    </li>
  )
}

const OrderCard = ({ order, onView, onEdit, onDelete, onInvoice, onDownloadInvoice, ...itemHandlers }) => {
  const st = ORDER_STATUS[order.status]
  const c = order.itemCounts || {}
  const total = order.items.length || 1
  return (
    <article className='overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200'>
      <header className='flex flex-col gap-3 border-b border-slate-100 px-4 py-3 md:flex-row md:items-center md:justify-between md:px-5'>
        <div className='flex min-w-0 items-center gap-3'>
          <div className='min-w-0'>
            <div className='flex flex-wrap items-center gap-2'>
              <span className='font-mono text-sm font-bold text-brand'>{order.orderNumber}</span>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>{st.label}</span>
              <span className='text-xs text-slate-400'>{order.orderDate}</span>
            </div>
            <div className='mt-1 flex flex-wrap items-center gap-2'>
              <Plate number={order.vehicleNumber} />
              <span className='truncate text-sm font-semibold text-slate-800'>{order.partyName || order.ownerName || 'No party'}</span>
              {order.partyName && order.ownerName && order.ownerName !== order.partyName && (
                <span className='truncate text-xs text-slate-500'>({order.ownerName})</span>
              )}
              {order.mobileNumber && <span className='text-xs text-slate-500'>{order.mobileNumber}</span>}
            </div>
          </div>
        </div>
        <div className='flex items-center gap-3'>
          <div className='text-right'>
            <p className='text-base font-bold text-ink'>{rupees(order.totalAmount)}</p>
            <p className='text-[11px] text-slate-500'>
              Received {rupees(order.received)}
              {order.due > 0 && <span className='font-semibold text-rose-600'> · Due {rupees(order.due)}</span>}
            </p>
          </div>
          <div className='flex overflow-hidden rounded-lg ring-1 ring-slate-300'>
            <button type='button' onClick={() => onInvoice(order)} title='Open invoice (print or save)' className='inline-flex items-center gap-1 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100'>
              <Receipt className='h-3.5 w-3.5' /> Invoice
            </button>
            <button type='button' onClick={() => onDownloadInvoice(order)} title='Download invoice PDF' className='border-l border-slate-300 bg-white px-2 py-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700'>
              <Download className='h-3.5 w-3.5' />
            </button>
          </div>
          <button type='button' onClick={() => onView(order)} title='View all details' className='rounded-lg p-2 text-slate-400 hover:bg-brand-soft hover:text-brand'>
            <Eye className='h-4 w-4' />
          </button>
          <button type='button' onClick={() => onEdit(order)} title='Edit order' className='rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700'>
            <Pencil className='h-4 w-4' />
          </button>
          <button type='button' onClick={() => onDelete(order)} title='Delete order' className='rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600'>
            <Trash2 className='h-4 w-4' />
          </button>
        </div>
      </header>

      {/* Progress: not forwarded / at RTO / done */}
      <div className='flex h-1.5 w-full bg-slate-100'>
        <div className='bg-emerald-500' style={{ width: `${((c.done || 0) / total) * 100}%` }} />
        <div className='bg-amber-400' style={{ width: `${((c.dispatched || 0) / total) * 100}%` }} />
      </div>

      <ul className='divide-y divide-slate-100'>
        {order.items.map((item) => <ItemRow key={item._id} order={order} item={item} {...itemHandlers} />)}
      </ul>
      {order.remarks && <p className='border-t border-slate-100 px-4 py-2 text-xs text-slate-500 md:px-5'>Note: {order.remarks}</p>}
    </article>
  )
}

const OrderBook = () => {
  const { user } = useAuth()
  const canAdd = user?.type !== 'staff' || user?.permissions?.add !== false
  const [orders, setOrders] = useState([])
  const [summary, setSummary] = useState(null)
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 })
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState('')
  const [itemStatus, setItemStatus] = useState('')
  // ?search=ORD-0001 comes from the order badge in PUC, Fitness, Road Tax ...
  const [searchParams] = useSearchParams()
  const [search, setSearch] = useState(() => searchParams.get('search') || '')
  const [query, setQuery] = useState(() => (searchParams.get('search') || '').trim())
  const [page, setPage] = useState(1)
  const [modal, setModal] = useState(null) // { kind: 'view' | 'form' | 'dispatch' | 'done' | 'delete', order, item }
  const [account, setAccount] = useState(null) // business name/address + bank/UPI for the invoice

  useEffect(() => {
    axios.get(`${API_URL}/api/auth/payment-details`, { withCredentials: true })
      .then((res) => { if (res.data?.success) setAccount(res.data.data) })
      .catch(() => {})
  }, [])

  // Business details from Settings (staff get their owner's)
  const makeInvoice = (order) => buildOrderInvoicePdf(order, { ...user, ...(account?.business || {}) }, account?.paymentDetails || null)

  const openInvoice = async (order) => {
    // Open the tab now: browsers block pop-ups opened after waiting
    const tab = window.open('', '_blank')
    try {
      const url = (await makeInvoice(order)).output('bloburl')
      if (tab) tab.location.href = url
      else window.open(url, '_blank')
    } catch (err) {
      tab?.close()
      console.error('Invoice error:', err)
      toast.error('Could not create the invoice')
    }
  }

  const downloadInvoice = async (order) => {
    try {
      (await makeInvoice(order)).save(orderInvoiceFileName(order))
    } catch (err) {
      console.error('Invoice error:', err)
      toast.error('Could not create the invoice')
    }
  }

  // Search after typing stops
  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1) }, 350)
    return () => clearTimeout(t)
  }, [search])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await axios.get(`${API_URL}/api/orders`, {
        params: { status: status || undefined, itemStatus: itemStatus || undefined, search: query || undefined, page, limit: 20 },
        withCredentials: true,
      })
      setOrders(res.data?.data || [])
      setSummary(res.data?.summary || null)
      setPagination(res.data?.pagination || { page: 1, totalPages: 1, total: 0 })
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not load orders')
    } finally {
      setLoading(false)
    }
  }, [status, itemStatus, query, page])

  useEffect(() => { load() }, [load])

  const close = () => setModal(null)
  const saved = () => { setModal(null); load() }

  const undoDispatch = async (order, item) => {
    try {
      await axios.patch(`${API_URL}/api/orders/${order._id}/items/${item._id}/dispatch`, { dispatched: false }, { withCredentials: true })
      toast.info(`${workName(item)} moved back to not forwarded`)
      load()
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not update')
    }
  }

  const deleteOrder = async () => {
    try {
      await axios.delete(`${API_URL}/api/orders/${modal.order._id}`, { withCredentials: true })
      toast.success(`Order ${modal.order.orderNumber} deleted`)
      saved()
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not delete')
    }
  }

  const tiles = [
    { label: 'Not forwarded', value: summary?.items?.pending ?? 0, icon: Clock, cls: 'text-slate-700', iconCls: 'bg-slate-700', filter: 'pending' },
    { label: 'At RTO', value: summary?.items?.dispatched ?? 0, icon: Truck, cls: 'text-amber-700', iconCls: 'bg-amber-500', filter: 'dispatched' },
    { label: 'Work done', value: summary?.items?.done ?? 0, icon: CheckCircle2, cls: 'text-emerald-700', iconCls: 'bg-emerald-600', filter: 'done' },
    { label: 'Pending work value', value: rupees(summary?.pendingValue), icon: IndianRupee, cls: 'text-brand', iconCls: 'bg-brand', filter: null },
  ]

  return (
    <div className='min-h-screen bg-canvas'>
      <main className='mx-auto max-w-[1200px] space-y-4 px-3 py-4 sm:px-5 md:py-6 lg:px-8'>
        <section className='flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between'>
          <div>
            <h1 className='text-xl font-bold tracking-tight text-ink md:text-2xl'>Order Book</h1>
            <p className='text-sm text-slate-500'>Take the order, forward documents to RTO, upload the document when the work is done</p>
          </div>
          {canAdd && (
            <button type='button' onClick={() => setModal({ kind: 'form' })} className='add-btn inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-brand/20 hover:bg-brand-dark' title='Add New Order'>
              <Plus className='h-4 w-4' /> New order
            </button>
          )}
        </section>

        <section className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
          {tiles.map((t) => {
            const Icon = t.icon
            const active = t.filter && itemStatus === t.filter
            return (
              <button
                key={t.label}
                type='button'
                disabled={!t.filter}
                onClick={() => { setItemStatus(active ? '' : t.filter); setPage(1) }}
                className={`flex items-center gap-3 rounded-2xl bg-white p-3.5 text-left shadow-sm ring-1 transition disabled:cursor-default ${active ? 'ring-2 ring-brand' : 'ring-slate-200 hover:ring-slate-300'}`}
              >
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white ${t.iconCls}`}>
                  <Icon className='h-5 w-5' />
                </span>
                <span className='min-w-0'>
                  <span className={`block text-xl font-bold leading-tight ${t.cls}`}>{summary ? t.value : '…'}</span>
                  <span className='block truncate text-xs font-medium text-slate-500'>{t.label}</span>
                </span>
              </button>
            )
          })}
        </section>

        <section className='flex flex-col gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200 md:flex-row md:items-center md:justify-between'>
          <div className='flex gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 [&::-webkit-scrollbar]:hidden'>
            {ORDER_TABS.map((t) => (
              <button
                key={t.key}
                type='button'
                onClick={() => { setStatus(t.key); setPage(1) }}
                className={`shrink-0 rounded-md px-3 py-1.5 text-sm font-semibold transition ${status === t.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                {t.label}
                {t.key && summary && <span className='ml-1 text-xs text-slate-400'>{summary.orders?.[t.key] ?? 0}</span>}
              </button>
            ))}
          </div>
          <div className='flex gap-2'>
            <select value={itemStatus} onChange={(e) => { setItemStatus(e.target.value); setPage(1) }} className='rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-700 outline-none focus:border-brand'>
              {WORK_FILTERS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
            <label className='relative block flex-1 md:w-64'>
              <Search className='pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400' />
              <input
                type='search'
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder='Order no, vehicle, party'
                className='w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm outline-none placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/10'
              />
            </label>
          </div>
        </section>

        {loading && orders.length === 0 ? (
          <div className='flex flex-col items-center gap-3 py-20'>
            <div className='h-9 w-9 animate-spin rounded-full border-4 border-brand border-r-transparent' />
            <p className='text-sm text-slate-400'>Loading orders…</p>
          </div>
        ) : orders.length === 0 ? (
          <div className='flex flex-col items-center gap-2 rounded-2xl bg-white px-6 py-16 text-center shadow-sm ring-1 ring-slate-200'>
            <span className='flex h-14 w-14 items-center justify-center rounded-full bg-brand-soft text-brand'>
              <PackageOpen className='h-7 w-7' />
            </span>
            <p className='font-semibold text-slate-800'>{query || status || itemStatus ? 'No matching orders' : 'No orders yet'}</p>
            <p className='text-sm text-slate-500'>{query || status || itemStatus ? 'Try another search or filter.' : 'Create an order when a party gives you work for a vehicle.'}</p>
            {canAdd && !query && !status && !itemStatus && (
              <button type='button' onClick={() => setModal({ kind: 'form' })} className='mt-2 inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark'>
                <Plus className='h-4 w-4' /> New order
              </button>
            )}
          </div>
        ) : (
          <div className={`space-y-3 ${loading ? 'opacity-60' : ''}`}>
            {orders.map((o) => (
              <OrderCard
                key={o._id}
                order={o}
                onView={(order) => setModal({ kind: 'view', order })}
                onEdit={(order) => setModal({ kind: 'form', order })}
                onDelete={(order) => setModal({ kind: 'delete', order })}
                onInvoice={openInvoice}
                onDownloadInvoice={downloadInvoice}
                onDispatch={(order, item) => setModal({ kind: 'dispatch', order, item })}
                onDone={(order, item) => setModal({ kind: 'done', order, item })}
                onUndo={undoDispatch}
              />
            ))}
          </div>
        )}

        {pagination.totalPages > 1 && (
          <div className='flex items-center justify-between text-sm text-slate-600'>
            <span>Page {pagination.page} of {pagination.totalPages} · {pagination.total} orders</span>
            <div className='flex gap-2'>
              <button type='button' disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className='rounded-lg border border-slate-300 bg-white p-2 disabled:opacity-40'><ChevronLeft className='h-4 w-4' /></button>
              <button type='button' disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)} className='rounded-lg border border-slate-300 bg-white p-2 disabled:opacity-40'><ChevronRight className='h-4 w-4' /></button>
            </div>
          </div>
        )}
      </main>

      {modal?.kind === 'view' && <OrderDetailModal order={modal.order} onClose={close} onInvoice={openInvoice} />}
      {modal?.kind === 'form' && <OrderFormModal order={modal.order} onClose={close} onSaved={saved} />}
      {modal?.kind === 'dispatch' && <DispatchModal order={modal.order} item={modal.item} onClose={close} onSaved={saved} />}
      {modal?.kind === 'done' && <DoneModal order={modal.order} item={modal.item} onClose={close} onSaved={saved} />}
      {modal?.kind === 'delete' && (
        <Modal
          title={`Delete order ${modal.order.orderNumber}?`}
          onClose={close}
          footer={(
            <>
              <button type='button' onClick={close} className='rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100'>Cancel</button>
              <button type='button' onClick={deleteOrder} className='rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700'>Delete</button>
            </>
          )}
        >
          <p className='text-sm text-slate-600'>
            The order is removed from the Order Book. Records already added to PUC, Fitness, Road Tax and the other sections stay there.
          </p>
        </Modal>
      )}
    </div>
  )
}

export default OrderBook
