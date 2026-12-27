import { t } from '../i18n/t'
import { formatPeso } from '../domain/money'

export default function CartPanel({
  cart,
  totalCentavos,
  onQtyChange,
}: {
  cart: any[]
  totalCentavos: number
  onQtyChange: (productId: string, optionId: string, delta: number) => void
}) {
  return (
    <div className="cart-panel" style={{
      background: '#fff',
      padding: '1rem',
      borderRadius: '12px',
      border: '1px solid #ddd',
      boxShadow: '0 4px 6px rgba(0,0,0,0.1)'
    }}>
      <h2 style={{ marginTop: 0 }}>{t('sell.cart')}</h2>
      {cart.length === 0 && <p>{t('sell.cartEmpty')}</p>}
      {cart.map((item) => (
        <div className="cart-line" key={`${item.productId}-${item.optionId}`}>
          <span className="grow">{item.name}</span>
          <div className="qty-control">
            <button type="button" onClick={() => onQtyChange(item.productId, item.optionId, -1)}>−</button>
            <span data-testid={`qty-${item.productId}-${item.optionId}`}>{item.qty}</span>
            <button type="button" onClick={() => onQtyChange(item.productId, item.optionId, 1)}>+</button>
          </div>
          <span style={{ fontWeight: 600 }}>{formatPeso(item.total)}</span>
        </div>
      ))}
      <p style={{ fontSize: '1.25rem', borderTop: '2px solid #eee', paddingTop: '1rem' }}>
        {t('sell.total')}: <strong data-testid="cart-total">{formatPeso(totalCentavos)}</strong>
      </p>
    </div>
  )
}
