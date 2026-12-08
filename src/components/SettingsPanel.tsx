'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { getLeazy } from '@/lib/leazy'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { THEME_PRESETS, type ThemePresetId } from '@/lib/theme-presets'
import { ACCENT_SWATCHES, isLightAccent } from '@/lib/accent-color'
import { ICON_THEMES, type IconTheme } from '@/lib/icon-theme'
import { useI18n, LOCALE_OPTIONS } from '@/i18n'
import {
  iconThemeDescriptionKey,
  iconThemeLabelKey,
  themeDescriptionKey,
  themeLabelKey,
} from '@/i18n/keys'
import { Icon } from './Icon'
import { AgentApprovalSettings } from './AgentApprovalSettings'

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
  const { locale, setLocale, t } = useI18n()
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
        aria-label={t('settings.title')}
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
            <h2 className="text-sm font-semibold text-fg">{t('settings.title')}</h2>
            <p className="mt-0.5 text-[11px] text-fg-subtle">{t('settings.subtitle')}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t('settings.close')} className="icon-btn">
            <Icon name="x" size={16} />
          </button>
        </div>

        <div className="space-y-7 p-6">
          <section>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h3 className="eyebrow">{t('language.title')}</h3>
              <span className="text-[10.5px] text-fg-subtle">{t('language.hint')}</span>
            </div>
            <div
              role="radiogroup"
              aria-label={t('language.title')}
              className="flex w-fit items-center gap-0.5 rounded-md border border-line bg-bg-elevated p-0.5"
            >
              {LOCALE_OPTIONS.map((option) => {
                const active = option.id === locale
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setLocale(option.id)}
                    className={`rounded px-3 py-1.5 text-[11px] transition-colors duration-[var(--dur-1)] ${
                      active
                        ? 'bg-accent-soft font-medium text-fg'
                        : 'text-fg-muted hover:bg-bg-hover hover:text-fg'
                    }`}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
          </section>

          <section>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h3 className="eyebrow">{t('settings.appearance')}</h3>
              <span className="text-[10.5px] text-fg-subtle">{t('settings.instant')}</span>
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
                      <span className="truncate text-[12.5px] font-medium text-fg">
                        {t(themeLabelKey(preset.id))}
                      </span>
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
                        {t(preset.mode === 'dark' ? 'settings.dark' : 'settings.light')}
                      </span>
                    </span>
                    <span className="text-[10.5px] leading-relaxed text-fg-subtle">
                      {t(themeDescriptionKey(preset.id))}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          <section>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h3 className="eyebrow">{t('settings.accentAndIcons')}</h3>
              <span className="text-[10.5px] text-fg-subtle">{t('settings.overTheme')}</span>
            </div>

            <div className="space-y-4 rounded-lg border border-line-subtle bg-bg-base p-3.5">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px] text-fg">{t('settings.accentColor')}</span>
                  <div className="flex items-center gap-2">
                    <label
                      className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-md border border-line"
                      title={t('settings.customColor')}
                    >
                      <span
                        className="absolute inset-0"
                        style={{ backgroundColor: accentColor ?? presetAccent }}
                      />
                      <input
                        type="color"
                        value={accentColor ?? presetAccent}
                        onChange={(e) => onAccentColorChange(e.target.value)}
                        aria-label={t('settings.customAccent')}
                        className="absolute inset-0 cursor-pointer opacity-0"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => onAccentColorChange(null)}
                      disabled={!accentColor}
                      className="btn h-7 px-2 text-[11px]"
                    >
                      {t('settings.followTheme')}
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
                        aria-label={t('settings.useAccent', { color })}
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
                  <span className="text-[13px] text-fg">{t('settings.fileIcons')}</span>
                  <div
                    role="radiogroup"
                    aria-label={t('settings.iconTheme')}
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
                          {t(iconThemeLabelKey(item.id))}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <p className="mt-1.5 text-[10.5px] text-fg-subtle">
                  {t(iconThemeDescriptionKey(iconTheme))}
                </p>
              </div>
            </div>
          </section>

          <section>
            <h3 className="eyebrow mb-3">{t('settings.editor')}</h3>
            <div className="divide-y divide-line-subtle">
              <SettingRow label={t('settings.fontSize')}>
                <input
                  type="number"
                  min={8}
                  max={32}
                  value={settings.fontSize}
                  onChange={(e) => setField('fontSize', e.target.value)}
                  className="field w-20 text-center"
                />
              </SettingRow>

              <SettingRow label={t('settings.wordWrap')}>
                <select
                  value={settings.wordWrap}
                  onChange={(e) => setField('wordWrap', e.target.value)}
                  className="field w-36"
                >
                  <option value="on">{t('settings.wrapOn')}</option>
                  <option value="off">{t('settings.wrapOff')}</option>
                  <option value="wordWrapColumn">{t('settings.wrapColumn')}</option>
                </select>
              </SettingRow>

              <SettingRow label={t('settings.minimap')}>
                <Toggle value={settings.minimap === 'true'} onChange={(v) => setField('minimap', String(v))} />
              </SettingRow>

              <SettingRow label={t('settings.indentSize')}>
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
            <h3 className="eyebrow mb-3">{t('settings.fileManagement')}</h3>
            <div className="divide-y divide-line-subtle">
              <SettingRow label={t('settings.showHidden')}>
                <Toggle value={settings.showHidden === 'true'} onChange={(v) => setField('showHidden', String(v))} />
              </SettingRow>
            </div>
          </section>

          <section>
            <h3 className="eyebrow mb-3">{t('agentRules.title')}</h3>
            <AgentApprovalSettings />
          </section>

          <section>
            <h3 className="eyebrow mb-3">{t('settings.model')}</h3>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-line-subtle bg-bg-base p-3.5">
              <div className="min-w-0">
                <p className="text-[13px] text-fg">{t('settings.apiKey')}</p>
                <p className="mt-0.5 text-[10.5px] text-fg-subtle">
                  {t('settings.apiKeyHint')}
                </p>
              </div>
              <button type="button" onClick={onOpenApiKey} className="btn shrink-0">
                {t('settings.configure')}
              </button>
            </div>
          </section>

          <section>
            <h3 className="eyebrow mb-3">{t('settings.about')}</h3>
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
              <p className="pt-1 text-fg-subtle">{t('app.tagline')}</p>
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