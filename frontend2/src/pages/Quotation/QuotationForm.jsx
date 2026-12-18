import { useEffect, useRef, useState } from 'react'
import { CalendarClock, CalendarDays, CarFront, ChevronDown, Copy, FileDown, FileText, Info, ListChecks, MapPin, NotebookPen, Phone, Plus, ReceiptText, Tag, User, X } from 'lucide-react'
import { enforceVehicleNumberFormat } from '../../utils/vehicleNoCheck'
import PartyPicker from '../../components/PartyPicker'
import { Field, Section, TextField } from '../../components/PopupFormUI'
import { addDays, initials } from '../Leads/leadUtils'
import { amountInWords, formatDMY } from './quotationPdf'
import { EMPTY_ITEM, QUICK_SERVICES, computeTotals, fyOf, itemAmount, numInput, plusDays, rupees } from './quotationUtils'

// Add / edit quotation popup, laid out like the Add New Insurance popup: gradient header, coloured section cards
// (PopupFormUI) and a light gradient footer with the actions.
const textArea = 'min-h-[104px] w-full rounded-xl border border-[#d7e0ef] bg-white px-3.5 py-2.5 text-sm text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04)] outline-none transition placeholder:text-slate-400 hover:border-[#bccbe4] focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10'
const cellInput = 'w-full rounded-lg border border-transparent bg-transparent px-2 py-2 text-sm text-ink outline-none transition placeholder:text-slate-300 hover:border-[#d7e0ef] hover:bg-white focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/10'
const fieldLabel = 'mb-1.5 block text-[13px] font-semibold text-ink md:text-sm'

const Chip = ({ active, onClick, children }) => (
  <button
    type='button'
    tabIndex={-1}
    onClick={onClick}
    className={`cursor-pointer rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition ${active ? 'bg-[#1d4fd8] text-white shadow-sm' : 'bg-[#eef3fb] text-[#1b3a7a] ring-1 ring-inset ring-[#d7e0ef] hover:bg-[#e2ebfb]'}`}
  >
    {children}
  </button>
)

// Same look as PopupFormUI's blue Section, but the header opens and closes the card
const CollapsibleSection = ({ icon, title, subtitle, open, onToggle, children }) => {
  const SectionIcon = icon
  return (
    <section className='rounded-2xl border border-blue-100 bg-white shadow-[0_8px_22px_-16px_rgba(30,64,175,0.35)]'>
      <button
        type='button'
        onClick={onToggle}
        aria-expanded={open}
        className={`relative flex w-full cursor-pointer items-center gap-3 overflow-hidden bg-gradient-to-r from-[#c9dcfd] via-[#dbe8fe] to-[#e9f1ff] px-4 py-2.5 text-left transition hover:brightness-[1.02] md:gap-3.5 md:px-5 ${open ? 'rounded-t-[15px]' : 'rounded-[15px]'}`}
      >
        <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#8db6fb] text-[#1238a8] md:h-12 md:w-12'>
          <SectionIcon className='h-5 w-5 md:h-6 md:w-6' strokeWidth={2.3} />
        </span>
        <div className='relative min-w-0 flex-1'>
          <h3 className='text-[15px] font-bold leading-tight text-ink md:text-lg'>{title}</h3>
          <p className='mt-0.5 truncate text-xs text-slate-600 md:text-[13px]'>{subtitle}</p>
        </div>
        <SectionIcon aria-hidden='true' className='pointer-events-none absolute -bottom-3 right-16 hidden h-[72px] w-[72px] text-blue-400/25 sm:block' strokeWidth={1.8} />
        <span className='relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/70 text-[#1238a8] ring-1 ring-blue-200'>
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} strokeWidth={2.5} />
        </span>
      </button>
      {open && <div className='grid grid-cols-1 gap-x-6 gap-y-3.5 p-4 sm:grid-cols-2 md:px-5'>{children}</div>}
    </section>
  )
}

const QuotationForm = ({ form, setForm, editing, nextNumber, parties, saving, onSave, onClose }) => {
  const [changingParty, setChangingParty] = useState(!form.partyName)
  const [showTerms, setShowTerms] = useState(Boolean(form.notes))
  // The party card starts closed; it opens on a click on its header
  const [partyOpen, setPartyOpen] = useState(false)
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
    <div className='fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-2 sm:p-3 md:p-5' onClick={onClose}>
      <div
        role='dialog'
        aria-modal='true'
        aria-label={editing ? 'Edit Quotation' : 'New Quotation'}
        onClick={(e) => e.stopPropagation()}
        className='flex max-h-[96vh] w-full max-w-[860px] flex-col overflow-hidden rounded-2xl bg-[#f7faff] shadow-[0_30px_80px_-20px_rgba(30,58,138,0.65)] md:rounded-[20px]'
      >
        {/* Header */}
        <div className='relative shrink-0 overflow-hidden bg-gradient-to-r from-[#0a2a8c] via-[#1d4fd8] to-[#7c3aed] px-3.5 py-3 text-white sm:px-5 md:px-7 md:py-4'>
          <ReceiptText aria-hidden='true' className='pointer-events-none absolute -bottom-7 right-[27%] hidden h-36 w-36 text-white/10 md:block' strokeWidth={1.5} />
          <div className='relative flex items-center gap-3 md:gap-5'>
            <span className='relative flex h-11 w-11 shrink-0 items-center justify-center md:h-[68px] md:w-[68px]'>
              <FileText aria-hidden='true' className='absolute inset-0 h-full w-full fill-[#2f7df6]/60 text-[#7fd4ff] drop-shadow-[0_0_10px_rgba(96,190,255,0.75)]' strokeWidth={1.5} />
            </span>
            <div className='min-w-0 flex-1'>
              <h2 className='truncate text-base font-bold tracking-tight sm:text-xl md:text-[26px] md:leading-8'>{editing ? 'Edit Quotation' : 'New Quotation'}</h2>
              <p className='mt-0.5 hidden truncate text-sm text-blue-100 sm:block md:text-[15px]'>
                {form.partyName ? `For ${form.partyName}${form.vehicleNumber ? ` · ${form.vehicleNumber}` : ''}` : 'Choose a party and vehicle, add the work and rates'}
              </p>
              <p className='mt-0.5 font-mono text-[11px] font-semibold text-blue-100 sm:hidden'>{editing ? editing.quotationNumber : nextNumber || '…'}</p>
            </div>
            <div className='hidden h-9 shrink-0 flex-col items-end justify-center rounded-full bg-white px-3.5 sm:flex text-[#0a2a8c] shadow-lg shadow-blue-950/20 md:h-11 md:px-5'>
              <span className='text-[8.5px] font-bold uppercase leading-none tracking-wider text-[#1d4fd8]/70 md:text-[9.5px]'>Quotation No.</span>
              <span className='mt-0.5 font-mono text-xs font-bold leading-none md:text-[14px]'>{editing ? editing.quotationNumber : nextNumber || '…'}</span>
            </div>
            <button type='button' onClick={onClose} aria-label='Close' className='flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/20 ring-1 ring-white/30 transition hover:bg-white/30 md:h-11 md:w-11'>
              <X className='h-5 w-5' />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className='min-h-0 flex-1 space-y-4 overflow-y-auto p-3 sm:p-4 md:p-5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[#8fb2f3] [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-2'>
          {/* 1. Party */}
          <CollapsibleSection
            icon={User}
            title='Party & Vehicle'
            subtitle={form.partyName ? `${form.partyName}${form.mobile ? ` · ${form.mobile}` : ''}${form.vehicleNumber ? ` · ${form.vehicleNumber}` : ''}` : 'Who the quotation is for, and which vehicle · tap to choose'}
            open={partyOpen}
            onToggle={() => setPartyOpen((o) => !o)}
          >
            <div className='sm:col-span-2'>
              <div className='mb-1.5 flex items-center justify-between gap-2'>
                <span className={`${fieldLabel} mb-0`}>Party</span>
                {!changingParty && form.partyName && (
                  <button type='button' onClick={() => setChangingParty(true)} className='cursor-pointer rounded-full px-2.5 py-0.5 text-xs font-bold text-[#1d4fd8] transition hover:bg-blue-50'>Change</button>
                )}
              </div>
              {changingParty || !form.partyName ? (
                <div>
                  <PartyPicker parties={parties} value={null} onPick={pickParty} autoFocus />
                  {form.partyName && (
                    <button type='button' onClick={() => setChangingParty(false)} className='mt-2 cursor-pointer text-xs font-semibold text-slate-500 hover:text-slate-700'>
                      Keep {form.partyName}
                    </button>
                  )}
                </div>
              ) : (
                <div className='flex items-center gap-3 rounded-xl border border-[#d7e0ef] bg-[#eef3fb] p-2.5'>
                  <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#8db6fb] text-sm font-bold text-[#1238a8]'>{initials(form.partyName)}</span>
                  <div className='min-w-0'>
                    <p className='truncate text-[15px] font-bold text-ink'>{form.partyName}</p>
                    <p className='text-xs text-slate-600'>{form.mobile ? `+91 ${form.mobile}` : 'No mobile'}</p>
                  </div>
                </div>
              )}
            </div>
            {!changingParty && form.partyName && (
              <>
                <TextField name='qt-mobile' label='Mobile Number' icon={Phone} type='tel' value={form.mobile} onChange={(e) => set('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder='10-digit number' inputMode='numeric' />
                <TextField name='qt-address' label='Address' note='printed on the quotation' icon={MapPin} value={form.address} onChange={(e) => set('address', e.target.value)} placeholder='Party address' />
              </>
            )}
            <TextField
              name='qt-vehicle'
              label='Vehicle Number'
              note='optional'
              icon={CarFront}
              value={form.vehicleNumber}
              onChange={(e) => set('vehicleNumber', enforceVehicleNumberFormat(form.vehicleNumber, e.target.value))}
              placeholder='CG04AB1234'
              autoComplete='off'
              inputClass='font-semibold uppercase tracking-wide placeholder:font-normal placeholder:normal-case placeholder:tracking-normal'
              hint='Printed on the quotation. Leave empty if it is not for one vehicle.'
              className='sm:col-span-2'
            />
          </CollapsibleSection>

          {/* 2. Items */}
          <Section tone='green' icon={ListChecks} title='Items & Services' subtitle={`${filledItems} item${filledItems === 1 ? '' : 's'} · Enter on the rate adds the next row`}>
            <div className='sm:col-span-2'>
              <div className='mb-3 flex flex-wrap gap-1.5'>
                <span className='mr-1 self-center text-xs font-semibold text-slate-600'>Quick add:</span>
                {QUICK_SERVICES.map((sv) => (
                  <Chip key={sv} active={usedServices.has(sv)} onClick={() => addItem(sv)}>+ {sv}</Chip>
                ))}
              </div>

              <div ref={itemsRef} className='overflow-hidden rounded-xl border border-[#d7e0ef] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]'>
                <div className='hidden grid-cols-[36px_minmax(0,1fr)_128px_64px_100px_100px_60px] items-center gap-1 bg-[#eef3fb] px-2 py-2 text-[11px] font-bold uppercase tracking-wide text-[#1b3a7a] md:grid'>
                  <span className='text-center'>#</span><span className='px-2'>Description</span>
                  <span className='px-2'>Vehicle No.</span><span className='px-2'>Qty</span><span className='px-2'>Rate (₹)</span><span className='px-2 text-right'>Amount</span><span />
                </div>
                <ul className='divide-y divide-[#e8eef8]'>
                  {form.items.map((it, i) => (
                    <li key={i} className='group grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-1 gap-y-1 px-2 py-2 transition hover:bg-[#f5f8fd] md:grid-cols-[36px_minmax(0,1fr)_128px_64px_100px_100px_60px] md:py-1'>
                      <span className='row-span-3 self-start pt-2 text-center text-xs font-bold text-slate-400 md:row-span-1 md:self-center md:pt-0'>{i + 1}</span>
                      <input data-desc={i} className={`${cellInput} font-medium`} value={it.description} onChange={(e) => setItem(i, 'description', e.target.value)} placeholder='Description of work' />
                      <div className='flex items-center justify-end md:order-last'>
                        <button type='button' tabIndex={-1} onClick={() => duplicateItem(i)} className='cursor-pointer rounded-md p-1.5 text-slate-300 transition hover:bg-slate-100 hover:text-slate-600 md:opacity-0 md:group-hover:opacity-100' title='Duplicate row'>
                          <Copy className='h-4 w-4' />
                        </button>
                        <button type='button' tabIndex={-1} onClick={() => removeItem(i)} className='cursor-pointer rounded-md p-1.5 text-slate-300 transition hover:bg-rose-50 hover:text-rose-600' title='Remove row'>
                          <X className='h-4 w-4' />
                        </button>
                      </div>
                      <div className='col-span-2 grid grid-cols-[minmax(0,1.7fr)_48px_minmax(0,1fr)] gap-1 md:contents'>
                        <input className={`${cellInput} font-semibold uppercase md:tracking-wide placeholder:font-normal placeholder:normal-case placeholder:tracking-normal`} value={it.vehicleNumber || ''} onChange={(e) => setItem(i, 'vehicleNumber', enforceVehicleNumberFormat(it.vehicleNumber || '', e.target.value))} placeholder='Vehicle no.' autoComplete='off' aria-label='Vehicle number' />
                        <input className={`${cellInput} text-center`} value={it.qty} onChange={(e) => setItem(i, 'qty', numInput(e.target.value))} placeholder='1' inputMode='decimal' aria-label='Quantity' />
                        <input className={`${cellInput} text-right`} value={it.rate} onChange={(e) => setItem(i, 'rate', numInput(e.target.value))} onKeyDown={onRateKey(i)} placeholder='0' inputMode='decimal' aria-label='Rate' enterKeyHint='next' />
                      </div>
                      <p className='col-span-2 px-2 text-right text-sm font-bold text-ink md:col-span-1'>
                        <span className='mr-1 text-[11px] font-medium text-slate-400 md:hidden'>Amount</span>{rupees(itemAmount(it))}
                      </p>
                    </li>
                  ))}
                </ul>
                <button type='button' onClick={() => addItem()} className='flex w-full cursor-pointer items-center justify-center gap-1.5 border-t border-dashed border-[#c6d5ee] bg-[#f5f8fd] py-2.5 text-sm font-bold text-[#1d4fd8] transition hover:bg-blue-50'>
                  <Plus className='h-4 w-4' strokeWidth={2.5} />Add item
                </button>
              </div>
            </div>
          </Section>

          {/* 3. Dates and subject */}
          <Section tone='violet' icon={CalendarClock} title='Quotation Details' subtitle='Date, validity and subject'>
            <TextField
              name='qt-date'
              label='Quotation Date'
              icon={CalendarDays}
              type='date'
              value={form.quotationDate}
              onChange={(e) => set('quotationDate', e.target.value)}
              below={fy && <p className={`mt-1 text-[11px] ${fyMoved ? 'font-semibold text-amber-600' : 'text-slate-500'}`}>
                {fyMoved ? `Number stays ${editing.quotationNumber} (FY ${editing.financialYear})` : `Financial year ${fy}`}
              </p>}
            />
            <TextField
              name='qt-valid'
              label='Valid Until'
              icon={CalendarClock}
              type='date'
              value={form.validUntil}
              min={form.quotationDate}
              onChange={(e) => set('validUntil', e.target.value)}
              below={(
                <div className='mt-2 flex flex-wrap gap-1.5'>
                  {[7, 15, 30].map((d) => {
                    const v = form.quotationDate ? plusDays(form.quotationDate, d) : addDays(d)
                    return <Chip key={d} active={form.validUntil === v} onClick={() => set('validUntil', v)}>{d} days</Chip>
                  })}
                  <Chip active={!form.validUntil} onClick={() => set('validUntil', '')}>No limit</Chip>
                </div>
              )}
            />
            <TextField name='qt-subject' label='Subject' icon={FileText} value={form.subject} onChange={(e) => set('subject', e.target.value)} placeholder='e.g. Permit renewal of 3 trucks' className='sm:col-span-2' />
          </Section>

          {/* 4. Amount */}
          <Section tone='cyan' icon={ReceiptText} title='Amount Summary' subtitle='Sub total, discount and grand total'>
            <div className='space-y-3'>
              <div className='flex items-center justify-between rounded-xl border border-[#d7e0ef] bg-white px-3.5 py-2.5 text-sm'>
                <span className='text-slate-600'>Sub Total ({filledItems} item{filledItems === 1 ? '' : 's'})</span>
                <span className='font-bold text-ink'>{rupees(subTotal)}</span>
              </div>
              <Field
                name='qt-discount'
                label='Discount'
                icon={Tag}
                trailing={(
                  <span className='flex overflow-hidden rounded-lg border border-[#d7e0ef]'>
                    {['amount', 'percent'].map((m) => (
                      <button key={m} type='button' tabIndex={-1} onClick={() => set('discountMode', m)} className={`cursor-pointer px-2.5 py-1 text-xs font-bold transition ${form.discountMode === m ? 'bg-[#1d4fd8] text-white' : 'bg-[#f5f8fd] text-slate-600 hover:bg-[#e8eef8]'}`}>
                        {m === 'amount' ? '₹' : '%'}
                      </button>
                    ))}
                  </span>
                )}
                below={discount > 0 && <p className='mt-1 text-xs font-semibold text-emerald-600'>− {rupees(discount)} off</p>}
              >
                <input id='popup-qt-discount' className='h-full w-full min-w-0 border-0 bg-transparent px-3.5 text-sm font-semibold text-ink outline-none placeholder:text-slate-400' value={form.discountInput} onChange={(e) => set('discountInput', numInput(e.target.value))} placeholder='0' inputMode='decimal' />
              </Field>
            </div>
            <div className='relative flex flex-col justify-center overflow-hidden rounded-xl bg-gradient-to-r from-[#0a2a8c] via-[#1d4fd8] to-[#7c3aed] px-4 py-3.5 text-white shadow-[0_10px_22px_-12px_rgba(67,56,202,0.8)]'>
              <ReceiptText aria-hidden='true' className='pointer-events-none absolute -bottom-4 right-3 h-20 w-20 text-white/10' strokeWidth={1.5} />
              <p className='relative text-[11px] font-semibold uppercase tracking-wider text-blue-100'>Grand Total</p>
              <p className='relative text-[26px] font-bold leading-tight'>{rupees(total)}</p>
              <p className='relative mt-0.5 text-[11px] italic leading-snug text-blue-100/90'>{amountInWords(total)}</p>
              {form.validUntil && <p className='relative mt-1 text-[11px] text-blue-100'>Valid till <span className='font-semibold text-white'>{formatDMY(form.validUntil)}</span></p>}
            </div>
          </Section>

          {/* 5. Notes & terms */}
          <Section tone='rose' icon={NotebookPen} title='Notes & Terms' subtitle='Printed at the bottom of the quotation'>
            {showTerms ? (
              <div>
                <label htmlFor='qt-notes' className={fieldLabel}>Note for the party</label>
                <textarea id='qt-notes' className={textArea} value={form.notes} onChange={(e) => set('notes', e.target.value)} placeholder='e.g. Documents needed: RC, insurance, PUC' />
              </div>
            ) : null}
            <div className={showTerms ? '' : 'sm:col-span-2'}>
              <div className='mb-1.5 flex items-center justify-between gap-2'>
                <label htmlFor='qt-terms' className={`${fieldLabel} mb-0`}>Terms &amp; Conditions <span className='ml-1 text-xs font-medium text-slate-500'>remembered for next time</span></label>
                {!showTerms && <button type='button' onClick={() => setShowTerms(true)} className='cursor-pointer rounded-full px-2.5 py-0.5 text-xs font-bold text-[#1d4fd8] transition hover:bg-blue-50'>+ Add note</button>}
              </div>
              <textarea id='qt-terms' className={textArea} value={form.terms} onChange={(e) => set('terms', e.target.value)} />
            </div>
          </Section>
        </div>

        {/* Footer */}
        <div className='flex shrink-0 items-center justify-between gap-3 border-t border-blue-100 bg-gradient-to-r from-[#eaf1ff] to-[#f1ecff] px-3 py-3 sm:px-5'>
          <div className='hidden min-w-0 items-center gap-2 text-[13px] text-[#1b3a7a] md:flex'>
            <Info className='h-4 w-4 shrink-0' />
            <span className='truncate'>Grand Total <span className='font-bold text-ink'>{rupees(total)}</span></span>
          </div>
          <div className='flex w-full gap-2 md:w-auto md:gap-2.5'>
            <button type='button' onClick={onClose} className='hidden h-11 cursor-pointer rounded-full border border-slate-200 bg-white px-6 text-sm font-bold text-ink shadow-sm transition hover:bg-slate-50 sm:block'>Cancel</button>
            <button type='button' onClick={() => onSave(false)} disabled={saving} className='h-11 flex-1 cursor-pointer rounded-full border border-blue-200 bg-white px-6 text-sm font-bold text-[#1d4fd8] shadow-sm transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60 md:flex-none'>
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type='button' onClick={() => onSave(true)} disabled={saving} className='flex h-11 flex-[1.5] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-[#1546c0] to-[#5b21d6] px-6 text-sm font-bold text-white shadow-[0_10px_22px_-10px_rgba(67,56,202,0.8)] transition hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60 md:flex-none'>
              <FileDown className='h-4 w-4' strokeWidth={2.4} />Save &amp; View PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default QuotationForm
