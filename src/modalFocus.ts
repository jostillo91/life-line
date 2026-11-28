import { useEffect, useRef, type KeyboardEvent } from 'react'

const focusable = 'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]'

export function useModalFocus(initialFocus: string, onClose: () => void) {
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!initialFocus) return
    const previous = document.activeElement
    dialog.current?.querySelector<HTMLElement>(initialFocus)?.focus()
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus()
    }
  }, [initialFocus])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || !(event.target instanceof HTMLElement)
      || event.target.closest('.overlay') !== event.currentTarget) return
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    }
    if (event.key !== 'Tab') return
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(focusable))
      .filter(control => control.getClientRects().length > 0 && control.tabIndex >= 0)
    const first = controls[0]
    const last = controls.at(-1)
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  return { ref: dialog, onKeyDown }
}
