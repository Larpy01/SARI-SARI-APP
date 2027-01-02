import { recordEvent } from '../db/record'
import type { Account, StoreDb } from '../db/schema'
import type {
  CashEntryPayload,
  CashWithdrawnPayload,
  LoadSalePayload,
  LoadTopupPayload,
  StoreEventType,
} from '../domain/events'
import { permissionsFor } from '../domain/eventRules'
import { DEFAULT_FEES, loadCost, type FeeRow } from '../domain/fees'
import { newId } from '../domain/ids'
import { can } from '../domain/permissions'
import { PermissionError } from './errors'
import type { Ctx } from './index'

async function record(ctx: Ctx, type: StoreEventType, payload: unknown): Promise<void> {
  if (!permissionsFor(type, payload).every((p) => can(ctx.user.role, p)))
    throw new PermissionError()
  await recordEvent(ctx.db, { type, payload, userId: ctx.user.id })
}

export const countMoney = (ctx: Ctx, account: Account, countedCentavos: number) =>
  record(ctx, 'money.counted', { account, countedCentavos })

export const withdraw = (ctx: Ctx, input: Omit<CashWithdrawnPayload, 'entryId'>) =>
  record(ctx, 'cash.withdrawn', { ...input, entryId: newId() })

export const cashEntry = (ctx: Ctx, input: Omit<CashEntryPayload, 'entryId'>) =>
  record(ctx, 'cash.entry', { ...input, entryId: newId() })

export const topUpLoad = (ctx: Ctx, input: Omit<LoadTopupPayload, 'entryId'>) =>
  record(ctx, 'load.topup', { ...input, entryId: newId() })

export async function sellLoad(
  ctx: Ctx,
  input: Omit<LoadSalePayload, 'entryId' | 'costCentavos'>,
): Promise<void> {
  const costCentavos = loadCost(input.faceCentavos, await loadDiscount(ctx.db))
  await record(ctx, 'load.sale', { ...input, costCentavos, entryId: newId() })
}

/** The owner's chart for a wallet, or the standard one until she changes it. */
export async function feeRows(db: StoreDb, wallet: 'gcash' | 'maya'): Promise<FeeRow[]> {
  return ((await db.settings.get(`fees:${wallet}`))?.value as FeeRow[] | undefined) ?? DEFAULT_FEES
}

export async function loadDiscount(db: StoreDb): Promise<number> {
  return ((await db.settings.get('loadDiscount'))?.value as number | undefined) ?? 0
}

export const saveFees = (ctx: Ctx, wallet: 'gcash' | 'maya', rows: FeeRow[]) =>
  record(ctx, 'fees.changed', { wallet, rows })

export const saveLoadDiscount = (ctx: Ctx, discountPercent: number) =>
  record(ctx, 'load.settings', { discountPercent })
