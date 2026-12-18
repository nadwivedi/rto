import { useId } from 'react'
import { Banknote, Landmark, Smartphone } from 'lucide-react'

// The same three modes the work popups' "Payment received" rows use
const PAYMENT_MODES = [
  { value: 'Cash', icon: Banknote },
  { value: 'UPI', icon: Smartphone },
  { value: 'Bank', icon: Landmark },
]

// Written out in full so Tailwind finds the classes
const BADGE = {
  Cash: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  UPI: 'bg-violet-50 text-violet-700 ring-violet-100',
  Bank: 'bg-blue-50 text-blue-700 ring-blue-100',
}

// Small coloured label for lists; shows nothing for old entries saved without a mode
export const PaymentModeBadge = ({ mode, className = '' }) => (mode ? (
  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ring-inset ${BADGE[mode] || 'bg-slate-50 text-slate-600 ring-slate-200'} ${className}`}>{mode}</span>
) : null)

// Three buttons side by side, one always picked
const PaymentModePicker = ({ value, onChange, disabled, label = 'Payment Mode', required, className = '' }) => {
  const labelId = useId()
  return (
  <div className={className}>
    <p id={labelId} className='mb-1.5 text-[13px] font-semibold text-ink md:text-sm'>
      {label}
      {required && <span className='text-red-500'> *</span>}
    </p>
    <div role='radiogroup' aria-labelledby={labelId} className='grid grid-cols-3 gap-2'>
      {PAYMENT_MODES.map(({ value: mode, icon: Icon }) => {
        const on = value === mode
        return (
          <button
            key={mode}
            type='button'
            role='radio'
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(mode)}
            className={`flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/20 disabled:cursor-not-allowed disabled:opacity-60 ${on ? 'border-blue-600 bg-blue-600 text-white shadow-[0_6px_16px_-8px_rgba(37,99,235,0.8)]' : 'border-[#d7e0ef] bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50'}`}
          >
            <Icon aria-hidden='true' className='h-4 w-4' strokeWidth={2.2} />
            {mode}
          </button>
        )
      })}
    </div>
  </div>
  )
}

export default PaymentModePicker
