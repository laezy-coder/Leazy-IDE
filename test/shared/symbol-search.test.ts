import { describe, expect, it } from 'vitest'
import {
  extractDefinitions,
  extractReferences,
  isCodeFileName,
} from '../../shared/symbol-search'

describe('symbol-search', () => {
  it('识别 TypeScript 定义', () => {
    const content = [
      "import { helper } from './helper'",
      'export function target(a: number) { return a }',
      'const value = target(1)',
      'export interface TargetOptions { name: string }',
    ].join('\n')
    const defs = extractDefinitions(content, 'target')
    expect(defs).toHaveLength(1)
    expect(defs[0]).toMatchObject({ line: 2, column: 17 })
    expect(extractDefinitions(content, 'TargetOptions')).toHaveLength(1)
  })

  it('识别 Python / Go / Rust 定义', () => {
    expect(extractDefinitions('async def handle(x):\n  pass', 'handle')[0]).toMatchObject({ line: 1, column: 11 })
    expect(extractDefinitions('func (s *Server) Serve() {}', 'Serve')[0]).toMatchObject({ line: 1, column: 18 })
    expect(extractDefinitions('pub async fn launch() {}', 'launch')[0]).toMatchObject({ line: 1, column: 14 })
    expect(extractDefinitions('type Payload = { id: string }', 'Payload')[0]).toMatchObject({ line: 1, column: 6 })
  })

  it('不会把 import/调用误判为定义', () => {
    const content = [
      "import { target } from './target'",
      'target()',
      'const other = target',
      'export { target }',
    ].join('\n')
    expect(extractDefinitions(content, 'target')).toHaveLength(0)
  })

  it('引用返回完整词边界和行号', () => {
    const content = ['target targetTarget target', '  target()'].join('\n')
    const refs = extractReferences(content, 'target')
    expect(refs.map((ref) => [ref.line, ref.column])).toEqual([
      [1, 1],
      [1, 21],
      [2, 3],
    ])
    expect(refs[0].preview).toBe('target targetTarget target')
  })

  it('按上限截断引用', () => {
    const refs = extractReferences('target target target target', 'target', 2)
    expect(refs).toHaveLength(2)
  })

  it('识别可扫描的代码文件', () => {
    expect(isCodeFileName('a.ts')).toBe(true)
    expect(isCodeFileName('Dockerfile')).toBe(true)
    expect(isCodeFileName('app.min.js')).toBe(false)
    expect(isCodeFileName('README.md')).toBe(false)
  })
})
