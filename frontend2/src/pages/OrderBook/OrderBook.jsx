import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import {
  Plus, Search, Send, CheckCircle2, Undo2, Pencil, Trash2, FileText, ExternalLink,
  PackageOpen, Truck, Clock, IndianRupee, ChevronLeft, ChevronRight, Receipt, Download, Eye, ClipboardList, FolderClock, ArrowRight, ChevronDown,
  Car, CalendarDays, Phone, EllipsisVertical, Menu,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import HeaderActions from '../../layout/HeaderActions'
import { PageWaves, NavbarBand } from '../../components/Waves'
import { useSidebar } from '../../layout/sidebarContext'
import { OrderFormModal, DispatchModal, DoneModal, Modal } from './OrderModals'
import { API_URL, WORK_BY_KEY, ITEM_STATUS, workName, rupees } from './orderBookUtils'
import { buildOrderInvoicePdf, orderInvoiceFileName } from './orderInvoicePdf'
import OrderDetailModal from './OrderDetailModal'

const ORDER_TABS = [
  { key: '', label: 'All Orders' },
  { key: 'pending', label: 'Pending' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'completed', label: 'Completed' },
]

const WORK_FILTERS = [
  { key: '', label: 'Any Work' },
  { key: 'pending', label: 'Not Forwarded' },
  { key: 'dispatched', label: 'At RTO' },
  { key: 'done', label: 'Done' },
]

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

// Order status badge and the matching accent on the row's left edge
const ORDER_BADGE = {
  pending: { label: 'Pending', badge: 'bg-orange-50 text-orange-600 ring-orange-200/70', dot: 'bg-orange-500', accent: 'border-l-orange-400' },
  in_progress: { label: 'In Progress', badge: 'bg-blue-50 text-brand ring-blue-200/70', dot: 'bg-brand', accent: 'border-l-brand' },
  completed: { label: 'Completed', badge: 'bg-emerald-50 text-emerald-600 ring-emerald-200/70', dot: 'bg-emerald-500', accent: 'border-l-emerald-500' },
}

// Column widths shared by the header and every row, so they line up
const ORDER_COLS = 'md:grid md:grid-cols-[minmax(0,1fr)_170px_150px_88px] md:items-center md:gap-4'

// The ⋮ menu on each row: edit and delete
const RowMenu = ({ onView, onInvoice, onDownloadInvoice, onEdit, onDelete }) => {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const item = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition'
  return (
    <div ref={ref} className='relative'>
      <button
        type='button'
        onClick={() => setOpen((o) => !o)}
        aria-haspopup='true'
        aria-expanded={open}
        aria-label='Order actions'
        className={`flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 ${open ? 'bg-slate-100 text-slate-700' : ''}`}
      >
        <EllipsisVertical className='h-[18px] w-[18px]' />
      </button>
      {open && (
        <div className='absolute right-0 top-[calc(100%+6px)] z-30 w-44 rounded-xl border border-slate-200/80 bg-white p-1.5 shadow-[0_16px_32px_-12px_rgba(15,23,42,0.25)]'>
          <button type='button' onClick={() => { setOpen(false); onView() }} className={`${item} text-slate-700 hover:bg-slate-50`}>
            <Eye className='h-4 w-4 text-slate-400' /> View details
          </button>
          <button type='button' onClick={() => { setOpen(false); onInvoice() }} title='Open invoice (print or save)' className={`${item} text-slate-700 hover:bg-slate-50`}>
            <Receipt className='h-4 w-4 text-slate-400' /> Invoice
          </button>
          <button type='button' onClick={() => { setOpen(false); onDownloadInvoice() }} title='Download invoice PDF' className={`${item} text-slate-700 hover:bg-slate-50`}>
            <Download className='h-4 w-4 text-slate-400' /> Download invoice
          </button>
          <button type='button' onClick={() => { setOpen(false); onEdit() }} className={`${item} text-slate-700 hover:bg-slate-50`}>
            <Pencil className='h-4 w-4 text-slate-400' /> Edit order
          </button>
          <button type='button' onClick={() => { setOpen(false); onDelete() }} className={`${item} text-rose-600 hover:bg-rose-50`}>
            <Trash2 className='h-4 w-4' /> Delete order
          </button>
        </div>
      )}
    </div>
  )
}

const OrderCard = ({ order, onView, onEdit, onDelete, onInvoice, onDownloadInvoice, defaultOpen = false, ...itemHandlers }) => {
  const st = ORDER_BADGE[order.status] || ORDER_BADGE.pending
  const c = order.itemCounts || {}
  const count = order.items.length
  const total = count || 1
  // Works open on a click; they start open for pending and in-progress orders (completed ones stay closed), and while a work filter is on, since that is where the buttons are
  const [toggled, setToggled] = useState(null)
  const open = toggled ?? defaultOpen
  const party = order.partyName || order.ownerName || 'No party'
  return (
    <article className={`rounded-xl border border-l-4 border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-12px_rgba(15,23,42,0.22)] transition hover:shadow-[0_10px_24px_-14px_rgba(15,23,42,0.3)] ${st.accent}`}>
      <div className={`flex flex-col gap-3 px-4 py-3 ${ORDER_COLS}`}>
        {/* Order details */}
        <div className='min-w-0'>
          <div className='flex flex-wrap items-center gap-x-2 gap-y-0.5'>
            <span className='text-sm font-bold tracking-tight text-ink'>{order.orderNumber}</span>
            <span className='truncate text-sm font-medium text-slate-600'>· {party}</span>
            {order.partyName && order.ownerName && order.ownerName !== order.partyName && (
              <span className='truncate text-xs text-slate-400'>({order.ownerName})</span>
            )}
          </div>
          <div className='mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500'>
            <span className='inline-flex items-center gap-1 font-mono font-semibold tracking-wide text-slate-700'>
              <Car className='h-3.5 w-3.5 text-slate-400' /> {order.vehicleNumber}
            </span>
            {order.orderDate && (
              <span className='inline-flex items-center gap-1'>
                <CalendarDays className='h-3.5 w-3.5 text-slate-400' /> {order.orderDate}
              </span>
            )}
            {order.mobileNumber && (
              <span className='inline-flex items-center gap-1'>
                <Phone className='h-3.5 w-3.5 text-slate-400' /> {order.mobileNumber}
              </span>
            )}
            <button
              type='button'
              onClick={() => setToggled(!open)}
              aria-expanded={open}
              className='inline-flex items-center gap-1 rounded-md bg-brand-soft px-1.5 py-0.5 font-semibold text-brand transition hover:bg-blue-100'
            >
              {count} work{count === 1 ? '' : 's'}
              <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
            </button>
          </div>
        </div>

        <div className='flex items-center justify-between gap-3 md:contents'>
          {/* Amount */}
          <div className='md:text-left'>
            <p className='text-[15px] font-bold leading-tight text-ink'>{rupees(order.totalAmount)}</p>
            <p className='mt-0.5 text-[11px] text-slate-500'>
              Received {rupees(order.received)}
              {order.due > 0 && <span className='block font-semibold text-rose-600'>Due {rupees(order.due)}</span>}
            </p>
          </div>

          {/* Status, with how many of its works are done */}
          <div>
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ${st.badge}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
              {st.label}
            </span>
            <div className='mt-1.5 flex items-center gap-2' title={`${c.done || 0} done · ${c.dispatched || 0} at RTO · ${c.pending || 0} not forwarded`}>
              <div className='flex h-1 w-16 overflow-hidden rounded-full bg-slate-100'>
                <div className='bg-emerald-500' style={{ width: `${((c.done || 0) / total) * 100}%` }} />
                <div className='bg-amber-400' style={{ width: `${((c.dispatched || 0) / total) * 100}%` }} />
              </div>
              <span className='text-[10px] font-medium text-slate-400'>{c.done || 0}/{count}</span>
            </div>
          </div>

          {/* Actions */}
          <div className='flex items-center justify-end gap-0.5'>
            <button
              type='button'
              onClick={() => setToggled(!open)}
              aria-expanded={open}
              aria-label={open ? 'Hide works' : 'Show works'}
              title={open ? 'Hide works' : 'Show works'}
              className='flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700'
            >
              <ChevronDown className={`h-[18px] w-[18px] transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
            </button>
            <RowMenu onView={() => onView(order)} onInvoice={() => onInvoice(order)} onDownloadInvoice={() => onDownloadInvoice(order)} onEdit={() => onEdit(order)} onDelete={() => onDelete(order)} />
          </div>
        </div>
      </div>

      {open && (
        <div className='rounded-b-xl border-t border-slate-100 bg-slate-50/60'>
          <ul className='divide-y divide-slate-100'>
            {order.items.map((item) => <ItemRow key={item._id} order={order} item={item} {...itemHandlers} />)}
          </ul>
          {order.remarks && <p className='border-t border-slate-100 px-4 py-2 text-xs text-slate-500 md:px-5'>Note: {order.remarks}</p>}
        </div>
      )}
    </article>
  )
}

// A soft curve across the right of each summary card, in the card's own colour
const CardWave = ({ className }) => (
  <svg aria-hidden='true' className={`pointer-events-none absolute inset-y-0 right-0 -z-10 h-full w-3/4 ${className}`} viewBox='0 0 300 100' preserveAspectRatio='none'>
    <path d='M300 0 H150 C 196 30, 214 70, 300 82 Z' fill='currentColor' opacity='0.22' />
    <path d='M300 0 H210 C 240 24, 258 50, 300 58 Z' fill='currentColor' opacity='0.18' />
    <path d='M120 0 C 172 34, 206 78, 300 92' fill='none' stroke='#ffffff' strokeWidth='6' opacity='0.55' />
  </svg>
)

const OrderBook = () => {
  const { user } = useAuth()
  const { collapsed: sidebarCollapsed, toggleSidebar } = useSidebar()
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

  // Ctrl + K (Cmd + K on Mac) jumps to the top search
  const topSearchRef = useRef(null)
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        topSearchRef.current?.focus()
        topSearchRef.current?.select()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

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

  // card: tinted background and border; box: the icon square; arrow: the round arrow on the right
  const tiles = [
    { label: 'Not Forwarded', value: summary?.items?.pending ?? 0, icon: Clock, filter: 'pending',
      card: 'bg-[#f2f6ff] border-blue-100', box: 'bg-blue-100 text-brand', arrow: 'text-brand', wave: 'text-blue-300' },
    { label: 'At RTO', value: summary?.items?.dispatched ?? 0, icon: FolderClock, filter: 'dispatched',
      card: 'bg-[#fff7f0] border-orange-100', box: 'bg-orange-100 text-orange-600', arrow: 'text-orange-600', wave: 'text-orange-300' },
    { label: 'Work Done', value: summary?.items?.done ?? 0, icon: CheckCircle2, filter: 'done',
      card: 'bg-[#effbf5] border-emerald-100', box: 'bg-emerald-100 text-emerald-600', arrow: 'text-emerald-600', wave: 'text-emerald-300' },
    { label: 'Pending Work Value', value: rupees(summary?.pendingValue), icon: IndianRupee, filter: null,
      card: 'bg-[#f7f3ff] border-violet-100', box: 'bg-gradient-to-br from-violet-500 to-violet-600 text-white shadow-md shadow-violet-500/25', arrow: 'text-violet-600', wave: 'text-violet-300' },
  ]

  // Bell alerts from the counts above: work still to send to the RTO, and work waiting there
  const showWork = (status) => { setItemStatus(status); setPage(1) }
  const pendingCount = summary?.items?.pending ?? 0
  const atRtoCount = summary?.items?.dispatched ?? 0
  const alerts = [
    pendingCount > 0 && { id: `pending-${pendingCount}`, title: `${pendingCount} work${pendingCount === 1 ? '' : 's'} not dispatched`, text: 'Send them to the RTO', tone: 'danger', icon: Clock, onClick: () => showWork('pending') },
    atRtoCount > 0 && { id: `rto-${atRtoCount}`, title: `${atRtoCount} work${atRtoCount === 1 ? '' : 's'} at RTO`, text: 'Upload the document when done', tone: 'warning', icon: Truck, onClick: () => showWork('dispatched') },
  ].filter(Boolean)

  return (
    <div className='relative isolate min-h-screen bg-canvas'>
      <PageWaves palette='blue' />
      {/* The navbar's background, edge to edge across the page; its height matches the top bar inside <main> */}
      <NavbarBand palette='blue' />
      <main className='mx-auto max-w-[1400px] space-y-5 px-3 py-4 sm:px-5 md:py-6 lg:px-8'>
        {/* Top bar: a floating navbar holding the search box, alerts and account */}
        <section className='relative z-20 -mt-4 flex items-center gap-2 px-[9px] pb-[9px] pt-[25px] sm:gap-3 sm:px-[11px] sm:pb-[11px] sm:pr-[13px] sm:pt-[27px] md:-mt-6 md:pt-[35px]'>
          {/* Menu: hides or shows the sidebar (desktop; phones have their own menu button in the top bar) */}
          <button
            type='button'
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}
            aria-expanded={!sidebarCollapsed}
            title={sidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}
            className='hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#d3ddf2] bg-gradient-to-b from-white to-[#f3f7ff] text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-10px_rgba(30,64,175,0.35)] transition duration-200 hover:-translate-y-px hover:border-blue-200 hover:from-[#eef4ff] hover:to-[#e3ecff] hover:text-blue-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/15 active:translate-y-0 lg:-ml-[11px] lg:flex'
          >
            <Menu className='h-[22px] w-[22px]' />
          </button>
          <label className='group relative flex h-11 min-w-0 flex-1 items-center rounded-full border border-[#d3ddf2] bg-[#f8faff] shadow-[inset_0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_-8px_rgba(30,64,175,0.3)] transition duration-200 hover:border-[#c3d1f0] focus-within:border-blue-400 focus-within:bg-white focus-within:ring-4 focus-within:ring-blue-500/10 focus-within:shadow-[0_8px_24px_-12px_rgba(37,99,235,0.4)] sm:h-12 lg:-ml-1 lg:max-w-[560px]'>
            <Search className='pointer-events-none absolute left-4 h-5 w-5 text-slate-600 transition group-focus-within:text-blue-600 sm:left-5' />
            <input
              ref={topSearchRef}
              type='search'
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder='Search by order no, vehicle, party...'
              aria-label='Search by order number, vehicle or party (Ctrl + K)'
              className='h-full w-full min-w-0 rounded-full bg-transparent pl-12 pr-5 text-[15px] text-ink placeholder:text-slate-500 focus:outline-none sm:pl-[52px] [&::-webkit-search-cancel-button]:hidden'
            />
          </label>
          <div className='ml-auto flex shrink-0 items-center gap-2 sm:gap-3'>
            <HeaderActions alerts={alerts} scope='orderBook' badge='dot' />
          </div>
        </section>

        {/* Page header */}
        <section className='flex flex-col gap-4 pt-2 sm:flex-row sm:items-center sm:justify-between'>
          <div className='flex min-w-0 items-center gap-4'>
            <span className='flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand to-brand-dark text-white shadow-lg shadow-brand/25 sm:h-14 sm:w-14'>
              <ClipboardList className='h-6 w-6 sm:h-7 sm:w-7' />
            </span>
            <div className='min-w-0'>
              <h1 className='text-2xl font-extrabold tracking-tight text-ink sm:text-[28px] sm:leading-9'>Order Book</h1>
              <p className='mt-0.5 text-sm text-slate-500'>Track the order, forward documents to RTO, upload the document when the work is done</p>
            </div>
          </div>
          {canAdd && (
            <button type='button' onClick={() => setModal({ kind: 'form' })} className='add-btn inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-brand/25 transition hover:-translate-y-px hover:bg-brand-dark sm:self-auto' title='Add New Order'>
              <Plus className='h-4 w-4' strokeWidth={2.5} /> New Order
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
                aria-pressed={t.filter ? Boolean(active) : undefined}
                className={`group relative isolate flex h-full items-center gap-3 overflow-hidden rounded-2xl border p-3.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_18px_-14px_rgba(15,23,42,0.25)] transition duration-200 disabled:cursor-default sm:gap-3.5 sm:p-4 ${t.card} ${active ? 'ring-2 ring-brand ring-offset-2 ring-offset-canvas' : 'enabled:hover:-translate-y-px enabled:hover:shadow-[0_10px_24px_-14px_rgba(15,23,42,0.35)]'}`}
              >
                <CardWave className={t.wave} />
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl sm:h-12 sm:w-12 ${t.box}`}>
                  <Icon className='h-5 w-5 sm:h-[22px] sm:w-[22px]' strokeWidth={2.2} />
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='block truncate text-xl font-extrabold leading-tight tracking-tight text-ink sm:text-2xl'>{summary ? t.value : '…'}</span>
                  <span className='mt-0.5 block truncate text-xs font-medium text-slate-500 sm:text-[13px]'>{t.label}</span>
                </span>
                <span className={`hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/80 ring-1 ring-slate-200/70 transition group-enabled:group-hover:translate-x-0.5 sm:flex ${t.arrow}`}>
                  <ArrowRight className='h-4 w-4' />
                </span>
              </button>
            )
          })}
        </section>

        {/* Order status tabs on the left; work filter and search on the right */}
        <section className='flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between'>
          <div role='tablist' aria-label='Order status' className='flex h-10 max-w-full items-center gap-1 self-start overflow-x-auto rounded-full border border-slate-200/80 bg-white p-1 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_-8px_rgba(15,23,42,0.2)] lg:self-auto [&::-webkit-scrollbar]:hidden'>
            {ORDER_TABS.map((t) => {
              const active = status === t.key
              const count = summary
                ? (t.key ? summary.orders?.[t.key] ?? 0 : Object.values(summary.orders || {}).reduce((a, b) => a + b, 0))
                : null
              return (
                <button
                  key={t.key}
                  type='button'
                  role='tab'
                  aria-selected={active}
                  onClick={() => { setStatus(t.key); setPage(1) }}
                  className={`inline-flex h-full shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition duration-200 ${active ? 'bg-brand-soft text-brand' : 'bg-transparent text-ink hover:bg-slate-50 hover:text-brand'}`}
                >
                  {t.label}
                  {count !== null && (
                    <span className={`inline-flex h-5 min-w-[22px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold leading-none ${active ? 'bg-brand text-white' : 'bg-slate-100 text-slate-500'}`}>
                      {count}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          <div className='flex gap-2 sm:gap-3'>
            {/* Sized by the chosen option's text; the real select sits invisibly on top so clicks and keys still work */}
            <label className='relative flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white pl-3 pr-2.5 text-sm font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_-8px_rgba(15,23,42,0.2)] transition hover:border-slate-300 focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10'>
              <span className='sr-only'>Work status</span>
              <span aria-hidden='true' className='whitespace-nowrap'>{(WORK_FILTERS.find((f) => f.key === itemStatus) || WORK_FILTERS[0]).label}</span>
              <ChevronDown aria-hidden='true' className='pointer-events-none h-4 w-4 shrink-0 text-slate-400' />
              <select
                value={itemStatus}
                onChange={(e) => { setItemStatus(e.target.value); setPage(1) }}
                className='absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-xl opacity-0'
              >
                {WORK_FILTERS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
              </select>
            </label>
            <label className='relative block min-w-0 flex-1 lg:w-72 lg:flex-none'>
              <Search className='pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400' />
              <input
                type='search'
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder='Order No, Vehicle, Party'
                aria-label='Search by order number, vehicle or party'
                className='h-10 w-full rounded-xl border border-slate-200/80 bg-white pl-10 pr-3 text-sm text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_-8px_rgba(15,23,42,0.2)] outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-brand focus:ring-4 focus:ring-brand/10'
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
          <div className={`space-y-2 transition-opacity ${loading ? 'opacity-60' : ''}`}>
            {/* Column headings, on the same grid as the rows (the 4px matches the rows' left accent) */}
            <div className={`hidden border-l-4 border-transparent px-4 pb-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 ${ORDER_COLS}`}>
              <span>Order Details</span>
              <span>Amount</span>
              <span>Status</span>
              <span className='text-right'>Actions</span>
            </div>
            {orders.map((o) => (
              <OrderCard
                key={o._id}
                order={o}
                onView={(order) => setModal({ kind: 'view', order })}
                defaultOpen={Boolean(itemStatus) || o.status !== 'completed'}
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
