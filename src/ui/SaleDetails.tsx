import type { SaleRow } from '../db/schema'
import { t } from '../i18n/t'
import Modal from './Modal'
import SaleSummary from './SaleSummary'

export default function SaleDetails({ sale, onClose }: { sale: SaleRow; onClose: () => void }) {
  return (
    <Modal labelledBy="sale-title" onClose={onClose}>
      <h2 id="sale-title">{t('sales.details')}</h2>
      <SaleSummary sale={sale} />
      <div className="actions">
        <button type="button" onClick={onClose}>
          {t('common.close')}
        </button>
      </div>
    </Modal>
  )
}
