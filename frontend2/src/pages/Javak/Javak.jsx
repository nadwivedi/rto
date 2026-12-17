import { useState, useEffect, useRef, useMemo } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import { enforceVehicleNumberFormat } from '../../utils/vehicleNoCheck'
import AddJavakModal from './components/AddJavakModal'
import { CalendarDays, Check, ChevronDown, ClipboardList, ListChecks, Pencil, Plus, Trash2, X } from 'lucide-react'
import { PageWaves, NavbarBand } from '../../components/Waves'
import PageTopBar from '../../layout/PageTopBar'
import RowActionsMenu from '../../components/RowActionsMenu'
import { navSections } from '../../layout/navConfig'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'
const PAGE_SIZE = 400
const inputClass = 'h-10 w-full px-3 border border-slate-200 rounded-[11px] bg-white text-sm text-ink outline-none transition focus:border-teal-500 focus:ring-4 focus:ring-teal-600/10 shadow-[0_1px_2px_rgba(15,23,42,0.05)]'

// The sidebar's own Javak icon, used in the heading
const JavakIcon = navSections.flatMap((s) => s.items).find((i) => i.path === '/javak').icon

// Component for Inline Editing
const EditableCell = ({ value, onSave, onCancel, uppercase }) => {
  const [val, setVal] = useState(value || '');
  const handleSave = () => onSave(val);
  
  return (
    <input
      autoFocus
      type='text'
      className={`w-full px-2 py-1 text-sm border-2 border-teal-400 bg-white focus:ring-2 focus:ring-teal-200 rounded-lg outline-none shadow-sm ${uppercase ? 'uppercase' : ''}`}
      value={val}
      onChange={e => setVal(uppercase ? e.target.value.toUpperCase() : e.target.value)}
      onBlur={handleSave}
      onKeyDown={e => {
        if (e.key === 'Enter') handleSave();
        if (e.key === 'Escape') onCancel();
      }}
    />
  )
}

const Javak = () => {
  const [javaks, setJavaks] = useState([])
  const [loading, setLoading] = useState(true)
  
  // Inline entry state
  const [newEntry, setNewEntry] = useState({
    date: new Date().toISOString().split('T')[0],
    vehicleNo: '',
    partyName: '',
    purpose: '',
    remark: ''
  })
  
  // Refs for keyboard navigation
  const dateRef = useRef(null)
  const vehicleNoRef = useRef(null)
  const partyNameRef = useRef(null)
  const purposeRef = useRef(null)
  const remarkRef = useRef(null)
  
  const [isSaving, setIsSaving] = useState(false)
  
  // Cell inline editing state: { id, field }
  const [editingCell, setEditingCell] = useState(null)

  // Edit modal state
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [editTask, setEditTask] = useState(null)

  // Search + status filter + pagination (400 per page, load more on demand)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('all') // 'all' | 'pending' | 'done'
  const [totalRecords, setTotalRecords] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const searchDebounceRef = useRef(null)
  const prevStatusFilter = useRef(statusFilter)

  const fetchJavaks = async ({ search = searchQuery, status = statusFilter, page = 1, append = false } = {}) => {
    const trimmed = search.trim()
    try {
      if (append) setLoadingMore(true)
      else setLoading(true)

      const response = await axios.get(`${API_URL}/api/javak`, {
        params: {
          page,
          limit: PAGE_SIZE,
          ...(trimmed ? { search: trimmed } : {}),
          ...(status && status !== 'all' ? { status } : {})
        },
        withCredentials: true
      })
      if (response.data.success) {
        const newData = response.data.data || []
        setJavaks(prev => (append ? [...prev, ...newData] : newData))
        setTotalRecords(response.data.totalRecords ?? newData.length)
        setHasMore(Boolean(response.data.hasMore))
      }
    } catch (error) {
      console.error('Error fetching javaks:', error)
      toast.error('Failed to load tasks')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }

  const handleLoadMore = () => {
    if (!hasMore || loadingMore || loading) return
    const nextPage = Math.floor(javaks.length / PAGE_SIZE) + 1
    fetchJavaks({ page: nextPage, append: true })
  }

  useEffect(() => {
    const statusChanged = prevStatusFilter.current !== statusFilter
    prevStatusFilter.current = statusFilter
    const delay = statusChanged ? 0 : 300

    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current)
    searchDebounceRef.current = setTimeout(() => {
      fetchJavaks({ search: searchQuery, status: statusFilter, page: 1, append: false })
    }, delay)

    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current)
    }
  }, [searchQuery, statusFilter])

  const handleToggleStatus = async (id, currentStatus) => {
    const newStatus = !currentStatus
    try {
      setJavaks(prev => {
        const next = prev.map(j => j._id === id ? { ...j, isWorkDone: newStatus } : j)
        if (statusFilter === 'pending' && newStatus) return next.filter(j => j._id !== id)
        if (statusFilter === 'done' && !newStatus) return next.filter(j => j._id !== id)
        return next
      })
      if (statusFilter !== 'all') {
        setTotalRecords(prev => Math.max(0, prev - 1))
      }
      await axios.patch(`${API_URL}/api/javak/${id}/status`, { isWorkDone: newStatus }, { withCredentials: true })
    } catch (error) {
      toast.error('Failed to update status')
      fetchJavaks()
    }
  }

  const handleCellSave = async (id, field, newValue) => {
    setEditingCell(null)
    const task = javaks.find(t => t._id === id)
    if (!task || task[field] === newValue) return

    try {
      // Optimistic locally
      setJavaks(prev => prev.map(j => j._id === id ? { ...j, [field]: newValue } : j))
      // Save it to backend completely
      await axios.put(`${API_URL}/api/javak/${id}`, { ...task, [field]: newValue }, { withCredentials: true })
      toast.success('Updated successfully')
    } catch (err) {
      toast.error('Failed to update field')
      fetchJavaks()
    }
  }

  const handleEdit = (task) => {
    setEditTask(task)
    setIsEditModalOpen(true)
  }

  const handleEditModalClose = () => {
    setIsEditModalOpen(false)
    setEditTask(null)
  }

  const handleEditSuccess = () => {
    handleEditModalClose()
    fetchJavaks()
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this task?')) return
    try {
      await axios.delete(`${API_URL}/api/javak/${id}`, { withCredentials: true })
      toast.success('Task deleted')
      fetchJavaks()
    } catch (error) {
      toast.error('Failed to delete task')
    }
  }



  // --- Inline Entry Logic ---
  const handleEntryChange = (e) => {
    let { name, value } = e.target
    if (name === 'vehicleNo') {
      value = enforceVehicleNumberFormat(newEntry.vehicleNo, value)
    }
    if (name === 'partyName') {
      value = value.toUpperCase()
    }
    setNewEntry(prev => ({ ...prev, [name]: value }))
  }

  const saveNewEntry = async () => {
    if (!newEntry.date || !newEntry.partyName) {
      toast.error('Date and Party Name are required')
      if (!newEntry.date) dateRef.current?.focus()
      else partyNameRef.current?.focus()
      return
    }

    setIsSaving(true)
    try {
      const response = await axios.post(`${API_URL}/api/javak`, newEntry, { withCredentials: true })
      toast.success('Task added successfully')
      
      // Refresh list (respects active search / recent limit)
      fetchJavaks()
      
      // Reset form but keep the date
      setNewEntry(prev => ({
        ...prev,
        vehicleNo: '',
        partyName: '',
        purpose: '',
        remark: ''
      }))
      
      // Focus back to first input box after save
      vehicleNoRef.current?.focus()
    } catch (error) {
      toast.error(error.response?.data?.message || 'Error saving task')
    } finally {
      setIsSaving(false)
    }
  }

  const handleKeyDown = (e, nextRef, isLast = false) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (isLast) {
        saveNewEntry()
      } else {
        nextRef.current?.focus()
      }
    }
  }

  const formatDateHeader = (dateString) => {
    if (!dateString) return 'Unknown Date'
    const parts = dateString.split('-')
    if (parts.length === 3) {
      return `${parts[2]}-${parts[1]}-${parts[0]}`
    }
    return dateString
  }

  const groupedJavaks = useMemo(() => {
    return javaks.reduce((groups, task) => {
      const date = task.date
      if (!groups[date]) groups[date] = []
      groups[date].push(task)
      return groups
    }, {})
  }, [javaks])

  const sortedDates = useMemo(
    () => Object.keys(groupedJavaks).sort((a, b) => new Date(b) - new Date(a)),
    [groupedJavaks]
  )

  const hasSearch = searchQuery.trim().length > 0

  // Status choices (dropdown next to the heading)
  const STATUS_VIEWS = [
    { value: 'all', label: 'All Tasks' },
    { value: 'pending', label: 'Pending' },
    { value: 'done', label: 'Work Done' },
  ]
  const statusLabel = (STATUS_VIEWS.find((v) => v.value === statusFilter) || STATUS_VIEWS[0]).label
  const statCards = [
    { key: 'total', label: hasSearch ? 'Matching Tasks' : statusFilter === 'all' ? 'Total Tasks' : `${statusLabel} Tasks`, value: totalRecords, icon: ClipboardList, color: '#115e59', soft: '#e3f5ef', wave: '#c9ede1' },
    { key: 'shown', label: 'Shown', value: javaks.length, note: hasMore ? 'Load more below' : 'All loaded', icon: ListChecks, color: '#1e40af', soft: '#e6effb', wave: '#cfe0f6' },
    { key: 'dates', label: 'Dates', value: sortedDates.length, note: 'Day-wise groups', icon: CalendarDays, color: '#6d28d9', soft: '#eeeafb', wave: '#ddd5f6' },
  ]
  const labelCls = 'mb-1.5 ml-0.5 block text-xs font-semibold uppercase tracking-wide text-slate-500'

  return (
    <>
    <div className='relative isolate min-h-screen bg-canvas'>
      {/* Waves and navbar band: same teal as the Leads page */}
      <PageWaves palette='teal' />
      <NavbarBand palette='teal' compact />
      <main className='mx-auto max-w-[1400px] px-3 py-4 pb-8 sm:px-5 md:py-6 lg:px-8'>
        <PageTopBar
          current='Javak (Notes)'
          scope='javak'
          boxedMenu
          badge='count'
          divider
          className='mb-5'
          search={{ value: searchQuery, onChange: setSearchQuery, placeholder: 'Search by party name or vehicle number...', upperCase: true }}
        />

        {/* Page heading, with the status on the right */}
        <div className='mb-5 flex flex-wrap items-center justify-between gap-4'>
          <div className='flex min-w-0 items-center gap-4'>
            <span className='relative flex h-[60px] w-[60px] shrink-0 items-center justify-center sm:h-16 sm:w-16'>
              <svg viewBox='0 0 64 64' aria-hidden='true' className='absolute inset-0 h-full w-full drop-shadow-[0_8px_14px_rgba(20,102,107,0.3)]'>
                <defs>
                  <linearGradient id='javakHex' x1='0' y1='0' x2='1' y2='1'>
                    <stop offset='0' stopColor='#14666b' />
                    <stop offset='1' stopColor='#0f5559' />
                  </linearGradient>
                </defs>
                <path d='M27 3.6a10 10 0 0 1 10 0l17.7 10.2a10 10 0 0 1 5 8.7v19a10 10 0 0 1-5 8.7L37 60.4a10 10 0 0 1-10 0L9.3 50.2a10 10 0 0 1-5-8.7v-19a10 10 0 0 1 5-8.7z' fill='url(#javakHex)' />
              </svg>
              <JavakIcon className='relative h-7 w-7 text-white sm:h-8 sm:w-8' strokeWidth={2.2} />
            </span>
            <div className='min-w-0'>
              <h1 className='text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]'>Javak Register</h1>
              <p className='mt-0.5 text-sm text-slate-600 sm:text-[17px]'>Daily work notes, grouped by date</p>
            </div>
          </div>
          <label className='relative flex h-11 shrink-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-white/90 pl-3.5 pr-3 text-[15px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04),0_6px_16px_-10px_rgba(30,64,175,0.3)] transition hover:border-blue-200'>
            <ListChecks aria-hidden='true' className='h-[18px] w-[18px] text-slate-700' />
            <span>{statusLabel}</span>
            <ChevronDown aria-hidden='true' className='h-4 w-4 text-slate-600' />
            <select
              aria-label='Task status'
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className='absolute inset-0 cursor-pointer opacity-0'
            >
              {STATUS_VIEWS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
            </select>
          </label>
        </div>

        {/* Summary cards (Leads card design) */}
        <div className='mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4'>
          {statCards.map((c) => {
            const CardIcon = c.icon
            return (
              <div
                key={c.key}
                className='relative flex h-full min-h-[86px] items-center gap-4 overflow-hidden rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_26px_-18px_rgba(30,41,90,0.3)]'
              >
                <svg aria-hidden='true' viewBox='0 0 160 70' preserveAspectRatio='none' className='pointer-events-none absolute bottom-0 right-0 h-[62%] w-[58%]'>
                  <path d='M0 70 C 30 66, 45 40, 72 44 S 118 30, 132 14 S 152 2, 160 0 L160 70 Z' fill={c.wave} fillOpacity='0.55' />
                  <path d='M20 70 C 48 68, 66 52, 92 54 S 132 40, 160 22 L160 70 Z' fill={c.wave} fillOpacity='0.7' />
                </svg>
                <span className='relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl' style={{ backgroundColor: c.soft, color: c.color }}>
                  <CardIcon className='h-6 w-6' strokeWidth={2.2} />
                </span>
                <span className='relative min-w-0'>
                  <span className='block truncate text-sm font-semibold text-ink'>{c.label}</span>
                  <span className='mt-1 flex items-baseline gap-2 whitespace-nowrap'>
                    <span className='text-2xl font-bold leading-none tracking-tight text-ink'>{c.value}</span>
                    {c.note && <span className='truncate text-xs text-slate-500'>{c.note}</span>}
                  </span>
                </span>
              </div>
            )
          })}
        </div>

        {/* Quick add: same card and toolbar as Leads */}
        <div className='relative mb-5 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl'>
          <div className='flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5'>
            <h2 className='flex items-center gap-2 text-[15px] font-bold text-ink'>
              <span className='flex h-8 w-8 items-center justify-center rounded-lg bg-[#e3f5ef] text-[#14666b]'><Plus className='h-4 w-4' strokeWidth={2.4} /></span>
              Quick Add Task
            </h2>
            <p className='text-xs font-medium text-slate-500'>
              Press <kbd className='mx-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#0f5559] shadow-sm'>ENTER</kbd> on Remark to save
            </p>
          </div>

          <div className='overflow-x-auto bg-gradient-to-r from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef] px-4 py-4 sm:px-5'>
            {/* Headers sit above their inputs for a spreadsheet feel */}
            <div className='flex min-w-[800px] gap-3'>
              <div className='w-40 shrink-0'>
                <label className={labelCls}>Date *</label>
                <input
                  ref={dateRef}
                  type='date'
                  name='date'
                  value={newEntry.date}
                  onChange={handleEntryChange}
                  onKeyDown={(e) => handleKeyDown(e, vehicleNoRef)}
                  className={inputClass}
                />
              </div>

              <div className='w-44 shrink-0'>
                <label className={labelCls}>Vehicle No</label>
                <input
                  ref={vehicleNoRef}
                  autoFocus
                  type='text'
                  name='vehicleNo'
                  value={newEntry.vehicleNo}
                  onChange={handleEntryChange}
                  onKeyDown={(e) => handleKeyDown(e, partyNameRef)}
                  placeholder='Ex: CG04...'
                  className={`${inputClass} uppercase`}
                />
              </div>

              <div className='min-w-[160px] flex-1'>
                <label className={labelCls}>Party Name *</label>
                <input
                  ref={partyNameRef}
                  type='text'
                  name='partyName'
                  value={newEntry.partyName}
                  onChange={handleEntryChange}
                  onKeyDown={(e) => handleKeyDown(e, purposeRef)}
                  placeholder='Type Party Name'
                  className={`${inputClass} uppercase placeholder:normal-case`}
                />
              </div>

              <div className='w-48 shrink-0'>
                <label className={labelCls}>Purpose / Work</label>
                <input
                  ref={purposeRef}
                  type='text'
                  name='purpose'
                  value={newEntry.purpose}
                  onChange={handleEntryChange}
                  onKeyDown={(e) => handleKeyDown(e, remarkRef)}
                  placeholder='Permit, Tax, etc.'
                  className={inputClass}
                />
              </div>

              <div className='w-56 shrink-0'>
                <label className={labelCls}>Remark</label>
                <div className='relative'>
                  <input
                    ref={remarkRef}
                    type='text'
                    name='remark'
                    value={newEntry.remark}
                    onChange={handleEntryChange}
                    onKeyDown={(e) => handleKeyDown(e, null, true)}
                    placeholder='Notes... (Press Enter to Save)'
                    className={`${inputClass} pl-3 pr-10`}
                  />
                  <div className='absolute right-3 top-0 flex h-full items-center justify-center text-[#14666b] opacity-60'>
                    <svg className='h-4 w-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeLinejoin='round' strokeWidth='2' d='M14 5l7 7m0 0l-7 7m7-7H3' /></svg>
                  </div>
                </div>
              </div>
            </div>
          </div>
          {isSaving && (
            <div className='absolute left-0 top-0 h-1 w-full overflow-hidden bg-teal-100'>
              <div className='h-full w-1/3 animate-[moveIndeterminate_1s_infinite_linear] bg-gradient-to-r from-[#14666b] to-teal-400'></div>
            </div>
          )}
        </div>

        {/* Count line (as the "Showing" line on Leads) */}
        <p className='mb-3 text-sm text-slate-600'>
          Showing <b className='text-ink'>{javaks.length}</b> of <b className='text-ink'>{totalRecords}</b>
          {hasSearch ? ' matches' : ' tasks'}
          {hasMore && <span className='text-slate-400'> — use Load more below</span>}
        </p>

        {/* Tasks grouped by date */}
        {loading && javaks.length === 0 ? (
          <div className='flex h-64 items-center justify-center rounded-2xl border border-gray-200 bg-white shadow-2xl'>
            <div className='h-10 w-10 animate-spin rounded-full border-4 border-[#14666b] border-r-transparent'></div>
          </div>
        ) : sortedDates.length === 0 ? (
          <div className='flex flex-col items-center gap-2 rounded-2xl border border-gray-200 bg-white px-6 py-16 text-center shadow-2xl'>
            <span className='flex h-14 w-14 items-center justify-center rounded-full bg-[#e3f5ef] text-[#14666b]'>
              {hasSearch ? (
                <svg className='h-7 w-7' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeLinejoin='round' strokeWidth='2' d='M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z' /></svg>
              ) : (
                <svg className='h-7 w-7' fill='none' stroke='currentColor' viewBox='0 0 24 24'><path strokeLinecap='round' strokeLinejoin='round' strokeWidth='2' d='M12 4v16m8-8H4' /></svg>
              )}
            </span>
            {hasSearch ? (
              <>
                <p className='font-semibold text-ink'>No matching tasks</p>
                <p className='text-sm text-slate-500'>No party name or vehicle number matches &quot;{searchQuery.trim()}&quot;</p>
                <button
                  type='button'
                  onClick={() => setSearchQuery('')}
                  className='mt-2 h-10 cursor-pointer rounded-[11px] border border-slate-200 bg-white px-4 text-[13px] font-medium text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] hover:bg-slate-50'
                >
                  Clear search
                </button>
              </>
            ) : (
              <>
                <p className='font-semibold text-ink'>No tracked tasks yet</p>
                <p className='text-sm text-slate-500'>Type into the boxes above and press Enter to save your first task!</p>
              </>
            )}
          </div>
        ) : (
          <div className='space-y-5'>
            {sortedDates.map(date => (
              <div key={date} className='overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl'>
                <div className='border-b border-slate-100 bg-gradient-to-r from-[#eef2f8] via-[#eef6f4] to-[#e3f5ef] px-4 py-3 sm:px-5'>
                  <h2 className='flex items-center gap-2 text-sm font-bold text-ink'>
                    <CalendarDays className='h-[18px] w-[18px] text-[#14666b]' />
                    {formatDateHeader(date)}
                    <span className='rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0f5559] ring-1 ring-teal-100'>{groupedJavaks[date].length}</span>
                  </h2>
                </div>

                <div className='overflow-x-auto'>
                  <table className='w-full text-left'>
                    <thead>
                      <tr className='bg-[#eef2f8] text-xs font-bold uppercase tracking-wide text-ink'>
                        <th className='w-44 whitespace-nowrap py-3 pl-6 pr-3'>Vehicle No</th>
                        <th className='w-64 whitespace-nowrap px-3 py-3'>Party Name</th>
                        <th className='w-56 whitespace-nowrap px-3 py-3'>Purpose</th>
                        <th className='w-56 whitespace-nowrap px-3 py-3'>Remark</th>
                        <th className='w-32 whitespace-nowrap px-3 py-3 text-center'>Status</th>
                        <th className='w-28 whitespace-nowrap px-3 py-3 pr-6 text-center'>Actions</th>
                      </tr>
                    </thead>
                    <tbody className='divide-y divide-slate-100'>
                      {groupedJavaks[date].map((task) => (
                        <tr key={task._id} className='transition-colors hover:bg-[#f6f9fd]'>
                          <td className='w-44 cursor-pointer py-3 pl-6 pr-3 text-sm font-bold text-ink hover:bg-[#e3f5ef]/60' onClick={() => setEditingCell({ id: task._id, field: 'vehicleNo'})}>
                            {editingCell?.id === task._id && editingCell?.field === 'vehicleNo' ?
                              <EditableCell uppercase value={task.vehicleNo} onCancel={() => setEditingCell(null)} onSave={(val) => handleCellSave(task._id, 'vehicleNo', val)} /> :
                              (task.vehicleNo || '-')}
                          </td>
                          <td className='w-64 cursor-pointer px-3 py-3 text-sm font-semibold text-slate-800 hover:bg-[#e3f5ef]/60' onClick={() => setEditingCell({ id: task._id, field: 'partyName'})}>
                            {editingCell?.id === task._id && editingCell?.field === 'partyName' ?
                              <EditableCell uppercase value={task.partyName} onCancel={() => setEditingCell(null)} onSave={(val) => handleCellSave(task._id, 'partyName', val)} /> :
                              task.partyName}
                          </td>
                          <td className='w-56 cursor-pointer px-3 py-3 text-sm text-slate-700 hover:bg-[#e3f5ef]/60' onClick={() => setEditingCell({ id: task._id, field: 'purpose'})}>
                            {editingCell?.id === task._id && editingCell?.field === 'purpose' ?
                              <EditableCell value={task.purpose} onCancel={() => setEditingCell(null)} onSave={(val) => handleCellSave(task._id, 'purpose', val)} /> :
                              (task.purpose || '-')}
                          </td>
                          <td className='w-56 max-w-xs cursor-pointer truncate px-3 py-3 text-sm text-slate-600 hover:bg-[#e3f5ef]/60' title={task.remark} onClick={() => setEditingCell({ id: task._id, field: 'remark'})}>
                            {editingCell?.id === task._id && editingCell?.field === 'remark' ?
                              <EditableCell value={task.remark} onCancel={() => setEditingCell(null)} onSave={(val) => handleCellSave(task._id, 'remark', val)} /> :
                              (task.remark || '-')}
                          </td>
                          <td className='w-32 px-3 py-3 text-center'>
                            <button
                              onClick={() => handleToggleStatus(task._id, task.isWorkDone)}
                              className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold ring-1 transition ${
                                task.isWorkDone
                                  ? 'bg-emerald-50 text-emerald-700 ring-emerald-200 hover:bg-emerald-100'
                                  : 'bg-rose-50 text-rose-600 ring-rose-200 hover:bg-rose-100'
                              }`}
                              title={task.isWorkDone ? 'Mark as Not Done' : 'Mark as Done'}
                            >
                              {task.isWorkDone ? <Check className='h-4 w-4' strokeWidth={2.6} /> : <X className='h-4 w-4' strokeWidth={2.6} />}
                              {task.isWorkDone ? 'Done' : 'Pending'}
                            </button>
                          </td>
                          <td className='w-28 whitespace-nowrap px-3 py-3 pr-6'>
                            <div className='flex justify-center'>
                              <RowActionsMenu
                                size='h-9 w-9'
                                actions={[
                                  { key: 'edit', label: 'Edit', icon: Pencil, onClick: () => handleEdit(task) },
                                  { key: 'delete', label: 'Delete', icon: Trash2, onClick: () => handleDelete(task._id), danger: true },
                                ]}
                              />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}

            {hasMore && (
              <div className='flex flex-col items-center gap-2 py-2'>
                <button
                  type='button'
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className='inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.05)] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60'
                >
                  {loadingMore ? (
                    <>
                      <span className='h-4 w-4 animate-spin rounded-full border-2 border-[#14666b] border-t-transparent' />
                      Loading more...
                    </>
                  ) : (
                    <>
                      Load more
                      <span className='text-xs font-normal text-slate-500'>
                        ({javaks.length} of {totalRecords} shown)
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>

      {/* Popup sits outside the page layer so the sidebar can't cover it */}
      <AddJavakModal
        isOpen={isEditModalOpen}
        onClose={handleEditModalClose}
        onSuccess={handleEditSuccess}
        editData={editTask}
      />

      {/* Simple animation definition for the loader */}
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes moveIndeterminate {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(300%); }
        }
      `}} />
    </>
  )
}

export default Javak
