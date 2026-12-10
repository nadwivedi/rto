import { useEffect, useRef, useState } from 'react'
import { enforceVehicleNumberFormat } from '../../utils/vehicleNoCheck'
import PartyPicker from '../../components/PartyPicker'
import { Icon } from '../Leads/LeadUI'
import { ICON_PATHS, addDays, initials } from '../Leads/leadUtils'
import { amountInWords, formatDMY } from './quotationPdf'
import { EMPTY_ITEM, QUICK_SERVICES, computeTotals, fyOf, itemAmount, numInput, plusDays, rupees } from './quotationUtils'

// Add / edit quotation popup: party, items, dates and totals side by side, with a sticky total bar.
const field = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
const cellInput = 'w-full rounded-md border border-transparent bg-transparent px-2 py-2 text-sm text-slate-800 outline-none transition placeholder:text-slate-300 hover:border-slate-200 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10'
const label = 'mb-1.5 block text-xs font-semibold text-slate-600'

const Section = ({ n, title, hint, tone, children, right }) => (
  <section className='rounded-2xl border border-slate-200 bg-white shadow-sm'>
    <header className='flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3'>
      <div className='flex items-center gap-2.5'>
        <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold text-white ${tone}`}>{n}</span>
        <div>
          <h3 className='text-sm font-bold text-slate-800'>{title}</h3>
          {hint && <p className='text-[11px] text-slate-400'>{hint}</p>}
        </div>
      </div>
      {right}
    </header>
    <div className='p-4'>{children}</div>
  </section>
)

const Chip = ({ active, onClick, children }) => (
  <button
    type='button'
    tabIndex={-1}
    onClick={onClick}
    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-blue-50 hover:text-blue-700'}`}
  >
    {children}
  </button>
)

const QuotationForm = ({ form, setForm, editing, nextNumber, parties, saving, onSave, onClose }) => {
  const [changingParty, setChangingParty] = useState(!form.partyName)
  const [showTerms, setShowTerms] = useState(Boolean(form.notes))
  const itemsRef = useRef(null)
  const { subTotal, discount, total } = computeTotals(form)
  const filledItems = form.items.filter((it) => it.description.trim()).length
  const fy = form.quotationDate ? fyOf(form.quotationDate) : ''
  const fyMoved = editing && fy && fy !== editing.financialYear

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))
  const setItem = (i, key, value) => setForm((f) => ({ ...f, items: f.items.map((it, idx) => (idx === i ? { ...it, [key]: value } : it)) }))
  const focusItem = (i) => setTimeout(() => itemsRef.current?.querySelector(`[data-desc="${i}"]`)?.focus(), 0)
  const addItem = (description = '') => {
    setForm((f) => {
      // A quick service fills the first empty row before adding a new one
      const empty = description ? f.items.findIndex((it) => !it.description.trim() && !it.rate) : -1
      if (empty >= 0) return { ...f, items: f.items.map((it, idx) => (idx === empty ? { ...it, description } : it)) }
      return { ...f, items: [...f.items, { ...EMPTY_ITEM, description }] }
    })
    if (!description) focusItem(form.items.length)
  }
  const removeItem = (i) => setForm((f) => ({ ...f, items: f.items.length > 1 ? f.items.filter((_, idx) => idx !== i) : [{ ...EMPTY_ITEM }] }))
  const duplicateItem = (i) => setForm((f) => ({ ...f, items: [...f.items.slice(0, i + 1), { ...f.items[i] }, ...f.items.slice(i + 1)] }))
  // Enter on the rate of the last row starts a new row
  const onRateKey = (i) => (e) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (i === form.items.length - 1) addItem()
    else focusItem(i + 1)
  }

  const pickParty = (p) => {
    if (!p) return
    setForm((f) => ({ ...f, partyId: p._id, partyName: p.partyName, mobile: p.mobile || '', address: p.address || '' }))
    setChangingParty(false)
  }
  const usedServices = new Set(form.items.map((it) => it.description.trim()))

  return (
    <div className='fixed inset-0 z-[70] flex items-stretch justify-center bg-slate-900/60 backdrop-blur-[2px] sm:items-center sm:p-4' onClick={onClose}>
      <div
        className='flex h-full w-full flex-col overflow-hidden bg-slate-50 shadow-2xl sm:h-[94vh] sm:max-w-6xl sm:rounded-2xl'
        onClick={(e) => e.stopPropagation()}
        role='dialog'
        aria-modal='true'
        style={{ fontFamily: "'Poppins', sans-serif" }}
      >
        {/* Header */}
        <div className='flex shrink-0 items-center justify-between gap-3 bg-gradient-to-r from-[#1f2a3c] via-[#27374f] to-[#314866] px-4 py-3.5 text-white md:px-6'>
          <div className='flex min-w-0 items-center gap-3'>
            <span className='hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 sm:flex'>
              <Icon d={ICON_PATHS.edit} className='h-5 w-5' />
            </span>
            <div className='min-w-0'>
              <h2 className='truncate text-base font-bold md:text-lg'>{editing ? 'Edit Quotation' : 'New Quotation'}</h2>
              <p className='truncate text-[11px] text-slate-300 md:text-xs'>
                {form.partyName ? `For ${form.partyName}${form.vehicleNumber ? ` · ${form.vehicleNumber}` : ''}` : 'Choose a party and vehicle, add the work and rates'}
              </p>
            </div>
          </div>
          <div className='flex shrink-0 items-center gap-2'>
            <div className='rounded-xl bg-white/10 px-3 py-1.5 text-right ring-1 ring-inset ring-white/15'>
              <p className='text-[9px] font-semibold uppercase tracking-wider text-slate-300'>Quotation No.</p>
              <p className='font-mono text-sm font-bold'>{editing ? editing.quotationNumber : nextNumber || '…'}</p>
            </div>
            <button type='button' onClick={onClose} className='rounded-lg p-2 text-white/80 transition hover:bg-white/15 hover:text-white' aria-label='Close'>
              <Icon d={ICON_PATHS.close} className='h-5 w-5' />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className='flex-1 overflow-y-auto'>
          <div className='grid gap-4 p-3 md:p-5 lg:grid-cols-[minmax(0,1fr)_320px]'>
            <div className='min-w-0 space-y-4'>
              {/* 1. Party */}
              <Section n='1' title='Party & Vehicle' hint='Who the quotation is for, and which vehicle' tone='bg-blue-600'
                right={!changingParty && form.partyName && (
                  <button type='button' onClick={() => setChangingParty(true)} className='rounded-lg px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50'>Change</button>
                )}
              >
                {changingParty || !form.partyName ? (
                  <div>
                    <PartyPicker parties={parties} value={null} onPick={pickParty} autoFocus />
                    {form.partyName && (
                      <button type='button' onClick={() => setChangingParty(false)} className='mt-2 text-xs font-semibold text-slate-500 hover:text-slate-700'>
                        Keep {form.partyName}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className='flex flex-col gap-3 sm:flex-row sm:items-start'>
                    <div className='flex min-w-0 flex-1 items-center gap-3 rounded-xl bg-gradient-to-r from-blue-50 to-sky-50 p-3 ring-1 ring-inset ring-blue-100'>
                      <span className='flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white'>{initials(form.partyName)}</span>
                      <div className='min-w-0'>
                        <p className='truncate text-[15px] font-bold text-slate-900'>{form.partyName}</p>
                        <p className='text-xs text-slate-500'>{form.mobile ? `+91 ${form.mobile}` : 'No mobile'}</p>
                      </div>
                    </div>
                    <div className='grid flex-1 grid-cols-1 gap-2 sm:max-w-sm'>
                      <input className={field} value={form.mobile} onChange={(e) => set('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder='Mobile (10 digits)' inputMode='numeric' />
                      <input className={field} value={form.address} onChange={(e) => set('address', e.target.value)} placeholder='Address (printed on the quotation)' />
                    </div>
                  </div>
                )}
                <div className='mt-3 flex flex-col gap-2 rounded-xl border-2 border-dashed border-amber-300 bg-amber-50/60 p-3 sm:flex-row sm:items-center'>
                  <label htmlFor='qt-vehicle' className='shrink-0 text-xs font-bold uppercase tracking-wider text-amber-800 sm:w-28'>Vehicle No.</label>
                  <input
                    id='qt-vehicle'
                    className='w-full rounded-lg border-2 border-slate-800 bg-amber-300 px-3 py-2 text-center font-mono text-lg font-bold uppercase tracking-[0.2em] text-slate-900 outline-none placeholder:font-sans placeholder:text-sm placeholder:font-semibold placeholder:tracking-normal placeholder:text-slate-700/60 focus:ring-4 focus:ring-amber-400/40 sm:max-w-xs'
                    value={form.vehicleNumber}
                    onChange={(e) => set('vehicleNumber', enforceVehicleNumberFormat(form.vehicleNumber, e.target.value))}
                    placeholder='CG04AB1234'
                  />
                  <p className='text-[11px] text-amber-700/80'>Printed on the quotation. Leave empty if it is not for one vehicle.</p>
                </div>
              </Section>

              {/* 2. Items */}
              <Section n='2' title='Items & Services' hint='Enter on the rate adds the next row' tone='bg-amber-500'
                right={<span className='rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600'>{filledItems} item{filledItems === 1 ? '' : 's'}</span>}
              >
                <div className='mb-3 flex flex-wrap gap-1.5'>
                  <span className='mr-1 self-center text-[11px] font-semibold text-slate-400'>Quick add:</span>
                  {QUICK_SERVICES.map((s) => (
                    <Chip key={s} active={usedServices.has(s)} onClick={() => addItem(s)}>+ {s}</Chip>
                  ))}
                </div>

                <div ref={itemsRef} className='overflow-hidden rounded-xl border border-slate-200'>
                  <div className='hidden grid-cols-[36px_minmax(0,1fr)_80px_120px_120px_64px] items-center gap-1 bg-slate-50 px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 md:grid'>
                    <span className='text-center'>#</span><span className='px-2'>Description</span>
                    <span className='px-2'>Qty</span><span className='px-2'>Rate (₹)</span><span className='px-2 text-right'>Amount</span><span />
                  </div>
                  <ul className='divide-y divide-slate-100'>
                    {form.items.map((it, i) => (
                      <li key={i} className='group grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-1 gap-y-1 px-2 py-2 transition hover:bg-blue-50/30 md:grid-cols-[36px_minmax(0,1fr)_80px_120px_120px_64px] md:py-1'>
                        <span className='row-span-3 self-start pt-2 text-center text-xs font-bold text-slate-400 md:row-span-1 md:self-center md:pt-0'>{i + 1}</span>
                        <input data-desc={i} className={`${cellInput} font-medium`} value={it.description} onChange={(e) => setItem(i, 'description', e.target.value)} placeholder='Description of work' />
                        <div className='flex items-center justify-end md:order-last'>
                          <button type='button' tabIndex={-1} onClick={() => duplicateItem(i)} className='rounded-md p-1.5 text-slate-300 transition hover:bg-slate-100 hover:text-slate-600 md:opacity-0 md:group-hover:opacity-100' title='Duplicate row'>
                            <svg className='h-4 w-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z' /></svg>
                          </button>
                          <button type='button' tabIndex={-1} onClick={() => removeItem(i)} className='rounded-md p-1.5 text-slate-300 transition hover:bg-rose-50 hover:text-rose-600' title='Remove row'>
                            <Icon d={ICON_PATHS.close} />
                          </button>
                        </div>
                        <div className='col-span-2 grid grid-cols-[70px_1fr] gap-1 md:contents'>
                          <input className={`${cellInput} text-center`} value={it.qty} onChange={(e) => setItem(i, 'qty', numInput(e.target.value))} placeholder='1' inputMode='decimal' aria-label='Quantity' />
                          <input className={`${cellInput} text-right`} value={it.rate} onChange={(e) => setItem(i, 'rate', numInput(e.target.value))} onKeyDown={onRateKey(i)} placeholder='0' inputMode='decimal' aria-label='Rate' enterKeyHint='next' />
                        </div>
                        <p className='col-span-2 px-2 text-right text-sm font-bold text-slate-800 md:col-span-1'>
                          <span className='mr-1 text-[11px] font-medium text-slate-400 md:hidden'>Amount</span>{rupees(itemAmount(it))}
                        </p>
                      </li>
                    ))}
                  </ul>
                  <button type='button' onClick={() => addItem()} className='flex w-full items-center justify-center gap-1.5 border-t border-dashed border-slate-200 bg-slate-50/60 py-2.5 text-sm font-semibold text-blue-700 transition hover:bg-blue-50'>
                    <Icon d={ICON_PATHS.plus} className='h-4 w-4' />Add item
                  </button>
                </div>
              </Section>

              {/* 3. Notes & terms */}
              <Section n='3' title='Notes & Terms' hint='Printed at the bottom of the quotation' tone='bg-slate-500'
                right={!showTerms && <button type='button' onClick={() => setShowTerms(true)} className='rounded-lg px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50'>+ Add note</button>}
              >
                <div className={`grid gap-3 ${showTerms ? 'md:grid-cols-2' : ''}`}>
                  {showTerms && (
                    <div>
                      <label className={label}>Note for the party</label>
                      <textarea className={`${field} min-h-[110px]`} value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder='e.g. Documents needed: RC, insurance, PUC' />
                    </div>
                  )}
                  <div>
                    <label className={label}>Terms &amp; Conditions <span className='font-normal text-slate-400'>· remembered for next time</span></label>
                    <textarea className={`${field} min-h-[110px]`} value={form.terms} onChange={(e) => set('terms', e.target.value)} />
                  </div>
                </div>
              </Section>
            </div>

            {/* Side: details + summary */}
            <aside className='space-y-4 lg:sticky lg:top-0 lg:self-start'>
              <section className='rounded-2xl border border-slate-200 bg-white p-4 shadow-sm'>
                <h3 className='mb-3 text-sm font-bold text-slate-800'>Details</h3>
                <div className='space-y-3'>
                  <div>
                    <label className={label}>Quotation Date</label>
                    <input type='date' className={field} value={form.quotationDate} onChange={(e) => set('quotationDate', e.target.value)} />
                    {fy && <p className={`mt-1 text-[11px] ${fyMoved ? 'text-amber-600' : 'text-slate-400'}`}>
                      {fyMoved ? `Number stays ${editing.quotationNumber} (FY ${editing.financialYear})` : `Financial year ${fy}`}
                    </p>}
                  </div>
                  <div>
                    <label className={label}>Valid Until</label>
                    <input type='date' className={field} value={form.validUntil} min={form.quotationDate} onChange={(e) => set('validUntil', e.target.value)} />
                    <div className='mt-2 flex flex-wrap gap-1.5'>
                      {[7, 15, 30].map((d) => {
                        const v = form.quotationDate ? plusDays(form.quotationDate, d) : addDays(d)
                        return <Chip key={d} active={form.validUntil === v} onClick={() => set('validUntil', v)}>{d} days</Chip>
                      })}
                      <Chip active={!form.validUntil} onClick={() => set('validUntil', '')}>No limit</Chip>
                    </div>
                  </div>
                  <div>
                    <label className={label}>Subject</label>
                    <input className={field} value={form.subject} onChange={(e) => set('subject', e.target.value)} placeholder='e.g. Permit renewal of 3 trucks' />
                  </div>
                </div>
              </section>

              <section className='overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-sm'>
                <div className='bg-gradient-to-r from-blue-50 to-sky-50 px-4 py-3'>
                  <h3 className='text-sm font-bold text-slate-800'>Summary</h3>
                </div>
                <div className='space-y-2.5 p-4 text-sm'>
                  <div className='flex justify-between'><span className='text-slate-500'>Sub Total ({filledItems} item{filledItems === 1 ? '' : 's'})</span><span className='font-semibold text-slate-800'>{rupees(subTotal)}</span></div>
                  <div>
                    <div className='flex items-center justify-between gap-2'>
                      <span className='text-slate-500'>Discount</span>
                      <div className='flex items-center overflow-hidden rounded-lg border border-slate-200 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/10'>
                        <input className='w-20 bg-white px-2 py-1.5 text-right text-sm outline-none' value={form.discountInput} onChange={(e) => set('discountInput', numInput(e.target.value))} placeholder='0' inputMode='decimal' />
                        {['amount', 'percent'].map((m) => (
                          <button key={m} type='button' tabIndex={-1} onClick={() => set('discountMode', m)} className={`px-2 py-1.5 text-xs font-bold ${form.discountMode === m ? 'bg-blue-600 text-white' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}>
                            {m === 'amount' ? '₹' : '%'}
                          </button>
                        ))}
                      </div>
                    </div>
                    {discount > 0 && <p className='mt-1 text-right text-xs text-emerald-600'>− {rupees(discount)}</p>}
                  </div>
                  <div className='rounded-xl bg-gradient-to-r from-[#1f2a3c] to-[#314866] px-4 py-3 text-white'>
                    <p className='text-[11px] font-semibold uppercase tracking-wider text-slate-300'>Grand Total</p>
                    <p className='text-2xl font-bold'>{rupees(total)}</p>
                  </div>
                  <p className='text-[11px] italic leading-relaxed text-slate-400'>{amountInWords(total)}</p>
                  {form.validUntil && <p className='text-[11px] text-slate-500'>Valid till <span className='font-semibold'>{formatDMY(form.validUntil)}</span></p>}
                </div>
              </section>
            </aside>
          </div>
        </div>

        {/* Footer */}
        <div className='flex shrink-0 items-center gap-2 border-t border-slate-200 bg-white px-4 py-3 md:px-6'>
          <div className='mr-auto min-w-0'>
            <p className='text-[11px] text-slate-400'>Grand Total</p>
            <p className='truncate text-lg font-bold text-slate-900'>{rupees(total)}</p>
          </div>
          <button type='button' onClick={onClose} className='hidden rounded-lg px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 sm:block'>Cancel</button>
          <button type='button' onClick={() => onSave(false)} disabled={saving} className='rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50'>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button type='button' onClick={() => onSave(true)} disabled={saving} className='rounded-lg bg-gradient-to-r from-blue-700 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-700/20 hover:from-blue-800 hover:to-blue-700 disabled:opacity-50 md:px-6'>
            Save &amp; View PDF
          </button>
        </div>
      </div>
    </div>
  )
}

export default QuotationForm
