// Shared building blocks for the Settings page: one card, toggle and field style everywhere.

// Deep navy is the Settings accent; light blue marks the active or selected item.
export const NAVY = '#102a5c'

export const cardCls =
  'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-18px_rgba(15,23,42,0.28)]'

export const inputCls =
  'h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-ink placeholder:text-slate-400 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition focus:border-[#102a5c] focus:outline-none focus:ring-4 focus:ring-[#102a5c]/10'

export const labelCls = 'mb-1.5 block text-[13px] font-medium text-slate-700'

export const primaryBtnCls =
  'inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#102a5c] px-4 text-sm font-semibold text-white shadow-[0_6px_14px_-8px_rgba(16,42,92,0.7)] transition hover:-translate-y-px hover:bg-[#0b1f47] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#102a5c]/20 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0'

export const secondaryBtnCls =
  'inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-slate-300 hover:bg-slate-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-slate-200 disabled:cursor-not-allowed disabled:opacity-60'

// Small status pill: tone = navy | green | amber | red | slate
const BADGE = {
  navy: 'bg-[#eaf0fb] text-[#102a5c] ring-[#d5e0f5]',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  amber: 'bg-amber-50 text-amber-700 ring-amber-100',
  red: 'bg-red-50 text-red-700 ring-red-100',
  slate: 'bg-slate-100 text-slate-600 ring-slate-200'
}
export const Badge = ({ tone = 'slate', children, className = '' }) => (
  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${BADGE[tone]} ${className}`}>
    {children}
  </span>
)

// Card with an icon, heading, short description, optional right-hand action, and a divider under the heading
export const SettingsCard = ({ icon: Icon, title, description, action, children, className = '', bodyClassName = 'p-5 sm:p-6', tone = 'default' }) => (
  <section className={`${cardCls} ${tone === 'danger' ? 'border-red-100' : ''} ${className}`}>
    <div className='flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6'>
      <div className='flex min-w-0 items-start gap-3.5'>
        {Icon && (
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${tone === 'danger' ? 'bg-red-50 text-red-600 ring-red-100' : 'bg-slate-50 text-[#102a5c] ring-slate-200'}`}>
            <Icon className='h-[19px] w-[19px]' strokeWidth={1.9} />
          </span>
        )}
        <div className='min-w-0'>
          <h2 className='text-[15px] font-semibold leading-6 text-ink'>{title}</h2>
          {description && <p className='mt-0.5 text-[13px] leading-5 text-slate-500'>{description}</p>}
        </div>
      </div>
      {action && <div className='flex shrink-0 items-center gap-2'>{action}</div>}
    </div>
    <div className={bodyClassName}>{children}</div>
  </section>
)

// Switch built on a real checkbox, so keyboard, screen readers and onChange all behave as before
export const Toggle = ({ checked, onChange, label }) => (
  <label className='relative inline-flex shrink-0 cursor-pointer items-center'>
    <input type='checkbox' className='peer sr-only' checked={checked} onChange={onChange} aria-label={label} />
    <span className="h-6 w-11 rounded-full bg-slate-200 transition peer-checked:bg-[#102a5c] peer-focus-visible:ring-4 peer-focus-visible:ring-[#102a5c]/15 after:absolute after:left-[3px] after:top-[3px] after:h-[18px] after:w-[18px] after:rounded-full after:bg-white after:shadow-sm after:transition-all after:content-[''] peer-checked:after:translate-x-5" />
  </label>
)

// One preference row: text on the left, control on the right
export const SettingRow = ({ title, description, children }) => (
  <div className='flex items-start justify-between gap-6 py-4 first:pt-0 last:pb-0'>
    <div className='min-w-0'>
      <p className='text-sm font-medium text-ink'>{title}</p>
      {description && <p className='mt-0.5 text-[13px] leading-5 text-slate-500'>{description}</p>}
    </div>
    {children}
  </div>
)
