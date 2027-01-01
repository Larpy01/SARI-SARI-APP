import { render, screen } from '@testing-library/react'
import { openStoreDb } from '../db/schema'
import { newId } from '../domain/ids'
import { t } from '../i18n/t'
import { productPayload } from '../test/fixtures'
import ProductForm from './ProductForm'

it('does not let a cashier change the pieces in a price option', () => {
  const db = openStoreDb('test-' + newId())
  render(
    <ProductForm
      ctx={{ db, user: { id: 'u', role: 'cashier' } }}
      product={{ ...productPayload(), updatedAt: '2026-12-31T00:00:00.000Z' }}
      onDone={() => {}}
    />,
  )
  expect(screen.getByLabelText(`${t('product.optionPieces')} 1`)).toBeDisabled()
  db.close()
})
