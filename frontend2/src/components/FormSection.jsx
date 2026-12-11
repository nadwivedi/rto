// Numbered section heading of the Add Fitness look, shared by the other add popups
export const SectionTitle = ({ n, color, children, right }) => (
  <div className='mb-3 md:mb-4 flex items-center justify-between gap-2'>
    <h3 className='text-base md:text-lg font-bold text-gray-800 flex items-center gap-2'>
      <span className={`${color} text-white w-6 h-6 md:w-8 md:h-8 rounded-full flex items-center justify-center text-xs md:text-sm`}>{n}</span>
      {children}
    </h3>
    {right}
  </div>
)
