'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApiKeyStatus, ApiProvider } from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { Icon } from './Icon'

interface ApiKeyDialogProps {
  open: boolean
  onClose: () => void
}

const PROVIDERS: { id: ApiProvider; label: string; hint: string }[] = [
  { id: 'anthropic', label: 'Anthropic', hint: 'Claude 模型，Key 以 sk-ant- 开头' },
  { id: 'openai', label: 'OpenAI', hint: 'OpenAI 官方 API，Key 以 sk- 开头' },
  { id: 'custom', label: '自定义', hint: 'OpenAI 兼容接口，请填写完整服务地址' },
]

const MODEL_HINTS: Record<ApiProvider, string> = {
  anthropic: '留空使用 claude-opus-5-5',
  openai: '留空使用 gpt-4o-mini',
  custom: '填写服务商提供的模型名，留空使用 gpt-4o-mini',
}

function providerLabel(provider: ApiProvider | null): string {
  return PROVIDERS.find((item) => item.id === provider)?.label ?? '未选择'
}

export function ApiKeyDialog({ open, onClose }: ApiKeyDialogProps) {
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
      setError('桌面桥接不可用')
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
      setError('请输入 API Key')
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
      setSuccess('API Key 已使用系统安全存储加密保存')
    } finally {
      setSaving(false)
    }
  }, [apiKey, baseUrl, model, provider])

  const handleClear = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy) return
    if (!window.confirm('确定要清除已保存的 API Key 吗？')) return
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
      setSuccess('API Key 已清除')
    } finally {
      setSaving(false)
    }
  }, [])

  if (!open) return null

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="animate-pop fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full border border-line bg-bg-panel py-2 pl-3 pr-4 text-xs text-fg shadow-panel hover:border-accent"
        title="展开 API Key 设置"
      >
        <Icon name="key" size={14} className="text-accent" />
        <span>API Key</span>
        <span className={`h-1.5 w-1.5 rounded-full ${status?.configured ? 'bg-accent' : 'bg-fg-subtle'}`} />
        <span className="text-fg-muted">{status?.configured ? '已配置' : '未配置'}</span>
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
        aria-label="模型 API Key"
        className="animate-pop flex w-[min(520px,92vw)] flex-col overflow-hidden rounded-xl border border-line bg-bg-panel shadow-2xl"
      >
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line-subtle px-4">
          <Icon name="key" size={15} className="text-accent" />
          <span className="text-sm font-medium text-fg">模型 API Key</span>
          <div className="ml-auto flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="icon-btn"
              title="收起"
            >
              <Icon name="chevron-down" size={14} />
            </button>
            <button type="button" onClick={onClose} className="icon-btn" title="关闭 (Esc)">
              <Icon name="x" size={14} />
            </button>
          </div>
        </div>

        <div className="space-y-4 px-4 py-4">
          <div className="flex items-center gap-2 rounded-lg border border-line-subtle bg-bg-base px-3 py-2 text-[11px]">
            <span className={`h-1.5 w-1.5 rounded-full ${status?.configured ? 'bg-accent' : 'bg-fg-subtle'}`} />
            {loading ? (
              <span className="text-fg-muted">正在读取状态…</span>
            ) : status?.configured ? (
              <span className="text-fg">
                已配置 {providerLabel(status.provider)}
                {status.model && <span className="text-fg-muted"> · {status.model}</span>}
                {status.updatedAt && (
                  <span className="text-fg-subtle"> · {new Date(status.updatedAt).toLocaleString()}</span>
                )}
              </span>
            ) : (
              <span className="text-fg-muted">尚未配置，保存后会在主进程加密存储</span>
            )}
          </div>

          {!encryptionAvailable && (
            <p className="rounded-md border border-line px-3 py-2 text-[11px] text-danger">
              当前系统不支持安全存储，无法加密保存 API Key。
            </p>
          )}

          <div>
            <span className="mb-1.5 block text-[11px] text-fg-muted">服务类型</span>
            <div
              role="radiogroup"
              aria-label="服务类型"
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
                    {item.label}
                  </button>
                )
              })}
            </div>
            <p className="mt-1.5 text-[10.5px] text-fg-subtle">{activeProvider.hint}</p>
          </div>

          {provider === 'custom' && (
            <label className="block">
              <span className="mb-1.5 block text-[11px] text-fg-muted">服务地址</span>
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
              <span>模型</span>
              <span className="text-[10px] text-fg-subtle">可选</span>
            </span>
            <input
              type="text"
              className="field font-mono"
              value={model}
              onChange={(event) => setModel(event.target.value)}
              placeholder={MODEL_HINTS[provider]}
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
                {showKey ? '隐藏' : '显示'}
              </button>
            </span>
            <input
              ref={keyInputRef}
              type={showKey ? 'text' : 'password'}
              className="field font-mono"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={status?.configured ? '已保存（不显示明文），输入新 Key 可替换' : '粘贴 API Key'}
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
              清除
            </button>
          )}
          <span className="ml-auto text-[10.5px] text-fg-subtle">仅保存在本机，不会写入项目目录</span>
          <button type="button" onClick={onClose} className="btn btn-ghost">
            取消
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || loading || !encryptionAvailable}
            className="btn btn-primary disabled:opacity-50"
          >
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </div>
    </div>
  )
}
