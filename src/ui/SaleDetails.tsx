import type { SaleRow } from '../db/schema'
import { formatPeso } from '../domain/money'
import { t } from '../i18n/t'
import Modal from './Modal'

export default function SaleDetails({ sale, onClose }: { sale: SaleRow; onClose: () => void }) {
  const p = sale.payment
  const paid = p.method === 'cash' ? (p.tenderedCentavos ?? sale.totalCentavos) : sale.totalCentavos
  return (
    <Modal labelledBy="sale-title" onClose={onClose}>
      <h2 id="sale-title">{t('sales.details')}</h2>
      {sale.voidedAt && (
        <p className="error">
          {t('sales.voided')}: {sale.voidReason}
        </p>
      )}
      <dl className="facts">
        <dt>{t('report.receipt')}</dt>
        <dd>{sale.receiptNo}</dd>
        <dt>{t('sales.date')}</dt>
        <dd>
          {new Date(sale.recordedAt).toLocaleString('en-PH', {
            timeZone: 'Asia/Manila',
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
        </dd>
        <dt>{t('sales.payment')}</dt>
        <dd>{p.method === 'cash' ? t('pay.cash') : `${t(`wallet.${p.wallet}`)} ${p.reference}`}</dd>
      </dl>
      <table className="data">
        <thead>
          <tr>
            <th scope="col">{t('sales.item')}</th>
            <th scope="col" className="num">
              {t('sales.qty')}
            </th>
            <th scope="col" className="num">
              {t('sales.amount')}
            </th>
          </tr>
        </thead>
        <tbody>
          {sale.lines.map((line) => (
            <tr key={`${line.productId}-${line.optionId}`}>
              <td>
                {line.name}
                <small className="sub">
                  {line.label}, {formatPeso(line.unitPriceCentavos)}
                </small>
              </td>
              <td className="num">{line.qty}</td>
              <td className="num">{formatPeso(line.unitPriceCentavos * line.qty)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="facts">
        <dt>{t('sell.total')}</dt>
        <dd>
          <strong>{formatPeso(sale.totalCentavos)}</strong>
        </dd>
        <dt>{t('pay.paid')}</dt>
        <dd>{formatPeso(paid)}</dd>
        <dt>{t('pay.change')}</dt>
        <dd>{formatPeso(paid - sale.totalCentavos)}</dd>
      </dl>
      <div className="actions">
        <button type="button" onClick={onClose}>
          {t('common.close')}
        </button>
      </div>
    </Modal>
  )
}
