import { describe, expect, it } from 'vitest'
import { renderMarkdown } from '@/lib/markdown'

describe('renderMarkdown', () => {
  it('渲染标题', () => {
    expect(renderMarkdown('# 标题')).toContain('<h1>标题</h1>')
    expect(renderMarkdown('### 三级')).toContain('<h3>三级</h3>')
  })

  it('渲染粗体、斜体、删除线与行内代码', () => {
    const html = renderMarkdown('**粗** *斜* ~~删~~ `code`')
    expect(html).toContain('<strong>粗</strong>')
    expect(html).toContain('<em>斜</em>')
    expect(html).toContain('<del>删</del>')
    expect(html).toContain('<code>code</code>')
  })

  it('渲染代码块并转义内容', () => {
    const html = renderMarkdown('```js\nconst a = 1 < 2\n```')
    expect(html).toContain('<pre><code class="lang-js">')
    expect(html).toContain('&lt;')
  })

  it('可选地为代码块渲染应用动作', () => {
    const html = renderMarkdown('```ts\nconst a = 1\n```', { codeActions: true })
    expect(html).toContain('md-code-block')
    expect(html).toContain('data-apply-code')
    expect(html).toContain('应用修改')
    expect(renderMarkdown('```ts\nconst a = 1\n```')).not.toContain('data-apply-code')
  })

  it('可选地为代码块渲染创建文件动作', () => {
    const html = renderMarkdown('```html\n<p>hi</p>\n```', { createFileActions: true })
    expect(html).toContain('data-create-code')
    expect(html).toContain('创建文件')
    const both = renderMarkdown('```ts\nconst a = 1\n```', {
      codeActions: true,
      createFileActions: true,
    })
    expect(both).toContain('data-create-code')
    expect(both).toContain('data-apply-code')
    expect(renderMarkdown('```ts\nconst a = 1\n```')).not.toContain('data-create-code')
  })

  it('渲染无序与有序列表', () => {
    expect(renderMarkdown('- a\n- b')).toContain('<ul><li>a</li><li>b</li></ul>')
    expect(renderMarkdown('1. a\n2. b')).toContain('<ol><li>a</li><li>b</li></ol>')
  })

  it('渲染引用与分隔线', () => {
    expect(renderMarkdown('> quote')).toContain('<blockquote>')
    expect(renderMarkdown('---')).toContain('<hr />')
  })

  it('渲染链接并过滤不安全协议', () => {
    expect(renderMarkdown('[a](https://example.com)')).toContain('href="https://example.com"')
    expect(renderMarkdown('[a](javascript:alert(1))')).toContain('href="#"')
  })

  it('转义 HTML 防止脚本注入', () => {
    const html = renderMarkdown('<script>alert(1)</script>')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })
})