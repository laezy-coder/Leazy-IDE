import esbuild from 'esbuild'
import { rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const shimPath = path.resolve(root, 'electron-shim.cjs')

// 解析 @shared/* 别名（与 tsconfig paths 对齐）
const sharedAlias = {
  name: 'shared-alias',
  setup(build) {
    build.onResolve({ filter: /^@shared\// }, (args) => {
      const rel = args.path.replace(/^@shared\//, '')
      return { path: path.resolve(root, 'shared', `${rel}.ts`) }
    })
  },
}

// Electron 导出为 non-enumerable getter，esbuild __toESM 展开会丢失。
// 把 `import ... from 'electron'` 重定向到显式复制导出的 cjs shim；
// shim 内部的 require('electron') 保持 external。
const electronShim = {
  name: 'electron-shim',
  setup(build) {
    build.onResolve({ filter: /^electron$/ }, (args) => {
      if (args.importer && args.importer.endsWith('electron-shim.cjs')) return undefined
      return { path: shimPath }
    })
  },
}

const common = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: true,
  external: ['electron', '@prisma/client', '.prisma/client'],
  plugins: [sharedAlias, electronShim],
  logLevel: 'info',
}

rmSync(path.join(root, 'dist-electron'), { recursive: true, force: true })

await esbuild.build({
  ...common,
  entryPoints: [path.join(root, 'electron/main/index.ts')],
  outfile: path.join(root, 'dist-electron/main/index.js'),
})

await esbuild.build({
  ...common,
  entryPoints: [path.join(root, 'electron/preload/index.ts')],
  outfile: path.join(root, 'dist-electron/preload/index.js'),
})

console.log('[build-electron] done')