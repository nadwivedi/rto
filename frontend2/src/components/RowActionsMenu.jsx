import { useEffect, useRef, useState } from 'react'
import { EllipsisVertical } from 'lucide-react'

// ⋮ menu for a row. Fixed position so the table's sideways scroll does not clip it.
const RowActionsMenu = ({ actions, size = 'h-10 w-10' }) => {
  const [pos, setPos] = useState(null)
  const btnRef = useRef(null)
  const menuRef = useRef(null)
  useEffect(() => {
    if (!pos) return undefined
    const close = () => setPos(null)
    const onDown = (e) => {
      if (!menuRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) close()
    }
    const onKey = (e) => { if (e.key === 'Escape') close() }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [pos])
  const toggle = (e) => {
    e.stopPropagation()
    if (pos) { setPos(null); return }
    const r = btnRef.current.getBoundingClientRect()
    const right = window.innerWidth - r.right
    setPos(r.bottom + 200 > window.innerHeight ? { bottom: window.innerHeight - r.top + 6, right } : { top: r.bottom + 6, right })
  }
  return (
    <>
      <button
        ref={btnRef}
        type='button'
        onClick={toggle}
        aria-haspopup='true'
        aria-expanded={Boolean(pos)}
        aria-label='More actions'
        className={`flex ${size} items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.18)] transition hover:border-slate-300 hover:text-ink ${pos ? 'border-slate-300 text-ink' : ''}`}
      >
        <EllipsisVertical className='h-[18px] w-[18px]' />
      </button>
      {pos && (
        <div ref={menuRef} onClick={(e) => e.stopPropagation()} style={{ position: 'fixed', ...pos }} className='z-50 w-48 rounded-xl border border-slate-200/80 bg-white p-1.5 shadow-[0_16px_32px_-12px_rgba(15,23,42,0.25)]'>
          {actions.map((a) => {
            const Icon = a.icon
            return (
              <button key={a.key} type='button' onClick={() => { setPos(null); a.onClick() }} className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition ${a.danger ? 'text-rose-600 hover:bg-rose-50' : 'text-slate-700 hover:bg-slate-50'}`}>
                <Icon className={`h-4 w-4 ${a.danger ? '' : 'text-slate-400'}`} /> {a.label}
              </button>
            )
          })}
        </div>
      )}
    </>
  )
}

export default RowActionsMenu
