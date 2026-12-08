'use client'

import { FileIcon, Icon } from './Icon'
import { useI18n } from '@/i18n'

interface BreadcrumbsProps {
  path: string
  name: string
  kind: 'file' | 'folder' | 'workflow'
  workspacePath: string | null
  workspaceName: string | null
  onOpenFolder: (path: string, name: string) => void
}

function splitPath(input: string): string[] {
  return input.split(/[/\\]+/).filter(Boolean)
}

function sameSegment(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

/** 编辑器上方的路径面包屑：点击目录段以标签页打开该目录。 */
export function Breadcrumbs({
  path,
  name,
  kind,
  workspacePath,
  workspaceName,
  onOpenFolder,
}: BreadcrumbsProps) {
  const { t } = useI18n()
  const sep = path.includes('\\') ? '\\' : '/'
  const parts = splitPath(path)
  const rootParts = workspacePath ? splitPath(workspacePath) : []
  const insideRoot =
    rootParts.length > 0 &&
    rootParts.length <= parts.length &&
    rootParts.every((part, i) => sameSegment(part, parts[i]))
  const startIndex = insideRoot ? rootParts.length : 0
  const relative = parts.slice(startIndex)

  const crumbs = relative.map((label, i) => ({
    label,
    // 最后一段是当前打开的文件/目录，不作为可点击的祖先目录。
    path: parts.slice(0, startIndex + i + 1).join(sep),
  }))

  return (
    <nav
      aria-label={t('editor.pathAria')}
      className="flex h-7 shrink-0 items-center gap-0.5 overflow-hidden border-b border-line-subtle bg-bg-base px-2 text-[11px]"
    >
      <span className="mr-1 flex shrink-0 items-center text-fg-subtle">
        {kind === 'file' ? (
          <FileIcon name={name} size={13} />
        ) : (
          <Icon name={kind === 'workflow' ? 'workflow' : 'folder'} size={13} />
        )}
      </span>

      {insideRoot && workspaceName && (
        <>
          <button
            type="button"
            onClick={() => onOpenFolder(workspacePath as string, workspaceName)}
            className="max-w-[160px] shrink-0 truncate rounded px-1 py-0.5 text-fg-muted transition-colors duration-100 hover:bg-bg-hover hover:text-fg"
            title={workspacePath ?? undefined}
          >
            {workspaceName}
          </button>
          {crumbs.length > 0 && <Icon name="chevron-right" size={10} className="shrink-0 text-fg-subtle" />}
        </>
      )}

      {crumbs.length === 0 ? (
        !insideRoot && <span className="truncate px-1 text-fg">{path}</span>
      ) : (
        crumbs.map((crumb, i) => {
          const isLast = i === crumbs.length - 1
          const label = isLast && kind === 'workflow' ? name : crumb.label
          // 工作区外的路径不保证可安全回拼（如 UNC / 盘符根），只展示不跳转。
          const clickable = insideRoot && !isLast
          return (
            <span key={crumb.path} className="flex min-w-0 items-center gap-0.5">
              {!clickable ? (
                <span
                  className={`max-w-[220px] truncate px-1 ${isLast ? 'font-medium text-fg' : 'text-fg-muted'}`}
                  title={isLast ? path : crumb.path}
                >
                  {label}
                </span>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenFolder(crumb.path, crumb.label)}
                    className="max-w-[160px] truncate rounded px-1 py-0.5 text-fg-muted transition-colors duration-100 hover:bg-bg-hover hover:text-fg"
                    title={crumb.path}
                  >
                    {crumb.label}
                  </button>
                  <Icon name="chevron-right" size={10} className="shrink-0 text-fg-subtle" />
                </>
              )}
            </span>
          )
        })
      )}
    </nav>
  )
}
