import React, { useState, useEffect, useMemo } from 'react'
import axios from 'axios'
import { toast } from 'react-toastify'
import sectionGroups from '../../utils/sectionConfig'
import { useAuth } from '../../context/AuthContext'
import { Users, Plus, Pencil, Trash2, X } from 'lucide-react'
import { SettingsCard, Badge, primaryBtnCls, secondaryBtnCls, inputCls, labelCls } from './SettingsUI'

const API_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000'

const EmployeeManagement = () => {
  const { user } = useAuth()
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(false)
  const [showModal, setShowModal] = useState(false)
  const [editingId, setEditingId] = useState(null)

  const enabledFeatures = user?.features || {}
  const visibleGroups = useMemo(() =>
    sectionGroups.map(group => ({
      ...group,
      sections: group.sections.filter(s => {
        if (s.key === 'vehicleDetails') return enabledFeatures.rcDetails === true
        if (s.key === 'greenTax') return enabledFeatures.greenTax === true
        if (s.key === 'professionalTax') return enabledFeatures.professionalTax === true
        if (s.key === 'forms') return enabledFeatures.forms === true
        return true
      })
    })).filter(group => group.sections.length > 0),
    [enabledFeatures.rcDetails, enabledFeatures.greenTax, enabledFeatures.professionalTax, enabledFeatures.forms]
  )
  const visibleSectionKeys = useMemo(() => visibleGroups.flatMap(g => g.sections.map(s => s.key)), [visibleGroups])
  const visibleDefaultSections = useMemo(() => Object.fromEntries(visibleSectionKeys.map(k => [k, true])), [visibleSectionKeys])
  
  const [formData, setFormData] = useState({
    name: '',
    mobile: '',
    password: '',
    isActive: true,
    permissions: {
      view: true,
      add: false,
      edit: false
    },
    sections: { ...visibleDefaultSections }
  })

  // Fetch all employees
  const fetchEmployees = async () => {
    try {
      setLoading(true)
      const res = await axios.get(`${API_URL}/api/employees`, { withCredentials: true })
      if (res.data.success) {
        setEmployees(res.data.data)
      }
    } catch (error) {
      console.error('Error fetching employees:', error)
      toast.error('Failed to load employees')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchEmployees()
  }, [])

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target
    if (name.startsWith('perm_')) {
      const permName = name.replace('perm_', '')
      setFormData({
        ...formData,
        permissions: {
          ...formData.permissions,
          [permName]: checked
        }
      })
    } else if (name.startsWith('sec_')) {
      const secKey = name.replace('sec_', '')
      setFormData({
        ...formData,
        sections: {
          ...formData.sections,
          [secKey]: checked
        }
      })
    } else if (name === 'mobile') {
      const digits = value.replace(/\D/g, '').slice(0, 10)
      setFormData({ ...formData, mobile: digits })
    } else {
      setFormData({
        ...formData,
        [name]: type === 'checkbox' ? checked : value
      })
    }
  }

  const handleGroupToggle = (groupId, checked) => {
    const group = visibleGroups.find(g => g.id === groupId)
    if (!group) return
    const updated = { ...formData.sections }
    group.sections.forEach(s => { updated[s.key] = checked })
    setFormData({ ...formData, sections: updated })
  }

  const resetForm = () => {
    setFormData({
      name: '',
      mobile: '',
      password: '',
      isActive: true,
      permissions: { view: true, add: false, edit: false },
      sections: { ...visibleDefaultSections }
    })
    setEditingId(null)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!formData.name || !formData.mobile || (!editingId && !formData.password)) {
      toast.error('Name, mobile, and password are required.')
      return
    }

    try {
      if (editingId) {
        const payload = { ...formData }
        if (!payload.password) delete payload.password // don't send empty string if unchanged
        
        await axios.put(`${API_URL}/api/employees/${editingId}`, payload, { withCredentials: true })
        toast.success('Employee updated successfully')
      } else {
        await axios.post(`${API_URL}/api/employees`, formData, { withCredentials: true })
        toast.success('Employee created successfully')
      }
      
      fetchEmployees()
      setShowModal(false)
      resetForm()
    } catch (error) {
      console.error('Error saving employee:', error)
      toast.error(error.response?.data?.message || 'Failed to save employee')
    }
  }

  const handleEdit = (emp) => {
    setFormData({
      name: emp.name,
      mobile: emp.mobile,
      password: '', // leave blank unless they want to change
      isActive: emp.isActive,
      permissions: emp.permissions || { view: true, add: false, edit: false },
      sections: emp.sections
        ? { ...visibleDefaultSections, ...Object.fromEntries(Object.entries(emp.sections).filter(([k]) => visibleSectionKeys.includes(k))) }
        : { ...visibleDefaultSections }
    })
    setEditingId(emp._id)
    setShowModal(true)
  }

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this employee?')) {
      try {
        await axios.delete(`${API_URL}/api/employees/${id}`, { withCredentials: true })
        toast.success('Employee deleted successfully')
        fetchEmployees()
      } catch (error) {
        toast.error('Failed to delete employee')
      }
    }
  }
  
  const enabledSectionCount = (sections) => {
    if (!sections) return visibleSectionKeys.length
    return visibleSectionKeys.filter(k => sections[k] !== false).length
  }

  return (
    <SettingsCard
      icon={Users}
      title='Employee Management'
      description='Create and manage staff accounts and permissions'
      bodyClassName='p-0'
      action={
        <button
          type='button'
          onClick={() => { resetForm(); setShowModal(true); }}
          className={primaryBtnCls}
        >
          <Plus className='h-4 w-4' strokeWidth={2.4} /> Add Employee
        </button>
      }
    >
      {loading ? (
        <div className='px-6 py-10 text-center text-sm text-slate-500'>Loading employees...</div>
      ) : (
        <div>
          {/* Table for Desktop */}
          <div className='hidden md:block overflow-x-auto'>
            <table className='w-full text-left text-sm'>
              <thead className='border-b border-slate-100 bg-slate-50/70 text-xs font-semibold uppercase tracking-wider text-slate-500'>
                <tr>
                  <th className='px-6 py-3'>Name</th>
                  <th className='px-4 py-3'>Mobile</th>
                  <th className='px-4 py-3'>Status</th>
                  <th className='px-4 py-3'>Permissions</th>
                  <th className='px-4 py-3'>Sections</th>
                  <th className='px-6 py-3 text-right'>Actions</th>
                </tr>
              </thead>
              <tbody>
                  {employees.length === 0 ? (
                    <tr>
                      <td colSpan="6" className='px-6 py-10 text-center text-sm text-slate-500'>No employees found.</td>
                    </tr>
                  ) : (
                    employees.map(emp => (
                      <tr key={emp._id} className='border-b border-slate-100 transition-colors last:border-0 hover:bg-slate-50/60'>
                        <td className='px-6 py-3.5'>
                          <div className='flex items-center gap-3'>
                            <span className='flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#eaf0fb] text-xs font-semibold text-[#102a5c]'>{emp.name.charAt(0).toUpperCase()}</span>
                            <span className='font-medium text-ink'>{emp.name}</span>
                          </div>
                        </td>
                        <td className='px-4 py-3.5 text-slate-600'>{emp.mobile}</td>
                        <td className='px-4 py-3'>
                          <Badge tone={emp.isActive ? 'green' : 'red'}>{emp.isActive ? 'Active' : 'Inactive'}</Badge>
                        </td>
                        <td className='px-4 py-3'>
                          <div className='flex gap-1 text-xs'>
                            <span className={`px-1.5 py-0.5 rounded-md font-medium ${emp.permissions?.view ? 'bg-[#eaf0fb] text-[#102a5c]' : 'bg-slate-100 text-slate-400 line-through'}`}>View</span>
                            <span className={`px-1.5 py-0.5 rounded-md font-medium ${emp.permissions?.add ? 'bg-[#eaf0fb] text-[#102a5c]' : 'bg-slate-100 text-slate-400 line-through'}`}>Add</span>
                            <span className={`px-1.5 py-0.5 rounded-md font-medium ${emp.permissions?.edit ? 'bg-[#eaf0fb] text-[#102a5c]' : 'bg-slate-100 text-slate-400 line-through'}`}>Edit</span>
                          </div>
                        </td>
                        <td className='px-4 py-3'>
                          <span className='text-xs font-medium text-gray-600'>
                            {enabledSectionCount(emp.sections)}/{visibleSectionKeys.length}
                          </span>
                        </td>
                        <td className='px-6 py-3.5 text-right'>
                          <button onClick={() => handleEdit(emp)} className='mr-1 inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-[#102a5c] transition hover:bg-[#eaf0fb]'><Pencil className='h-3.5 w-3.5' />Edit</button>
                          <button onClick={() => handleDelete(emp._id)} className='inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-red-600 transition hover:bg-red-50'><Trash2 className='h-3.5 w-3.5' />Delete</button>
                        </td>
                      </tr>
                    ))
                  )}
              </tbody>
            </table>
          </div>

          {/* Cards for Mobile */}
          <div className='space-y-3 p-4 md:hidden'>
            {employees.length === 0 ? (
              <div className='text-center py-8 bg-gray-50 rounded-xl border border-dashed border-gray-300 text-gray-500 text-sm font-medium'>
                No employees found
              </div>
            ) : (
              employees.map(emp => (
                <div key={emp._id} className='rounded-xl border border-slate-200 bg-white p-4 shadow-sm'>
                  <div className='flex justify-between items-start mb-3'>
                    <div className='flex items-center gap-3'>
                      <div className='w-10 h-10 rounded-full bg-[#eaf0fb] text-[#102a5c] flex items-center justify-center font-semibold text-sm'>
                        {emp.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <h3 className='font-bold text-slate-900 text-sm'>{emp.name}</h3>
                        <p className='text-xs text-slate-500 font-medium mt-0.5'>{emp.mobile}</p>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${emp.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                      {emp.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  
                  <div className='flex items-center justify-between mt-4 pt-3 border-t border-slate-200'>
                    <div className='flex gap-1.5'>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-tight ${emp.permissions?.view ? 'bg-[#eaf0fb] text-[#102a5c]' : 'bg-slate-100 text-slate-400'}`}>View</span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-tight ${emp.permissions?.add ? 'bg-[#eaf0fb] text-[#102a5c]' : 'bg-slate-100 text-slate-400'}`}>Add</span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-tight ${emp.permissions?.edit ? 'bg-[#eaf0fb] text-[#102a5c]' : 'bg-slate-100 text-slate-400'}`}>Edit</span>
                    </div>
                  </div>
                  <div className='flex items-center justify-between mt-2'>
                    <span className='text-[10px] font-medium text-slate-500'>
                      Sections: {enabledSectionCount(emp.sections)}/{visibleSectionKeys.length}
                    </span>
                    <div className='flex gap-4'>
                      <button onClick={() => handleEdit(emp)} className='text-xs font-semibold text-[#102a5c] active:scale-95 transition-transform'>Edit</button>
                      <button onClick={() => handleDelete(emp._id)} className='text-xs font-semibold text-red-600 active:scale-95 transition-transform'>Delete</button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Modal for Add/Edit */}
      {showModal && (
        <div className='fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm'>
          <div className='popup-surface bg-white rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[90vh]'>
            <div className='flex shrink-0 items-center justify-between border-b border-slate-200/80 bg-white px-5 py-4'>
              <div className='flex items-center gap-3'>
                <span className='flex h-9 w-9 items-center justify-center rounded-xl bg-[#eaf0fb] text-[#102a5c]'><Users className='h-[18px] w-[18px]' /></span>
                <h3 className='text-base font-semibold text-ink'>{editingId ? 'Edit Employee' : 'Add New Employee'}</h3>
              </div>
              <button type='button' onClick={() => setShowModal(false)} aria-label='Close' className='flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-ink'><X className='h-5 w-5' /></button>
            </div>
            <div className='p-6 overflow-y-auto flex-1'>
              <form id='employee-form' onSubmit={handleSubmit} className='space-y-4'>
                <div>
                  <label className={labelCls}>Name *</label>
                  <input type='text' name='name' value={formData.name} onChange={handleInputChange} required className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Mobile Number *</label>
                  <input type='text' name='mobile' value={formData.mobile} onChange={handleInputChange} maxLength={10} required className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Password {editingId && '(Leave blank to keep current)'}</label>
                  <input type='password' name='password' value={formData.password} onChange={handleInputChange} required={!editingId} className={inputCls} />
                </div>
                
                <div className='pt-2'>
                  <label className={labelCls}>Permissions</label>
                  <div className='flex flex-wrap gap-x-5 gap-y-2 text-slate-700'>
                    <label className='flex items-center gap-2 text-sm'>
                      <input type='checkbox' name='perm_view' checked={formData.permissions.view} onChange={handleInputChange} className='h-4 w-4 rounded accent-[#102a5c]' />
                      View Data
                    </label>
                    <label className='flex items-center gap-2 text-sm'>
                      <input type='checkbox' name='perm_add' checked={formData.permissions.add} onChange={handleInputChange} className='h-4 w-4 rounded accent-[#102a5c]' />
                      Add New
                    </label>
                    <label className='flex items-center gap-2 text-sm'>
                      <input type='checkbox' name='perm_edit' checked={formData.permissions.edit} onChange={handleInputChange} className='h-4 w-4 rounded accent-[#102a5c]' />
                      Edit Existing
                    </label>
                  </div>
                </div>

                <div className='pt-2'>
                  <label className='flex items-center gap-2 text-sm font-semibold text-gray-700'>
                    <input type='checkbox' name='isActive' checked={formData.isActive} onChange={handleInputChange} className='h-4 w-4 rounded accent-[#102a5c]' />
                    Account is Active
                  </label>
                </div>

                <div className='mt-4 border-t border-slate-100 pt-4'>
                  <div className='flex items-center justify-between mb-3'>
                    <label className='text-[13px] font-medium text-slate-700'>Accessible Sections</label>
                    <span className='text-xs text-gray-400'>
                      {visibleSectionKeys.filter(k => formData.sections[k] !== false).length}/{visibleSectionKeys.length} enabled
                    </span>
                  </div>
                  <div className='space-y-3 pr-1'>
                    {visibleGroups.map(group => {
                      const allChecked = group.sections.every(s => formData.sections[s.key] !== false)
                      const someChecked = group.sections.some(s => formData.sections[s.key] !== false)
                      return (
                        <div key={group.id} className='rounded-xl border border-slate-200 bg-slate-50/60 p-3'>
                          <label className='flex items-center gap-2 text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-2 cursor-pointer'>
                            <input
                              type='checkbox'
                              checked={allChecked}
                              ref={el => { if (el) el.indeterminate = someChecked && !allChecked }}
                              onChange={(e) => handleGroupToggle(group.id, e.target.checked)}
                              className='h-4 w-4 rounded accent-[#102a5c]'
                            />
                            {group.label}
                          </label>
                          <div className='grid grid-cols-2 gap-1.5'>
                            {group.sections.map(s => (
                              <label key={s.key} className='flex items-center gap-1.5 text-xs cursor-pointer'>
                                <input
                                  type='checkbox'
                                  name={`sec_${s.key}`}
                                  checked={formData.sections[s.key] !== false}
                                  onChange={handleInputChange}
                                  className='h-3.5 w-3.5 rounded accent-[#102a5c]'
                                />
                                <span>{s.icon}</span>
                                <span>{s.label}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </form>
            </div>
            <div className='flex shrink-0 justify-end gap-2.5 border-t border-slate-200/80 bg-white px-5 py-4'>
              <button type='button' onClick={() => setShowModal(false)} className={secondaryBtnCls}>Cancel</button>
              <button type='submit' form='employee-form' className={primaryBtnCls}>Save Employee</button>
            </div>
          </div>
        </div>
      )}
    </SettingsCard>
  )
}

export default EmployeeManagement
