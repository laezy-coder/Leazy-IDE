'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApiKeyStatus, ApiProvider } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useI18n, type MessageKey } from '@/i18n'
import type { Translate } from '@/i18n/types'
import { Icon } from './Icon'

interface ApiKeyDialogProps {
  open: boolean
  onClose: () => void
}

const PROVIDERS: { id: ApiProvider; label?: string; labelKey?: MessageKey; hintKey: MessageKey }[] = [
  { id: 'anthropic', label: 'Anthropic', hintKey: 'apiKey.providerAnthropicHint' },
  { id: 'openai', label: 'OpenAI', hintKey: 'apiKey.providerOpenAIHint' },
  { id: 'custom', labelKey: 'apiKey.providerCustom', hintKey: 'apiKey.providerCustomHint' },
]

const MODEL_HINT_KEYS: Record<ApiProvider, MessageKey> = {
  anthropic: 'apiKey.modelAnthropicHint',
  openai: 'apiKey.modelOpenAIHint',
  custom: 'apiKey.modelCustomHint',
}

function providerName(item: (typeof PROVIDERS)[number], t: Translate): string {
  return item.label ?? (item.labelKey ? t(item.labelKey) : item.id)
}

function providerLabel(provider: ApiProvider | null, t: Translate): string {
  const item = PROVIDERS.find((entry) => entry.id === provider)
  return item ? providerName(item, t) : t('apiKey.notSelected')
}

export function ApiKeyDialog({ open, onClose }: ApiKeyDialogProps) {
  const { t } = useI18n()
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const keyInputRef = useRef<HTMLInputElement | null>(null)
  const [collapsed, setCollapsed] = useState(false)
  const [status, setStatus] = useState<ApiKeyStatus | null>(null)
  const [provider, setProvider] = useState<ApiProvider>('anthropic')
  const [apiKey, setApiKey] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [model, setModel] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  useFocusTrap(dialogRef, open && !collapsed)

  useEffect(() => {
    if (!open) return
    setCollapsed(false)
    setError(null)
    setSuccess(null)
    setApiKey('')
    setShowKey(false)
    setLoading(true)
    const leazy = getLeazy()
    if (!leazy) {
      setLoading(false)
      setError(t('apiKey.bridgeUnavailable'))
      return
    }
    void leazy.secrets.status().then((res) => {
      setLoading(false)
      if (!res.ok) {
        setError(res.error.message)
        return
      }
      setStatus(res.data)
      if (res.data.provider) setProvider(res.data.provider)
      setBaseUrl(res.data.baseUrl ?? '')
      setModel(res.data.model ?? '')
    })
  }, [open])

  useEffect(() => {
    if (!open || collapsed) return
    const frame = window.requestAnimationFrame(() => keyInputRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [open, collapsed])

  useEffect(() => {
    if (!open || collapsed) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [collapsed, onClose, open])

  const handleSave = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy) return
    const trimmed = apiKey.trim()
    if (!trimmed) {
      setError(t('apiKey.missingKey'))
      return
    }
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      const res = await leazy.secrets.save({
        provider,
        apiKey: trimmed,
        baseUrl: provider === 'custom' ? baseUrl.trim() : null,
        model: model.trim() || null,
      })
      if (!res.ok) {
        setError(res.error.message)
        return
      }
      setStatus(res.data)
      setApiKey('')
      setShowKey(false)
      setSuccess(t('apiKey.saved'))
    } finally {
      setSaving(false)
    }
  }, [apiKey, baseUrl, model, provider, t])

  const handleClear = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy) return
    if (!window.confirm(t('apiKey.confirmClear'))) return
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      const res = await leazy.secrets.clear()
      if (!res.ok) {
        setError(res.error.message)
        return
      }
      setStatus(res.data)
      setBaseUrl('')
      setModel('')
      setSuccess(t('apiKey.cleared'))
    } finally {
      setSaving(false)
    }
  }, [t])

  if (!open) return null

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="animate-pop fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full border border-line bg-bg-panel py-2 pl-3 pr-4 text-xs text-fg shadow-panel hover:border-accent"
        title={t('apiKey.expandTitle')}
      >
        <Icon name="key" size={14} className="text-accent" />
        <span>API Key</span>
        <span className={`h-1.5 w-1.5 rounded-full ${status?.configured ? 'bg-accent' : 'bg-fg-subtle'}`} />
        <span className="text-fg-muted">
          {status?.configured ? t('apiKey.configured') : t('apiKey.notConfigured')}
        </span>
        <Icon name="chevron-up" size={12} className="text-fg-subtle" />
      </button>
    )
  }

  const encryptionAvailable = status?.encryptionAvailable ?? true
  const activeProvider = PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0]

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 pt-[12vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('apiKey.aria')}
        className="animate-pop flex w-[min(520px,92vw)] flex-col overflow-hidden rounded-xl border border-line bg-bg-panel shadow-2xl"
      >
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line-subtle px-4">
          <Icon name="key" size={15} className="text-accent" />
          <span className="text-sm font-medium text-fg">{t('apiKey.title')}</span>
          <div className="ml-auto flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="icon-btn"
              title={t('apiKey.collapse')}
            >
              <Icon name="chevron-down" size={14} />
            </button>
            <button type="button" onClick={onClose} className="icon-btn" title={t('apiKey.close')}>
              <Icon name="x" size={14} />
            </button>
          </div>
        </div>

        <div className="space-y-4 px-4 py-4">
          <div className="flex items-center gap-2 rounded-lg border border-line-subtle bg-bg-base px-3 py-2 text-[11px]">
            <span className={`h-1.5 w-1.5 rounded-full ${status?.configured ? 'bg-accent' : 'bg-fg-subtle'}`} />
            {loading ? (
              <span className="text-fg-muted">{t('apiKey.reading')}</span>
            ) : status?.configured ? (
              <span className="text-fg">
                {t('apiKey.configuredWith', { provider: providerLabel(status.provider, t) })}
                {status.model && <span className="text-fg-muted"> · {status.model}</span>}
                {status.updatedAt && (
                  <span className="text-fg-subtle"> · {new Date(status.updatedAt).toLocaleString()}</span>
                )}
              </span>
            ) : (
              <span className="text-fg-muted">{t('apiKey.notConfiguredHint')}</span>
            )}
          </div>

          {!encryptionAvailable && (
            <p className="rounded-md border border-line px-3 py-2 text-[11px] text-danger">
              {t('apiKey.noEncryption')}
            </p>
          )}

          <div>
            <span className="mb-1.5 block text-[11px] text-fg-muted">{t('apiKey.providerType')}</span>
            <div
              role="radiogroup"
              aria-label={t('apiKey.providerType')}
              className="flex items-center gap-0.5 rounded-md border border-line bg-bg-elevated p-0.5"
            >
              {PROVIDERS.map((item) => {
                const active = item.id === provider
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setProvider(item.id)
                      setError(null)
                      setSuccess(null)
                    }}
                    className={`flex-1 rounded px-2 py-1.5 text-[11px] transition-colors duration-[var(--dur-1)] ${
                      active ? 'bg-accent-soft font-medium text-fg' : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
                    }`}
                  >
                    {providerName(item, t)}
                  </button>
                )
              })}
            </div>
            <p className="mt-1.5 text-[10.5px] text-fg-subtle">{t(activeProvider.hintKey)}</p>
          </div>

          {provider === 'custom' && (
            <label className="block">
              <span className="mb-1.5 block text-[11px] text-fg-muted">{t('apiKey.baseUrl')}</span>
              <input
                type="url"
                className="field"
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                placeholder="https://api.example.com/v1"
                spellCheck={false}
                autoComplete="off"
              />
            </label>
          )}

          <label className="block">
            <span className="mb-1.5 flex items-center justify-between text-[11px] text-fg-muted">
              <span>{t('apiKey.model')}</span>
              <span className="text-[10px] text-fg-subtle">{t('apiKey.optional')}</span>
            </span>
            <input
              type="text"
              className="field font-mono"
              value={model}
              onChange={(event) => setModel(event.target.value)}
              placeholder={t(MODEL_HINT_KEYS[provider])}
              spellCheck={false}
              autoComplete="off"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 flex items-center justify-between text-[11px] text-fg-muted">
              <span>API Key</span>
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                className="text-[10.5px] text-fg-subtle hover:text-fg"
              >
                {showKey ? t('apiKey.hide') : t('apiKey.show')}
              </button>
            </span>
            <input
              ref={keyInputRef}
              type={showKey ? 'text' : 'password'}
              className="field font-mono"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={
                status?.configured ? t('apiKey.keyPlaceholderConfigured') : t('apiKey.keyPlaceholder')
              }
              spellCheck={false}
              autoComplete="off"
            />
          </label>

          {error && <p className="text-[11px] text-danger">{error}</p>}
          {success && <p className="text-[11px] text-accent">{success}</p>}
        </div>

        <div className="flex h-12 shrink-0 items-center gap-2 border-t border-line-subtle px-4">
          {status?.configured && (
            <button
              type="button"
              onClick={() => void handleClear()}
              disabled={saving}
              className="btn btn-ghost text-danger disabled:opacity-50"
            >
              {t('apiKey.clear')}
            </button>
          )}
          <span className="ml-auto text-[10.5px] text-fg-subtle">{t('apiKey.localOnly')}</span>
          <button type="button" onClick={onClose} className="btn btn-ghost">
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || loading || !encryptionAvailable}
            className="btn btn-primary disabled:opacity-50"
          >
            {saving ? t('common.saving') : t('common.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
