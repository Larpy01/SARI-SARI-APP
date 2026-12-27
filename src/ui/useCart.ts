import { useState } from 'react'

export interface CartItem {
  productId: string
  optionId: string
  qty: number
}

/** Held by the Shell so the cart is still there after looking at another tab. */
export function useCart() {
  const [cart, setCart] = useState<CartItem[]>([])
  const [requestId, setRequestId] = useState<string | null>(null)
  return { cart, setCart, requestId, setRequestId }
}

export type CartState = ReturnType<typeof useCart>
