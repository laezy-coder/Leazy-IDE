'use client'

import { useMemo, useState } from 'react'
import { renderMarkdown } from '@/lib/markdown'

interface MarkdownPreviewProps {
  content: string
  onChange: (content: string) => void
  readOnly: boolean
}

type ViewMode = 'source' | 'preview' | 'split'

export function MarkdownPreview({ content, onChange, readOnly }: MarkdownPreviewProps) {
  const [mode, setMode] = useState<ViewMode>('split')

  const html = useMemo(() => renderMarkdown(content), [content])

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line-subtle bg-bg-panel px-3">
        <div className="flex items-center gap-0.5 rounded-md border border-line bg-bg-base p-0.5">
          {(['source', 'split', 'preview'] as ViewMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded px-2 py-0.5 text-[11px] font-medium transition duration-[var(--dur-1)] ease-out ${
                mode === m ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:text-fg'
              }`}
            >
              {m === 'source' ? '源码' : m === 'split' ? '并排' : '预览'}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <span className="font-mono text-[10px] tabular-nums text-fg-subtle">
          {content.split('\n').length} 行
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        {mode === 'source' && (
          <textarea
            value={content}
            onChange={(e) => onChange(e.target.value)}
            readOnly={readOnly}
            className="h-full w-full resize-none bg-bg-base p-4 font-mono text-[12.5px] leading-relaxed text-fg focus:outline-none"
            spellCheck={false}
          />
        )}

        {mode === 'preview' && (
          <div className="h-full overflow-auto bg-bg-base p-6">
            <div
              className="md-body"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          </div>
        )}

        {mode === 'split' && (
          <div className="flex h-full">
            <div className="flex w-1/2 flex-col border-r border-line-subtle">
              <div className="shrink-0 border-b border-line-subtle px-3 py-1.5 text-[10px] font-medium uppercase tracking-wider text-fg-subtle">源码</div>
              <textarea
                value={content}
                onChange={(e) => onChange(e.target.value)}
                readOnly={readOnly}
                className="min-h-0 flex-1 resize-none bg-bg-base p-3 font-mono text-[12px] leading-relaxed text-fg focus:outline-none"
                spellCheck={false}
              />
            </div>
            <div className="flex w-1/2 flex-col">
              <div className="shrink-0 border-b border-line-subtle px-3 py-1.5 text-[10px] font-medium uppercase tracking-wider text-fg-subtle">预览</div>
              <div className="min-h-0 flex-1 overflow-auto bg-bg-base p-4">
                <div
                  className="md-body"
                  dangerouslySetInnerHTML={{ __html: html }}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}