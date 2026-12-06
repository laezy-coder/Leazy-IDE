'use client'

export type EmptyIllustration = 'file' | 'folder' | 'search' | 'git' | 'none'

interface EmptyStateProps {
  message: string
  actionLabel?: string
  onAction?: () => void
  shortcut?: string
  className?: string
  /** 空状态插画，默认文档；传 none 关闭。 */
  illustration?: EmptyIllustration
}

const subtle = 'var(--fg-subtle)'

function Illustration({ variant }: { variant: EmptyIllustration }) {
  if (variant === 'none') return null

  return (
    <svg
      width="96"
      height="72"
      viewBox="0 0 96 72"
      fill="none"
      aria-hidden="true"
      className="animate-pop shrink-0"
    >
      <circle cx="48" cy="36" r="29" style={{ fill: 'var(--accent-soft)' }} />

      {variant === 'file' && (
        <>
          <rect
            x="32"
            y="12"
            width="38"
            height="46"
            rx="6"
            transform="rotate(7 51 35)"
            style={{ fill: 'var(--bg-panel)' }}
            stroke="var(--fg-subtle)"
            strokeOpacity="0.45"
          />
          <rect
            x="25"
            y="8"
            width="38"
            height="50"
            rx="6"
            style={{ fill: 'var(--bg-panel)', stroke: 'var(--fg-subtle)' }}
            strokeWidth="1.4"
          />
          <path d="M25 46h38" stroke="var(--line-subtle)" />
          <rect x="33" y="40" width="17" height="3" rx="1.5" style={{ fill: 'var(--fg-subtle)' }} opacity="0.65" />
          <rect x="33" y="25" width="22" height="3" rx="1.5" style={{ fill: subtle }} opacity="0.45" />
          <rect x="33" y="32" width="15" height="3" rx="1.5" style={{ fill: subtle }} opacity="0.35" />
          <path d="M47 8v13l4.5-3 4.5 3V8z" style={{ fill: 'var(--accent)' }} />
        </>
      )}

      {variant === 'folder' && (
        <>
          <path
            d="M20 24a5 5 0 0 1 5-5h11l5 5h25a5 5 0 0 1 5 5v21a5 5 0 0 1-5 5H25a5 5 0 0 1-5-5z"
            style={{ fill: 'var(--bg-panel)', stroke: 'var(--fg-subtle)' }}
            strokeWidth="1.4"
          />
          <path d="M20 31h51" stroke="var(--line)" />
          <rect x="35" y="39" width="20" height="3" rx="1.5" style={{ fill: 'var(--fg-subtle)' }} opacity="0.4" />
          <rect x="39" y="46" width="12" height="3" rx="1.5" style={{ fill: 'var(--fg-subtle)' }} opacity="0.3" />
          <circle cx="70" cy="19" r="6" style={{ fill: 'var(--accent)' }} />
          <path d="M70 16.2v5.6M67.2 19h5.6" stroke="var(--accent-fg)" strokeWidth="1.4" strokeLinecap="round" />
        </>
      )}

      {variant === 'search' && (
        <>
          <rect
            x="21"
            y="14"
            width="34"
            height="44"
            rx="5"
            style={{ fill: 'var(--bg-panel)', stroke: 'var(--fg-subtle)' }}
            strokeWidth="1.3"
          />
          <path d="M21 24h34" stroke="var(--line)" />
          <rect x="28" y="31" width="18" height="3" rx="1.5" style={{ fill: 'var(--fg-subtle)' }} opacity="0.45" />
          <rect x="28" y="38" width="13" height="3" rx="1.5" style={{ fill: 'var(--fg-subtle)' }} opacity="0.35" />
          <circle cx="60" cy="36" r="13" style={{ fill: 'var(--bg-panel)', stroke: 'var(--fg-muted)' }} strokeWidth="2.2" />
          <circle cx="60" cy="36" r="7" style={{ fill: 'var(--accent-soft)' }} />
          <path d="M69.5 45.5 79 55" stroke="var(--fg-muted)" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}

      {variant === 'git' && (
        <>
          <path d="M32 22v30" stroke="var(--fg-subtle)" strokeWidth="2" strokeLinecap="round" />
          <path
            d="M32 37c0-9 6-13 14-13h6"
            stroke="var(--fg-subtle)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="3 3"
          />
          <circle cx="32" cy="20" r="6" style={{ fill: 'var(--accent)' }} />
          <circle cx="32" cy="53" r="6" style={{ fill: 'var(--bg-panel)', stroke: 'var(--fg-muted)' }} strokeWidth="2" />
          <circle cx="59" cy="24" r="6" style={{ fill: 'var(--bg-panel)', stroke: 'var(--fg-muted)' }} strokeWidth="2" />
          <path d="M56.5 24h5" stroke="var(--fg-muted)" strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}
    </svg>
  )
}

/** 三行式空状态：插画 + 说明 + 主操作与快捷键。 */
export function EmptyState({
  message,
  actionLabel,
  onAction,
  shortcut,
  className,
  illustration = 'file',
}: EmptyStateProps) {
  return (
    <div
      className={`mx-auto flex w-full max-w-[320px] flex-col items-center justify-center gap-3 px-4 py-8 text-center ${
        className ?? ''
      }`}
    >
      <Illustration variant={illustration} />
      <p className="text-[13px] leading-relaxed text-fg-muted">{message}</p>
      {actionLabel && onAction && (
        <button type="button" onClick={onAction} className="btn btn-primary">
          {actionLabel}
        </button>
      )}
      {shortcut && <span className="kbd">{shortcut}</span>}
    </div>
  )
}
