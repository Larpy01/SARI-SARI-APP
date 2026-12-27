import { useLiveQuery } from 'dexie-react-hooks'
import type { Ctx } from '../commands'

/** Sales in a range of business days, plus products and stock. */
export function useStoreData(ctx: Ctx, from: string, to: string) {
  return useLiveQuery(async () => {
    const [sales, products, stockRows] = await Promise.all([
      ctx.db.sales.where('businessDay').between(from, to, true, true).toArray(),
      ctx.db.products.orderBy('name').toArray(),
      ctx.db.stock.toArray(),
    ])
    sales.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))
    return { sales, products, stock: new Map(stockRows.map((r) => [r.productId, r])) }
  }, [ctx.db, from, to])
}
