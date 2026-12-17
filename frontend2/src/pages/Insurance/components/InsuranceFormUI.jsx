import { ChevronDown, LoaderCircle } from 'lucide-react'

// Building blocks of the Add / Edit Insurance popup: coloured section cards and fields with an icon on the left.

// Written out in full so Tailwind finds the classes
const TONES = {
  blue: { border: 'border-blue-100', head: 'from-[#c9dcfd] via-[#dbe8fe] to-[#e9f1ff]', badge: 'bg-[#8db6fb] text-[#1238a8]', art: 'text-blue-400/25' },
  green: { border: 'border-emerald-100', head: 'from-[#cdf5d6] via-[#def8e4] to-[#e9fbee]', badge: 'bg-[#a3e6b4] text-[#047a3d]', art: 'text-emerald-500/25' },
  orange: { border: 'border-orange-100', head: 'from-[#ffd9b0] via-[#ffe6ca] to-[#fff0df]', badge: 'bg-[#ffc185] text-[#d9480f]', art: 'text-orange-400/30' },
  violet: { border: 'border-violet-100', head: 'from-[#ddd3fd] via-[#e8e1fe] to-[#f2eeff]', badge: 'bg-[#bda9fa] text-[#4c1d95]', art: 'text-violet-400/25' },
  cyan: { border: 'border-cyan-100', head: 'from-[#c2eef6] via-[#d7f4f9] to-[#e8f9fc]', badge: 'bg-[#8bdcea] text-[#0e5f75]', art: 'text-cyan-500/25' },
  rose: { border: 'border-rose-100', head: 'from-[#fdd3dc] via-[#fee2e8] to-[#fff0f3]', badge: 'bg-[#fba9ba] text-[#9f1239]', art: 'text-rose-400/25' },
}

// The card itself does not clip, so the vehicle list can open over the next section
export const Section = ({ tone, icon, title, subtitle, children }) => {
  const Icon = icon
  const t = TONES[tone]
  return (
    <section className={`rounded-2xl border bg-white shadow-[0_8px_22px_-16px_rgba(30,64,175,0.35)] ${t.border}`}>
      <div className={`relative flex items-center gap-3 overflow-hidden rounded-t-[15px] bg-gradient-to-r px-4 py-2.5 md:gap-3.5 md:px-5 ${t.head}`}>
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full md:h-12 md:w-12 ${t.badge}`}>
          <Icon className='h-5 w-5 md:h-6 md:w-6' strokeWidth={2.3} />
        </span>
        <div className='relative min-w-0'>
          <h3 className='text-[15px] font-bold leading-tight text-ink md:text-lg'>{title}</h3>
          <p className='mt-0.5 text-xs text-slate-600 md:text-[13px]'>{subtitle}</p>
        </div>
        <Icon aria-hidden='true' className={`pointer-events-none absolute -bottom-3 right-5 hidden h-[72px] w-[72px] sm:block ${t.art}`} strokeWidth={1.8} />
      </div>
      <div className='grid grid-cols-1 gap-x-6 gap-y-3.5 p-4 sm:grid-cols-2 md:px-5'>{children}</div>
    </section>
  )
}

// Label, the field box and anything below it (hints, warnings)
export const Field = ({ label, name, icon, required, note, hint, invalid, valid, muted, trailing, overlay, className = '', children, below }) => {
  const Icon = icon
  const state = invalid
    ? 'border-red-400 focus-within:border-red-500 focus-within:ring-red-500/10'
    : valid
      ? 'border-emerald-400 focus-within:border-emerald-500 focus-within:ring-emerald-500/10'
      : 'border-[#d7e0ef] hover:border-[#bccbe4] focus-within:border-blue-500 focus-within:ring-blue-500/10'
  return (
    <div className={className}>
      <label htmlFor={`insurance-${name}`} className='mb-1.5 block text-[13px] font-semibold text-ink md:text-sm'>
        {label}
        {required && <span className='text-red-500'> *</span>}
        {note && <span className='ml-1.5 text-xs font-medium text-slate-500'>{note}</span>}
      </label>
      <div className='relative'>
        <div className={`flex h-11 items-stretch overflow-hidden rounded-xl border bg-[#eef3fb] shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition focus-within:ring-4 ${state}`}>
          <span className='flex w-11 shrink-0 items-center justify-center text-[#1b3a7a]'>
            <Icon aria-hidden='true' className='h-[18px] w-[18px]' strokeWidth={2.2} />
          </span>
          <div className={`relative flex min-w-0 flex-1 items-center rounded-l-xl ${muted ? 'bg-[#f5f8fd]' : 'bg-white'}`}>
            {children}
            {trailing && <span className='flex shrink-0 items-center pr-3'>{trailing}</span>}
          </div>
        </div>
        {overlay}
      </div>
      {hint && <p className='mt-1 text-[11px] text-slate-500'>{hint}</p>}
      {below}
    </div>
  )
}

const control = 'h-full w-full min-w-0 rounded-l-xl border-0 bg-transparent px-3.5 text-sm text-ink outline-none placeholder:text-slate-400 focus:outline-none focus:ring-0'

export const TextField = ({ label, icon, required, note, hint, invalid, valid, trailing, overlay, below, className, inputClass = '', ...input }) => (
  <Field {...{ label, icon, required, note, hint, invalid, valid, trailing, overlay, below, className }} name={input.name} muted={input.readOnly}>
    <input id={`insurance-${input.name}`} type='text' required={required} {...input} className={`${control} ${inputClass}`} />
  </Field>
)

// Wheel scrolling over a focused number box would quietly change the amount, so it lets go of the box first
export const MoneyField = (props) => (
  <TextField
    type='number'
    placeholder='0'
    onFocus={(e) => e.target.select()}
    onWheel={(e) => e.currentTarget.blur()}
    inputClass='font-semibold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'
    {...props}
  />
)

// options: ['GCV', ...] or [[value, label], ...]
export const SelectField = ({ label, icon, required, note, hint, below, className, placeholder, options, ...select }) => (
  <Field {...{ label, icon, required, note, hint, below, className }} name={select.name}>
    <select id={`insurance-${select.name}`} {...select} className={`${control} cursor-pointer appearance-none truncate pr-10`}>
      <option value=''>{placeholder}</option>
      {options.map((option) => {
        const [value, text] = Array.isArray(option) ? option : [option, option]
        return <option key={value} value={value}>{text}</option>
      })}
    </select>
    <ChevronDown aria-hidden='true' className='pointer-events-none absolute right-3 h-4 w-4 text-slate-600' />
  </Field>
)

const NOTICE = {
  danger: 'border-red-200 bg-red-50 text-red-700',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
}
export const Notice = ({ tone, icon, className = 'mt-2', children }) => {
  const Icon = icon
  return (
    <div className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${NOTICE[tone]} ${className}`}>
      <Icon className={`mt-px h-4 w-4 shrink-0 ${icon === LoaderCircle ? 'animate-spin' : ''}`} />
      <div className='min-w-0'>{children}</div>
    </div>
  )
}

export const CheckOption = ({ id, checked, onChange, title, text }) => (
  <label htmlFor={id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${checked ? 'border-blue-200 bg-blue-50/60' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
    <input type='checkbox' id={id} checked={checked} onChange={(e) => onChange(e.target.checked)} className='mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-blue-600' />
    <span>
      <span className='block text-sm font-semibold text-ink'>{title}</span>
      <span className='mt-0.5 block text-xs text-slate-500'>{text}</span>
    </span>
  </label>
)
