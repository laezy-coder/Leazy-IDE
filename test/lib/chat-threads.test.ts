import { describe, expect, it, vi } from 'vitest'
import {
  deriveThreadTitle,
  isSameWorkspace,
  loadChatThreads,
  normalizeWorkspacePath,
  threadsForWorkspace,
  type ChatThread,
} from '@/lib/chat-threads'

vi.mock('@/lib/leazy', () => ({
  getLeazy: () => ({
    settings: {
      get: async () => ({
        ok: true,
        data: JSON.stringify([
          {
            id: 'agent-thread',
            title: 'Agent 会话',
            mode: 'agent',
            updatedAt: 2,
            turns: [
              {
                id: 'turn-1',
                role: 'assistant',
                content: '完成',
                requestId: 'req-1',
                steps: [
                  { id: 'step-1', tool: 'read_file', title: '读取文件', status: 'done' },
                  { id: 'broken-step', tool: 'read_file' },
                ],
              },
            ],
          },
          { id: 'legacy-thread', title: '旧会话', updatedAt: 1, turns: [] },
        ]),
      }),
    },
  }),
}))

function thread(partial: Partial<ChatThread> & { id: string }): ChatThread {
  return {
    title: '新对话',
    workspaceId: null,
    workspacePath: null,
    workspaceName: null,
    turns: [],
    updatedAt: 0,
    ...partial,
  }
}

describe('chat threads', () => {
  it('derives a short title from the first line', () => {
    expect(deriveThreadTitle('  帮我写一个函数\n第二行  ')).toBe('帮我写一个函数 第二行')
    expect(deriveThreadTitle('x'.repeat(40))).toBe(`${'x'.repeat(24)}…`)
    expect(deriveThreadTitle('   ')).toBe('')
    expect(deriveThreadTitle('   ', 'New chat')).toBe('New chat')
  })

  it('normalizes workspace paths for ownership checks', () => {
    expect(normalizeWorkspacePath('D:\\Work\\App\\')).toBe('d:/work/app')
    expect(normalizeWorkspacePath('d:/work/app')).toBe('d:/work/app')
    expect(normalizeWorkspacePath(null)).toBeNull()
    expect(isSameWorkspace('D:\\Work\\App', 'd:/work/app/')).toBe(true)
    expect(isSameWorkspace('D:/a', 'D:/b')).toBe(false)
    expect(isSameWorkspace(null, null)).toBe(true)
  })

  it('lists only the current workspace threads, newest first', () => {
    const threads = [
      thread({ id: 'a', workspacePath: 'D:/one', updatedAt: 10 }),
      thread({ id: 'b', workspacePath: 'd:/one/', updatedAt: 30 }),
      thread({ id: 'c', workspacePath: 'D:/two', updatedAt: 50 }),
      thread({ id: 'd', workspacePath: null, updatedAt: 70 }),
    ]
    expect(threadsForWorkspace(threads, 'D:\\one').map((item) => item.id)).toEqual(['b', 'a'])
    expect(threadsForWorkspace(threads, null).map((item) => item.id)).toEqual(['d'])
  })

  it('restores agent mode and valid steps, defaulting old threads to chat', async () => {
    const threads = await loadChatThreads()
    const agent = threads.find((item) => item.id === 'agent-thread')
    const legacy = threads.find((item) => item.id === 'legacy-thread')
    expect(agent?.mode).toBe('agent')
    expect(agent?.turns[0]?.requestId).toBe('req-1')
    expect(agent?.turns[0]?.steps).toEqual([
      { id: 'step-1', tool: 'read_file', title: '读取文件', status: 'done' },
    ])
    expect(legacy?.mode).toBe('chat')
  })
})
