import { getActiveLocale, translate } from '@/i18n/translate'

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function inlineFormat(text: string): string {
  let html = escapeHtml(text)
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>')
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>')
  html = html.replace(/_([^_]+)_/g, '<em>$1</em>')
  html = html.replace(/~~([^~]+)~~/g, '<del>$1</del>')
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, url) => {
    const safeUrl = /^(https?:|mailto:|#)/.test(url) ? url : '#'
    return `<a href="${safeUrl}" rel="noopener noreferrer">${label}</a>`
  })
  html = html.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt, url) => {
    return `<img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" style="max-width:100%" />`
  })
  return html
}

export interface RenderMarkdownOptions {
  /** 为围栏代码块渲染「应用到编辑器」动作。 */
  codeActions?: boolean
  /** 为围栏代码块渲染「创建文件」动作。 */
  createFileActions?: boolean
  /** 动作按钮文案由调用方传入，避免在渲染层硬编码界面语言。 */
  applyCodeLabel?: string
  createFileLabel?: string
  createFileTitle?: string
}

export function renderMarkdown(src: string, options: RenderMarkdownOptions = {}): string {
  const locale = getActiveLocale()
  const applyCodeLabel = options.applyCodeLabel ?? translate(locale, 'aiApply.applyAction')
  const createFileLabel = options.createFileLabel ?? translate(locale, 'aiCreate.create')
  const createFileTitle = options.createFileTitle ?? translate(locale, 'aiCreate.createTitle')
  const lines = src.split('\n')
  const out: string[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    if (/^```/.test(line)) {
      const lang = line.slice(3).trim()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !/^```/.test(lines[i])) {
        codeLines.push(lines[i])
        i++
      }
      i++
      const code = `<pre><code class="lang-${escapeHtml(lang)}">${escapeHtml(codeLines.join('\n'))}</code></pre>`
      const actions: string[] = []
      if (options.createFileActions) {
        actions.push(
          `<button type="button" class="md-code-action" data-create-code title="${escapeHtml(createFileTitle)}">${escapeHtml(createFileLabel)}</button>`,
        )
      }
      if (options.codeActions) {
        actions.push(
          `<button type="button" class="md-code-action" data-apply-code>${escapeHtml(applyCodeLabel)}</button>`,
        )
      }
      if (actions.length > 0) {
        out.push(
          `<div class="md-code-block"><div class="md-code-head"><span>${escapeHtml(lang || 'code')}</span><span class="md-code-actions">${actions.join('')}</span></div>${code}</div>`,
        )
      } else {
        out.push(code)
      }
      continue
    }

    if (/^#{1,6}\s/.test(line)) {
      const level = line.match(/^#+/)![0].length
      const text = line.slice(level + 1).trim()
      out.push(`<h${level}>${inlineFormat(text)}</h${level}>`)
      i++
      continue
    }

    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = []
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''))
        i++
      }
      out.push(`<blockquote>${renderMarkdown(quoteLines.join('\n'), options)}</blockquote>`)
      continue
    }

    if (/^[-*+]\s/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^[-*+]\s/.test(lines[i])) {
        items.push(`<li>${inlineFormat(lines[i].replace(/^[-*+]\s/, ''))}</li>`)
        i++
      }
      out.push(`<ul>${items.join('')}</ul>`)
      continue
    }

    if (/^\d+\.\s/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s/.test(lines[i])) {
        items.push(`<li>${inlineFormat(lines[i].replace(/^\d+\.\s/, ''))}</li>`)
        i++
      }
      out.push(`<ol>${items.join('')}</ol>`)
      continue
    }

    if (/^---+\s*$/.test(line) || /^\*\*\*+\s*$/.test(line)) {
      out.push('<hr />')
      i++
      continue
    }

    if (line.trim() === '') {
      i++
      continue
    }

    const paraLines: string[] = []
    while (i < lines.length && lines[i].trim() !== '' && !/^#{1,6}\s/.test(lines[i]) && !/^[-*+]\s/.test(lines[i]) && !/^\d+\.\s/.test(lines[i]) && !/^>\s?/.test(lines[i]) && !/^```/.test(lines[i]) && !/^---+\s*$/.test(lines[i])) {
      paraLines.push(lines[i])
      i++
    }
    if (paraLines.length > 0) {
      out.push(`<p>${inlineFormat(paraLines.join(' '))}</p>`)
    }
  }

  return out.join('\n')
}