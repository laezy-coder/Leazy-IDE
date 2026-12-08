'use client'

import type { IconName } from './Icon'
import { Icon } from './Icon'
import { useDetachDrag } from '@/hooks/useDetachDrag'
import { useI18n } from '@/i18n'

interface SidebarGroupProps {
  id: string
  title: string
  icon: IconName
  collapsed: boolean
  onToggle: () => void
  actions?: React.ReactNode
  /** 内容区最大高度（px）：自然高度超出时内部滚动。 */
  maxHeight?: number
  /** 内容区固定高度（px）：适用于内部使用 flex 布局的面板（搜索/Git）。 */
  contentHeight?: number
  /** 占用侧边栏剩余高度（内容区 flex-1 + 内部滚动）。 */
  grow?: boolean
  /** 拖出窗口时把该分组弹出为独立面板窗口。 */
  onDetach?: () => void
  children: React.ReactNode
}

/** 侧边栏可折叠分组：标题条 + 内容区。 */
export function SidebarGroup({
  id,
  title,
  icon,
  collapsed,
  onToggle,
  actions,
  maxHeight,
  contentHeight,
  grow,
  onDetach,
  children,
}: SidebarGroupProps) {
  const detachProps = useDetachDrag(onDetach)
  const { t } = useI18n()
  return (
    <section
      id={`sidebar-group-${id}`}
      className={
        grow && !collapsed
          ? 'flex min-h-0 flex-1 flex-col border-b border-line-subtle'
          : 'shrink-0 border-b border-line-subtle'
      }
    >
      <div className="flex h-9 shrink-0 items-center gap-1 bg-toolwindow pl-2.5 pr-1.5">
        <button
          type="button"
          onClick={onToggle}
          title={
            t(collapsed ? 'sidebar.expand' : 'sidebar.collapse', { title }) +
            (onDetach ? ` · ${t('sidebar.detachHint')}` : '')
          }
          aria-expanded={!collapsed}
          className="group flex min-w-0 flex-1 items-center gap-1.5 rounded-md py-1 text-left transition-colors"
          {...detachProps}
        >
          <Icon
            name={collapsed ? 'chevron-right' : 'chevron-down'}
            size={11}
            className="shrink-0 text-fg-subtle transition-colors group-hover:text-fg-muted"
          />
          <Icon name={icon} size={12} className="shrink-0 text-fg-subtle" />
          <span className="eyebrow truncate transition-colors group-hover:text-fg-muted">
            {title}
          </span>
        </button>
        {actions && <div className="flex shrink-0 items-center gap-0.5">{actions}</div>}
      </div>
      {!collapsed && (
        <div
          className={grow ? 'min-h-0 flex-1 overflow-auto' : 'overflow-auto'}
          style={
            grow
              ? undefined
              : contentHeight
                ? { height: contentHeight }
                : maxHeight
                  ? { maxHeight }
                  : undefined
          }
        >
          {children}
        </div>
      )}
    </section>
  )
}
