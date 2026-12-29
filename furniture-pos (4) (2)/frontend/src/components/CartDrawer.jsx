import { Link } from 'react-router-dom'
import { useCart } from '../context/CartContext'
import Img from './Img'
import Price from './Price'
import QtyStepper from './QtyStepper'
import Sheet from './Sheet'

export default function CartDrawer() {
  const { items, open, setOpen, setQty, remove, subtotal, count } = useCart()
  const close = () => setOpen(false)
  return (
    <Sheet open={open} onClose={close} title={`Your cart${count ? ` (${count})` : ''}`} width="md:max-w-md"
      footer={items.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-baseline justify-between"><span className="text-bark">Subtotal</span><Price value={subtotal} className="text-xl font-bold" /></div>
          <p className="hint !mt-0">Delivery is added at checkout. No payment is taken online.</p>
          <Link to="/checkout" onClick={close} className="btn btn-primary w-full">Go to checkout</Link>
          <Link to="/cart" onClick={close} className="btn btn-outline w-full">View full cart</Link>
        </div>
      )}>
      {items.length === 0 ? (
        <div className="text-center py-10">
          <p className="font-semibold text-lg">Your cart is empty</p>
          <p className="text-bark mt-1">Pick a piece you like and it will wait here.</p>
          <Link to="/shop" onClick={close} className="btn btn-primary mt-6">Browse furniture</Link>
        </div>
      ) : (
        <ul className="divide-y divide-grain -my-5">
          {items.map((i) => (
            <li key={i.key} className="flex gap-4 py-5">
              <Img src={i.image} alt="" className="w-20 h-20 rounded-lg object-cover shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-semibold leading-snug">{i.name}</p>
                {Object.keys(i.variations).length > 0 && <p className="text-[.8125rem] text-bark">{Object.values(i.variations).join(', ')}</p>}
                <Price value={i.unit_price} className="text-sm mt-1 block" />
                <div className="flex items-center justify-between mt-2.5">
                  <QtyStepper small value={i.quantity} max={i.max} onChange={(q) => setQty(i.key, q)} label={`quantity of ${i.name}`} />
                  <button type="button" onClick={() => remove(i.key)} className="text-[.8125rem] link text-bark">Remove</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
