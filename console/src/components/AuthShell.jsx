// The frame around the login and sign up forms
const AuthShell = ({ title, sub, children }) => (
  <div className='min-h-screen bg-gray-900 flex items-center justify-center px-4 py-10'>
    <div className='w-full max-w-md'>
      <div className='text-center mb-6'>
        <p className='text-white text-2xl font-bold'>RTO Sarthi</p>
        <p className='text-xs text-indigo-300 font-semibold uppercase tracking-wider'>API Console</p>
      </div>
      <div className='bg-white rounded-2xl shadow-xl p-6'>
        <h1 className='text-xl font-bold text-gray-900'>{title}</h1>
        {sub && <p className='text-sm text-gray-500 mt-1 mb-4'>{sub}</p>}
        {children}
      </div>
      <p className='text-center text-xs text-gray-500 mt-4'>Vehicle RC and Chassis to Vehicle APIs for India</p>
    </div>
  </div>
)

export const inputClass = 'w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent'
export const labelClass = 'block text-xs font-semibold text-gray-600 mb-1'

export default AuthShell
