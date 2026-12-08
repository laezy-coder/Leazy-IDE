'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SearchProgress, SearchResultItem } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { useI18n } from '@/i18n'
import { EmptyState } from './EmptyState'
import { Icon, FileIcon } from './Icon'

interface SearchPanelProps {
  workspacePath: string | null
  workspaceName: string | null
  onOpenFile?: (path: string, line?: number) => void
  /** 侧边栏紧凑模式。 */
  compact?: boolean
  /** 递增时聚焦输入框。 */
  autoFocusToken?: number
  /** 递增时清空搜索。 */
  clearToken?: number
}

type SearchMode = 'content' | 'filename'
type EngineHint = NonNullable<SearchProgress['engineHint']>

export function SearchPanel({
  workspacePath,
  workspaceName,
  onOpenFile,
  compact,
  autoFocusToken,
  clearToken,
}: SearchPanelProps) {
  const { t } = useI18n()
  const [pattern, setPattern] = useState('')
  const [replacement, setReplacement] = useState('')
  const [isRegex, setIsRegex] = useState(false)
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [mode, setMode] = useState<SearchMode>('content')
  const [includeGlob, setIncludeGlob] = useState('')
  const [excludeGlob, setExcludeGlob] = useState('')
  const [showReplace, setShowReplace] = useState(false)
  const [showOptions, setShowOptions] = useState(false)

  const [results, setResults] = useState<SearchResultItem[]>([])
  const [scanned, setScanned] = useState(0)
  const [searching, setSearching] = useState(false)
  const [engine, setEngine] = useState<'everything' | 'filesystem' | 'index' | null>(null)
  const [engineHint, setEngineHint] = useState<EngineHint | null>(null)
  const [everythingPath, setEverythingPath] = useState<string | null>(null)
  const [cliInstalling, setCliInstalling] = useState(false)
  const [startingEverything, setStartingEverything] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [replaceInfo, setReplaceInfo] = useState<string | null>(null)
  const [searchedPattern, setSearchedPattern] = useState('')
  const [expandedFiles, setExpandedFiles] = useState<Set<string>>(new Set())
  const inputRef = useRef<HTMLInputElement>(null)

  const totalMatches = results.reduce((sum, r) => sum + r.matches.length, 0)

  useEffect(() => {
    if (!autoFocusToken) return
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [autoFocusToken])

  useEffect(() => {
    if (!clearToken) return
    setPattern('')
    setReplacement('')
    setResults([])
    setScanned(0)
    setEngine(null)
    setError(null)
    setReplaceInfo(null)
    setSearchedPattern('')
  }, [clearToken])

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    void leazy.settings.get({ key: 'integrations.everythingPath' }).then((res) => {
      if (res.ok && res.data) setEverythingPath(res.data)
    })
  }, [])

  const handlePickEverything = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy) return
    const res = await leazy.app.pickEverything()
    if (!res.ok || !res.data) return
    setEverythingPath(res.data)
    setEngine(null)
    setEngineHint(null)
    await leazy.settings.set({ key: 'integrations.everythingPath', value: res.data })
  }, [])

  const handleSearch = useCallback(async () => {
    if (!workspacePath || !pattern.trim()) return
    const leazy = getLeazy()
    if (!leazy) return

    setSearching(true)
    setError(null)
    setReplaceInfo(null)
    setResults([])
    setEngine(null)
    setEngineHint(null)
    setExpandedFiles(new Set())
    setSearchedPattern(pattern.trim())

    try {
      if (mode === 'filename') {
        const res = await leazy.search.find({
          root: workspacePath,
          pattern: pattern,
          isRegex,
          caseSensitive,
          wholeWord: false,
          mode: 'filename',
          everythingPath: everythingPath ?? undefined,
          includeGlob: includeGlob || undefined,
          excludeGlob: excludeGlob || undefined,
          maxResults: 200,
        })
        if (res.ok) {
          setResults(res.data.items)
          setScanned(res.data.scanned)
          setEngine(res.data.engine ?? 'filesystem')
          setEngineHint(res.data.engineHint ?? null)
        } else {
          setError(res.error.message)
        }
      } else {
        const res = await leazy.search.find({
          root: workspacePath,
          pattern,
          isRegex,
          caseSensitive,
          wholeWord,
          mode: 'content',
          includeGlob: includeGlob || undefined,
          excludeGlob: excludeGlob || undefined,
          maxResults: 1000,
        })
        if (res.ok) {
          setResults(res.data.items)
          setScanned(res.data.scanned)
          setEngine(res.data.engine ?? 'filesystem')
          setEngineHint(null)
          const expanded = new Set<string>()
          for (const item of res.data.items.slice(0, 5)) expanded.add(item.path)
          setExpandedFiles(expanded)
        } else {
          setError(res.error.message)
        }
      }
    } catch (e) {
      setError(String(e))
    } finally {
      setSearching(false)
    }
  }, [workspacePath, pattern, isRegex, caseSensitive, wholeWord, mode, includeGlob, excludeGlob, everythingPath])

  const handleInstallCli = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy) return
    setCliInstalling(true)
    setError(null)
    try {
      const res = await leazy.app.installEverythingCli()
      if (!res.ok) {
        setError(res.error.message)
        return
      }
      await handleSearch()
    } finally {
      setCliInstalling(false)
    }
  }, [handleSearch])

  const handleStartEverything = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy) return
    setStartingEverything(true)
    setError(null)
    try {
      const res = await leazy.app.startEverything({ path: everythingPath ?? undefined })
      if (!res.ok) {
        setError(res.error.message)
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 1200))
      await handleSearch()
    } finally {
      setStartingEverything(false)
    }
  }, [everythingPath, handleSearch])

  const handleReplace = useCallback(async () => {
    if (!workspacePath || !pattern.trim()) return
    const leazy = getLeazy()
    if (!leazy) return

    const confirmed = window.confirm(
      t('search.confirmReplace', {
        workspace: workspaceName ?? '',
        pattern,
        replacement,
        files: results.length,
      }),
    )
    if (!confirmed) return

    setSearching(true)
    setError(null)
    setReplaceInfo(null)

    try {
      const res = await leazy.search.replace({
        root: workspacePath,
        pattern,
        replacement,
        isRegex,
        caseSensitive,
        wholeWord,
        includeGlob: includeGlob || undefined,
        excludeGlob: excludeGlob || undefined,
      })
      if (res.ok) {
        setReplaceInfo(
          t('search.replaced', {
            matches: res.data.replacedMatches,
            files: res.data.replacedFiles,
          }),
        )
        void handleSearch()
      } else {
        setError(res.error.message)
      }
    } catch (e) {
      setError(String(e))
    } finally {
      setSearching(false)
    }
  }, [t, workspacePath, workspaceName, pattern, replacement, isRegex, caseSensitive, wholeWord, includeGlob, excludeGlob, results.length, handleSearch])

  const toggleFile = useCallback((path: string) => {
    setExpandedFiles((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }, [])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        void handleSearch()
      }
    },
    [handleSearch],
  )

  if (!workspacePath) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-bg-elevated text-fg-subtle">
          <Icon name="search" size={16} />
        </span>
        <p className="text-xs text-fg-muted">{t('search.noWorkspace')}</p>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className={`shrink-0 border-b border-line-subtle bg-bg-panel ${compact ? 'p-2' : 'p-3'}`}>
        <div className="mb-2 flex items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-md border border-line bg-bg-base p-0.5">
            <button
              type="button"
              onClick={() => setMode('content')}
              className={`rounded px-2 py-0.5 text-[11px] font-medium transition duration-[var(--dur-1)] ease-out ${
                mode === 'content' ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:text-fg'
              }`}
            >
              {t('search.content')}
            </button>
            <button
              type="button"
              onClick={() => setMode('filename')}
              className={`rounded px-2 py-0.5 text-[11px] font-medium transition duration-[var(--dur-1)] ease-out ${
                mode === 'filename' ? 'bg-accent-soft text-accent' : 'text-fg-muted hover:text-fg'
              }`}
            >
              {t('search.filename')}
            </button>
          </div>
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            className={`btn btn-ghost h-6 gap-1 px-1.5 text-[11px] ${showOptions ? 'bg-bg-hover text-fg' : ''}`}
            title={t('search.optionsTitle')}
          >
            <Icon name="settings" size={13} /> {t('search.options')}
          </button>
        </div>

        {mode === 'filename' && (
          everythingPath ? (
            <div className="mb-2 space-y-1 text-[10.5px]">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-fg-subtle">
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    engine === 'everything'
                      ? 'bg-ok'
                      : engine === 'filesystem'
                        ? 'bg-warn'
                        : 'bg-fg-subtle'
                  }`}
                />
                <span className="min-w-0 max-w-[150px] truncate" title={everythingPath}>
                  Everything · {everythingPath.split(/[/\\]/).pop()}
                </span>
                <button
                  type="button"
                  onClick={() => void handlePickEverything()}
                  className="btn btn-ghost ml-auto h-5 px-1.5 text-[10px]"
                >
                  {t('search.change')}
                </button>
              </div>

              {engine === 'filesystem' && engineHint === 'no-cli' && (
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-warn">
                    {t('search.noCli')}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleInstallCli()}
                    disabled={cliInstalling}
                    className="btn btn-primary h-5 shrink-0 px-2 text-[10px]"
                  >
                    {cliInstalling ? t('search.installing') : t('search.installCli')}
                  </button>
                </div>
              )}

              {engine === 'filesystem' && engineHint === 'not-running' && (
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-warn">{t('search.notRunning')}</span>
                  <button
                    type="button"
                    onClick={() => void handleStartEverything()}
                    disabled={startingEverything}
                    className="btn btn-primary h-5 shrink-0 px-2 text-[10px]"
                  >
                    {startingEverything ? t('search.starting') : t('search.start')}
                  </button>
                </div>
              )}

              {engine === 'filesystem' && engineHint === 'unsupported' && (
                <p className="text-fg-subtle">{t('search.unsupported')}</p>
              )}

              {engine === 'filesystem' && engineHint === 'error' && (
                <p className="text-warn">{t('search.indexError')}</p>
              )}
            </div>
          ) : (
            <div className="mb-2 flex items-start gap-2 rounded-md border border-line-subtle bg-bg-base p-2.5">
              <Icon name="search" size={13} className="mt-0.5 shrink-0 text-fg-subtle" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-fg">{t('search.notConnectedTitle')}</p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-fg-subtle">
                  {t('search.notConnectedHint')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handlePickEverything()}
                className="btn btn-primary h-6 shrink-0 px-2 text-[10.5px]"
              >
                {t('search.pick')}
              </button>
            </div>
          )
        )}

        <div className="flex items-center gap-1.5">
          <input
            ref={inputRef}
            type="text"
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              mode === 'content' ? t('search.contentPlaceholder') : t('search.filenamePlaceholder')
            }
            className="field h-8 min-w-0 flex-1 text-[12px]"
          />
          <button
            type="button"
            onClick={() => void handleSearch()}
            disabled={searching || !pattern.trim()}
            className={`btn btn-primary h-8 ${compact ? 'px-2 text-[11px]' : 'px-3'}`}
          >
            {searching ? t('search.searching') : t('search.searchAction')}
          </button>
        </div>

        {showReplace && mode === 'content' && (
          <div className="mt-1.5 flex items-center gap-1.5">
            <input
              type="text"
              value={replacement}
              onChange={(e) => setReplacement(e.target.value)}
              placeholder={t('search.replacePlaceholder')}
              className="field h-8 min-w-0 flex-1 text-[12px]"
            />
            <button
              type="button"
              onClick={() => void handleReplace()}
              disabled={searching || !pattern.trim() || results.length === 0}
              className="btn h-8 px-3"
            >
              {t('search.replace')}
            </button>
          </div>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <label className="flex cursor-pointer select-none items-center gap-1.5 text-[11px] text-fg-muted transition-colors hover:text-fg">
            <input
              type="checkbox"
              checked={isRegex}
              onChange={(e) => setIsRegex(e.target.checked)}
              className="h-3.5 w-3.5 rounded"
            />
            {t('search.regex')}
          </label>
          <label className="flex cursor-pointer select-none items-center gap-1.5 text-[11px] text-fg-muted transition-colors hover:text-fg">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={(e) => setCaseSensitive(e.target.checked)}
              className="h-3.5 w-3.5 rounded"
            />
            {t('search.caseSensitive')}
          </label>
          {mode === 'content' && (
            <label className="flex cursor-pointer select-none items-center gap-1.5 text-[11px] text-fg-muted transition-colors hover:text-fg">
              <input
                type="checkbox"
                checked={wholeWord}
                onChange={(e) => setWholeWord(e.target.checked)}
                className="h-3.5 w-3.5 rounded"
              />
              {t('search.wholeWord')}
            </label>
          )}
          {mode === 'content' && (
            <button
              type="button"
              onClick={() => setShowReplace((v) => !v)}
              className={`btn btn-ghost ml-auto h-6 px-1.5 text-[11px] ${showReplace ? 'bg-bg-hover text-fg' : ''}`}
            >
              {showReplace ? t('search.hideReplace') : t('search.replace')}
            </button>
          )}
        </div>

        {showOptions && (
          <div className="mt-2 space-y-1.5 border-t border-line-subtle pt-2">
            <input
              type="text"
              value={includeGlob}
              onChange={(e) => setIncludeGlob(e.target.value)}
              placeholder={t('search.includePlaceholder')}
              className="field h-8 w-full text-[11px]"
            />
            <input
              type="text"
              value={excludeGlob}
              onChange={(e) => setExcludeGlob(e.target.value)}
              placeholder={t('search.excludePlaceholder')}
              className="field h-8 w-full text-[11px]"
            />
          </div>
        )}
      </div>

      {error && <div className="shrink-0 px-3 py-1.5 text-[11px] text-danger">{error}</div>}
      {replaceInfo && <div className="shrink-0 px-3 py-1.5 text-[11px] text-ok">{replaceInfo}</div>}

      <div className="shrink-0 border-b border-line-subtle px-3 py-1.5 text-[11px] text-fg-muted">
        {searching
          ? t('search.searching')
          : results.length > 0
            ? mode === 'filename'
              ? engine === 'everything'
                ? t('search.filesEverything', { files: results.length })
                : t('search.filesScanned', { files: results.length, scanned })
              : engine === 'index'
                ? t('search.contentMatchesIndex', {
                    files: results.length,
                    matches: totalMatches,
                    scanned,
                  })
                : engine === 'everything'
                  ? t('search.contentMatchesEverything', {
                      files: results.length,
                      matches: totalMatches,
                    })
                  : t('search.contentMatchesScanned', {
                      files: results.length,
                      matches: totalMatches,
                      scanned,
                    })
            : pattern.trim()
              ? t('search.noResults')
              : t('search.enterHint')}
      </div>

      <div className="min-h-0 flex-1 overflow-auto py-1">
        {results.length === 0 &&
          !searching &&
          !error &&
          pattern.trim() !== '' &&
          pattern.trim() === searchedPattern && (
            <EmptyState
              className="h-full"
              illustration="search"
              message={t('search.notFound', { pattern: pattern.trim() })}
              actionLabel={t('search.searchAgain')}
              onAction={() => void handleSearch()}
              shortcut="Ctrl+F"
            />
          )}
        {results.map((item) => {
          const fileName = item.path.split(/[/\\]/).pop() ?? item.path
          const relPath = workspacePath ? item.path.slice(workspacePath.length + 1) : item.path
          const isExpanded = expandedFiles.has(item.path) || mode === 'filename'

          return (
            <div key={item.path} className="border-b border-line-subtle last:border-b-0">
              <button
                type="button"
                onClick={() => {
                  if (mode === 'filename') onOpenFile?.(item.path)
                  else toggleFile(item.path)
                }}
                className="flex w-full items-start gap-1.5 px-3 py-2 text-left transition-colors hover:bg-bg-hover"
              >
                {mode === 'content' && (
                  <span className="mt-[3px] flex shrink-0 items-center text-fg-subtle">
                    <Icon name={isExpanded ? 'chevron-down' : 'chevron-right'} size={12} />
                  </span>
                )}
                <span className="mt-[1px] flex shrink-0 items-center">
                  <FileIcon name={fileName} size={14} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-fg">
                      {fileName}
                    </span>
                    {item.matches.length > 0 && (
                      <span className="shrink-0 rounded bg-bg-elevated px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-fg-subtle">
                        {item.matches.length}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] text-fg-subtle">{relPath}</span>
                </span>
              </button>

              {isExpanded && item.matches.length > 0 && (
                <ul className="pb-1">
                  {item.matches.map((match, mi) => (
                    <li key={mi}>
                      <button
                        type="button"
                        onClick={() => onOpenFile?.(item.path, match.line)}
                        className="flex w-full items-start gap-2 px-7 py-1 text-left text-[11px] transition-colors hover:bg-bg-hover"
                      >
                        <span className="w-12 shrink-0 text-right font-mono text-[10px] tabular-nums text-fg-subtle">
                          {match.line}:{match.column}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-mono text-fg">
                          {highlightMatch(match.preview, match.matchStart, match.matchEnd)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}


function highlightMatch(text: string, start: number, end: number): React.ReactNode {
  if (start >= text.length || end <= 0 || start >= end) return text
  const s = Math.max(0, start)
  const e = Math.min(text.length, end)
  return (
    <>
      {text.slice(0, s)}
      <span className="rounded-[2px] bg-accent px-0.5 text-accent-fg">{text.slice(s, e)}</span>
      {text.slice(e)}
    </>
  )
}