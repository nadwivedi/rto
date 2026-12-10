import { useEffect, useState } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { IFSC_RE, UPI_RE, upiQrDataUrl } from '../../utils/upi'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'
const EMPTY = { accountHolderName: '', bankName: '', accountNumber: '', ifsc: '', branch: '', upiId: '', showOnQuotation: true }
const input = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-800 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15'
const label = 'mb-1 block text-xs font-semibold text-gray-600'

// Bank account and UPI ID printed on quotations; a valid UPI ID also prints as a scan-to-pay QR code.
const PaymentDetails = () => {
  const [form, setForm] = useState(EMPTY)
  const [business, setBusiness] = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [qr, setQr] = useState(null)

  useEffect(() => {
    axios.get(`${API_URL}/api/auth/payment-details`, { withCredentials: true })
      .then((res) => {
        if (res.data?.success) {
          setForm({ ...EMPTY, ...res.data.data.paymentDetails })
          setBusiness(res.data.data.business || {})
        }
      })
      .catch(() => toast.error('Failed to load payment details'))
      .finally(() => setLoading(false))
  }, [])

  const payeeName = form.accountHolderName || business.billName || business.name || ''
  const upiValid = UPI_RE.test(form.upiId)
  useEffect(() => {
    let cancelled = false
    upiQrDataUrl({ upiId: form.upiId, name: payeeName }, 300).then((url) => { if (!cancelled) setQr(url) }).catch(() => setQr(null))
    return () => { cancelled = true }
  }, [form.upiId, payeeName])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const handleSave = async () => {
    if (form.upiId && !upiValid) return toast.error('UPI ID looks wrong (e.g. name@okaxis)')
    if (form.ifsc && !IFSC_RE.test(form.ifsc)) return toast.error('IFSC code looks wrong (e.g. SBIN0001234)')
    if (form.accountNumber && !/^\d{6,18}$/.test(form.accountNumber)) return toast.error('Account number must be 6 to 18 digits')
    setSaving(true)
    try {
      const res = await axios.put(`${API_URL}/api/auth/payment-details`, form, { withCredentials: true })
      if (res.data?.success) {
        setForm({ ...EMPTY, ...res.data.data.paymentDetails })
        toast.success('Payment details saved')
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save payment details')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className='bg-white rounded-xl p-6 shadow-lg border border-gray-200'>
      <div className='flex items-center gap-3 mb-1'>
        <div className='w-10 h-10 bg-gradient-to-br from-indigo-500 to-blue-600 rounded-lg flex items-center justify-center text-white text-xl'>🏦</div>
        <div>
          <h2 className='text-lg font-bold text-gray-800'>Bank &amp; UPI Details</h2>
          <p className='text-xs text-gray-500'>Printed at the bottom of your quotations. A UPI ID also prints a scan-to-pay QR code.</p>
        </div>
      </div>

      {loading ? (
        <div className='py-10 text-center text-sm text-gray-400'>Loading…</div>
      ) : (
        <div className='mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]'>
          <div className='space-y-4'>
            <div>
              <label className={label}>UPI ID</label>
              <input className={input} value={form.upiId} onChange={(e) => setForm((f) => ({ ...f, upiId: e.target.value.trim() }))} placeholder='e.g. 9876543210@ybl or name@okaxis' autoCapitalize='off' />
              {form.upiId && !upiValid && <p className='mt-1 text-xs text-rose-600'>This does not look like a UPI ID</p>}
            </div>
            <div className='rounded-xl border border-gray-200 bg-gray-50/60 p-4'>
              <p className='mb-3 text-xs font-bold uppercase tracking-wider text-gray-500'>Bank Account</p>
              <div className='grid gap-3 sm:grid-cols-2'>
                <div className='sm:col-span-2'>
                  <label className={label}>Account Holder Name</label>
                  <input className={input} value={form.accountHolderName} onChange={set('accountHolderName')} placeholder='As in the bank' />
                </div>
                <div>
                  <label className={label}>Bank Name</label>
                  <input className={input} value={form.bankName} onChange={set('bankName')} placeholder='e.g. State Bank of India' />
                </div>
                <div>
                  <label className={label}>Account Number</label>
                  <input className={`${input} font-mono`} value={form.accountNumber} onChange={(e) => setForm((f) => ({ ...f, accountNumber: e.target.value.replace(/\D/g, '').slice(0, 18) }))} placeholder='Account number' inputMode='numeric' />
                </div>
                <div>
                  <label className={label}>IFSC Code</label>
                  <input className={`${input} font-mono uppercase`} value={form.ifsc} onChange={(e) => setForm((f) => ({ ...f, ifsc: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11) }))} placeholder='e.g. SBIN0001234' />
                  {form.ifsc && !IFSC_RE.test(form.ifsc) && <p className='mt-1 text-xs text-rose-600'>IFSC is 11 characters, e.g. SBIN0001234</p>}
                </div>
                <div>
                  <label className={label}>Branch</label>
                  <input className={input} value={form.branch} onChange={set('branch')} placeholder='Optional' />
                </div>
              </div>
            </div>
            <label className='flex cursor-pointer items-center gap-2.5 text-sm text-gray-700'>
              <input type='checkbox' className='h-4 w-4 accent-indigo-600' checked={form.showOnQuotation} onChange={(e) => setForm((f) => ({ ...f, showOnQuotation: e.target.checked }))} />
              Show these details on quotations
            </label>
            <button type='button' onClick={handleSave} disabled={saving} className='rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-md hover:from-indigo-700 hover:to-blue-700 disabled:opacity-50'>
              {saving ? 'Saving…' : 'Save Payment Details'}
            </button>
          </div>

          {/* Live preview of the QR the quotation will carry */}
          <div className='flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 p-4 text-center'>
            {qr ? (
              <>
                <img src={qr} alt='UPI QR code' className='h-44 w-44 rounded-lg bg-white p-2 shadow-sm' />
                <p className='mt-2 text-sm font-bold text-gray-800'>Scan to pay</p>
                <p className='break-all font-mono text-xs text-gray-600'>{form.upiId}</p>
                {payeeName && <p className='text-xs text-gray-500'>{payeeName}</p>}
                <p className='mt-2 text-[11px] text-gray-400'>On a quotation the QR also fills in the total amount.</p>
              </>
            ) : (
              <>
                <div className='flex h-44 w-44 items-center justify-center rounded-lg bg-white text-4xl text-indigo-200 shadow-sm'>▦</div>
                <p className='mt-2 text-xs text-gray-500'>Enter your UPI ID to see the QR code</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default PaymentDetails
