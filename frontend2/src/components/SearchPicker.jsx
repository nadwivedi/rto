import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, X } from 'lucide-react'
import { Field } from './PopupFormUI'

// Long lists are cut here; typing narrows them down
const MAX_SHOWN = 100
const clean = (text) => String(text || '').toLowerCase().replace(/[\s-]/g, '')

/**
 * Popup field that is also its own search box: type to filter, arrows + Enter or a click to pick.
 * options: [{ value, title, sub }]; search looks at both title and sub, ignoring spaces.
 */
const SearchPicker = ({ label, name, icon, note, hint, options, value, onChange, disabled, required, placeholder, emptyText }) => {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [place, setPlace] = useState(null)
  const inputRef = useRef(null)
  const listRef = useRef(null)

  const selected = options.find((o) => o.value === value)
  const q = clean(query)
  const matches = q ? options.filter((o) => clean(o.title).includes(q) || clean(o.sub).includes(q)) : options
  const shown = matches.slice(0, MAX_SHOWN)

  // The list is placed on the page body so the popup's scroll area can't cut it off; it opens upward when there is more room there
  useLayoutEffect(() => {
    if (!open) return undefined
    const compute = () => {
      const box = inputRef.current.closest('[data-field-box]').getBoundingClientRect()
      const below = window.innerHeight - box.bottom - 16
      const above = box.top - 16
      const up = below < 220 && above > below
      setPlace({
        left: box.left,
        width: box.width,
        maxHeight: Math.min(280, up ? above : below),
        ...(up ? { bottom: window.innerHeight - box.top + 6 } : { top: box.bottom + 6 }),
      })
    }
    compute()
    window.addEventListener('resize', compute)
    window.addEventListener('scroll', compute, true)
    return () => {
      window.removeEventListener('resize', compute)
      window.removeEventListener('scroll', compute, true)
    }
  }, [open])

  const show = () => { if (!open) { setOpen(true); setQuery(''); setActive(0) } }
  const hide = () => { setOpen(false); setQuery('') }
  const pick = (option) => { onChange(option.value); hide() }

  const move = (step) => {
    const next = Math.max(0, Math.min(shown.length - 1, active + step))
    setActive(next)
    listRef.current?.children[next]?.scrollIntoView({ block: 'nearest' })
  }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (open) move(e.key === 'ArrowDown' ? 1 : -1)
      else show()
    } else if (e.key === 'Enter') {
      // Never submits the form from here
      e.preventDefault()
      if (open && shown[active]) pick(shown[active])
    } else if (e.key === 'Escape' && open) {
      // Closes the list only, not the popup
      e.stopPropagation()
      hide()
    }
  }

  return (
    <Field
      {...{ label, name, icon, note, hint, required }}
      trailing={value && !disabled ? (
        <button type='button' tabIndex={-1} aria-label={`Clear ${label}`} onMouseDown={(e) => { e.preventDefault(); onChange(''); hide() }} className='cursor-pointer rounded-md p-1 text-slate-400 transition hover:bg-red-50 hover:text-red-600'>
          <X className='h-4 w-4' />
        </button>
      ) : <ChevronDown aria-hidden='true' className='pointer-events-none h-4 w-4 text-slate-600' />}
    >
      <input
        ref={inputRef}
        id={`popup-${name}`}
        type='text'
        role='combobox'
        aria-expanded={open}
        autoComplete='off'
        disabled={disabled}
        required={required}
        value={open ? query : selected?.title || ''}
        placeholder={open && selected ? selected.title : placeholder}
        onFocus={show}
        onClick={show}
        onBlur={hide}
        onChange={(e) => { setOpen(true); setQuery(e.target.value); setActive(0) }}
        onKeyDown={onKeyDown}
        className={`h-full w-full min-w-0 truncate rounded-l-xl border-0 bg-transparent px-3.5 text-sm text-ink outline-none placeholder:font-normal placeholder:text-slate-400 disabled:cursor-not-allowed ${selected && !open ? 'font-semibold' : ''}`}
      />
      {open && place && createPortal(
        // Keeps the focus in the box while the list is clicked or scrolled
        <div onMouseDown={(e) => e.preventDefault()} style={{ position: 'fixed', ...place }} className='z-[120] flex flex-col overflow-hidden rounded-xl border border-blue-200 bg-white shadow-[0_18px_40px_-12px_rgba(15,23,42,0.35)]'>
          {shown.length === 0 ? (
            <p className='px-4 py-6 text-center text-sm text-slate-500'>{q ? `Nothing found for "${query}"` : emptyText}</p>
          ) : (
            <div ref={listRef} role='listbox' className='min-h-0 overflow-y-auto p-1.5'>
              {shown.map((o, i) => (
                <div
                  key={o.value}
                  role='option'
                  aria-selected={o.value === value}
                  onClick={() => pick(o)}
                  onMouseEnter={() => setActive(i)}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 ${i === active ? 'bg-blue-50' : ''}`}
                >
                  <div className='min-w-0 flex-1'>
                    <p className='truncate text-sm font-semibold text-ink'>{o.title}</p>
                    {o.sub && <p className='truncate text-xs text-slate-500'>{o.sub}</p>}
                  </div>
                  {o.value === value && <Check className='h-4 w-4 shrink-0 text-blue-600' />}
                </div>
              ))}
            </div>
          )}
          {matches.length > MAX_SHOWN && (
            <p className='shrink-0 border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500'>Showing {MAX_SHOWN} of {matches.length}. Type to narrow down.</p>
          )}
        </div>,
        document.body
      )}
    </Field>
  )
}

export default SearchPicker
