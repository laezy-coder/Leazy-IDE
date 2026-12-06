'use client'

import { useEffect, type RefObject } from 'react'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(',')

interface BackgroundMark {
  el: HTMLElement
  ariaHidden: string | null
}

/**
 * 模态焦点陷阱：打开时聚焦首个可聚焦元素，Tab 在内部循环，
 * 关闭时把焦点还给触发元素。背景用 inert（并补 aria-hidden）隔离。
 */
export function useFocusTrap(ref: RefObject<HTMLElement>, isOpen: boolean): void {
  useEffect(() => {
    if (!isOpen) return
    const container = ref.current
    if (!container) return

    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null

    const getFocusable = (): HTMLElement[] =>
      Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) =>
          el.getAttribute('aria-hidden') !== 'true' &&
          !el.hasAttribute('disabled') &&
          el.getClientRects().length > 0,
      )

    const marks: BackgroundMark[] = []
    let node: HTMLElement | null = container
    while (node && node !== document.body) {
      const parent: HTMLElement | null = node.parentElement
      if (!parent) break
      for (const child of Array.from(parent.children)) {
        if (child === node || !(child instanceof HTMLElement)) continue
        if (child.hasAttribute('inert')) continue
        marks.push({ el: child, ariaHidden: child.getAttribute('aria-hidden') })
        child.setAttribute('inert', '')
        child.setAttribute('aria-hidden', 'true')
      }
      node = parent
    }

    const focusFirst = (): void => {
      const focusables = getFocusable()
      const preferred = container.querySelector<HTMLElement>('[data-autofocus]')
      const target =
        preferred && focusables.includes(preferred) ? preferred : focusables[0] ?? container
      target.focus({ preventScroll: true })
    }

    // 同步聚焦，避免 rAF 在后台/被遮挡窗口中被节流时焦点留在背景。
    focusFirst()
    const raf = window.requestAnimationFrame(() => {
      if (!container.contains(document.activeElement)) focusFirst()
    })
    const timer = window.setTimeout(() => {
      if (!container.contains(document.activeElement)) focusFirst()
    }, 0)

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Tab') return
      const focusables = getFocusable()
      if (focusables.length === 0) {
        e.preventDefault()
        container.focus({ preventScroll: true })
        return
      }
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      const active = document.activeElement

      if (active === container) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
        return
      }
      if (!container.contains(active)) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
        return
      }
      if (e.shiftKey && active === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown, true)

    return () => {
      window.cancelAnimationFrame(raf)
      window.clearTimeout(timer)
      document.removeEventListener('keydown', onKeyDown, true)
      for (const mark of marks) {
        mark.el.removeAttribute('inert')
        if (mark.ariaHidden === null) mark.el.removeAttribute('aria-hidden')
        else mark.el.setAttribute('aria-hidden', mark.ariaHidden)
      }
      if (previous && previous.isConnected && previous !== document.body) {
        previous.focus({ preventScroll: true })
      }
    }
  }, [ref, isOpen])
}
