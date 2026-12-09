import { Link } from 'react-router-dom'

// Records made from Order Book work carry the order number; tap it to open the Order Book on that order
const OrderBadge = ({ number }) => {
  if (!number) return null
  return (
    <Link
      to={`/order-book?search=${encodeURIComponent(number)}`}
      onClick={(e) => e.stopPropagation()}
      title='Open in Order Book'
      className='mt-0.5 inline-flex w-fit items-center rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-700 ring-1 ring-blue-200 hover:bg-blue-100'
    >
      {number}
    </Link>
  )
}

export default OrderBadge
