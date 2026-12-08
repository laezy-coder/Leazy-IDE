import { app, safeStorage } from 'electron'
import { promises as fsp } from 'node:fs'
import { join } from 'node:path'
import type { ApiKeySaveInput, ApiKeyStatus, ApiProvider, IpcResult } from '@shared/ipc.types'
import { fail, failFromError, ok } from '@shared/errors'
import { m } from '../i18n'

const SECRET_FILE = 'api-secret.json'
const MAX_KEY_LENGTH = 8192
const MAX_BASE_URL_LENGTH = 2048
const MAX_MODEL_LENGTH = 200
const PROVIDERS: ApiProvider[] = ['anthropic', 'openai', 'custom']

interface StoredSecret {
  version: 1
  provider: ApiProvider
  baseUrl: string | null
  /** 可选模型名；null 使用服务商默认模型。 */
  model: string | null
  /** safeStorage 加密后的 base64，明文永不落盘。 */
  key: string
  updatedAt: number
}

function secretPath(): string {
  return join(app.getPath('userData'), SECRET_FILE)
}

function encryptionAvailable(): boolean {
  try {
    return safeStorage.isEncryptionAvailable()
  } catch {
    return false
  }
}

async function readStored(): Promise<StoredSecret | null> {
  try {
    const raw = await fsp.readFile(secretPath(), 'utf8')
    const parsed = JSON.parse(raw) as Partial<StoredSecret>
    if (
      parsed.version !== 1 ||
      !parsed.provider ||
      !PROVIDERS.includes(parsed.provider) ||
      typeof parsed.key !== 'string'
    ) {
      return null
    }
    return {
      version: 1,
      provider: parsed.provider,
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : null,
      model: typeof parsed.model === 'string' ? parsed.model : null,
      key: parsed.key,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    }
  } catch {
    return null
  }
}

async function writeStored(secret: StoredSecret): Promise<void> {
  const target = secretPath()
  const temp = `${target}.tmp`
  await fsp.writeFile(temp, JSON.stringify(secret), { encoding: 'utf8', mode: 0o600 })
  await fsp.rename(temp, target)
}

function toStatus(secret: StoredSecret | null): ApiKeyStatus {
  return {
    configured: Boolean(secret?.key),
    provider: secret?.provider ?? null,
    baseUrl: secret?.baseUrl ?? null,
    model: secret?.model ?? null,
    updatedAt: secret?.updatedAt ?? null,
    encryptionAvailable: encryptionAvailable(),
  }
}

export async function getApiKeyStatus(): Promise<IpcResult<ApiKeyStatus>> {
  try {
    return ok(toStatus(await readStored()))
  } catch (err) {
    return failFromError(err, m('mainProcess.readKeyStatusFailed'))
  }
}

export async function saveApiKey(input: ApiKeySaveInput): Promise<IpcResult<ApiKeyStatus>> {
  if (!input || !PROVIDERS.includes(input.provider)) {
    return fail('E_INTERNAL', m('mainProcess.unknownService'))
  }
  const key = typeof input.apiKey === 'string' ? input.apiKey.trim() : ''
  if (!key) return fail('E_INTERNAL', m('mainProcess.apiKeyEmpty'))
  if (key.length > MAX_KEY_LENGTH) return fail('E_INTERNAL', m('mainProcess.apiKeyTooLong'))

  const baseUrlInput = typeof input.baseUrl === 'string' ? input.baseUrl.trim() : ''
  if (baseUrlInput.length > MAX_BASE_URL_LENGTH) {
    return fail('E_INTERNAL', m('mainProcess.baseUrlTooLong'))
  }
  if (baseUrlInput && !/^https?:\/\/[^\s]+$/i.test(baseUrlInput)) {
    return fail('E_INTERNAL', m('mainProcess.baseUrlInvalid'))
  }
  const baseUrl = baseUrlInput ? baseUrlInput.replace(/\/+$/, '') : null

  const modelInput = typeof input.model === 'string' ? input.model.trim() : ''
  if (modelInput.length > MAX_MODEL_LENGTH) {
    return fail('E_INTERNAL', m('mainProcess.modelNameTooLong'))
  }
  const model = modelInput || null

  if (!encryptionAvailable()) {
    return fail('E_INTERNAL', m('mainProcess.secureStorageUnavailable'))
  }

  try {
    const encrypted = safeStorage.encryptString(key).toString('base64')
    const secret: StoredSecret = {
      version: 1,
      provider: input.provider,
      baseUrl,
      model,
      key: encrypted,
      updatedAt: Date.now(),
    }
    await writeStored(secret)
    return ok(toStatus(secret))
  } catch (err) {
    return failFromError(err, m('mainProcess.saveKeyFailed'))
  }
}

export async function clearApiKey(): Promise<IpcResult<ApiKeyStatus>> {
  try {
    await fsp.rm(secretPath(), { force: true })
    return ok(toStatus(null))
  } catch (err) {
    return failFromError(err, m('mainProcess.clearKeyFailed'))
  }
}

/**
 * 主进程内部读取解密后的 Key（供后续模型调用使用），
 * 不通过 IPC 暴露给渲染层。
 */
export async function getApiKey(): Promise<{
  provider: ApiProvider
  baseUrl: string | null
  model: string | null
  key: string
} | null> {
  if (!encryptionAvailable()) return null
  const stored = await readStored()
  if (!stored) return null
  try {
    const key = safeStorage.decryptString(Buffer.from(stored.key, 'base64'))
    if (!key) return null
    return { provider: stored.provider, baseUrl: stored.baseUrl, model: stored.model, key }
  } catch {
    return null
  }
}
