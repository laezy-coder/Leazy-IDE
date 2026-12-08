import { describe, expect, it } from 'vitest'
import {
  applyPatchToFile,
  applyStructuredEdits,
  parseUnifiedPatch,
} from '@shared/agent-patch'

describe('parseUnifiedPatch', () => {
  it('parses a single-file multi-hunk patch', () => {
    const patch = [
      '--- a/src/app.ts',
      '+++ b/src/app.ts',
      '@@ -1,3 +1,4 @@',
      ' const a = 1',
      '+const extra = 2',
      ' const b = 3',
      ' const c = 4',
      '@@ -10,2 +11,2 @@',
      '-old line',
      '+new line',
      ' tail',
    ].join('\n')
    const parsed = parseUnifiedPatch(patch)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.files).toHaveLength(1)
    expect(parsed.files[0].path).toBe('src/app.ts')
    expect(parsed.files[0].created).toBe(false)
    expect(parsed.files[0].hunks).toHaveLength(2)
  })

  it('parses multiple files and git-style preamble', () => {
    const patch = [
      'diff --git a/a.txt b/a.txt',
      'index 111..222 100644',
      '--- a/a.txt',
      '+++ b/a.txt',
      '@@ -1,1 +1,1 @@',
      '-one',
      '+ONE',
      'diff --git a/b.txt b/b.txt',
      '--- a/b.txt',
      '+++ b/b.txt',
      '@@ -1,1 +1,1 @@',
      '-two',
      '+TWO',
    ].join('\n')
    const parsed = parseUnifiedPatch(patch)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.files.map((file) => file.path)).toEqual(['a.txt', 'b.txt'])
  })

  it('recognises new files', () => {
    const parsed = parseUnifiedPatch(
      ['--- /dev/null', '+++ b/src/new.ts', '@@ -0,0 +1,2 @@', '+hello', '+world'].join('\n'),
    )
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.files[0].created).toBe(true)
    expect(parsed.files[0].path).toBe('src/new.ts')
  })

  it('rejects file deletion patches', () => {
    const parsed = parseUnifiedPatch(
      ['--- a/old.ts', '+++ /dev/null', '@@ -1,1 +0,0 @@', '-bye'].join('\n'),
    )
    expect(parsed.ok).toBe(false)
  })

  it('rejects absolute and traversing paths', () => {
    expect(
      parseUnifiedPatch(['--- a/x', '+++ b/C:/Windows/x.txt', '@@ -1 +1 @@', '-a', '+b'].join('\n')).ok,
    ).toBe(false)
    expect(
      parseUnifiedPatch(['--- a/x', '+++ b/../escape.txt', '@@ -1 +1 @@', '-a', '+b'].join('\n')).ok,
    ).toBe(false)
  })

  it('rejects malformed hunk headers and truncated bodies', () => {
    expect(parseUnifiedPatch(['--- a/x', '+++ b/x', '@@ nope @@', ' a'].join('\n')).ok).toBe(false)
    expect(parseUnifiedPatch(['--- a/x', '+++ b/x', '@@ -1,3 +1,3 @@', ' a'].join('\n')).ok).toBe(false)
  })
})

describe('applyPatchToFile', () => {
  it('applies multiple hunks and counts lines', () => {
    const original = ['const a = 1', 'const b = 2', 'const c = 3', 'x', 'y', 'old line', 'tail'].join(
      '\n',
    )
    const parsed = parseUnifiedPatch(
      [
        '--- a/src/app.ts',
        '+++ b/src/app.ts',
        '@@ -1,3 +1,4 @@',
        ' const a = 1',
        '+const extra = 2',
        ' const b = 2',
        ' const c = 3',
        '@@ -6,2 +7,2 @@',
        '-old line',
        '+new line',
        ' tail',
      ].join('\n'),
    )
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const outcome = applyPatchToFile(original, parsed.files[0])
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.result.content).toBe(
      ['const a = 1', 'const extra = 2', 'const b = 2', 'const c = 3', 'x', 'y', 'new line', 'tail'].join(
        '\n',
      ),
    )
    expect(outcome.result.added).toBe(2)
    expect(outcome.result.removed).toBe(1)
  })

  it('returns a conflict when context does not match', () => {
    const parsed = parseUnifiedPatch(
      ['--- a/x.ts', '+++ b/x.ts', '@@ -1,2 +1,2 @@', ' expected', '-old', '+new'].join('\n'),
    )
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const outcome = applyPatchToFile('actual\nold', parsed.files[0])
    expect(outcome.ok).toBe(false)
    if (outcome.ok) return
    expect(outcome.code).toBe('conflict')
    expect(outcome.error).toContain('上下文不匹配')
  })

  it('creates a new file from a /dev/null patch', () => {
    const parsed = parseUnifiedPatch(
      ['--- /dev/null', '+++ b/src/new.ts', '@@ -0,0 +1,2 @@', '+hello', '+world'].join('\n'),
    )
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const outcome = applyPatchToFile('', parsed.files[0])
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.result.content).toBe('hello\nworld')
  })

  it('refuses a new-file patch when the file already has content', () => {
    const parsed = parseUnifiedPatch(
      ['--- /dev/null', '+++ b/src/new.ts', '@@ -0,0 +1,1 @@', '+hello'].join('\n'),
    )
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(applyPatchToFile('existing', parsed.files[0]).ok).toBe(false)
  })

  it('preserves CRLF line endings', () => {
    const original = 'a\r\nb\r\nc'
    const parsed = parseUnifiedPatch(
      ['--- a/x', '+++ b/x', '@@ -2,1 +2,1 @@', '-b', '+B'].join('\n'),
    )
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    const outcome = applyPatchToFile(original, parsed.files[0])
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.result.content).toBe('a\r\nB\r\nc')
  })
})

describe('applyStructuredEdits', () => {
  it('applies unique replacements sequentially', () => {
    const outcome = applyStructuredEdits('const a = 1\nconst b = 2', [
      { search: 'const a = 1', replace: 'const a = 10' },
      { search: 'const b = 2', replace: 'const b = 20' },
    ])
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.result.content).toBe('const a = 10\nconst b = 20')
    expect(outcome.result.added).toBe(2)
    expect(outcome.result.removed).toBe(2)
  })

  it('reports missing matches', () => {
    const outcome = applyStructuredEdits('abc', [{ search: 'zzz', replace: 'x' }])
    expect(outcome.ok).toBe(false)
    if (outcome.ok) return
    expect(outcome.code).toBe('not-found')
  })

  it('refuses ambiguous matches unless all is set', () => {
    const ambiguous = applyStructuredEdits('x x x', [{ search: 'x', replace: 'y' }])
    expect(ambiguous.ok).toBe(false)
    if (ambiguous.ok) return
    expect(ambiguous.code).toBe('ambiguous')

    const all = applyStructuredEdits('x x x', [{ search: 'x', replace: 'y', all: true }])
    expect(all.ok).toBe(true)
    if (!all.ok) return
    expect(all.result.content).toBe('y y y')
  })

  it('matches CRLF files with LF search text', () => {
    const outcome = applyStructuredEdits('one\r\ntwo\r\nthree', [
      { search: 'one\ntwo', replace: 'one\nTWO' },
    ])
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.result.content).toBe('one\r\nTWO\r\nthree')
  })

  it('rejects empty or no-op edits', () => {
    expect(applyStructuredEdits('abc', []).ok).toBe(false)
    expect(applyStructuredEdits('abc', [{ search: '', replace: 'x' }]).ok).toBe(false)
    expect(applyStructuredEdits('abc', [{ search: 'abc', replace: 'abc' }]).ok).toBe(false)
  })
})
