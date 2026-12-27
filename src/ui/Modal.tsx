import { useEffect, useRef, type ReactNode } from 'react'

/** A native dialog: focus stays inside and Escape closes it. */
export default function Modal({
  labelledBy,
  onClose,
  children,
}: {
  labelledBy: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog || dialog.open) return
    if (dialog.showModal) dialog.showModal()
    else dialog.setAttribute('open', '')
  }, [])
  return (
    <dialog ref={ref} className="confirm" aria-labelledby={labelledBy} onClose={onClose}>
      {children}
    </dialog>
  )
}
