import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../pages/Leads/LeadUI'
import { ICON_PATHS, inputCls } from '../pages/Leads/leadUtils'

// Search-as-you-type party picker
const PartyPicker = ({ parties, value, onPick, autoFocus }) => {
  const [query, setQuery] = useState(value?.partyName || '')
  const [open, setOpen] = useState(false)
  const boxRef = useRef(null)

  useEffect(() => { setQuery(value?.partyName || '') }, [value?.partyId, value?.partyName])
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = q
      ? parties.filter((p) => p.partyName.toLowerCase().includes(q) || (p.mobile || '').includes(q))
      : parties
    return list.slice(0, 30)
  }, [parties, query])

  return (
    <div className='relative' ref={boxRef}>
      <input
        className={inputCls}
        value={query}
        autoFocus={autoFocus}
        placeholder={parties.length ? 'Search party by name or mobile' : 'No parties yet – add one in Party'}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
          if (value?.partyId) onPick(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && open && matches.length && !value?.partyId) {
            e.preventDefault()
            e.stopPropagation()
            onPick(matches[0])
            setOpen(false)
          }
        }}
        enterKeyHint='next'
      />
      {value?.partyId && <span className='pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-emerald-600'><Icon d={ICON_PATHS.check} /></span>}
      {open && !value?.partyId && (
        <ul className='absolute z-10 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-stone-200 bg-white py-1 shadow-xl'>
          {matches.length === 0 ? (
            <li className='px-3 py-2 text-xs text-stone-400'>No party found</li>
          ) : matches.map((p) => (
            <li key={p._id}>
              <button
                type='button'
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { onPick(p); setOpen(false) }}
                className='flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-violet-50'
              >
                <span className='truncate font-semibold text-stone-800'>{p.partyName}</span>
                <span className='shrink-0 text-xs text-stone-400'>{p.mobile}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default PartyPicker
