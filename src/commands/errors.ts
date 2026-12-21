export class PermissionError extends Error {
  constructor(message = 'You are not allowed to do that') {
    super(message)
    this.name = 'PermissionError'
  }
}

export class InsufficientStockError extends Error {
  productId: string
  available: number

  constructor(productId: string, available: number) {
    super(`Only ${available} in stock`)
    this.name = 'InsufficientStockError'
    this.productId = productId
    this.available = available
  }
}
