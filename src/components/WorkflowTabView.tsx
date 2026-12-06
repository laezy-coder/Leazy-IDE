'use client'

import type { EditorTab } from '@/hooks/useEditorTabs'
import type { FlowGraph, SubWorkspace } from '@/lib/flowchart-types'
import { FlowEditor } from './FlowEditor'

interface WorkflowTabViewProps {
  tab: EditorTab
  highlightNodeId: string | null
  onGraphChange: (graph: FlowGraph) => void
  onDirtyChange: (dirty: boolean) => void
  onSaved: (graph: FlowGraph) => void
  onOpenJson: () => void
  onOpenFilePath: (path: string) => void
  onClose: () => void
}

/** 工作流标签页内容：渲染流程编辑画布。 */
export function WorkflowTabView({
  tab,
  highlightNodeId,
  onGraphChange,
  onDirtyChange,
  onSaved,
  onOpenJson,
  onOpenFilePath,
  onClose,
}: WorkflowTabViewProps) {
  if (!tab.workflow) return null

  const subWorkspace: SubWorkspace = {
    name: tab.name,
    path: tab.workflow.subWorkspacePath,
    workflowFile: tab.path,
    graph: tab.workflow.graph,
    hasWorkflowFile: tab.workflow.hasWorkflowFile,
    dirty: tab.dirty,
  }

  return (
    <FlowEditor
      key={tab.id}
      subWorkspace={subWorkspace}
      onBack={onClose}
      onOpenJson={onOpenJson}
      onOpenFilePath={onOpenFilePath}
      highlightNodeId={highlightNodeId}
      onSaved={onSaved}
      onDirtyChange={onDirtyChange}
      onGraphChange={onGraphChange}
    />
  )
}