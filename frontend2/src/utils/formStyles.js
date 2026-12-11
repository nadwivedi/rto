// Field styles of the Add Fitness look, shared by the other add popups (white fields)
export const formLabelCls = 'block text-xs md:text-sm font-semibold text-gray-700 mb-1'

export const formInputCls = (ring, error = false) =>
  `w-full px-3 py-2 border rounded-lg focus:ring-2 focus:border-transparent bg-white text-gray-800 placeholder:text-gray-400 ${error ? 'border-red-500 focus:ring-red-500 bg-red-50' : `border-gray-300 ${ring}`}`
