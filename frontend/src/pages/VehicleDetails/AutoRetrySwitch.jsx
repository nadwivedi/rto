import React from 'react'

// Small on/off switch. dark = for the dark page header
const AutoRetrySwitch = ({ on, onChange, disabled, dark }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    disabled={disabled}
    onClick={() => onChange(!on)}
    title={on ? 'Auto retry is ON: busy / failed lookups are tried again automatically (failed tries are free)' : 'Auto retry is OFF: each vehicle is tried once'}
    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2 text-[11px] font-semibold ring-1 transition disabled:cursor-not-allowed disabled:opacity-60 ${
      on
        ? dark ? 'bg-emerald-500/15 text-emerald-200 ring-emerald-400/40' : 'bg-emerald-50 text-emerald-700 ring-emerald-200'
        : dark ? 'bg-white/5 text-slate-300 ring-white/15' : 'bg-slate-100 text-slate-500 ring-slate-200'
    }`}
  >
    <span className={`relative h-4 w-7 rounded-full transition ${on ? 'bg-emerald-500' : dark ? 'bg-slate-500' : 'bg-slate-300'}`}>
      <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-all ${on ? 'left-3.5' : 'left-0.5'}`} />
    </span>
    Auto retry {on ? 'ON' : 'OFF'}
  </button>
)

export default AutoRetrySwitch
