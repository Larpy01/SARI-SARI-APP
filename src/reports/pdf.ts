import type { ProductRow, StockRow } from '../db/schema'
import { availablePieces } from '../db/projections'
import { formatPeso } from '../domain/money'
import { t } from '../i18n/t'
import type { Summary } from './summary'
import type { SaleRow } from '../db/schema'

// The built-in PDF fonts have no peso sign.
const money = (centavos: number) => formatPeso(centavos).replace('₱', 'PHP ')

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', {
    timeZone: 'Asia/Manila',
    dateStyle: 'medium',
    timeStyle: 'short',
  })

export interface ReportData {
  from: string
  to: string
  summary: Summary
  sales: SaleRow[]
  products: ProductRow[]
  stock: Map<string, StockRow>
}

/** Builds the report and saves it. The PDF library is loaded only when first needed. */
export async function downloadReport({ from, to, summary, sales, products, stock }: ReportData) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])
  const doc = new jsPDF()
  let y = 16
  doc.setFontSize(16)
  doc.text(`${t('app.title')}: ${t('nav.reports')}`, 14, y)
  doc.setFontSize(10)
  doc.text(`${t('report.period')}: ${from} - ${to}`, 14, (y += 7))
  doc.text(t('report.deviceOnly'), 14, (y += 5), { maxWidth: 180 })
  y += 8

  function table(title: string, head: string[], body: (string | number)[][]) {
    if (y > 260) {
      doc.addPage()
      y = 16
    }
    doc.setFontSize(12)
    doc.text(title, 14, y)
    autoTable(doc, {
      startY: y + 3,
      head: [head],
      body: body.length ? body : [[t('report.empty'), ...head.slice(1).map(() => '')]],
      styles: { fontSize: 9 },
      headStyles: { fillColor: [23, 29, 40] },
    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10
  }

  table(
    t('nav.overview'),
    [t('report.sales'), t('sales.count'), t('report.average'), t('report.items'), t('report.profit')],
    [
      [
        money(summary.totalCentavos),
        summary.count,
        money(summary.averageCentavos),
        summary.pieces,
        money(summary.profitCentavos),
      ],
    ],
  )
  doc.setFontSize(8)
  doc.text(t('report.profitNote', { n: summary.linesWithoutCost }), 14, y - 5, { maxWidth: 180 })
  y += 3
  table(
    t('report.byPayment'),
    [t('sales.payment'), t('sales.amount')],
    Object.entries(summary.byPayment).map(([key, value]) => [
      key === 'cash' ? t('pay.cash') : t(`wallet.${key as 'gcash' | 'maya' | 'other'}`),
      money(value),
    ]),
  )
  table(
    t('report.byDay'),
    [t('report.day'), t('sales.count'), t('sales.amount')],
    summary.byDay.filter((d) => d.count).map((d) => [d.key, d.count, money(d.totalCentavos)]),
  )
  table(
    t('report.byProduct'),
    [t('report.product'), t('report.pieces'), t('sales.amount')],
    summary.byProduct.map((p) => [p.name, p.pieces, money(p.totalCentavos)]),
  )
  table(
    t('report.transactions'),
    [t('report.receipt'), t('sales.date'), t('sales.item'), t('sales.payment'), t('sales.amount')],
    sales
      .filter((s) => !s.voidedAt)
      .map((s) => [
        s.receiptNo,
        when(s.recordedAt),
        s.lines.map((l) => `${l.qty} x ${l.name} (${l.label})`).join('\n'),
        s.payment.method === 'cash'
          ? t('pay.cash')
          : `${t(`wallet.${s.payment.wallet}`)} ${s.payment.reference}`,
        money(s.totalCentavos),
      ]),
  )
  table(
    t('report.voided'),
    [t('report.receipt'), t('report.reason'), t('sales.amount')],
    summary.voided.map((s) => [s.receiptNo, s.voidReason ?? '', money(s.totalCentavos)]),
  )
  table(
    t('report.stock'),
    [t('report.product'), t('report.pieces')],
    products.filter((p) => p.active).map((p) => [p.name, availablePieces(stock.get(p.productId))]),
  )
  doc.save(`sari-sari-report-${from}-to-${to}.pdf`)
}
