import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { useAuth } from '../../context/AuthContext'
import { Icon } from '../Leads/LeadUI'
import { API_URL, ICON_PATHS, todayISO } from '../Leads/leadUtils'
import { amountInWords, buildQuotationPdf, formatDMY, quotationFileName } from './quotationPdf'
import QuotationForm from './QuotationForm'
import { hasBankDetails, upiQrDataUrl } from '../../utils/upi'
import { TERMS_KEY, computeTotals, emptyForm, fyOf, rupees } from './quotationUtils'

// Quotation generator: pick a party, add items, get a numbered quotation (Qt-2026-27-0001) as PDF.
const PAGE_SIZE = 15
const STATUSES = [
  { value: 'pending', label: 'Pending', cls: 'bg-amber-50 text-amber-700 ring-amber-200' },
  { value: 'accepted', label: 'Accepted', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  { value: 'rejected', label: 'Rejected', cls: 'bg-stone-100 text-stone-600 ring-stone-200' },
]
const statusInfo = (v) => STATUSES.find((s) => s.value === v) || STATUSES[0]

// Bank details + scan-to-pay QR, as they print at the bottom of the PDF
const PaymentPreview = ({ payment, amount, note, name, isStaff }) => {
  const [qr, setQr] = useState(null)
  const show = payment && payment.showOnQuotation !== false
  useEffect(() => {
    let cancelled = false
    if (show) upiQrDataUrl({ upiId: payment.upiId, name, amount, note }, 240).then((u) => { if (!cancelled) setQr(u) }).catch(() => {})
    return () => { cancelled = true }
  }, [show, payment, name, amount, note])

  if (!show || (!payment.upiId && !hasBankDetails(payment))) {
    return (
      <p className='rounded-xl border border-dashed border-stone-200 px-3 py-2 text-xs text-stone-400'>
        {isStaff ? 'No bank / UPI details set by the owner.' : <>Add your bank account and UPI ID in <Link to='/setting' className='font-semibold text-blue-600 hover:underline'>Settings</Link> to print them with a QR code.</>}
      </p>
    )
  }
  const rows = [['A/c Name', payment.accountHolderName || name], ['Bank', payment.bankName], ['A/c No.', payment.accountNumber], ['IFSC', payment.ifsc], ['Branch', payment.branch], ['UPI', payment.upiId]].filter(([, v]) => v)
  return (
    <div className='flex items-center gap-4 rounded-2xl bg-stone-50 p-3 ring-1 ring-inset ring-stone-100'>
      <div className='min-w-0 flex-1'>
        <p className='mb-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500'>Payment Details</p>
        <dl className='grid grid-cols-[70px_1fr] gap-x-2 gap-y-0.5 text-xs'>
          {rows.map(([k, v]) => (
            <div key={k} className='contents'><dt className='text-stone-400'>{k}</dt><dd className='truncate font-semibold text-stone-700'>{v}</dd></div>
          ))}
        </dl>
      </div>
      {qr && (
        <div className='shrink-0 text-center'>
          <img src={qr} alt='UPI QR' className='h-24 w-24 rounded-lg bg-white p-1 shadow-sm' />
          <p className='mt-1 text-[10px] font-semibold text-stone-500'>Scan to pay {rupees(amount)}</p>
        </div>
      )}
    </div>
  )
}

const StatusTag = ({ status }) => {
  const st = statusInfo(status)
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-semibold ring-1 ring-inset ${st.cls}`}>{st.label}</span>
}

// Wider popup than the Leads one: the items table needs the room
const WideModal = ({ title, onClose, children, footer }) => {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className='fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center sm:p-4' onClick={onClose}>
      <div className='flex max-h-[94vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-3xl sm:rounded-3xl' onClick={(e) => e.stopPropagation()}>
        <div className='flex items-center justify-between border-b border-stone-100 px-5 py-4'>
          <h2 className='text-base font-black text-stone-900'>{title}</h2>
          <button type='button' onClick={onClose} className='rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-600'>
            <Icon d={ICON_PATHS.close} className='h-5 w-5' />
          </button>
        </div>
        <div className='flex-1 overflow-y-auto px-5 py-4'>{children}</div>
        {footer && <div className='border-t border-stone-100 px-5 py-3'>{footer}</div>}
      </div>
    </div>
  )
}

const Quotation = () => {
  const navigate = useNavigate()
  const { user } = useAuth()
  const isStaff = user?.type === 'staff'
  const canAdd = !isStaff || Boolean(user?.permissions?.add)
  const canEdit = !isStaff || Boolean(user?.permissions?.edit)
  const canDelete = !isStaff

  const [quotations, setQuotations] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [fy, setFy] = useState('')
  const [page, setPage] = useState(1)
  const [parties, setParties] = useState([])
  const [account, setAccount] = useState(null)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [nextNumber, setNextNumber] = useState('')
  const [saving, setSaving] = useState(false)
  const [view, setView] = useState(null)

  const fetchQuotations = useCallback(async () => {
    try {
      setLoading(true)
      const params = {}
      if (search) params.search = search
      if (status) params.status = status
      if (fy) params.financialYear = fy
      const res = await axios.get(`${API_URL}/api/quotations`, { withCredentials: true, params })
      if (res.data?.success) setQuotations(res.data.data)
    } catch (err) {
      console.error('Error fetching quotations:', err)
      toast.error('Failed to load quotations')
    } finally {
      setLoading(false)
    }
  }, [search, status, fy])

  useEffect(() => {
    const t = setTimeout(fetchQuotations, search ? 250 : 0)
    return () => clearTimeout(t)
  }, [fetchQuotations, search])

  useEffect(() => {
    axios.get(`${API_URL}/api/auth/payment-details`, { withCredentials: true })
      .then((res) => { if (res.data?.success) setAccount(res.data.data) })
      .catch(() => {})
    axios.get(`${API_URL}/api/parties`, { withCredentials: true, params: { all: 'true' } })
      .then((res) => { if (res.data?.success) setParties(res.data.data || []) })
      .catch(() => {})
  }, [])

  useEffect(() => { setPage(1) }, [search, status, fy])
  useEffect(() => {
    document.body.style.overflow = formOpen || view ? 'hidden' : ''
    return () => { document.body.style.overflow = '' }
  }, [formOpen, view])

  // Number the new quotation will get; it changes when the date moves into another financial year
  useEffect(() => {
    if (!formOpen || editing || !form.quotationDate) return
    let cancelled = false
    axios.get(`${API_URL}/api/quotations/next-number`, { withCredentials: true, params: { date: form.quotationDate } })
      .then((res) => { if (!cancelled && res.data?.success) setNextNumber(res.data.data.quotationNumber) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [formOpen, editing, form.quotationDate])

  const totalPages = Math.max(1, Math.ceil(quotations.length / PAGE_SIZE))
  const pageRows = useMemo(() => quotations.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [quotations, page])
  const fyOptions = useMemo(() => {
    const now = fyOf(todayISO())
    const set = new Set([now, ...quotations.map((q) => q.financialYear)])
    if (fy) set.add(fy)
    return [...set].sort().reverse()
  }, [quotations, fy])

  // ---------- Form ----------
  const openAdd = () => {
    setEditing(null)
    setForm(emptyForm())
    setNextNumber('')
    setFormOpen(true)
  }
  const openEdit = (q) => {
    setEditing(q)
    setForm({
      partyId: q.partyId || '', partyName: q.partyName, mobile: q.mobile || '', address: q.address || '',
      // Older quotations kept the vehicle on the item
      vehicleNumber: q.vehicleNumber || q.items.find((it) => it.vehicleNumber)?.vehicleNumber || '',
      quotationDate: q.quotationDate, validUntil: q.validUntil || '', subject: q.subject || '',
      items: q.items.map((it) => ({ description: it.description, qty: String(it.qty), rate: String(it.rate) })),
      discountMode: 'amount', discountInput: q.discount ? String(q.discount) : '', notes: q.notes || '', terms: q.terms || '',
    })
    setView(null)
    setFormOpen(true)
  }
  const closeForm = useCallback(() => setFormOpen(false), [])

  const handleSave = async (thenOpen = false) => {
    if (!form.partyName) return toast.error('Please select a party')
    if (!form.quotationDate) return toast.error('Please enter the quotation date')
    if (!form.items.some((it) => it.description.trim())) return toast.error('Add at least one item')
    if (form.items.some((it) => !it.description.trim() && (it.rate || it.vehicleNumber))) return toast.error('Every item needs a description')
    if (form.mobile && !/^\d{10}$/.test(form.mobile)) return toast.error('Mobile number must be 10 digits')
    const body = { ...form, discount: computeTotals(form).discount }
    setSaving(true)
    try {
      const res = editing
        ? await axios.put(`${API_URL}/api/quotations/${editing._id}`, body, { withCredentials: true })
        : await axios.post(`${API_URL}/api/quotations`, body, { withCredentials: true })
      if (res.data?.success) {
        localStorage.setItem(TERMS_KEY, form.terms)
        const saved = res.data.data
        toast.success(editing ? 'Quotation updated' : `Quotation ${saved.quotationNumber} created`)
        setFormOpen(false)
        fetchQuotations()
        if (thenOpen) setView(saved)
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save quotation')
    } finally {
      setSaving(false)
    }
  }

  // ---------- Actions ----------
  // Business name / address and bank + UPI from Settings (staff get their owner's)
  const business = { ...user, ...(account?.business || {}) }
  const payment = account?.paymentDetails || null
  const makePdf = (q) => buildQuotationPdf(q, business, payment)

  const downloadPdf = async (q) => {
    try {
      (await makePdf(q)).save(quotationFileName(q))
    } catch (err) {
      console.error('PDF error:', err)
      toast.error('Could not create the PDF')
    }
  }
  const printPdf = async (q) => {
    // Open the tab now: browsers block pop-ups opened after waiting
    const tab = window.open('', '_blank')
    try {
      const doc = await makePdf(q)
      doc.autoPrint()
      if (tab) tab.location.href = doc.output('bloburl')
      else window.open(doc.output('bloburl'), '_blank')
    } catch (err) {
      tab?.close()
      console.error('PDF error:', err)
      toast.error('Could not create the PDF')
    }
  }
  // Phones can share the PDF file straight to WhatsApp; elsewhere send a text summary
  const shareWhatsApp = async (q) => {
    const payLines = payment && payment.showOnQuotation !== false
      ? [
          payment.upiId && `UPI: ${payment.upiId}`,
          payment.accountNumber && `A/c: ${payment.accountNumber}${payment.ifsc ? ` · IFSC: ${payment.ifsc}` : ''}${payment.bankName ? ` (${payment.bankName})` : ''}`,
        ].filter(Boolean)
      : []
    const text = `Quotation ${q.quotationNumber}\nDate: ${formatDMY(q.quotationDate)}\nTo: ${q.partyName}${q.vehicleNumber ? `\nVehicle: ${q.vehicleNumber}` : ''}\n\n${q.items.map((it, i) => `${i + 1}. ${it.description}${it.vehicleNumber ? ` (${it.vehicleNumber})` : ''} - ${rupees(it.amount)}`).join('\n')}${q.discount ? `\nDiscount: -${rupees(q.discount)}` : ''}\n*Total: ${rupees(q.totalAmount)}*${q.validUntil ? `\nValid until: ${formatDMY(q.validUntil)}` : ''}${payLines.length ? `\n\n${payLines.join('\n')}` : ''}\n\n- ${business.billName || business.name || ''}`
    try {
      const file = new File([(await makePdf(q)).output('blob')], quotationFileName(q), { type: 'application/pdf' })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: q.quotationNumber, text: `Quotation ${q.quotationNumber}` })
        return
      }
    } catch (err) {
      if (err?.name === 'AbortError') return
    }
    const phone = q.mobile ? `91${q.mobile}` : ''
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer')
  }

  const updateStatus = async (q, value) => {
    try {
      const res = await axios.patch(`${API_URL}/api/quotations/${q._id}/status`, { status: value }, { withCredentials: true })
      if (res.data?.success) {
        toast.success(`Marked ${statusInfo(value).label}`)
        setView((v) => (v && v._id === q._id ? res.data.data : v))
        fetchQuotations()
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update status')
    }
  }

  const handleDelete = async (q) => {
    if (!window.confirm(`Delete quotation ${q.quotationNumber}? Its number will not be used again.`)) return
    try {
      await axios.delete(`${API_URL}/api/quotations/${q._id}`, { withCredentials: true })
      toast.success('Quotation deleted')
      setView(null)
      fetchQuotations()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete quotation')
    }
  }

  const totalValue = quotations.reduce((s, q) => s + (q.totalAmount || 0), 0)
  const acceptedCount = quotations.filter((q) => q.status === 'accepted').length

  return (
    <div className='min-h-screen bg-slate-50' style={{ fontFamily: "'Poppins', sans-serif" }}>
      <main className='w-full space-y-4 px-3 pt-4 pb-10 md:space-y-5 lg:px-8 lg:pt-6'>
        {/* Header */}
        <section className='overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200'>
          <div className='bg-gradient-to-r from-[#1f2a3c] via-[#27374f] to-[#314866] px-4 py-4 text-white md:px-6'>
            <div className='flex flex-wrap items-start justify-between gap-3'>
              <div className='flex items-start gap-3'>
                <button type='button' onClick={() => navigate('/')} className='mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 transition hover:bg-white/20' aria-label='Back to Home'>
                  <Icon d={ICON_PATHS.back} className='h-5 w-5' />
                </button>
                <div>
                  <h1 className='text-lg font-bold md:text-2xl'>Quotations</h1>
                  <p className='text-xs text-slate-300 md:text-sm'>
                    {quotations.length} quotation{quotations.length === 1 ? '' : 's'} · {rupees(totalValue)} · {acceptedCount} accepted
                  </p>
                </div>
              </div>
              {canAdd && (
                <button type='button' onClick={openAdd} className='inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-900 shadow-md transition hover:bg-blue-50'>
                  <Icon d={ICON_PATHS.plus} strokeWidth={2.5} />
                  New Quotation
                </button>
              )}
            </div>
          </div>
          <div className='p-3 md:p-5'>
            <div className='flex flex-col gap-2 rounded-xl border-2 border-blue-200 bg-gradient-to-r from-blue-50 to-sky-50 p-3 sm:flex-row'>
              <label className='relative block flex-1'>
                <span className='pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-slate-400'>
                  <Icon d={ICON_PATHS.search} className='h-5 w-5' />
                </span>
                <input
                  type='search'
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder='Search quotation no., party, mobile or vehicle'
                  className='w-full rounded-lg border border-slate-300 bg-white py-3 pl-11 pr-3 text-[15px] font-medium text-slate-800 outline-none placeholder:text-sm placeholder:font-normal placeholder:text-slate-400 focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10'
                />
              </label>
              <div className='flex gap-2'>
                <select value={fy} onChange={(e) => setFy(e.target.value)} className='flex-1 rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm text-slate-800 outline-none focus:border-blue-600 sm:w-40 sm:flex-none'>
                  <option value=''>All years</option>
                  {fyOptions.map((y) => <option key={y} value={y}>FY {y}</option>)}
                </select>
                <select value={status} onChange={(e) => setStatus(e.target.value)} className='flex-1 rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm text-slate-800 outline-none focus:border-blue-600 sm:w-36 sm:flex-none'>
                  <option value=''>All status</option>
                  {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* List */}
        <section className='md:rounded-2xl md:bg-white md:shadow-sm md:ring-1 md:ring-slate-200'>
          {loading && quotations.length === 0 ? (
            <div className='flex flex-col items-center gap-3 rounded-2xl bg-white py-20 ring-1 ring-slate-200 md:ring-0'>
              <div className='h-9 w-9 animate-spin rounded-full border-4 border-blue-600 border-r-transparent' />
              <p className='text-sm text-slate-400'>Loading…</p>
            </div>
          ) : quotations.length === 0 ? (
            <div className='flex flex-col items-center gap-2 rounded-2xl bg-white px-6 py-20 text-center ring-1 ring-slate-200 md:ring-0'>
              <span className='flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-blue-500'><Icon d={ICON_PATHS.edit} className='h-7 w-7' /></span>
              <p className='font-semibold text-slate-800'>{search || status || fy ? 'No quotation matches' : 'No quotations yet'}</p>
              <p className='text-sm text-slate-500'>Pick a party, add the work and rates, and share the PDF.</p>
              {canAdd && <button type='button' onClick={openAdd} className='mt-2 rounded-lg bg-gradient-to-r from-blue-700 to-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-md'>+ New Quotation</button>}
            </div>
          ) : (
            <>
              <div className='hidden md:block'>
                <table className='w-full text-left'>
                  <thead>
                    <tr className='bg-gradient-to-r from-slate-50 to-blue-50 text-xs font-semibold uppercase tracking-wide text-slate-500 [&>th:first-child]:rounded-tl-2xl [&>th:last-child]:rounded-tr-2xl'>
                      <th className='py-3 pl-6 pr-3'>Quotation No.</th>
                      <th className='px-3 py-3'>Date</th>
                      <th className='px-3 py-3'>Party</th>
                      <th className='px-3 py-3'>Work</th>
                      <th className='px-3 py-3 text-right'>Amount</th>
                      <th className='px-3 py-3'>Status</th>
                      <th className='px-4 py-3' />
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-slate-100'>
                    {pageRows.map((q) => (
                      <tr key={q._id} onClick={() => setView(q)} className='cursor-pointer transition hover:bg-blue-50/40'>
                        <td className='whitespace-nowrap py-3.5 pl-6 pr-3 font-mono text-sm font-bold text-blue-700'>{q.quotationNumber}</td>
                        <td className='whitespace-nowrap px-3 py-3.5 text-sm text-slate-600'>{formatDMY(q.quotationDate)}</td>
                        <td className='px-3 py-3.5'>
                          <p className='max-w-[200px] truncate text-sm font-semibold text-slate-800'>{q.partyName}</p>
                          <p className='text-xs text-slate-500'>{q.mobile}</p>
                          {q.vehicleNumber && <span className='mt-1 inline-block rounded-md border-2 border-slate-800 bg-amber-300 px-1.5 font-mono text-[11px] font-bold tracking-wider text-slate-900'>{q.vehicleNumber}</span>}
                        </td>
                        <td className='px-3 py-3.5'>
                          <p className='max-w-[240px] truncate text-xs text-slate-600'>{q.subject || q.items.map((it) => it.description).join(', ')}</p>
                          <p className='text-[11px] text-slate-400'>{q.items.length} item{q.items.length === 1 ? '' : 's'}</p>
                        </td>
                        <td className='whitespace-nowrap px-3 py-3.5 text-right text-sm font-bold text-slate-800'>{rupees(q.totalAmount)}</td>
                        <td className='px-3 py-3.5'><StatusTag status={q.status} /></td>
                        <td className='px-4 py-3.5' onClick={(e) => e.stopPropagation()}>
                          <div className='flex items-center justify-end gap-1'>
                            <button type='button' onClick={() => setView(q)} className='rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700'>View</button>
                            <button type='button' onClick={() => downloadPdf(q)} className='rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700'>PDF</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className='space-y-3 md:hidden'>
                {pageRows.map((q) => (
                  <li key={q._id} className='rounded-xl border border-slate-200 bg-white shadow-sm'>
                    <button type='button' onClick={() => setView(q)} className='block w-full rounded-t-xl p-3.5 text-left active:bg-slate-50'>
                      <span className='flex items-start justify-between gap-2'>
                        <span className='min-w-0'>
                          <span className='block font-mono text-xs font-bold text-blue-700'>{q.quotationNumber}</span>
                          <span className='block truncate text-[15px] font-semibold text-slate-900'>{q.partyName}</span>
                          <span className='block text-xs text-slate-500'>{formatDMY(q.quotationDate)}{q.vehicleNumber ? ` · ${q.vehicleNumber}` : ''} · {q.items.length} item{q.items.length === 1 ? '' : 's'}</span>
                        </span>
                        <span className='text-right'>
                          <span className='block text-base font-bold text-slate-900'>{rupees(q.totalAmount)}</span>
                          <StatusTag status={q.status} />
                        </span>
                      </span>
                    </button>
                    <div className='flex items-center justify-end gap-1.5 rounded-b-xl border-t border-slate-100 bg-slate-50/60 px-2 py-1.5'>
                      <button type='button' onClick={() => shareWhatsApp(q)} className='rounded-lg px-2.5 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-50'>WhatsApp</button>
                      <button type='button' onClick={() => downloadPdf(q)} className='rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white'>PDF</button>
                    </div>
                  </li>
                ))}
              </ul>

              <div className='mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white px-4 py-3 ring-1 ring-slate-200 md:mt-0 md:rounded-none md:rounded-b-2xl md:border-t md:border-slate-100 md:bg-gray-50 md:px-6 md:ring-0'>
                <p className='text-xs text-slate-500'>Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, quotations.length)} of {quotations.length}</p>
                {totalPages > 1 && (
                  <div className='flex items-center gap-1.5'>
                    <button type='button' disabled={page === 1} onClick={() => setPage((p) => p - 1)} className='rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600 disabled:opacity-40'>Prev</button>
                    <span className='px-2 text-sm font-semibold text-slate-700'>{page} / {totalPages}</span>
                    <button type='button' disabled={page === totalPages} onClick={() => setPage((p) => p + 1)} className='rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600 disabled:opacity-40'>Next</button>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </main>

      {/* ---------- New / edit ---------- */}
      {formOpen && (
        <QuotationForm
          form={form}
          setForm={setForm}
          editing={editing}
          nextNumber={nextNumber}
          parties={parties}
          saving={saving}
          onSave={handleSave}
          onClose={closeForm}
        />
      )}

      {/* ---------- View ---------- */}
      {view && (
        <WideModal
          title={view.quotationNumber}
          onClose={() => setView(null)}
          footer={
            <div className='flex flex-wrap gap-2'>
              <button type='button' onClick={() => downloadPdf(view)} className='flex-1 rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white hover:bg-blue-700'>Download PDF</button>
              <button type='button' onClick={() => printPdf(view)} className='flex-1 rounded-xl bg-stone-900 py-2.5 text-sm font-bold text-white hover:bg-stone-800'>Print</button>
              <button type='button' onClick={() => shareWhatsApp(view)} className='flex-1 rounded-xl bg-green-600 py-2.5 text-sm font-bold text-white hover:bg-green-700'>WhatsApp</button>
            </div>
          }
        >
          <div className='space-y-4'>
            <div className='flex flex-wrap items-start justify-between gap-3'>
              <div>
                <p className='text-[11px] font-bold uppercase tracking-wider text-stone-400'>Quotation to</p>
                <h3 className='text-lg font-black text-stone-900'>{view.partyName}</h3>
                {view.address && <p className='text-xs text-stone-500'>{view.address}</p>}
                {view.mobile && <p className='text-xs text-stone-500'>Mobile: {view.mobile}</p>}
              </div>
              <div className='text-right text-sm'>
                <p className='font-mono font-bold text-blue-700'>{view.quotationNumber}</p>
                <p className='text-stone-600'>Date: {formatDMY(view.quotationDate)}</p>
                {view.vehicleNumber && <p className='text-stone-600'>Vehicle: <span className='rounded bg-amber-100 px-1 font-mono font-bold'>{view.vehicleNumber}</span></p>}
                {view.validUntil && <p className='text-stone-600'>Valid until: {formatDMY(view.validUntil)}</p>}
                <div className='mt-1'><StatusTag status={view.status} /></div>
              </div>
            </div>
            {view.subject && <p className='text-sm'><span className='font-semibold'>Subject:</span> {view.subject}</p>}

            <div className='overflow-x-auto rounded-xl ring-1 ring-stone-200'>
              <table className='w-full text-left text-sm'>
                <thead className='bg-stone-50 text-[11px] font-bold uppercase tracking-wider text-stone-500'>
                  <tr><th className='px-3 py-2'>#</th><th className='px-3 py-2'>Description</th><th className='px-3 py-2'>Qty</th><th className='px-3 py-2 text-right'>Rate</th><th className='px-3 py-2 text-right'>Amount</th></tr>
                </thead>
                <tbody className='divide-y divide-stone-100'>
                  {view.items.map((it, i) => (
                    <tr key={i}>
                      <td className='px-3 py-2 text-stone-400'>{i + 1}</td>
                      <td className='px-3 py-2'>{it.description}{it.vehicleNumber && <span className='ml-1.5 rounded bg-amber-100 px-1 font-mono text-[11px] font-bold'>{it.vehicleNumber}</span>}</td>
                      <td className='px-3 py-2'>{it.qty}</td>
                      <td className='px-3 py-2 text-right'>{rupees(it.rate)}</td>
                      <td className='px-3 py-2 text-right font-semibold'>{rupees(it.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className='ml-auto max-w-xs space-y-1 text-sm'>
              <div className='flex justify-between'><span className='text-stone-500'>Sub Total</span><span>{rupees(view.subTotal)}</span></div>
              {view.discount > 0 && <div className='flex justify-between'><span className='text-stone-500'>Discount</span><span>-{rupees(view.discount)}</span></div>}
              <div className='flex justify-between border-t border-stone-200 pt-1 text-base'><span className='font-bold'>Total</span><span className='font-black text-blue-700'>{rupees(view.totalAmount)}</span></div>
              <p className='text-[11px] italic text-stone-400'>{amountInWords(view.totalAmount)}</p>
            </div>
            {view.notes && <div className='rounded-xl bg-amber-50/60 px-3 py-2 text-sm text-stone-700 ring-1 ring-inset ring-amber-100 whitespace-pre-line'>{view.notes}</div>}
            {view.terms && <div className='text-xs text-stone-500 whitespace-pre-line'><p className='mb-1 font-bold text-stone-600'>Terms &amp; Conditions</p>{view.terms}</div>}
            <PaymentPreview payment={payment} amount={view.totalAmount} note={view.quotationNumber} name={payment?.accountHolderName || business.billName || business.name} isStaff={isStaff} />

            {canEdit && (
              <div className='flex flex-wrap items-center gap-1.5 rounded-2xl bg-stone-50 p-3'>
                <span className='mr-1 text-[11px] font-bold uppercase tracking-wider text-stone-500'>Status</span>
                {STATUSES.map((s) => (
                  <button key={s.value} type='button' disabled={view.status === s.value} onClick={() => updateStatus(view, s.value)} className={`rounded-full px-3 py-1.5 text-xs font-bold ring-1 ring-inset ${view.status === s.value ? `${s.cls} ring-2` : 'bg-white text-stone-500 ring-stone-200 hover:text-stone-800'}`}>
                    {view.status === s.value && '✓ '}{s.label}
                  </button>
                ))}
              </div>
            )}
            <div className='flex gap-2'>
              {canEdit && <button type='button' onClick={() => openEdit(view)} className='flex-1 rounded-xl bg-stone-100 py-2 text-sm font-bold text-stone-700 hover:bg-violet-50 hover:text-violet-700'>Edit</button>}
              {canDelete && <button type='button' onClick={() => handleDelete(view)} className='flex-1 rounded-xl py-2 text-sm font-bold text-stone-400 hover:bg-rose-50 hover:text-rose-600'>Delete</button>}
            </div>
          </div>
        </WideModal>
      )}
    </div>
  )
}

export default Quotation
