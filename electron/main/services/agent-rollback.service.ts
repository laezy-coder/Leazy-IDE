import { app } from 'electron'
import { fail, ok } from '@shared/errors'
import {
  agentCheckpointsRoot,
  isValidAgentRunId,
  readAgentCheckpoint,
  rollbackAgentCheckpoint,
  type AgentCheckpointManifest,
} from '@shared/agent-checkpoint'
import type {
  AgentRollbackPreview,
  AgentRollbackResult,
  IpcResult,
} from '@shared/ipc.types'
import { isPathAuthorized } from './workspace.service'
import { markRunRolledBack } from './agent-run.service'
import { m } from '../i18n'

function baseDir(): string {
  return agentCheckpointsRoot(app.getPath('userData'))
}

async function loadManifest(
  runId: unknown,
): Promise<{ error: IpcResult<never> } | { manifest: AgentCheckpointManifest }> {
  if (!isValidAgentRunId(runId)) {
    return { error: fail('E_INTERNAL', m('agentRollback.errInvalidRun')) } as const
  }
  const manifest = await readAgentCheckpoint(baseDir(), runId)
  if (!manifest) {
    return { error: fail('E_NOT_FOUND', m('agentRollback.none')) } as const
  }
  if (!isPathAuthorized(manifest.workspacePath)) {
    return {
      error: fail('E_PERMISSION', m('agentRollback.workspaceLocked')),
    } as const
  }
  return { manifest } as const
}

/** 回滚前预览：列出将被恢复/删除的文件。 */
export async function previewRollback(input: {
  runId: string
}): Promise<IpcResult<AgentRollbackPreview>> {
  const loaded = await loadManifest(input?.runId)
  if ('error' in loaded) return loaded.error
  const manifest = loaded.manifest
  return ok({
    runId: manifest.runId,
    workspacePath: manifest.workspacePath,
    files: manifest.files.map((entry) => ({
      path: entry.path,
      existed: entry.existed,
      action: entry.existed ? 'restore' : 'delete',
    })),
    rolledBackAt: manifest.rolledBackAt ?? null,
  })
}

/** 精确恢复被覆盖文件内容，并删除本次运行新建的文件。 */
export async function rollbackRun(input: {
  runId: string
}): Promise<IpcResult<AgentRollbackResult>> {
  const loaded = await loadManifest(input?.runId)
  if ('error' in loaded) return loaded.error
  const manifest = loaded.manifest
  const result = await rollbackAgentCheckpoint(
    baseDir(),
    manifest.runId,
    manifest.workspacePath,
    isPathAuthorized,
  )
  if (!result.ok) return fail('E_INTERNAL', result.error)
  if (result.report.failed.length === 0) {
    await markRunRolledBack(manifest.runId).catch(() => undefined)
  }
  return ok(result.report)
}
