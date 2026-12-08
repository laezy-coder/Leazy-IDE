'use client'

import { useMemo } from 'react'
import { useI18n } from '@/i18n'

interface OutlinePanelProps {
  content: string
  language: string
  onJumpToLine: (line: number) => void
}

interface SymbolItem {
  name: string
  type: 'function' | 'class' | 'variable' | 'interface' | 'const'
  line: number
  indent: number
}

const SYMBOL_ICONS: Record<SymbolItem['type'], string> = {
  function: 'ƒ',
  class: 'C',
  variable: 'V',
  interface: 'I',
  const: 'K',
}

function extractSymbols(content: string, language: string): SymbolItem[] {
  const lines = content.split('\n')
  const symbols: SymbolItem[] = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmed = line.trimStart()
    const indent = line.length - trimmed.length

    if (language === 'typescript' || language === 'javascript') {
      const fnMatch = trimmed.match(/^(?:export\s+)?(?:async\s+)?function\s+(\w+)/)
      if (fnMatch) { symbols.push({ name: fnMatch[1], type: 'function', line: i + 1, indent }); continue }

      const arrowMatch = trimmed.match(/^(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?\(/)
      if (arrowMatch) { symbols.push({ name: arrowMatch[1], type: 'function', line: i + 1, indent }); continue }

      const classMatch = trimmed.match(/^(?:export\s+)?(?:abstract\s+)?class\s+(\w+)/)
      if (classMatch) { symbols.push({ name: classMatch[1], type: 'class', line: i + 1, indent }); continue }

      const ifaceMatch = trimmed.match(/^(?:export\s+)?interface\s+(\w+)/)
      if (ifaceMatch) { symbols.push({ name: ifaceMatch[1], type: 'interface', line: i + 1, indent }); continue }

      const constMatch = trimmed.match(/^(?:export\s+)?const\s+(\w+)\s*=/)
      if (constMatch && !arrowMatch) { symbols.push({ name: constMatch[1], type: 'const', line: i + 1, indent }); continue }
    }

    if (language === 'python') {
      const fnMatch = trimmed.match(/^(?:async\s+)?def\s+(\w+)/)
      if (fnMatch) { symbols.push({ name: fnMatch[1], type: 'function', line: i + 1, indent }); continue }
      const classMatch = trimmed.match(/^class\s+(\w+)/)
      if (classMatch) { symbols.push({ name: classMatch[1], type: 'class', line: i + 1, indent }); continue }
    }

    if (language === 'go') {
      const fnMatch = trimmed.match(/^func\s+(?:\([^)]+\)\s+)?(\w+)/)
      if (fnMatch) { symbols.push({ name: fnMatch[1], type: 'function', line: i + 1, indent }); continue }
      const structMatch = trimmed.match(/^type\s+(\w+)\s+struct/)
      if (structMatch) { symbols.push({ name: structMatch[1], type: 'class', line: i + 1, indent }); continue }
    }

    if (language === 'rust') {
      const fnMatch = trimmed.match(/^(?:pub\s+)?(?:async\s+)?fn\s+(\w+)/)
      if (fnMatch) { symbols.push({ name: fnMatch[1], type: 'function', line: i + 1, indent }); continue }
      const structMatch = trimmed.match(/^(?:pub\s+)?struct\s+(\w+)/)
      if (structMatch) { symbols.push({ name: structMatch[1], type: 'class', line: i + 1, indent }); continue }
    }
  }

  return symbols
}

export function OutlinePanel({ content, language, onJumpToLine }: OutlinePanelProps) {
  const { t } = useI18n()
  const symbols = useMemo(() => extractSymbols(content, language), [content, language])

  if (symbols.length === 0) {
    return <p className="px-3 py-3 text-[11px] text-fg-muted">{t('outline.empty')}</p>
  }

  return (
    <ul className="space-y-px px-1.5 py-1.5">
      {symbols.map((sym, i) => (
        <li key={i}>
          <button
            type="button"
            onClick={() => onJumpToLine(sym.line)}
            className="flex h-7 w-full items-center gap-2 rounded-md pr-2.5 text-left text-[12px] text-fg-muted transition-colors hover:bg-bg-hover hover:text-fg"
            style={{ paddingLeft: sym.indent / 2 + 8 }}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded bg-accent-soft font-mono text-[9px] text-accent">
              {SYMBOL_ICONS[sym.type]}
            </span>
            <span className="min-w-0 flex-1 truncate">{sym.name}</span>
            <span className="shrink-0 font-mono text-[10px] tabular-nums text-fg-subtle">{sym.line}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}