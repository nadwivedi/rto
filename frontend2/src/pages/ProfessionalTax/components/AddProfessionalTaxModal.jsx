import { useState, useEffect, useRef } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { handleDateBlur, handleSmartDateInput } from '../../../utils/dateFormatter'
import { PERIOD_INVALID, amountInput as amount, normalizeTypedDate, parseDMY, periodEnd, periodLabel } from '../../../utils/taxPeriod'
import { SectionTitle } from '../../../components/FormSection'
import { formInputCls, formLabelCls } from '../../../utils/formStyles'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

const EMPTY_FORM = { date: '', ownerName: '', grnNo: '', dealerTIN: '', totalAmount: '', paidAmount: '', taxFrom: '', taxTo: '', remarks: '' }

const labelCls = formLabelCls
const inputCls = formInputCls

const AddProfessionalTaxModal = ({ isOpen, onClose, onSubmit, initialData, isEditMode = false }) => {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [uploadingDoc, setUploadingDoc] = useState(false)
  const [dateError, setDateError] = useState({ date: '', taxFrom: '', taxTo: '' })
  const [formData, setFormData] = useState(EMPTY_FORM)
  const [professionalTaxDocument, setProfessionalTaxDocument] = useState('')
  const [docPreview, setDocPreview] = useState(null)
  const formRef = useRef(null)

  const total = parseFloat(formData.totalAmount) || 0
  const paid = parseFloat(formData.paidAmount) || 0
  const balance = Math.max(0, total - paid)
  const paidExceedsTotal = paid > total && total > 0
  const period = periodLabel(formData.taxFrom, formData.taxTo)

  useEffect(() => {
    if (!isOpen && !isEditMode) {
      setFormData(EMPTY_FORM)
      setProfessionalTaxDocument('')
      setDocPreview(null)
      setDateError({ date: '', taxFrom: '', taxTo: '' })
    }
  }, [isOpen, isEditMode])

  useEffect(() => {
    if (isOpen && isEditMode && initialData) {
      setFormData({
        date: initialData.date || '',
        ownerName: initialData.ownerName || '',
        grnNo: initialData.grnNo || '',
        dealerTIN: initialData.dealerTIN || '',
        totalAmount: initialData.totalAmount ? String(initialData.totalAmount) : '',
        paidAmount: initialData.paidAmount ? String(initialData.paidAmount) : '',
        taxFrom: initialData.taxFrom || '',
        taxTo: initialData.taxTo || '',
        remarks: initialData.remarks || ''
      })
      if (initialData.professionalTaxDocument) setProfessionalTaxDocument(initialData.professionalTaxDocument)
    }
  }, [isOpen, isEditMode, initialData])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
      // Ctrl+Enter saves, like Add Fitness
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        formRef.current?.requestSubmit()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  const setField = (field) => (e) => setFormData((prev) => ({ ...prev, [field]: e.target.value }))

  const onDateChange = (e) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: handleSmartDateInput(value, prev[name]) }))
    setDateError((prev) => ({ ...prev, [name]: '' }))
  }
  const onDateBlur = (e) => {
    handleDateBlur(e, setFormData)
    const { name, value } = e.target
    setDateError((prev) => ({ ...prev, [name]: value && !parseDMY(normalizeTypedDate(value)) ? 'Enter a valid date (DD-MM-YYYY)' : '' }))
  }

  const setPeriod = (months) => {
    const to = periodEnd(formData.taxFrom, months)
    if (!to) return toast.error('Enter Tax From first')
    setFormData((prev) => ({ ...prev, taxTo: to }))
    setDateError((prev) => ({ ...prev, taxTo: '' }))
  }

  const handleDocUpload = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 12 * 1024 * 1024) return toast.error('File size exceeds 12MB limit')
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)) {
      return toast.error('Only JPG, PNG, WebP, and PDF formats are accepted')
    }
    const reader = new FileReader()
    reader.onload = async (event) => {
      const base64Data = event.target.result
      setDocPreview(base64Data)
      setUploadingDoc(true)
      try {
        const response = await axios.post(`${API_URL}/api/upload/professional-tax-document`,
          { imageData: base64Data, professionalTaxId: initialData?._id || undefined },
          { withCredentials: true }
        )
        if (response.data.success) {
          setProfessionalTaxDocument(response.data.data.path)
          toast.success('Document uploaded successfully')
        }
      } catch {
        toast.error('Failed to upload document')
        setDocPreview(null)
      } finally { setUploadingDoc(false) }
    }
    reader.readAsDataURL(file)
  }

  const handleRemoveDoc = () => {
    setProfessionalTaxDocument('')
    setDocPreview(null)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!formData.taxFrom.trim() || !formData.taxTo.trim()) return toast.error('Professional tax period (from/to) is required')
    if (!parseDMY(formData.taxFrom) || !parseDMY(formData.taxTo)) return toast.error('Enter valid Tax From and Tax To dates (DD-MM-YYYY)')
    if (parseDMY(formData.taxTo) < parseDMY(formData.taxFrom)) return toast.error('Tax To cannot be before Tax From')
    if (paidExceedsTotal) return toast.error('Paid amount cannot exceed total amount')

    setIsSubmitting(true)
    try {
      const payload = {
        date: formData.date,
        ownerName: formData.ownerName,
        grnNo: formData.grnNo,
        dealerTIN: formData.dealerTIN,
        totalAmount: total,
        paidAmount: paid,
        balanceAmount: balance,
        taxFrom: formData.taxFrom,
        taxTo: formData.taxTo,
        professionalTaxDocument: professionalTaxDocument || undefined,
        remarks: formData.remarks
      }
      const response = isEditMode && initialData?._id
        ? await axios.put(`${API_URL}/api/professional-tax/${initialData._id}`, payload, { withCredentials: true })
        : await axios.post(`${API_URL}/api/professional-tax`, payload, { withCredentials: true })

      if (response.data.success) {
        toast.success(response.data.message || `Professional tax record ${isEditMode ? 'updated' : 'created'} successfully`)
        onSubmit && onSubmit()
        onClose()
      } else {
        toast.error(response.data.message || 'Failed to save professional tax record')
      }
    } catch (error) {
      toast.error(error.response?.data?.message || 'Failed to save professional tax record')
    } finally { setIsSubmitting(false) }
  }

  if (!isOpen) return null

  const hasDoc = Boolean(professionalTaxDocument)
  const docUrl = professionalTaxDocument
    ? (professionalTaxDocument.startsWith('http') ? professionalTaxDocument : `${API_URL}${professionalTaxDocument}`)
    : ''
  // New upload: its preview; saved record: the stored image (PDFs show an icon)
  const thumb = docPreview
    ? (docPreview.startsWith('data:image') ? docPreview : null)
    : (docUrl && !/\.pdf($|\?)/i.test(docUrl) ? docUrl : null)

  return (
    <div className='fixed inset-0 bg-black/60 z-[70] flex items-center justify-center p-2 md:p-4'>
      <div className='bg-white rounded-xl md:rounded-2xl shadow-2xl max-w-4xl w-full max-h-[95vh] overflow-hidden flex flex-col'>
        {/* Header */}
        <div className='bg-gradient-to-r from-blue-600 to-indigo-600 p-2 md:p-3 text-white flex-shrink-0'>
          <div className='flex items-center justify-between gap-3'>
            <div className='flex items-center gap-3'>
              <span className='hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-xl ring-1 ring-white/30 sm:flex'>💼</span>
              <div>
                <h2 className='text-lg md:text-2xl font-bold'>{isEditMode ? 'Edit Professional Tax' : 'Add New Professional Tax'}</h2>
                <p className='text-blue-100 text-xs md:text-sm mt-1'>
                  {isEditMode ? 'Update the professional tax record.' : 'Enter the owner, tax period and payment details.'}
                </p>
              </div>
            </div>
            <button type='button' onClick={onClose} className='text-white hover:bg-white/20 rounded-lg p-1.5 md:p-2 transition cursor-pointer' aria-label='Close'>
              <svg className='w-5 h-5 md:w-6 md:h-6' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M6 18L18 6M6 6l12 12' />
              </svg>
            </button>
          </div>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} className='flex flex-col flex-1 overflow-hidden'>
          <div className='flex-1 overflow-y-auto p-3 md:p-6'>
            {/* Section 1: Owner details */}
            <div className='bg-gradient-to-r from-blue-50 to-indigo-50 border-2 border-indigo-200 rounded-xl p-3 md:p-6 mb-4 md:mb-6'>
              <SectionTitle n='1' color='bg-indigo-600'>Owner Details</SectionTitle>
              <div className='grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4'>
                <div>
                  <label className={labelCls}>Date of Work</label>
                  <input type='text' name='date' placeholder='DD-MM-YYYY' inputMode='numeric'
                    value={formData.date} onChange={onDateChange} onBlur={onDateBlur}
                    className={`${inputCls('focus:ring-indigo-500', Boolean(dateError.date))} font-mono`} />
                  {dateError.date && <p className='text-xs mt-1 text-red-600 font-semibold'>{dateError.date}</p>}
                </div>
                <div>
                  <label className={labelCls}>Owner Name</label>
                  <input type='text' placeholder='Owner / firm name' autoFocus={!isEditMode}
                    value={formData.ownerName} onChange={setField('ownerName')}
                    className={`${inputCls('focus:ring-indigo-500')} font-semibold`} />
                </div>
                <div>
                  <label className={labelCls}>GRN No.</label>
                  <input type='text' placeholder='GRN number'
                    value={formData.grnNo} onChange={(e) => setFormData((prev) => ({ ...prev, grnNo: e.target.value.toUpperCase() }))}
                    className={`${inputCls('focus:ring-indigo-500')} font-mono uppercase`} />
                </div>
                <div>
                  <label className={labelCls}>Dealer TIN / PAN</label>
                  <input type='text' placeholder='TIN or PAN'
                    value={formData.dealerTIN} onChange={(e) => setFormData((prev) => ({ ...prev, dealerTIN: e.target.value.toUpperCase() }))}
                    className={`${inputCls('focus:ring-indigo-500')} font-mono uppercase`} />
                </div>
              </div>
            </div>

            {/* Section 2: Tax period */}
            <div className='bg-gradient-to-r from-emerald-50 to-teal-50 border-2 border-emerald-200 rounded-xl p-3 md:p-6 mb-4 md:mb-6'>
              <SectionTitle n='2' color='bg-emerald-600'
                right={period && (
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${period === PERIOD_INVALID ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>{period}</span>
                )}
              >
                Tax Period
              </SectionTitle>
              <div className='grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4'>
                <div>
                  <label className={labelCls}>Tax From <span className='text-red-500'>*</span></label>
                  <input type='text' name='taxFrom' placeholder='DD-MM-YYYY' inputMode='numeric'
                    value={formData.taxFrom} onChange={onDateChange} onBlur={onDateBlur}
                    className={`${inputCls('focus:ring-emerald-500', Boolean(dateError.taxFrom))} font-mono font-semibold`} />
                  {dateError.taxFrom && <p className='text-xs mt-1 text-red-600 font-semibold'>{dateError.taxFrom}</p>}
                </div>
                <div>
                  <label className={labelCls}>Tax To <span className='text-red-500'>*</span></label>
                  <input type='text' name='taxTo' placeholder='DD-MM-YYYY' inputMode='numeric'
                    value={formData.taxTo} onChange={onDateChange} onBlur={onDateBlur}
                    className={`${inputCls('focus:ring-emerald-500', Boolean(dateError.taxTo))} font-mono font-semibold`} />
                  {dateError.taxTo && <p className='text-xs mt-1 text-red-600 font-semibold'>{dateError.taxTo}</p>}
                  <div className='mt-2 flex flex-wrap gap-1.5'>
                    {[['+6 months', 6], ['+1 year', 12], ['+2 years', 24]].map(([label, months]) => (
                      <button key={label} type='button' tabIndex={-1} onClick={() => setPeriod(months)}
                        className='rounded-full bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200 transition hover:bg-emerald-600 hover:text-white'>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 3: Payment */}
            <div className='bg-gradient-to-r from-purple-50 to-pink-50 border-2 border-purple-200 rounded-xl p-3 md:p-6 mb-4 md:mb-6'>
              <SectionTitle n='3' color='bg-purple-600'>Payment Information</SectionTitle>
              <div className='grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4'>
                <div>
                  <label className={labelCls}>Total Amount (₹) <span className='text-red-500'>*</span></label>
                  <input type='text' inputMode='decimal' placeholder='0'
                    value={formData.totalAmount} onChange={(e) => setFormData((prev) => ({ ...prev, totalAmount: amount(e.target.value) }))}
                    onFocus={(e) => e.target.select()}
                    className={`${inputCls('focus:ring-purple-500')} font-semibold`} />
                </div>
                <div>
                  <label className={labelCls}>Paid (₹)</label>
                  <div className='flex gap-1.5'>
                    <input type='text' inputMode='decimal' placeholder='0'
                      value={formData.paidAmount} onChange={(e) => setFormData((prev) => ({ ...prev, paidAmount: amount(e.target.value) }))}
                      onFocus={(e) => e.target.select()}
                      className={`${inputCls('focus:ring-purple-500', paidExceedsTotal)} font-semibold`} />
                    {total > 0 && paid !== total && (
                      <button type='button' tabIndex={-1} onClick={() => setFormData((prev) => ({ ...prev, paidAmount: String(total) }))}
                        className='shrink-0 rounded-lg bg-white px-2.5 text-xs font-semibold text-purple-700 ring-1 ring-purple-200 hover:bg-purple-600 hover:text-white'>
                        Full
                      </button>
                    )}
                  </div>
                  {paidExceedsTotal && <p className='text-xs mt-1 text-red-600 font-semibold'>Paid amount cannot exceed total!</p>}
                </div>
                <div>
                  <label className={labelCls}>Balance (₹) <span className='text-xs text-gray-500'>(Auto)</span></label>
                  <div className={`w-full px-3 py-2 border rounded-lg font-bold ${balance > 0 ? 'border-orange-200 bg-orange-50 text-orange-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>
                    ₹{balance.toLocaleString('en-IN')}
                    {total > 0 && <span className='ml-2 text-xs font-semibold'>{balance > 0 ? 'pending' : 'fully paid'}</span>}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 4: Document + remarks */}
            <div className='bg-gradient-to-r from-sky-50 to-blue-50 border-2 border-sky-200 rounded-xl p-3 md:p-6'>
              <SectionTitle n='4' color='bg-sky-600'>Document &amp; Remarks</SectionTitle>
              <div className='grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4'>
                <div>
                  <label className={labelCls}>Professional Tax Document</label>
                  {!hasDoc && !uploadingDoc ? (
                    <label className='flex h-[104px] cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-sky-300 bg-white text-sky-700 transition hover:border-sky-500 hover:bg-sky-50'>
                      <svg className='w-7 h-7' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12' />
                      </svg>
                      <span className='text-sm font-semibold'>Click to upload</span>
                      <span className='text-[11px] text-gray-400'>JPG, PNG, WebP or PDF · max 12MB</span>
                      <input type='file' accept='image/*,application/pdf' onChange={handleDocUpload} className='hidden' />
                    </label>
                  ) : (
                    <div className='flex h-[104px] items-center gap-3 rounded-xl border-2 border-sky-200 bg-white p-2'>
                      <div className='flex h-full w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-50'>
                        {thumb ? (
                          <img src={thumb} alt='Document preview' className='h-full w-full object-contain' />
                        ) : (
                          <svg className='w-9 h-9 text-red-500' fill='currentColor' viewBox='0 0 20 20'>
                            <path fillRule='evenodd' d='M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z' clipRule='evenodd' />
                          </svg>
                        )}
                      </div>
                      <div className='min-w-0 flex-1'>
                        {uploadingDoc ? (
                          <p className='flex items-center gap-2 text-sm font-semibold text-sky-700'>
                            <svg className='h-4 w-4 animate-spin' fill='none' viewBox='0 0 24 24'><circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4' /><path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z' /></svg>
                            Uploading…
                          </p>
                        ) : (
                          <>
                            <p className='flex items-center gap-1.5 text-sm font-semibold text-green-700'>
                              <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M5 13l4 4L19 7' /></svg>
                              Document uploaded
                            </p>
                            <div className='mt-2 flex gap-2'>
                              {professionalTaxDocument && (
                                <a href={docUrl} target='_blank' rel='noopener noreferrer' className='rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100'>View</a>
                              )}
                              <label className='cursor-pointer rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-200'>
                                Replace
                                <input type='file' accept='image/*,application/pdf' onChange={handleDocUpload} className='hidden' />
                              </label>
                              <button type='button' onClick={handleRemoveDoc} className='rounded-lg px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50'>Remove</button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <label className={labelCls}>Remarks</label>
                  <textarea placeholder='Additional notes...' rows={4}
                    value={formData.remarks} onChange={setField('remarks')}
                    className={`${inputCls('focus:ring-sky-500')} h-[104px] resize-none`} />
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className='border-t border-gray-200 p-3 md:p-4 bg-gray-50 flex flex-col md:flex-row justify-between items-center gap-3 flex-shrink-0'>
            <div className='text-xs md:text-sm text-gray-600'>
              <kbd className='px-2 py-1 bg-gray-200 rounded text-xs font-mono'>Ctrl+Enter</kbd> to submit quickly
            </div>
            <div className='flex gap-2 md:gap-3 w-full md:w-auto'>
              <button type='button' onClick={onClose}
                className='flex-1 md:flex-none px-4 md:px-6 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 font-semibold transition cursor-pointer'>
                Cancel
              </button>
              <button type='submit' disabled={isSubmitting || uploadingDoc}
                className='flex-1 md:flex-none px-6 md:px-8 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-lg hover:shadow-lg font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed'>
                {isSubmitting ? (
                  <>
                    <svg className='animate-spin h-5 w-5 text-white' fill='none' viewBox='0 0 24 24'>
                      <circle className='opacity-25' cx='12' cy='12' r='10' stroke='currentColor' strokeWidth='4' />
                      <path className='opacity-75' fill='currentColor' d='M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z' />
                    </svg>
                    Saving...
                  </>
                ) : (
                  <>
                    <svg className='w-4 h-4 md:w-5 md:h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                      <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M5 13l4 4L19 7' />
                    </svg>
                    {isEditMode ? 'Update Professional Tax' : 'Add Professional Tax'}
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

export default AddProfessionalTaxModal
