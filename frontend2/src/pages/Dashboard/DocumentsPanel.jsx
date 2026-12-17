import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  FileText, ShieldCheck, HeartPulse, Landmark, CarFront, MapPin, Leaf, Timer, Truck, ArrowRight, ChevronUp,
} from 'lucide-react'

const SHOWN = 8

// Icon and colour per document type (the dashboard's DOC_TYPES keep their own for the Expiring Soon list)
const STYLE = {
  insurance: { icon: ShieldCheck, tone: 'bg-blue-50 text-blue-600 ring-blue-100' },
  fitness: { icon: HeartPulse, tone: 'bg-pink-50 text-pink-600 ring-pink-100' },
  tax: { icon: Landmark, tone: 'bg-emerald-50 text-emerald-600 ring-emerald-100' },
  puc: { icon: CarFront, tone: 'bg-blue-50 text-blue-600 ring-blue-100' },
  gps: { icon: MapPin, tone: 'bg-blue-50 text-blue-600 ring-blue-100' },
  nationalPermit: { icon: Leaf, tone: 'bg-emerald-50 text-emerald-600 ring-emerald-100' },
  cgPermit: { icon: FileText, tone: 'bg-blue-50 text-blue-600 ring-blue-100' },
  busPermit: { icon: FileText, tone: 'bg-blue-50 text-blue-600 ring-blue-100' },
  temporaryPermit: { icon: Timer, tone: 'bg-blue-50 text-blue-600 ring-blue-100' },
  temporaryPermitOtherState: { icon: Truck, tone: 'bg-blue-50 text-blue-600 ring-blue-100' },
}

const noteOf = (t) => {
  if (!t.total) return 'No records yet'
  const parts = []
  if (t.expiringSoon) parts.push(`${t.expiringSoon} expiring soon`)
  if (t.expired) parts.push(`${t.expired} expired`)
  return parts.length ? parts.join(' · ') : 'All up to date'
}

/** The dashboard's Documents panel: one row per document type with its total, each opening that type's page. */
const DocumentsPanel = ({ types, loading }) => {
  const [showAll, setShowAll] = useState(false)
  const hidden = Math.max(0, types.length - SHOWN)
  const list = showAll ? types : types.slice(0, SHOWN)

  return (
    <section className='overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-16px_rgba(15,23,42,0.18)]'>
      <div className='flex items-center justify-between gap-3 px-4 pb-3 pt-4 md:px-5'>
        <div className='flex items-center gap-3'>
          <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-inset ring-blue-100'>
            <FileText className='h-5 w-5' strokeWidth={2.2} />
          </span>
          <h2 className='text-[17px] font-bold text-ink'>Documents</h2>
        </div>
        {hidden > 0 && (
          <button
            type='button'
            onClick={() => setShowAll((s) => !s)}
            aria-expanded={showAll}
            className='inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold text-brand transition hover:bg-blue-50'
          >
            {showAll ? <>Show less <ChevronUp className='h-4 w-4' /></> : <>View All <ArrowRight className='h-4 w-4' /></>}
          </button>
        )}
      </div>

      <ul className='grid grid-cols-1 border-t border-slate-100 px-2 py-1.5 sm:grid-cols-2 sm:gap-x-2 xl:grid-cols-1'>
        {list.map((t) => {
          const s = STYLE[t.key] || { icon: t.icon, tone: 'bg-blue-50 text-blue-600 ring-blue-100' }
          const Icon = s.icon
          return (
            <li key={t.key} className='border-b border-slate-100 last:border-b-0 sm:border-b-0 xl:border-b xl:last:border-b-0'>
              <Link
                to={t.path}
                className='group flex items-center gap-3 rounded-xl px-2.5 py-2.5 transition hover:bg-slate-50'
              >
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ${s.tone}`}>
                  <Icon className='h-[18px] w-[18px]' strokeWidth={2.1} />
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='block truncate text-sm font-semibold text-slate-800 group-hover:text-brand'>{t.label}</span>
                  <span className={`block truncate text-xs ${t.expired ? 'text-rose-500' : t.expiringSoon ? 'text-amber-600' : 'text-slate-400'}`}>
                    {noteOf(t)}
                  </span>
                </span>
                <span className='min-w-[64px] shrink-0 rounded-full bg-[#eaf1ff] px-2.5 py-1 text-center text-xs font-bold text-brand-dark'>
                  {loading && !t.total ? '…' : `${t.total.toLocaleString('en-IN')} total`}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export default DocumentsPanel
