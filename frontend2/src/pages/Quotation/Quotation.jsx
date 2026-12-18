import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import { toast } from 'react-toastify'
import { useAuth } from '../../context/AuthContext'
import { Icon } from '../Leads/LeadUI'
import { API_URL, ICON_PATHS, todayISO } from '../Leads/leadUtils'
import { amountInWords, buildQuotationPdf, formatDMY, quotationFileName } from './quotationPdf'
import QuotationForm from './QuotationForm'
import { CalendarDays, ChartColumn, ChevronDown, Plus, Search } from 'lucide-react'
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

// ---- Reference design: blue header band with waves, light-blue page, layered blue waves at the bottom ----
const QuoteIcon = ({ className }) => (
  <svg aria-hidden='true' viewBox='0 0 48 48' className={className} fill='none'>
    <path d='M13 6h15l9 9v22a4 4 0 0 1-4 4H13a4 4 0 0 1-4-4V10a4 4 0 0 1 4-4z' stroke='currentColor' strokeWidth='3' strokeLinejoin='round' />
    <path d='M28 6v9h9' stroke='currentColor' strokeWidth='3' strokeLinejoin='round' />
    <path d='M15 20h10M15 26h12M15 32h7' stroke='currentColor' strokeWidth='3' strokeLinecap='round' />
    <circle cx='35' cy='35' r='8.5' fill='#3b82f6' stroke='#ffffff' strokeWidth='2.5' />
    <path d='M32 31.5h6M32 34h6M33.5 31.5c2.6 0 2.6 4.6 0 4.6H32l4 3.6' stroke='#ffffff' strokeWidth='1.6' strokeLinecap='round' strokeLinejoin='round' />
  </svg>
)

const HeaderWaves = () => (
  <svg aria-hidden='true' viewBox='0 0 1000 140' preserveAspectRatio='none' className='pointer-events-none absolute inset-0 h-full w-full'>
    <path d='M380 140 C 520 125, 600 60, 720 40 S 900 20, 1000 0 L1000 140 Z' fill='#2f7ae8' fillOpacity='0.45' />
    <path d='M560 140 C 660 120, 730 80, 820 70 S 950 50, 1000 40 L1000 140 Z' fill='#4b93f2' fillOpacity='0.45' />
    <path d='M690 140 C 760 125, 830 105, 900 100 S 980 90, 1000 86 L1000 140 Z' fill='#64a4f7' fillOpacity='0.4' />
    <path d='M600 0 C 680 30, 740 55, 830 45 S 950 10, 1000 0 Z' fill='#1f63d6' fillOpacity='0.55' />
    <path d='M0 0 C 70 35, 150 50, 260 28 L260 0 Z' fill='#1a52c0' fillOpacity='0.35' />
  </svg>
)

const QuoteBackdrop = () => (
  <div aria-hidden='true' className='pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-gradient-to-b from-[#eaf2fe] via-[#f3f7fe] to-[#f6f9ff]'>
    <svg className='absolute right-0 top-0 h-[240px] w-[60%] min-w-[420px]' viewBox='0 0 1000 240' preserveAspectRatio='none'>
      <path d='M300 0 C 520 90, 760 120, 1000 70 L1000 0 Z' fill='#dce8fc' fillOpacity='0.7' />
      <path d='M620 0 C 740 60, 860 80, 1000 40 L1000 0 Z' fill='#cddff9' fillOpacity='0.7' />
    </svg>
  </div>
)

const QuoteBottomWaves = () => (
  <div aria-hidden='true' className='pointer-events-none sticky bottom-0 -z-10 -mt-[120px] h-[120px] w-full sm:-mt-[150px] sm:h-[150px]'>
    <svg className='h-full w-full' viewBox='0 0 1600 150' preserveAspectRatio='none'>
      <path d='M0 40 C 260 20, 520 90, 820 100 S 1340 70, 1600 30 L1600 150 L0 150 Z' fill='#d6e5fb' />
      <path d='M0 70 C 180 50, 340 80, 520 120 S 760 150, 820 150 L0 150 Z' fill='#9fc1f3' />
      <path d='M0 105 C 160 85, 300 110, 460 150 L0 150 Z' fill='#4f8fec' />
      <path d='M0 128 C 120 115, 230 130, 330 150 L0 150 Z' fill='#2f74e0' />
      <path d='M1600 55 C 1450 70, 1300 120, 1160 150 L1600 150 Z' fill='#a8c6f4' />
      <path d='M1600 90 C 1480 100, 1380 130, 1290 150 L1600 150 Z' fill='#4b8cec' />
      <path d='M1600 120 C 1520 125, 1450 140, 1400 150 L1600 150 Z' fill='#2a6fdc' />
    </svg>
  </div>
)

// Quotation sheet with a rupee coin, on a soft platform (empty state)
const EmptyQuoteArt = () => (
  <svg aria-hidden='true' viewBox='0 0 380 190' className='h-[100px] w-[200px] sm:h-[112px] sm:w-[224px]'>
    <ellipse cx='190' cy='150' rx='186' ry='36' fill='#dde8fa' fillOpacity='0.85' />
    <ellipse cx='190' cy='150' rx='112' ry='18' fill='#cddcf6' />
    <circle cx='190' cy='92' r='92' fill='#e9f0fc' />
    <path d='M50 62 l26 14 M38 94 h30' stroke='#3b82f6' strokeWidth='7' strokeLinecap='round' />
    <path d='M330 62 l-26 14 M342 94 h-30' stroke='#3b82f6' strokeWidth='7' strokeLinecap='round' />
    <path d='M138 60 h14 v92 h-8 a10 10 0 0 1-10-10z' fill='#6aa3f2' />
    <rect x='140' y='40' width='104' height='112' rx='10' fill='#ffffff' stroke='#d3e2fa' strokeWidth='2' />
    <rect x='140' y='40' width='104' height='16' rx='8' fill='#3b82f6' />
    <path d='M156 74 h72 M156 92 h72 M156 110 h40' stroke='#2563eb' strokeWidth='7' strokeLinecap='round' />
    <circle cx='240' cy='132' r='32' fill='#0b3aa0' />
    <text x='240' y='145' textAnchor='middle' fontSize='38' fontWeight='700' fill='#ffffff' fontFamily='Arial, sans-serif'>₹</text>
  </svg>
)

const Quotation = () => {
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
      items: q.items.map((it) => ({ description: it.description, vehicleNumber: it.vehicleNumber || '', qty: String(it.qty), rate: String(it.rate) })),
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

  const selectCls = 'h-full w-full cursor-pointer appearance-none rounded-xl border border-[#d3e0f5] bg-white pl-10 pr-9 text-[13.5px] font-medium text-[#0f1b3d] shadow-[0_1px_2px_rgba(15,23,42,0.03),0_8px_20px_-16px_rgba(30,64,175,0.4)] outline-none transition focus:border-[#2563eb] focus:ring-4 focus:ring-[#2563eb]/10'

  return (
    <>
    <div className='relative isolate flex min-h-screen flex-col'>
      <QuoteBackdrop />
      <main className='mx-auto flex w-full max-w-[1400px] flex-1 flex-col gap-3 px-3 pb-20 pt-4 sm:px-5 sm:pb-28 md:pt-4 lg:px-8'>
        {/* Header band */}
        <section className='relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0a3487] via-[#0d43a8] to-[#1352c4] px-4 py-3.5 text-white shadow-[0_14px_28px_-20px_rgba(10,52,135,0.9)] sm:rounded-[18px] sm:px-5 sm:py-4'>
          <HeaderWaves />
          <div className='relative flex flex-wrap items-center justify-between gap-3'>
            <div className='flex min-w-0 items-center gap-3 sm:gap-4'>
              <span className='flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-gradient-to-br from-[#2a74e6] to-[#1456c9] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_8px_18px_-10px_rgba(0,0,0,0.5)] sm:h-[50px] sm:w-[50px] sm:rounded-2xl'>
                <QuoteIcon className='h-6 w-6 sm:h-[30px] sm:w-[30px]' />
              </span>
              <div className='min-w-0'>
                <h1 className='text-[20px] font-bold leading-tight tracking-tight sm:text-[24px]'>Quotations</h1>
                <p className='text-[12.5px] text-white/85 sm:text-[14px]'>
                  {quotations.length} quotation{quotations.length === 1 ? '' : 's'} • {rupees(totalValue)} • {acceptedCount} accepted
                </p>
              </div>
            </div>
            {canAdd && (
              <button type='button' onClick={openAdd} className='inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-white px-4 text-[13.5px] font-semibold text-[#0a3487] shadow-[0_8px_18px_-10px_rgba(0,0,0,0.45)] transition hover:-translate-y-px hover:bg-[#f2f6ff] sm:h-10 sm:w-auto sm:px-5 sm:text-[14px]'>
                <Plus className='h-4 w-4' strokeWidth={2.4} />
                New Quotation
              </button>
            )}
          </div>
        </section>

        {/* Search, year and status */}
        <section className='flex flex-col gap-2.5 md:flex-row'>
          <label className='relative flex h-10 min-w-0 items-center rounded-xl border border-[#d3e0f5] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03),0_8px_20px_-16px_rgba(30,64,175,0.4)] transition focus-within:border-[#2563eb] focus-within:ring-4 focus-within:ring-[#2563eb]/10 sm:h-11 md:flex-1'>
            <Search aria-hidden='true' className='pointer-events-none absolute left-3.5 h-[18px] w-[18px] text-[#0f2a5c]' strokeWidth={2.2} />
            <input
              type='search'
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder='Search quotation no., party, mobile or vehicle'
              aria-label='Search quotation no., party, mobile or vehicle'
              className='h-full w-full min-w-0 rounded-xl bg-transparent pl-10 pr-4 text-[13.5px] text-ink placeholder:text-slate-500 focus:outline-none [&::-webkit-search-cancel-button]:hidden'
            />
          </label>
          <div className='flex gap-2.5'>
            <label className='relative flex h-10 min-w-0 flex-1 items-center sm:h-11 md:w-[200px] md:flex-none'>
              <span className='sr-only'>Financial year</span>
              <CalendarDays aria-hidden='true' className='pointer-events-none absolute left-3.5 h-[18px] w-[18px] text-[#0f2a5c]' />
              <select value={fy} onChange={(e) => setFy(e.target.value)} className={selectCls}>
                <option value=''>All years</option>
                {fyOptions.map((y) => <option key={y} value={y}>FY {y}</option>)}
              </select>
              <ChevronDown aria-hidden='true' className='pointer-events-none absolute right-3.5 h-4 w-4 text-[#0f2a5c]' />
            </label>
            <label className='relative flex h-10 min-w-0 flex-1 items-center sm:h-11 md:w-[200px] md:flex-none'>
              <span className='sr-only'>Status</span>
              <ChartColumn aria-hidden='true' className='pointer-events-none absolute left-3.5 h-[18px] w-[18px] text-[#0f2a5c]' />
              <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls}>
                <option value=''>All status</option>
                {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
              <ChevronDown aria-hidden='true' className='pointer-events-none absolute right-3.5 h-4 w-4 text-[#0f2a5c]' />
            </label>
          </div>
        </section>

        {/* List */}
        <section className={quotations.length ? 'md:overflow-hidden md:rounded-[22px] md:border md:border-[#c9daf4] md:bg-white md:shadow-[0_18px_36px_-26px_rgba(30,64,175,0.5)]' : 'relative flex min-h-[300px] flex-col overflow-hidden rounded-[20px] sm:min-h-[380px] border border-[#c9daf4] bg-white/75 shadow-[0_18px_36px_-26px_rgba(30,64,175,0.5)] backdrop-blur-[2px]'}>
          {loading && quotations.length === 0 ? (
            <div className='flex flex-1 flex-col items-center justify-center gap-3 py-20'>
              <div className='h-9 w-9 animate-spin rounded-full border-4 border-[#2563eb] border-r-transparent' />
              <p className='text-sm text-slate-400'>Loading…</p>
            </div>
          ) : quotations.length === 0 ? (
            <div className='relative flex flex-1 flex-col items-center justify-center px-5 py-7 text-center sm:py-9'>
              <svg aria-hidden='true' viewBox='0 0 1000 400' preserveAspectRatio='none' className='pointer-events-none absolute inset-0 h-full w-full'>
                <path d='M0 120 C 120 60, 220 40, 330 0 L0 0 Z' fill='#edf3fd' fillOpacity='0.7' />
                <path d='M0 400 L0 260 C 120 230, 200 300, 300 400 Z' fill='#ebf2fd' fillOpacity='0.7' />
                <path d='M1000 40 C 900 80, 860 140, 760 150 S 860 260, 1000 230 Z' fill='#edf3fd' fillOpacity='0.7' />
                <path d='M1000 400 L1000 300 C 900 330, 820 380, 760 400 Z' fill='#e8f0fc' fillOpacity='0.75' />
              </svg>
              <div className='relative flex flex-col items-center'>
                <EmptyQuoteArt />
                <p className='mt-2.5 text-[19px] font-bold tracking-tight text-[#0b1f4d] sm:text-[22px]'>{search || status || fy ? 'No quotation matches' : 'No quotations yet'}</p>
                <p className='mt-1 text-[13.5px] text-slate-700 sm:text-[15px]'>Pick a party, add the work and rates, and share the PDF.</p>
                {canAdd && (
                  <button type='button' onClick={openAdd} className='mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#0b45c4] to-[#0a3290] px-6 text-[14px] font-semibold text-white shadow-[0_12px_24px_-14px_rgba(10,50,144,0.9)] transition hover:-translate-y-px hover:from-[#0a3cb0] hover:to-[#082a7a] sm:h-11 sm:px-7 sm:text-[14.5px]'>
                    <Plus className='h-4 w-4' strokeWidth={2.4} />
                    New Quotation
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className='hidden md:block'>
                <table className='w-full text-left'>
                  <thead>
                    <tr className='bg-[#eef2f8] text-xs font-semibold uppercase tracking-wide text-slate-500'>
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
                      <tr key={q._id} onClick={() => setView(q)} className='cursor-pointer transition hover:bg-[#f3f7ff]'>
                        <td className='whitespace-nowrap py-3.5 pl-6 pr-3 font-mono text-sm font-bold text-[#1d4ed8]'>{q.quotationNumber}</td>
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
                            <button type='button' onClick={() => setView(q)} className='rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-[#1d4ed8]'>View</button>
                            <button type='button' onClick={() => downloadPdf(q)} className='rounded-lg bg-gradient-to-r from-[#0b45c4] to-[#0a3290] px-2.5 py-1.5 text-xs font-semibold text-white hover:from-[#0a3cb0] hover:to-[#082a7a]'>PDF</button>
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
                          <span className='block font-mono text-xs font-bold text-[#1d4ed8]'>{q.quotationNumber}</span>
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
                      <button type='button' onClick={() => downloadPdf(q)} className='rounded-lg bg-gradient-to-r from-[#0b45c4] to-[#0a3290] px-2.5 py-1.5 text-xs font-semibold text-white'>PDF</button>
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
      <QuoteBottomWaves />
    </div>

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
    </>
  )
}

export default Quotation
