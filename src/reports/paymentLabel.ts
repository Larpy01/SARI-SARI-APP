import type { SalePayment } from '../domain/events'
import { t } from '../i18n/t'

export function paymentLabel(p: SalePayment): string {
  if (p.method === 'cash') return t('pay.cash')
  if (p.method === 'utang') return t('pay.utang')
  return `${t(`wallet.${p.wallet}` as const)} ${p.reference}`
}
