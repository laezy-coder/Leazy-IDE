import type { FlowActionKind, FlowNodeType, FlowStatus } from '@/lib/flowchart-types'
import type { MessageKey, Translate } from './types'

const NODE_TYPE_KEY: Record<FlowNodeType, MessageKey> = {
  start: 'flow.nodeTypes.start',
  task: 'flow.nodeTypes.task',
  decision: 'flow.nodeTypes.decision',
  end: 'flow.nodeTypes.end',
  io: 'flow.nodeTypes.io',
}

const NODE_ACTION_KEY: Record<FlowActionKind, MessageKey> = {
  none: 'flow.actions.none',
  'open-file': 'flow.actions.openFile',
  'run-script': 'flow.actions.runScript',
  'open-folder': 'flow.actions.openFolder',
}

const NODE_STATUS_KEY: Record<FlowStatus, MessageKey> = {
  idle: 'flow.statuses.idle',
  active: 'flow.statuses.active',
  done: 'flow.statuses.done',
  error: 'flow.statuses.error',
}

export function nodeTypeLabel(t: Translate, type: FlowNodeType): string {
  return t(NODE_TYPE_KEY[type])
}

export function nodeActionLabel(t: Translate, kind: FlowActionKind): string {
  return t(NODE_ACTION_KEY[kind])
}

export function nodeStatusLabel(t: Translate, status: FlowStatus): string {
  return t(NODE_STATUS_KEY[status])
}

const THEME_KEY_BY_ID: Record<string, string> = {
  'warm-dark': 'theme.warmDark',
  'warm-light': 'theme.warmLight',
  'blue-dark': 'theme.blueDark',
  'blue-light': 'theme.blueLight',
  'paper-light': 'theme.paperLight',
  'darcula-dark': 'theme.darculaDark',
  'darcula-light': 'theme.darculaLight',
  'solarized-dark': 'theme.solarizedDark',
  'solarized-light': 'theme.solarizedLight',
  'one-dark': 'theme.oneDark',
  'one-light': 'theme.oneLight',
}

export function themeLabelKey(id: string): MessageKey {
  return `${THEME_KEY_BY_ID[id] ?? 'theme.warmDark'}.label` as MessageKey
}

export function themeDescriptionKey(id: string): MessageKey {
  return `${THEME_KEY_BY_ID[id] ?? 'theme.warmDark'}.description` as MessageKey
}

export function iconThemeLabelKey(id: string): MessageKey {
  return (id === 'color' ? 'iconTheme.color.label' : 'iconTheme.mono.label') as MessageKey
}

export function iconThemeDescriptionKey(id: string): MessageKey {
  return (id === 'color'
    ? 'iconTheme.color.description'
    : 'iconTheme.mono.description') as MessageKey
}

/** 相对时间文案集中在这里，历史、时间线和对话共用同一套规则。 */
export function relativeTime(t: Translate, timestamp: number, now = Date.now()): string {
  const diff = Math.max(0, now - timestamp)
  if (diff < 60_000) return t('relativeTime.justNow')
  if (diff < 3_600_000) return t('relativeTime.minutesAgo', { count: Math.floor(diff / 60_000) })
  if (diff < 86_400_000) return t('relativeTime.hoursAgo', { count: Math.floor(diff / 3_600_000) })
  return t('relativeTime.daysAgo', { count: Math.floor(diff / 86_400_000) })
}
