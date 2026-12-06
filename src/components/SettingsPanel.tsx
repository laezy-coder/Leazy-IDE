'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { getLeazy } from '@/lib/leazy'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { THEME_PRESETS, type ThemePresetId } from '@/lib/theme-presets'
import { ACCENT_SWATCHES, isLightAccent } from '@/lib/accent-color'
import { ICON_THEMES, type IconTheme } from '@/lib/icon-theme'
import { Icon } from './Icon'

interface SettingsPanelProps {
  onClose: () => void
  onSettingsChange?: (settings: Record<string, string>) => void
  themePreset: ThemePresetId
  onThemePresetChange: (preset: ThemePresetId) => void
  accentColor: string | null
  onAccentColorChange: (hex: string | null) => void
  iconTheme: IconTheme
  onIconThemeChange: (theme: IconTheme) => void
  onOpenApiKey: () => void
}

interface EditorSettings {
  fontSize: string
  wordWrap: string
  minimap: string
  tabSize: string
  showHidden: string
}

const DEFAULTS: EditorSettings = {
  fontSize: '14',
  wordWrap: 'on',
  minimap: 'true',
  tabSize: '2',
  showHidden: 'false',
}

export function SettingsPanel({
  onClose,
  onSettingsChange,
  themePreset,
  onThemePresetChange,
  accentColor,
  onAccentColorChange,
  iconTheme,
  onIconThemeChange,
  onOpenApiKey,
}: SettingsPanelProps) {
  const [settings, setSettings] = useState<EditorSettings>(DEFAULTS)
  const panelRef = useRef<HTMLDivElement | null>(null)
  useFocusTrap(panelRef, true)

  useEffect(() => {
    const leazy = getLeazy()
    if (!leazy) return
    void leazy.settings.all().then((res) => {
      if (!res.ok) return
      setSettings({
        fontSize: res.data['editor.fontSize'] ?? DEFAULTS.fontSize,
        wordWrap: res.data['editor.wordWrap'] ?? DEFAULTS.wordWrap,
        minimap: res.data['editor.minimap'] ?? DEFAULTS.minimap,
        tabSize: res.data['editor.tabSize'] ?? DEFAULTS.tabSize,
        showHidden: res.data['file.showHidden'] ?? DEFAULTS.showHidden,
      })
    })
  }, [])

  const update = useCallback(async (key: string, value: string) => {
    const leazy = getLeazy()
    if (!leazy) return
    await leazy.settings.set({ key, value })
    const res = await leazy.settings.all()
    if (res.ok) onSettingsChange?.(res.data)
  }, [onSettingsChange])

  const setField = useCallback((field: keyof EditorSettings, value: string) => {
    setSettings((prev) => ({ ...prev, [field]: value }))
    const keyMap: Record<keyof EditorSettings, string> = {
      fontSize: 'editor.fontSize',
      wordWrap: 'editor.wordWrap',
      minimap: 'editor.minimap',
      tabSize: 'editor.tabSize',
      showHidden: 'file.showHidden',
    }
    void update(keyMap[field], value)
  }, [update])

  const presetAccent =
    THEME_PRESETS.find((preset) => preset.id === themePreset)?.swatches[2] ?? '#d97757'

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-overlay p-3 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="设置"
        tabIndex={-1}
        className="animate-modal max-h-[86%] w-[560px] max-w-[92%] overflow-auto rounded-xl border border-line bg-bg-panel shadow-float"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onClose()
          }
        }}
      >
        <div className="flex h-14 items-center justify-between border-b border-line-subtle px-6">
          <div>
            <h2 className="text-sm font-semibold text-fg">设置</h2>
            <p className="mt-0.5 text-[11px] text-fg-subtle">编辑器与文件管理偏好</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭设置" className="icon-btn">
            <Icon name="x" size={16} />
          </button>
        </div>

        <div className="space-y-7 p-6">
          <section>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h3 className="eyebrow">外观主题</h3>
              <span className="text-[10.5px] text-fg-subtle">切换即时生效</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {THEME_PRESETS.map((preset) => {
                const active = preset.id === themePreset
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onThemePresetChange(preset.id)}
                    className={`flex flex-col gap-2 rounded-lg border p-3 text-left transition duration-[var(--dur-2)] ease-out ${
                      active
                        ? 'border-accent bg-accent-soft'
                        : 'border-line-subtle bg-bg-base hover:border-line hover:bg-bg-hover'
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-[12.5px] font-medium text-fg">{preset.label}</span>
                      <Icon
                        name="check"
                        size={13}
                        className={active ? 'shrink-0 text-accent' : 'shrink-0 opacity-0'}
                      />
                    </span>
                    <span className="flex items-center gap-1">
                      {preset.swatches.map((color) => (
                        <span
                          key={color}
                          className="h-4 w-6 rounded-sm border border-line-subtle"
                          style={{ backgroundColor: color }}
                        />
                      ))}
                      <span className="ml-auto text-[10px] text-fg-subtle">
                        {preset.mode === 'dark' ? '深色' : '浅色'}
                      </span>
                    </span>
                    <span className="text-[10.5px] leading-relaxed text-fg-subtle">
                      {preset.description}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          <section>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h3 className="eyebrow">强调色与图标</h3>
              <span className="text-[10.5px] text-fg-subtle">叠加在当前主题之上</span>
            </div>

            <div className="space-y-4 rounded-lg border border-line-subtle bg-bg-base p-3.5">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px] text-fg">强调色</span>
                  <div className="flex items-center gap-2">
                    <label
                      className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-md border border-line"
                      title="自定义颜色"
                    >
                      <span
                        className="absolute inset-0"
                        style={{ backgroundColor: accentColor ?? presetAccent }}
                      />
                      <input
                        type="color"
                        value={accentColor ?? presetAccent}
                        onChange={(e) => onAccentColorChange(e.target.value)}
                        aria-label="自定义强调色"
                        className="absolute inset-0 cursor-pointer opacity-0"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => onAccentColorChange(null)}
                      disabled={!accentColor}
                      className="btn h-7 px-2 text-[11px]"
                    >
                      跟随主题
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {ACCENT_SWATCHES.map((color) => {
                    const active = accentColor === color
                    return (
                      <button
                        key={color}
                        type="button"
                        onClick={() => onAccentColorChange(color)}
                        aria-label={`使用强调色 ${color}`}
                        aria-pressed={active}
                        className={`flex h-6 w-6 items-center justify-center rounded-full border transition-transform duration-[var(--dur-1)] hover:scale-110 ${
                          active ? 'border-fg' : 'border-line'
                        }`}
                        style={{ backgroundColor: color }}
                      >
                        {active && (
                          <Icon
                            name="check"
                            size={11}
                            className={isLightAccent(color) ? 'text-[#10151c]' : 'text-white'}
                          />
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="border-t border-line-subtle pt-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px] text-fg">文件图标</span>
                  <div
                    role="radiogroup"
                    aria-label="图标主题"
                    className="flex items-center gap-0.5 rounded-md border border-line bg-bg-elevated p-0.5"
                  >
                    {ICON_THEMES.map((item) => {
                      const active = item.id === iconTheme
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => onIconThemeChange(item.id)}
                          className={`rounded px-2.5 py-1 text-[11px] transition-colors duration-[var(--dur-1)] ${
                            active
                              ? 'bg-accent-soft font-medium text-fg'
                              : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
                          }`}
                        >
                          {item.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <p className="mt-1.5 text-[10.5px] text-fg-subtle">
                  {ICON_THEMES.find((item) => item.id === iconTheme)?.description}
                </p>
              </div>
            </div>
          </section>

          <section>
            <h3 className="eyebrow mb-3">编辑器</h3>
            <div className="divide-y divide-line-subtle">
              <SettingRow label="字体大小">
                <input
                  type="number"
                  min={8}
                  max={32}
                  value={settings.fontSize}
                  onChange={(e) => setField('fontSize', e.target.value)}
                  className="field w-20 text-center"
                />
              </SettingRow>

              <SettingRow label="自动换行">
                <select
                  value={settings.wordWrap}
                  onChange={(e) => setField('wordWrap', e.target.value)}
                  className="field w-36"
                >
                  <option value="on">开启</option>
                  <option value="off">关闭</option>
                  <option value="wordWrapColumn">按列换行</option>
                </select>
              </SettingRow>

              <SettingRow label="小地图">
                <Toggle value={settings.minimap === 'true'} onChange={(v) => setField('minimap', String(v))} />
              </SettingRow>

              <SettingRow label="缩进大小">
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={settings.tabSize}
                  onChange={(e) => setField('tabSize', e.target.value)}
                  className="field w-20 text-center"
                />
              </SettingRow>
            </div>
          </section>

          <section>
            <h3 className="eyebrow mb-3">文件管理</h3>
            <div className="divide-y divide-line-subtle">
              <SettingRow label="显示隐藏文件">
                <Toggle value={settings.showHidden === 'true'} onChange={(v) => setField('showHidden', String(v))} />
              </SettingRow>
            </div>
          </section>

          <section>
            <h3 className="eyebrow mb-3">模型接入</h3>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-line-subtle bg-bg-base p-3.5">
              <div className="min-w-0">
                <p className="text-[13px] text-fg">API Key</p>
                <p className="mt-0.5 text-[10.5px] text-fg-subtle">
                  仅保存在本机，使用系统安全存储加密，不会写入项目目录。
                </p>
              </div>
              <button type="button" onClick={onOpenApiKey} className="btn shrink-0">
                配置…
              </button>
            </div>
          </section>

          <section>
            <h3 className="eyebrow mb-3">关于</h3>
            <div className="space-y-1.5 rounded-lg border border-line-subtle bg-bg-base p-3.5 text-xs text-fg-muted">
              <p className="flex items-baseline justify-between">
                <span>Leazy IDE</span>
                <span className="font-mono text-[11px] text-fg-subtle">v0.1.0</span>
              </p>
              <p className="flex items-baseline justify-between">
                <span>Electron</span>
                <span className="font-mono text-[11px] text-fg-subtle">
                  {typeof process !== 'undefined' ? process.versions?.electron ?? '—' : '—'}
                </span>
              </p>
              <p className="pt-1 text-fg-subtle">本地优先的桌面级 IDE + 文件管理器</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

function SettingRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <span className="text-[13px] text-fg">{label}</span>
      {children}
    </div>
  )
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
      className={`relative h-5 w-9 rounded-full transition-colors duration-[var(--dur-1)] ${
        value ? 'bg-accent' : 'bg-bg-active'
      }`}
    >
      <span
        className={`absolute left-0 top-0.5 h-4 w-4 rounded-full shadow-sm transition-transform duration-[var(--dur-1)] ${
          value ? 'translate-x-[18px] bg-accent-fg' : 'translate-x-0.5 bg-fg-muted'
        }`}
      />
    </button>
  )
}