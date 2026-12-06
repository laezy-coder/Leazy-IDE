/** 构造媒体预览 URL：通过主进程注册的 leazy-media 协议流式读取本地文件。 */
export function toMediaUrl(absPath: string): string {
  return `leazy-media://local/${encodeURIComponent(absPath)}`
}