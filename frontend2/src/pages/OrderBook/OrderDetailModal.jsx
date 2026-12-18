import { Link } from 'react-router-dom'
import { ClipboardList, Send, CheckCircle2, FileText, ExternalLink, Receipt, StickyNote } from 'lucide-react'
import { Modal } from './OrderModals'
import { API_URL, WORK_BY_KEY, ITEM_STATUS, ORDER_STATUS, workName, rupees, itemVehicle, orderVehicles } from './orderBookUtils'

const dateTime = (value) => {
  if (!value) return ''
  const d = new Date(value)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

const Field = ({ label, children }) => (
  <div className='min-w-0'>
    <p className='text-[11px] font-semibold uppercase tracking-wide text-slate-400'>{label}</p>
    <div className='truncate text-sm font-semibold text-slate-800'>{children || <span className='font-normal text-slate-400'>—</span>}</div>
  </div>
)

const Note = ({ children }) => (
  <p className='mt-1.5 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 ring-1 ring-amber-100'>
    <StickyNote className='mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500' />
    <span className='whitespace-pre-wrap break-words'>{children}</span>
  </p>
)

// One step of an item's journey: order taken -> forwarded to RTO -> work done
const Step = ({ icon: Icon, title, when, done, last, children }) => (
  <li className='relative flex gap-3 pb-4 last:pb-0'>
    {!last && <span className={`absolute left-[13px] top-7 h-[calc(100%-1.5rem)] w-0.5 ${done ? 'bg-emerald-200' : 'bg-slate-200'}`} />}
    <span className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ring-4 ring-white ${done ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-400'}`}>
      <Icon className='h-3.5 w-3.5' />
    </span>
    <div className='min-w-0 flex-1 pt-0.5'>
      <div className='flex flex-wrap items-baseline justify-between gap-x-3'>
        <p className={`text-sm font-semibold ${done ? 'text-slate-800' : 'text-slate-400'}`}>{title}</p>
        {when && <p className='text-xs text-slate-500'>{when}</p>}
      </div>
      {children}
    </div>
  </li>
)

const ItemDetail = ({ order, item, index }) => {
  const work = WORK_BY_KEY[item.type] || WORK_BY_KEY.other
  const Icon = work.icon
  const st = ITEM_STATUS[item.status] || ITEM_STATUS.pending
  const forwarded = item.status !== 'pending' && !!item.dispatchDate
  const isDone = item.status === 'done'

  return (
    <div className='overflow-hidden rounded-xl ring-1 ring-slate-200'>
      <div className='flex items-center gap-3 bg-slate-50 px-4 py-2.5'>
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1 ring-inset ${work.tone}`}>
          <Icon className='h-4 w-4' />
        </span>
        <div className='min-w-0 flex-1'>
          <p className='truncate text-sm font-bold text-slate-800'>
            {index + 1}. <span className='mr-1 rounded-md bg-white px-1.5 py-0.5 font-mono text-[11px] tracking-wide text-slate-700 ring-1 ring-inset ring-slate-200'>{itemVehicle(order, item)}</span> {workName(item)}
          </p>
          {item.type !== 'other' && item.label && <p className='truncate text-xs text-slate-500'>{item.label}</p>}
        </div>
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${st.cls}`}>{st.label}</span>
        <span className='text-sm font-bold text-slate-800'>{rupees(item.amount)}</span>
      </div>

      <ol className='px-4 py-3'>
        <Step icon={ClipboardList} title='Order taken' when={order.orderDate} done>
          <p className='text-xs text-slate-500'>Amount {rupees(item.amount)}</p>
        </Step>

        <Step
          icon={Send}
          title={forwarded ? 'Documents forwarded to RTO' : isDone ? 'Not forwarded (marked done directly)' : 'Not forwarded yet'}
          when={forwarded ? `${item.dispatchDate}${item.dispatchedAt ? ` · saved ${dateTime(item.dispatchedAt)}` : ''}` : ''}
          done={forwarded}
        >
          {forwarded && item.dispatchNote && <Note>{item.dispatchNote}</Note>}
          {forwarded && !item.dispatchNote && <p className='text-xs text-slate-400'>No note written</p>}
        </Step>

        <Step icon={CheckCircle2} title={isDone ? 'Work done · document received' : 'Work not done yet'} when={isDone ? dateTime(item.doneAt) : ''} done={isDone} last>
          {isDone && (
            <div className='space-y-1.5'>
              {(item.validFrom || item.validTo) && (
                <p className='text-xs text-slate-600'>
                  Valid <b className='text-emerald-700'>{item.validFrom || '—'}</b> to <b className='text-rose-700'>{item.validTo || '—'}</b>
                </p>
              )}
              {(item.policyNumber || item.insuranceCompany) && (
                <p className='text-xs text-slate-600'>
                  {item.policyNumber && <>Policy <b>{item.policyNumber}</b></>}
                  {item.policyNumber && item.insuranceCompany && ' · '}
                  {item.insuranceCompany && <>Company <b>{item.insuranceCompany}</b></>}
                </p>
              )}
              {item.receiptNo && <p className='text-xs text-slate-600'>Receipt no. <b>{item.receiptNo}</b></p>}
              {item.recordId && (
                <p className='text-xs text-slate-600'>
                  {rupees(item.paidApplied)} of the received money put on this work
                  {(Number(item.amount) || 0) - (Number(item.paidApplied) || 0) > 0 && (
                    <span className='font-semibold text-rose-600'> · {rupees((Number(item.amount) || 0) - (Number(item.paidApplied) || 0))} balance in {work.label}</span>
                  )}
                </p>
              )}
              {item.doneNote ? <Note>{item.doneNote}</Note> : <p className='text-xs text-slate-400'>No note written</p>}
              <div className='flex flex-wrap gap-1.5 pt-0.5'>
                {item.document && (
                  <a href={`${API_URL}${item.document}`} target='_blank' rel='noreferrer' className='inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100'>
                    <FileText className='h-3.5 w-3.5' /> {item.documentName || 'Document'}
                  </a>
                )}
                {work.section && item.recordId && (
                  <Link to={work.section} className='inline-flex items-center gap-1 rounded-lg bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand hover:bg-blue-100'>
                    Open in {work.label} <ExternalLink className='h-3 w-3' />
                  </Link>
                )}
              </div>
            </div>
          )}
        </Step>
      </ol>
    </div>
  )
}

// Everything about one order: party, money, and each work's forward / receive history with notes
const OrderDetailModal = ({ order, onClose, onInvoice }) => {
  const st = ORDER_STATUS[order.status] || ORDER_STATUS.pending
  const total = Number(order.totalAmount) || 0
  const received = Number(order.received) || 0
  const due = Math.max(total - received, 0)

  return (
    <Modal
      wide
      title={(
        <span className='flex flex-wrap items-center gap-2'>
          <span className='font-mono text-brand'>{order.orderNumber}</span>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>{st.label}</span>
        </span>
      )}
      subtitle={`Order date ${order.orderDate || '—'}${order.createdAt ? ` · created ${dateTime(order.createdAt)}` : ''}${order.updatedAt && order.updatedAt !== order.createdAt ? ` · last change ${dateTime(order.updatedAt)}` : ''}`}
      onClose={onClose}
      footer={(
        <>
          <button type='button' onClick={() => onInvoice(order)} className='inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100'>
            <Receipt className='h-4 w-4' /> Invoice
          </button>
          <button type='button' onClick={onClose} className='rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark'>Close</button>
        </>
      )}
    >
      <div className='space-y-4'>
        <div className='grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-3'>
          <Field label={orderVehicles(order).length > 1 ? 'Vehicles' : 'Vehicle'}>
            <span className='flex flex-wrap gap-1'>
              {orderVehicles(order).map((v) => (
                <span key={v} className='inline-block rounded-md border-2 border-slate-800 bg-amber-300 px-2 py-0.5 font-mono text-xs font-bold tracking-widest text-slate-900'>{v}</span>
              ))}
            </span>
          </Field>
          <Field label='Party'>{order.partyName}</Field>
          <Field label='Owner'>{order.ownerName}</Field>
          <Field label='Mobile'>
            {order.mobileNumber && <a href={`tel:${order.mobileNumber}`} className='text-brand hover:underline'>{order.mobileNumber}</a>}
          </Field>
          <Field label='Work items'>{(order.items || []).length}</Field>
          <Field label='Order date'>{order.orderDate}</Field>
        </div>

        <div className='grid grid-cols-3 gap-2'>
          <div className='rounded-xl bg-white p-3 ring-1 ring-slate-200'>
            <p className='text-[11px] font-semibold uppercase tracking-wide text-slate-400'>Total</p>
            <p className='text-lg font-bold text-slate-900'>{rupees(total)}</p>
          </div>
          <div className='rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-100'>
            <p className='text-[11px] font-semibold uppercase tracking-wide text-emerald-600'>Received</p>
            <p className='text-lg font-bold text-emerald-700'>{rupees(received)}</p>
            {received > 0 && order.paymentMode && <p className='mt-0.5 text-xs font-semibold text-emerald-700/80'>by {order.paymentMode}</p>}
          </div>
          <div className={`rounded-xl p-3 ring-1 ${due > 0 ? 'bg-rose-50 ring-rose-100' : 'bg-slate-50 ring-slate-200'}`}>
            <p className={`text-[11px] font-semibold uppercase tracking-wide ${due > 0 ? 'text-rose-600' : 'text-slate-400'}`}>Due</p>
            <p className={`text-lg font-bold ${due > 0 ? 'text-rose-700' : 'text-slate-500'}`}>{rupees(due)}</p>
          </div>
        </div>

        {order.remarks && (
          <div>
            <p className='mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400'>Order note</p>
            <Note>{order.remarks}</Note>
          </div>
        )}

        <div>
          <p className='mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400'>Work and history</p>
          <div className='space-y-3'>
            {(order.items || []).map((item, i) => <ItemDetail key={item._id || i} order={order} item={item} index={i} />)}
          </div>
        </div>
      </div>
    </Modal>
  )
}

export default OrderDetailModal
