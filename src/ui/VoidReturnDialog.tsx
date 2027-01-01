import { t } from '../i18n/t'
import Modal from './Modal'

/** Asks what happened to the items before a sale is voided. */
export default function VoidReturnDialog({
  counted,
  onAnswer,
  onCancel,
}: {
  counted: boolean
  onAnswer: (returned: boolean) => void
  onCancel: () => void
}) {
  return (
    <Modal labelledBy="void-return-title" onClose={onCancel}>
      <h2 id="void-return-title">{t('sales.returnedTitle')}</h2>
      {counted && <p className="error">{t('sales.returnedCounted')}</p>}
      {/* Cancel comes first so that it takes focus: pressing Enter changes nothing. */}
      <div className="form-grid">
        <button type="button" onClick={onCancel}>
          {t('pay.cancel')}
        </button>
        <button type="button" onClick={() => onAnswer(true)}>
          {t('sales.returnedYes')}
        </button>
        <button type="button" onClick={() => onAnswer(false)}>
          {t('sales.returnedNo')}
        </button>
      </div>
    </Modal>
  )
}
