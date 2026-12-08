import { describe, expect, it } from 'vitest'
import { buildDiagnosticsManifest, PRIVACY_NOTE } from '@shared/diagnostics'
import { REDACTED } from '@shared/redact'

const baseInput = {
  app: {
    name: 'Leazy IDE',
    version: '0.1.0',
    electron: '33.4.11',
    node: '24.22.1',
    chrome: '130.0.0.0',
    v8: '13.0',
    packaged: true,
    isDev: false,
  },
  system: {
    platform: 'win32',
    release: '10.0.26300',
    arch: 'x64',
    osVersion: 'Windows 11 Pro',
    locale: 'zh-CN',
    cpuCount: 16,
    totalMemoryMB: 32000,
    freeMemoryMB: 16000,
  },
  memory: {
    main: { rssMB: 120, heapTotalMB: 30, heapUsedMB: 18, externalMB: 4, arrayBuffersMB: 1 },
    processes: [
      {
        pid: 100,
        type: 'Tab',
        workingSetMB: 210,
        peakWorkingSetMB: 260,
        privateMB: 180,
      },
    ],
  },
  startup: {
    'app-ready': { uptimeMs: 820, at: '2026-12-07T00:00:00.000Z' },
    'window-ready-to-show': { uptimeMs: 1450, at: '2026-12-07T00:00:00.000Z' },
    'renderer-ready': {
      uptimeMs: 1720,
      at: '2026-12-07T00:00:00.000Z',
      extra: { rendererElapsedMs: 640 },
    },
  },
  workspaces: [
    { name: 'Leazy IDE', path: 'D:\\work\\leazy' },
    { name: 'demo', path: 'D:\\work\\demo' },
  ],
  settings: {
    'ai.apiKey': 'sk-very-secret-value-1234567890',
    'ai.threads.v1': '[{"turns":[{"content":"private code"}]}]',
    theme: 'warm-dark',
    fontSize: '13',
  },
  logs: [
    { name: 'main.log', bytes: 1024 },
    { name: 'main.1.log', bytes: 2048 },
  ],
  generatedAt: new Date('2026-12-07T01:02:03.000Z'),
}

describe('buildDiagnosticsManifest', () => {
  it('records environments, startup summary, workspaces and logs', () => {
    const manifest = buildDiagnosticsManifest({
      ...baseInput,
      settings: { ...baseInput.settings },
      apiKeyStatus: { configured: true, provider: 'anthropic', baseUrl: null, model: null },
    })
    expect(manifest.schemaVersion).toBe(1)
    expect(manifest.generatedAt).toBe('2026-12-07T01:02:03.000Z')
    expect(manifest.privacy).toBe(PRIVACY_NOTE)
    expect(manifest.startup.summary.appReadyMs).toBe(820)
    expect(manifest.startup.summary.rendererReadyMs).toBe(1720)
    expect(manifest.workspaces.count).toBe(2)
    expect(manifest.workspaces.paths).toEqual(['D:\\work\\leazy', 'D:\\work\\demo'])
    expect(manifest.logs).toHaveLength(2)
    expect(manifest.apiKey?.configured).toBe(true)
  })

  it('never serializes secrets or conversation content', () => {
    const manifest = buildDiagnosticsManifest({
      ...baseInput,
      settings: { ...baseInput.settings },
    })
    expect(manifest.settings['ai.apiKey']).toBe(REDACTED)
    expect(manifest.settings['ai.threads.v1']).toBe('[OMITTED]')
    expect(manifest.settings.theme).toBe('warm-dark')
    const serialized = JSON.stringify(manifest)
    expect(serialized).not.toContain('sk-very-secret')
    expect(serialized).not.toContain('private code')
  })

  it('notes when API key status was not collected', () => {
    const manifest = buildDiagnosticsManifest({
      ...baseInput,
      settings: { ...baseInput.settings },
    })
    expect(manifest.apiKey).toBeNull()
    expect(manifest.notes.join('\n')).toContain('API Key')
  })
})
