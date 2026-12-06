// 结果信封与错误辅助函数。
import type { IpcError, IpcErrorCode, IpcResult } from './ipc.types'

export function ok<T>(data: T): IpcResult<T> {
  return { ok: true, data }
}

export function fail(code: IpcErrorCode, message: string, detail?: string): IpcResult<never> {
  const error: IpcError = { code, message }
  if (detail !== undefined) error.detail = detail
  return { ok: false, error }
}

/** 将任意异常统一转为 IpcResult 失败信封。 */
export function failFromError(err: unknown, message = '发生内部错误'): IpcResult<never> {
  const detail = err instanceof Error ? err.message : String(err)
  return fail('E_INTERNAL', message, detail)
}

/** 判断 Node 错误码是否表示文件不存在。 */
export function isNotFound(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === 'ENOENT'
}

export type { IpcResult, IpcError, IpcErrorCode }