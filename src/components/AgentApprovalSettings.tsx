'use client'

import { useCallback, useEffect, useState } from 'react'
import type {
  AgentApprovalTool,
  AgentAutoApproveRule,
  AgentRuleMatch,
  AgentRuleScope,
} from '@shared/ipc.types'
import { getLeazy } from '@/lib/leazy'
import { useI18n } from '@/i18n'
import { Icon } from './Icon'

const TOOLS: AgentApprovalTool[] = ['run_command', 'write_file', 'apply_patch']

/** 设置面板中的自动批准规则管理：查看、添加、删除。 */
export function AgentApprovalSettings() {
  const { t } = useI18n()
  const [rules, setRules] = useState<AgentAutoApproveRule[]>([])
  const [tool, setTool] = useState<AgentApprovalTool>('run_command')
  const [scope, setScope] = useState<AgentRuleScope>('workspace')
  const [workspacePath, setWorkspacePath] = useState('')
  const [command, setCommand] = useState('')
  const [match, setMatch] = useState<AgentRuleMatch>('exact')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy?.agent) return
    const res = await leazy.agent.rulesList()
    if (res.ok) setRules(res.data)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const add = useCallback(async () => {
    const leazy = getLeazy()
    if (!leazy?.agent) return
    setBusy(true)
    setError(null)
    const res = await leazy.agent.rulesAdd({
      tool,
      scope,
      workspacePath: scope === 'global' ? null : workspacePath,
      command: tool === 'run_command' ? command : undefined,
      match: tool === 'run_command' ? match : 'exact',
    })
    setBusy(false)
    if (!res.ok) {
      setError(res.error.message)
      return
    }
    setCommand('')
    await refresh()
  }, [tool, scope, workspacePath, command, match, refresh])

  const remove = useCallback(
    async (id: string) => {
      const leazy = getLeazy()
      if (!leazy?.agent) return
      const res = await leazy.agent.rulesRemove(id)
      if (!res.ok) {
        setError(res.error.message)
        return
      }
      setError(null)
      await refresh()
    },
    [refresh],
  )

  const toolLabel = (value: AgentApprovalTool) =>
    value === 'run_command'
      ? t('agentRules.toolRunCommand')
      : value === 'write_file'
        ? t('agentRules.toolWriteFile')
        : t('agentRules.toolApplyPatch')

  return (
    <div className="space-y-3">
      <p className="text-[10.5px] text-fg-subtle">{t('agentRules.subtitle')}</p>

      <div className="space-y-2 rounded-lg border border-line-subtle bg-bg-base p-3">
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="block text-[10.5px] text-fg-subtle">{t('agentRules.tool')}</span>
            <select
              value={tool}
              onChange={(e) => setTool(e.target.value as AgentApprovalTool)}
              className="field w-full"
            >
              {TOOLS.map((item) => (
                <option key={item} value={item}>
                  {toolLabel(item)}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="block text-[10.5px] text-fg-subtle">{t('agentRules.scope')}</span>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as AgentRuleScope)}
              className="field w-full"
            >
              <option value="workspace">{t('agentRules.scopeWorkspace')}</option>
              <option value="global">{t('agentRules.scopeGlobal')}</option>
            </select>
          </label>
        </div>

        {scope !== 'global' && (
          <label className="block space-y-1">
            <span className="block text-[10.5px] text-fg-subtle">{t('agentRules.workspacePath')}</span>
            <input
              value={workspacePath}
              onChange={(e) => setWorkspacePath(e.target.value)}
              placeholder={t('agentRules.workspacePathPlaceholder')}
              className="field w-full font-mono text-[11px]"
              spellCheck={false}
            />
          </label>
        )}

        {tool === 'run_command' && (
          <div className="grid grid-cols-[1fr_110px] gap-2">
            <label className="block space-y-1">
              <span className="block text-[10.5px] text-fg-subtle">{t('agentRules.command')}</span>
              <input
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder={t('agentRules.commandPlaceholder')}
                className="field w-full font-mono text-[11px]"
                spellCheck={false}
              />
            </label>
            <label className="block space-y-1">
              <span className="block text-[10.5px] text-fg-subtle">{t('agentRules.match')}</span>
              <select
                value={match}
                onChange={(e) => setMatch(e.target.value as AgentRuleMatch)}
                className="field w-full"
              >
                <option value="exact">{t('agentRules.exact')}</option>
                <option value="prefix">{t('agentRules.prefix')}</option>
              </select>
            </label>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] leading-relaxed text-fg-subtle">
            {tool === 'run_command' ? t('agentRules.commandHint') : t('agentRules.dangerHint')}
          </p>
          <button
            type="button"
            onClick={() => void add()}
            disabled={busy}
            className="btn shrink-0 disabled:opacity-50"
          >
            {t('agentRules.add')}
          </button>
        </div>
        {error && <p className="text-[10.5px] text-danger">{error}</p>}
      </div>

      {rules.length === 0 ? (
        <p className="text-[11px] text-fg-subtle">{t('agentRules.empty')}</p>
      ) : (
        <ul className="divide-y divide-line-subtle rounded-lg border border-line-subtle bg-bg-base">
          {rules.map((rule) => (
            <li key={rule.id} className="flex items-center gap-2 px-3 py-2">
              <Icon name="check" size={12} className="shrink-0 text-ok" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11.5px] text-fg">
                  {t('agentRules.ruleLabel', {
                    tool: toolLabel(rule.tool),
                    scope:
                      rule.scope === 'global'
                        ? t('agentRules.scopeGlobal')
                        : rule.workspacePath ?? t('agentRules.scopeWorkspace'),
                  })}
                </span>
                <span className="block truncate font-mono text-[10px] text-fg-subtle">
                  {rule.tool === 'run_command'
                    ? `${rule.match === 'prefix' ? '~' : '='} ${rule.value}`
                    : rule.workspacePath ?? ''}
                </span>
              </span>
              <button
                type="button"
                onClick={() => void remove(rule.id)}
                title={t('agentRules.remove')}
                className="icon-btn shrink-0"
              >
                <Icon name="trash" size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
