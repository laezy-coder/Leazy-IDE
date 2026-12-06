'use client'

interface StatusBarProps {
  left: string
  right?: string
}

export function StatusBar({ left, right }: StatusBarProps) {
  return (
    <footer className="flex h-7 shrink-0 items-center justify-between border-t border-line-subtle bg-bg-panel px-3 text-[11px] text-fg-muted">
      <span className="flex min-w-0 items-center gap-2">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-ok" />
        <span className="truncate">{left}</span>
      </span>
      <span className="shrink-0 font-mono tabular-nums text-fg-subtle">{right}</span>
    </footer>
  )
}
