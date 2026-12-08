'use client'

import { toMediaUrl } from '@/lib/media'
import { useI18n } from '@/i18n'

interface MediaPreviewProps {
  path: string
  name: string
  kind: 'video' | 'audio'
}

export function MediaPreview({ path, name, kind }: MediaPreviewProps) {
  const { t } = useI18n()
  const src = toMediaUrl(path)

  return (
    <div className="flex h-full min-h-0 flex-col bg-bg-base">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line-subtle bg-bg-panel px-3">
        <span className="truncate text-[11px] text-fg-muted">{name}</span>
        <span className="shrink-0 rounded bg-bg-elevated px-1.5 py-0.5 font-mono text-[10px] uppercase text-fg-subtle">
          {kind}
        </span>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-4">
        {kind === 'video' ? (
          <video
            src={src}
            controls
            autoPlay={false}
            className="max-h-full max-w-full rounded-md bg-bg-base shadow-menu"
          >
            {t('preview.videoUnsupported')}
          </video>
        ) : (
          <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-card border border-line-subtle bg-bg-panel p-6 shadow-panel">
            <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 18V5l12-2v13" />
                <circle cx="6" cy="18" r="3" />
                <circle cx="18" cy="16" r="3" />
              </svg>
            </div>
            <p className="w-full truncate text-center text-[13px] font-medium text-fg" title={name}>
              {name}
            </p>
            <audio src={src} controls className="w-full">
              {t('preview.audioUnsupported')}
            </audio>
          </div>
        )}
      </div>
    </div>
  )
}