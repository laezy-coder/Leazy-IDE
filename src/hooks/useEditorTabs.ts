'use client'

import { useCallback, useState } from 'react'
import type { DirEntry } from '@shared/ipc.types'
import type { FlowGraph } from '@/lib/flowchart-types'
import { getLeazy } from '@/lib/leazy'
import { useI18n } from '@/i18n'

type PreviewType = 'none' | 'image' | 'markdown' | 'pdf' | 'video' | 'audio' | 'office'

type TabKind = 'file' | 'folder' | 'workflow' | 'history' | 'diff'

interface WorkflowTabMeta {
  subWorkspacePath: string
  graph: FlowGraph
  hasWorkflowFile: boolean
}

export interface DiffTabMeta {
  leftPath: string
  rightPath: string
  leftName: string
  rightName: string
}

export interface EditorTab {
  id: string
  kind: TabKind
  path: string
  name: string
  content: string
  dirty: boolean
  loading: boolean
  readOnly: boolean
  language: string
  previewType: PreviewType
  /** 工作流标签携带的流程元信息。 */
  workflow?: WorkflowTabMeta
  /** 文件比较标签携带的左右文件元信息。 */
  diff?: DiffTabMeta
}

/** 统一标签 id：同一类型 + 同一路径复用标签。 */
export function tabId(kind: TabKind, path: string): string {
  return `${kind}:${path}`
}

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp', 'ico'])
const PDF_EXTENSIONS = new Set(['pdf'])
const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mkv', 'mov', 'm4v', 'avi', 'ogv'])
const AUDIO_EXTENSIONS = new Set(['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'opus'])
const OFFICE_EXTENSIONS = new Set(['docx', 'doc', 'xlsx', 'xls', 'pptx', 'ppt', 'odt', 'ods', 'odp', 'rtf'])

/** 二进制预览类型：无需读取文本内容。 */
export function isBinaryPreview(type: PreviewType): boolean {
  return (
    type === 'image' ||
    type === 'pdf' ||
    type === 'video' ||
    type === 'audio' ||
    type === 'office'
  )
}

export function getLanguage(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? ''
  const map: Record<string, string> = {
    ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript',
    json: 'json', css: 'css', scss: 'scss', html: 'html', xml: 'xml',
    md: 'markdown', py: 'python', go: 'go', rs: 'rust', java: 'java',
    c: 'c', cpp: 'cpp', h: 'c', hpp: 'cpp', sh: 'shell', bash: 'shell',
    yml: 'yaml', yaml: 'yaml', toml: 'ini', ini: 'ini', sql: 'sql',
    vue: 'html', svelte: 'html', txt: 'plaintext',
  }
  return map[ext] ?? 'plaintext'
}

export function getPreviewType(filename: string): PreviewType {
  const ext = filename.split('.').pop()?.toLowerCase() ?? ''
  if (IMAGE_EXTENSIONS.has(ext)) return 'image'
  if (PDF_EXTENSIONS.has(ext)) return 'pdf'
  if (VIDEO_EXTENSIONS.has(ext)) return 'video'
  if (AUDIO_EXTENSIONS.has(ext)) return 'audio'
  if (OFFICE_EXTENSIONS.has(ext)) return 'office'
  if (ext === 'md' || ext === 'mdx') return 'markdown'
  return 'none'
}

function baseTab(input: {
  id: string
  kind: TabKind
  path: string
  name: string
}): EditorTab {
  return {
    ...input,
    content: '',
    dirty: false,
    loading: false,
    readOnly: false,
    language: getLanguage(input.name),
    previewType: 'none',
  }
}

export function useEditorTabs() {
  const { t } = useI18n()
  const [tabs, setTabs] = useState<EditorTab[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)

  const activeTab = tabs.find((t) => t.id === activeId) ?? null

  const openFile = useCallback(async (entry: DirEntry) => {
    const leazy = getLeazy()
    if (!leazy) return

    const id = tabId('file', entry.path)
    const existing = tabs.find((t) => t.id === id)
    if (existing) {
      setActiveId(id)
      return
    }

    const previewType = getPreviewType(entry.name)
    const loadingTab: EditorTab = {
      ...baseTab({ id, kind: 'file', path: entry.path, name: entry.name }),
      loading: true,
      language: getLanguage(entry.name),
      previewType,
    }
    setTabs((prev) => [...prev, loadingTab])
    setActiveId(id)

    if (isBinaryPreview(previewType)) {
      setTabs((prev) =>
        prev.map((t) => (t.id === id ? { ...t, loading: false, readOnly: true } : t)),
      )
      return
    }

    const res = await leazy.fs.readText({ path: entry.path })
    let content = res.ok ? res.data.content : `// ${t('editor.loadFailed', { error: res.error.message })}`
    let dirty = false
    if (res.ok) {
      // 其他窗口可能有尚未保存的内容，优先沿用脏快照
      const snapshot = await leazy.doc.get({ path: entry.path })
      if (snapshot.ok && snapshot.data?.dirty && snapshot.data.content !== content) {
        content = snapshot.data.content
        dirty = true
      }
    }
    setTabs((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              content,
              dirty,
              loading: false,
              readOnly: res.ok ? res.data.readOnly : true,
            }
          : t,
      ),
    )
  }, [tabs, t])

  const openFolder = useCallback((input: { path: string; name: string }) => {
    const id = tabId('folder', input.path)
    setTabs((prev) => {
      if (prev.some((t) => t.id === id)) return prev
      return [...prev, { ...baseTab({ id, kind: 'folder', path: input.path, name: input.name }), readOnly: true }]
    })
    setActiveId(id)
  }, [])

  const openWorkflow = useCallback(
    (input: {
      path: string
      name: string
      subWorkspacePath: string
      graph: FlowGraph
      hasWorkflowFile: boolean
    }) => {
      const id = tabId('workflow', input.path)
      setTabs((prev) => {
        const existing = prev.find((t) => t.id === id)
        if (existing) {
          return prev.map((t) =>
            t.id === id
              ? {
                  ...t,
                  name: input.name,
                  // 未保存改动优先保留，避免覆盖用户编辑
                  workflow: t.dirty
                    ? t.workflow
                    : {
                        subWorkspacePath: input.subWorkspacePath,
                        graph: input.graph,
                        hasWorkflowFile: input.hasWorkflowFile,
                      },
                }
              : t,
          )
        }
        return [
          ...prev,
          {
            ...baseTab({ id, kind: 'workflow', path: input.path, name: input.name }),
            readOnly: true,
            workflow: {
              subWorkspacePath: input.subWorkspacePath,
              graph: input.graph,
              hasWorkflowFile: input.hasWorkflowFile,
            },
          },
        ]
      })
      setActiveId(id)
    },
    [],
  )

  const setWorkflowState = useCallback(
    (
      id: string,
      patch: { graph?: FlowGraph; hasWorkflowFile?: boolean; dirty?: boolean },
    ) => {
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== id || !t.workflow) return t
          return {
            ...t,
            dirty: patch.dirty ?? t.dirty,
            workflow: {
              ...t.workflow,
              graph: patch.graph ?? t.workflow.graph,
              hasWorkflowFile: patch.hasWorkflowFile ?? t.workflow.hasWorkflowFile,
            },
          }
        }),
      )
    },
    [],
  )

  const setTabDirty = useCallback((id: string, dirty: boolean) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, dirty } : t)))
  }, [])

  const openHistory = useCallback(() => {
    const id = tabId('history', 'history')
    setTabs((prev) => {
      if (prev.some((t) => t.id === id)) return prev
      return [
        ...prev,
        { ...baseTab({ id, kind: 'history', path: 'history', name: t('editor.historyTitle') }), readOnly: true },
      ]
    })
    setActiveId(id)
  }, [t])

  const openDiff = useCallback((meta: DiffTabMeta) => {
    const id = tabId('diff', `${meta.leftPath}\u0000${meta.rightPath}`)
    setTabs((prev) => {
      if (prev.some((t) => t.id === id)) return prev
      return [
        ...prev,
        {
          ...baseTab({
            id,
            kind: 'diff',
            path: `${meta.leftPath}\u0000${meta.rightPath}`,
            name: `${meta.leftName} ↔ ${meta.rightName}`,
          }),
          readOnly: true,
          diff: meta,
        },
      ]
    })
    setActiveId(id)
  }, [])

  const closeTab = useCallback((id: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== id)
      if (activeId === id) {
        setActiveId(next.length > 0 ? next[next.length - 1].id : null)
      }
      return next
    })
  }, [activeId])

  const closeActive = useCallback(() => {
    if (activeId) closeTab(activeId)
  }, [activeId, closeTab])

  const updateContent = useCallback((id: string, content: string) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === id ? { ...t, content, dirty: true } : t)),
    )
  }, [])

  /** 其他窗口推送的内容：本地有未保存改动时保留本地版本。 */
  const applyRemoteContent = useCallback((path: string, content: string, dirty: boolean) => {
    setTabs((prev) =>
      prev.map((t) => {
        if (t.kind !== 'file' || t.path !== path) return t
        if (t.content === content && t.dirty === dirty) return t
        if (t.dirty && t.content !== content) return t
        return { ...t, content, dirty }
      }),
    )
  }, [])

  /** 面板合并时强制采用面板内容（显式用户操作，以合并方为准）。 */
  const replaceContent = useCallback((path: string, content: string, dirty: boolean) => {
    setTabs((prev) =>
      prev.map((t) =>
        t.kind === 'file' && t.path === path && (t.content !== content || t.dirty !== dirty)
          ? { ...t, content, dirty }
          : t,
      ),
    )
  }, [])

  const saveTab = useCallback(async (id: string): Promise<boolean> => {
    const leazy = getLeazy()
    if (!leazy) return false
    const tab = tabs.find((t) => t.id === id)
    if (!tab || tab.kind !== 'file' || !tab.dirty) return true

    const res = await leazy.fs.writeFile({ path: tab.path, content: tab.content })
    if (!res.ok) return false
    setTabs((prev) => prev.map((t) => (t.id === id ? { ...t, dirty: false } : t)))
    return true
  }, [tabs])

  const saveActive = useCallback(async (): Promise<boolean> => {
    if (!activeId) return true
    return saveTab(activeId)
  }, [activeId, saveTab])

  const saveAll = useCallback(async (): Promise<boolean> => {
    const dirtyFiles = tabs.filter((t) => t.kind === 'file' && t.dirty)
    const results = await Promise.all(dirtyFiles.map((t) => saveTab(t.id)))
    return results.every(Boolean)
  }, [tabs, saveTab])

  const nextTab = useCallback(() => {
    if (tabs.length < 2) return
    const idx = tabs.findIndex((t) => t.id === activeId)
    const next = tabs[(idx + 1) % tabs.length]
    setActiveId(next.id)
  }, [tabs, activeId])

  const prevTab = useCallback(() => {
    if (tabs.length < 2) return
    const idx = tabs.findIndex((t) => t.id === activeId)
    const next = tabs[(idx - 1 + tabs.length) % tabs.length]
    setActiveId(next.id)
  }, [tabs, activeId])

  const reorder = useCallback((fromId: string, toId: string) => {
    setTabs((prev) => {
      const fromIdx = prev.findIndex((t) => t.id === fromId)
      const toIdx = prev.findIndex((t) => t.id === toId)
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev
      const next = [...prev]
      const [moved] = next.splice(fromIdx, 1)
      next.splice(toIdx, 0, moved)
      return next
    })
  }, [])

  return {
    tabs,
    activeTab,
    activeId,
    setActiveId,
    openFile,
    openFolder,
    openWorkflow,
    setWorkflowState,
    setTabDirty,
    openHistory,
    openDiff,
    closeTab,
    closeActive,
    updateContent,
    applyRemoteContent,
    replaceContent,
    saveTab,
    saveActive,
    saveAll,
    nextTab,
    prevTab,
    reorder,
  }
}