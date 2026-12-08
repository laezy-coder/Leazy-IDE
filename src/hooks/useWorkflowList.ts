'use client'

import { useCallback, useEffect, useState } from 'react'
import type { SubWorkspace } from '@/lib/flowchart-types'
import {
  createEmptyGraph,
  parseGraphOrNull,
  serializeGraph,
  WORKFLOW_FILENAME,
} from '@/lib/flowchart-types'
import { getLeazy } from '@/lib/leazy'
import { useI18n } from '@/i18n'

interface WorkflowListState {
  items: SubWorkspace[]
  loading: boolean
  error: string | null
  refresh: () => Promise<void>
  createWorkflow: () => Promise<SubWorkspace | null>
}

/** 扫描当前主工作区的子流程，并支持在工作区根目录下新建流程。 */
export function useWorkflowList(workspacePath: string | null): WorkflowListState {
  const { t } = useI18n()
  const [items, setItems] = useState<SubWorkspace[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!workspacePath) {
      setItems([])
      return
    }
    const leazy = getLeazy()
    if (!leazy) return
    setLoading(true)
    setError(null)
    try {
      const res = await leazy.fs.listDir({ path: workspacePath })
      if (!res.ok) {
        setError(res.error.message)
        return
      }
      const dirs = res.data.filter(
        (e) =>
          e.type === 'directory' &&
          !e.name.startsWith('.') &&
          e.name !== 'node_modules',
      )
      const results: SubWorkspace[] = []
      for (const dir of dirs) {
        const workflowFile = `${dir.path}/${WORKFLOW_FILENAME}`
        let graph = createEmptyGraph(t('flow.nodeTypes.start'))
        let hasWorkflowFile = false
        try {
          const wfRes = await leazy.fs.readText({ path: workflowFile })
          if (wfRes.ok) {
            const parsed = parseGraphOrNull(wfRes.data.content)
            if (parsed) {
              graph = parsed
              hasWorkflowFile = true
            }
          }
        } catch {
          // 单个目录失败不影响整体列表
        }
        results.push({
          name: dir.name,
          path: dir.path,
          workflowFile,
          graph,
          hasWorkflowFile,
          dirty: false,
        })
      }
      results.sort((a, b) => a.name.localeCompare(b.name))
      setItems(results)
    } finally {
      setLoading(false)
    }
  }, [workspacePath, t])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const createWorkflow = useCallback(async (): Promise<SubWorkspace | null> => {
    if (!workspacePath) return null
    const leazy = getLeazy()
    if (!leazy) return null

    const existingNames = new Set(items.map((i) => i.name))
    let n = 1
    while (existingNames.has(`workflow-${n}`)) n++
    const input = prompt(t('workflow.newWorkflowTitle'), `workflow-${n}`)
    if (input === null) return null
    let name = input.trim() || `workflow-${n}`
    if (existingNames.has(name)) {
      const base = name
      let suffix = 2
      while (existingNames.has(`${base}-${suffix}`)) suffix++
      name = `${base}-${suffix}`
    }

    setError(null)
    const dirRes = await leazy.fs.createDir({ dir: workspacePath, name })
    if (!dirRes.ok) {
      setError(dirRes.error.message)
      return null
    }
    const dirPath = dirRes.data.path
    const workflowFile = `${dirPath}/${WORKFLOW_FILENAME}`
    const graph = createEmptyGraph(t('flow.nodeTypes.start'))
    const writeRes = await leazy.fs.writeFile({
      path: workflowFile,
      content: serializeGraph(graph),
    })
    if (!writeRes.ok) {
      setError(writeRes.error.message)
      return null
    }

    const sub: SubWorkspace = {
      name,
      path: dirPath,
      workflowFile,
      graph,
      hasWorkflowFile: true,
      dirty: false,
    }
    setItems((prev) => [...prev, sub].sort((a, b) => a.name.localeCompare(b.name)))
    return sub
  }, [workspacePath, items, t])

  return { items, loading, error, refresh, createWorkflow }
}