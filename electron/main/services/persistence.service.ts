import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import { basename, join } from 'node:path'
import type { IpcResult, WorkspaceHistoryItem, FileHistoryItem } from '@shared/ipc.types'
import { failFromError, ok } from '@shared/errors'
import { m } from '../i18n'

/**
 * 应用状态持久化（Prisma + SQLite）。
 * 数据库位于 userData/leazy.db。运行时用幂等 SQL 建表（等价于 prisma db push），
 * 使 dev / 打包后均无需额外迁移命令。若 Prisma 客户端不可用（未生成 / 打包 engine 问题），
 * 自动退化为内存存储，保证应用仍可启动（M1-7 需记录该降级是否发生）。
 */

type PrismaLike = {
  $executeRawUnsafe(sql: string, ...values: unknown[]): Promise<unknown>
  $queryRawUnsafe<T = unknown>(sql: string, ...values: unknown[]): Promise<T[]>
  $executeRaw(query: TemplateStringsArray, ...values: unknown[]): Promise<unknown>
  $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T[]>
  setting: {
    findUnique(args: { where: { key: string } }): Promise<{ value: string } | null>
    findMany(): Promise<Array<{ key: string; value: string }>>
    upsert(args: {
      where: { key: string }
      create: { key: string; value: string }
      update: { value: string }
    }): Promise<unknown>
  }
}

export interface StoredBookmark {
  id: string
  path: string
  label: string | null
  createdAt: number
}

let prisma: PrismaLike | null = null
let degraded = false
let initPromise: Promise<void> | null = null
const memory = new Map<string, string>()
const memoryBookmarks = new Map<string, StoredBookmark[]>()

/** 幂等建表语句，与 prisma/schema.prisma 对齐。 */
const SCHEMA_SQL: string[] = [
  `CREATE TABLE IF NOT EXISTS "Workspace" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "lastOpenedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Workspace_path_key" ON "Workspace"("path");`,
  `CREATE TABLE IF NOT EXISTS "RecentFile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "path" TEXT NOT NULL,
    "workspaceId" TEXT,
    "openedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecentFile_workspaceId_fkey" FOREIGN KEY ("workspaceId")
      REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "RecentFile_workspaceId_path_key" ON "RecentFile"("workspaceId", "path");`,
  `CREATE INDEX IF NOT EXISTS "RecentFile_openedAt_idx" ON "RecentFile"("openedAt");`,
  `CREATE TABLE IF NOT EXISTS "Setting" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  );`,
  `CREATE TABLE IF NOT EXISTS "SearchHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "keyword" TEXT NOT NULL,
    "isRegex" BOOLEAN NOT NULL DEFAULT false,
    "scopePath" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  );`,
  `CREATE INDEX IF NOT EXISTS "SearchHistory_createdAt_idx" ON "SearchHistory"("createdAt");`,
  `CREATE TABLE IF NOT EXISTS "Bookmark" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "path" TEXT NOT NULL,
    "label" TEXT,
    "workspaceId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Bookmark_workspaceId_fkey" FOREIGN KEY ("workspaceId")
      REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Bookmark_workspaceId_path_key" ON "Bookmark"("workspaceId", "path");`,
  `CREATE TABLE IF NOT EXISTS "EditorSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT,
    "tabsJson" TEXT NOT NULL,
    "activeTabId" TEXT,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EditorSession_workspaceId_fkey" FOREIGN KEY ("workspaceId")
      REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE
  );`,
  `CREATE INDEX IF NOT EXISTS "EditorSession_workspaceId_idx" ON "EditorSession"("workspaceId");`,
]

export function initPersistence(): Promise<void> {
  if (!initPromise) initPromise = doInitPersistence()
  return initPromise
}

/** 等待 Prisma 初始化完成，避免启动早期读到空的内存降级存储。 */
async function ensureReady(): Promise<void> {
  await (initPromise ?? initPersistence())
}

async function doInitPersistence(): Promise<void> {
  try {
    const dbPath = join(app.getPath('userData'), 'leazy.db')
    // 动态 require：即使 @prisma/client 未生成，也不会导致模块加载崩溃
    // 打包后 @prisma/client 与生成的 .prisma/client 通过 extraResources 放在
    // resources/prisma/node_modules 下（electron-builder 不会收集非依赖的 .prisma 目录）。
    const clientEntry = app.isPackaged
      ? join(process.resourcesPath, 'prisma', 'node_modules', '@prisma', 'client')
      : '@prisma/client'
    const mod = require(clientEntry) as {
      PrismaClient: new (opts: { datasources: { db: { url: string } } }) => PrismaLike
    }
    const client = new mod.PrismaClient({ datasources: { db: { url: `file:${dbPath}` } } })
    // 必须按顺序执行：索引/外键依赖前面创建的表。
    for (const sql of SCHEMA_SQL) {
      await client.$executeRawUnsafe(sql)
    }
    prisma = client
    degraded = false
    console.log(`[persistence] prisma ready at ${dbPath}`)
  } catch (err) {
    prisma = null
    degraded = true
    console.warn('[persistence] prisma unavailable, using in-memory store:', err)
  }
}

export function isDegraded(): boolean {
  return degraded
}

export async function getSetting(key: string): Promise<IpcResult<string | null>> {
  await ensureReady()
  if (!prisma) return ok(memory.get(key) ?? null)
  try {
    const row = await prisma.setting.findUnique({ where: { key } })
    return ok(row?.value ?? null)
  } catch (err) {
    return failFromError(err, m('mainProcess.readSettingsFailed'))
  }
}

export async function setSetting(key: string, value: string): Promise<IpcResult<void>> {
  await ensureReady()
  if (!prisma) {
    memory.set(key, value)
    return ok(undefined)
  }
  try {
    await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } })
    return ok(undefined)
  } catch (err) {
    return failFromError(err, m('mainProcess.writeSettingsFailed'))
  }
}

export async function allSettings(): Promise<IpcResult<Record<string, string>>> {
  await ensureReady()
  if (!prisma) return ok(Object.fromEntries(memory))
  try {
    const rows = await prisma.setting.findMany()
    return ok(Object.fromEntries(rows.map((r) => [r.key, r.value])))
  } catch (err) {
    return failFromError(err, m('mainProcess.readSettingsFailed'))
  }
}
/* ---------- 工作区历史 ---------- */

export async function recordWorkspaceOpen(name: string, path: string): Promise<IpcResult<string>> {
  await ensureReady()
  if (!prisma) return ok(`${name}:${path}`)
  try {
    const id = `${path}`.replace(/[/\\]/g, '_')
    await prisma.$executeRaw`
      INSERT INTO "Workspace" ("id","name","path","pinned","lastOpenedAt","createdAt")
      VALUES (${id},${name},${path},0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
      ON CONFLICT("path") DO UPDATE SET "lastOpenedAt"=CURRENT_TIMESTAMP,"name"=excluded."name";`
    return ok(id)
  } catch (err) {
    return failFromError(err, m('mainProcess.recordWorkspaceFailed'))
  }
}

export async function listRecentWorkspaces(limit = 20): Promise<IpcResult<WorkspaceHistoryItem[]>> {
  await ensureReady()
  if (!prisma) return ok([])
  try {
    const rows = await prisma.$queryRaw<{ id: string; name: string; path: string; lastOpenedAt: string }>`
      SELECT "id","name","path","lastOpenedAt" FROM "Workspace" ORDER BY "lastOpenedAt" DESC LIMIT ${limit};`
    return ok(rows.map((r) => ({
      id: r.id,
      name: r.name,
      path: r.path,
      lastOpenedAt: new Date(r.lastOpenedAt).getTime(),
    })))
  } catch (err) {
    return failFromError(err, m('mainProcess.queryWorkspaceHistoryFailed'))
  }
}

export async function removeWorkspaceHistory(id: string): Promise<IpcResult<void>> {
  await ensureReady()
  if (!prisma) return ok(undefined)
  try {
    await prisma.$executeRaw`DELETE FROM "Workspace" WHERE "id" = ${id};`
    return ok(undefined)
  } catch (err) {
    return failFromError(err, m('mainProcess.deleteWorkspaceHistoryFailed'))
  }
}

/* ---------- 文件历史 ---------- */

export async function addRecentFile(path: string, workspaceId?: string): Promise<IpcResult<void>> {
  await ensureReady()
  if (!prisma) return ok(undefined)
  try {
    const id = `${workspaceId ?? 'global'}:${path}`.replace(/[/\\]/g, '_')
    await prisma.$executeRaw`
      INSERT INTO "RecentFile" ("id","path","workspaceId","openedAt")
      VALUES (${id},${path},${workspaceId ?? null},CURRENT_TIMESTAMP)
      ON CONFLICT("workspaceId","path") DO UPDATE SET "openedAt"=CURRENT_TIMESTAMP;`
    return ok(undefined)
  } catch (err) {
    return failFromError(err, m('mainProcess.recordFileHistoryFailed'))
  }
}

export async function listRecentFiles(limit = 50): Promise<IpcResult<FileHistoryItem[]>> {
  await ensureReady()
  if (!prisma) return ok([])
  try {
    const rows = await prisma.$queryRaw<{ id: string; path: string; workspaceId: string | null; openedAt: string }>`
      SELECT "id","path","workspaceId","openedAt" FROM "RecentFile" ORDER BY "openedAt" DESC LIMIT ${limit};`
    return ok(rows.map((r) => ({
      id: r.id,
      path: r.path,
      workspaceId: r.workspaceId,
      openedAt: new Date(r.openedAt).getTime(),
    })))
  } catch (err) {
    return failFromError(err, m('mainProcess.queryFileHistoryFailed'))
  }
}

export async function removeFileHistory(id: string): Promise<IpcResult<void>> {
  await ensureReady()
  if (!prisma) return ok(undefined)
  try {
    await prisma.$executeRaw`DELETE FROM "RecentFile" WHERE "id" = ${id};`
    return ok(undefined)
  } catch (err) {
    return failFromError(err, m('mainProcess.deleteFileHistoryFailed'))
  }
}

/* ---------- 书签 ---------- */

async function ensureWorkspaceRow(client: PrismaLike, root: string): Promise<string> {
  const rows = await client.$queryRaw<{ id: string }>`
    SELECT "id" FROM "Workspace" WHERE "path" = ${root} LIMIT 1;`
  if (rows[0]) return rows[0].id

  const id = randomUUID()
  await client.$executeRaw`
    INSERT INTO "Workspace" ("id","name","path","pinned","lastOpenedAt","createdAt")
    VALUES (${id},${basename(root) || root},${root},0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
    ON CONFLICT("path") DO NOTHING;`
  const again = await client.$queryRaw<{ id: string }>`
    SELECT "id" FROM "Workspace" WHERE "path" = ${root} LIMIT 1;`
  return again[0]?.id ?? id
}

export async function listBookmarks(root: string): Promise<IpcResult<StoredBookmark[]>> {
  await ensureReady()
  if (!prisma) return ok(memoryBookmarks.get(root) ?? [])
  try {
    const rows = await prisma.$queryRaw<{ id: string; path: string; label: string | null; createdAt: string }>`
      SELECT b."id" AS "id", b."path" AS "path", b."label" AS "label", b."createdAt" AS "createdAt"
      FROM "Bookmark" b
      JOIN "Workspace" w ON w."id" = b."workspaceId"
      WHERE w."path" = ${root}
      ORDER BY b."createdAt" ASC;`
    return ok(rows.map((row) => ({
      id: row.id,
      path: row.path,
      label: row.label,
      createdAt: new Date(row.createdAt).getTime(),
    })))
  } catch (err) {
    return failFromError(err, m('mainProcess.readBookmarksFailed'))
  }
}

export async function addBookmark(
  root: string,
  path: string,
  label?: string,
): Promise<IpcResult<void>> {
  await ensureReady()
  if (!prisma) {
    const items = memoryBookmarks.get(root) ?? []
    if (!items.some((item) => item.path === path)) {
      items.push({
        id: `${root}:${path}`,
        path,
        label: label ?? null,
        createdAt: Date.now(),
      })
      memoryBookmarks.set(root, items)
    }
    return ok(undefined)
  }
  try {
    const workspaceId = await ensureWorkspaceRow(prisma, root)
    const id = randomUUID()
    await prisma.$executeRaw`
      INSERT INTO "Bookmark" ("id","path","label","workspaceId","createdAt")
      VALUES (${id},${path},${label ?? null},${workspaceId},CURRENT_TIMESTAMP)
      ON CONFLICT("workspaceId","path") DO UPDATE
        SET "label" = COALESCE(excluded."label", "Bookmark"."label");`
    return ok(undefined)
  } catch (err) {
    return failFromError(err, m('mainProcess.addBookmarkFailed'))
  }
}

export async function removeBookmark(root: string, path: string): Promise<IpcResult<void>> {
  await ensureReady()
  if (!prisma) {
    const items = memoryBookmarks.get(root)
    if (items) memoryBookmarks.set(root, items.filter((item) => item.path !== path))
    return ok(undefined)
  }
  try {
    await prisma.$executeRaw`
      DELETE FROM "Bookmark"
      WHERE "path" = ${path}
        AND "workspaceId" IN (SELECT "id" FROM "Workspace" WHERE "path" = ${root});`
    return ok(undefined)
  } catch (err) {
    return failFromError(err, m('mainProcess.removeBookmarkFailed'))
  }
}