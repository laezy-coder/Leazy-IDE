// IPC 通道名常量（单一来源）。见 docs/ipc-contract.md。
// 主进程注册与 preload 暴露都必须引用本文件，禁止硬编码字符串。

export const CH = {
  app: {
    ping: 'app:ping',
    showInFolder: 'app:showInFolder',
    openExternal: 'app:openExternal',
    openPath: 'app:openPath',
    pickEverything: 'app:pickEverything',
    installEverythingCli: 'app:installEverythingCli',
    startEverything: 'app:startEverything',
    /** 渲染层完成首帧并进入可交互状态（性能基线用）。 */
    rendererReady: 'app:rendererReady',
  },
  logs: {
    /** 渲染层错误与未处理 rejection 汇总到主进程。 */
    report: 'logs:report',
  },
  diagnostics: {
    /** 导出本地诊断 zip，返回保存路径。 */
    export: 'diagnostics:export',
  },
  workspace: {
    pick: 'workspace:pick',
    inspect: 'workspace:inspect',
    open: 'workspace:open',
    openInNewWindow: 'workspace:openInNewWindow',
    openFile: 'workspace:openFile',
    list: 'workspace:list',
    close: 'workspace:close',
    forget: 'workspace:forget',
  },
  fs: {
    listDir: 'fs:listDir',
    stat: 'fs:stat',
    readText: 'fs:readText',
    writeFile: 'fs:writeFile',
    createFile: 'fs:createFile',
    createDir: 'fs:createDir',
    rename: 'fs:rename',
    move: 'fs:move',
    copy: 'fs:copy',
    delete: 'fs:delete',
    deleteMany: 'fs:deleteMany',
    restore: 'fs:restore',
    pickDirectory: 'fs:pickDirectory',
    startDrag: 'fs:startDrag',
    readImage: 'fs:readImage',
    readDataUrl: 'fs:readDataUrl',
  },
  settings: {
    all: 'settings:all',
    get: 'settings:get',
    set: 'settings:set',
  },
  symbols: {
    definition: 'symbols:definition',
    references: 'symbols:references',
  },
  secrets: {
    status: 'secrets:status',
    save: 'secrets:save',
    clear: 'secrets:clear',
  },
  ai: {
    chat: 'ai:chat',
    cancel: 'ai:cancel',
    approve: 'ai:approve',
  },
  agent: {
    rulesList: 'agent:rules:list',
    rulesAdd: 'agent:rules:add',
    rulesRemove: 'agent:rules:remove',
    runsList: 'agent:runs:list',
    rollbackPreview: 'agent:rollback:preview',
    rollbackRun: 'agent:rollback:run',
  },
  chat: {
    openWindow: 'chat:openWindow',
  },
  bookmarks: {
    list: 'bookmarks:list',
    add: 'bookmarks:add',
    remove: 'bookmarks:remove',
  },
  recent: {
    list: 'recent:list',
    add: 'recent:add',
  },
  search: {
    find: 'search:find',
    replace: 'search:replace',
  },
  window: {
    minimize: 'window:minimize',
    toggleMaximize: 'window:toggleMaximize',
    close: 'window:close',
    isMaximized: 'window:isMaximized',
    isCursorOutside: 'window:isCursorOutside',
  },
  doc: {
    publish: 'doc:publish',
    get: 'doc:get',
  },
  panel: {
    create: 'panel:create',
    getConfig: 'panel:getConfig',
    openInMain: 'panel:openInMain',
    merge: 'panel:merge',
  },
  history: {
    workspaces: 'history:workspaces',
    files: 'history:files',
    addFile: 'history:addFile',
    removeWorkspace: 'history:removeWorkspace',
    removeFile: 'history:removeFile',
  },
  git: {
    status: 'git:status',
    log: 'git:log',
    diff: 'git:diff',
    stage: 'git:stage',
    unstage: 'git:unstage',
    commit: 'git:commit',
    branches: 'git:branches',
    checkout: 'git:checkout',
  },
  terminal: {
    create: 'terminal:create',
    write: 'terminal:write',
    dispose: 'terminal:dispose',
  },
} as const

// 主进程 -> 渲染层 事件通道
export const EV = {
  watcherChange: 'watcher:change',
  watcherReady: 'watcher:ready',
  appCommand: 'app:command',
  windowMaximize: 'window:maximize',
  windowUnmaximize: 'window:unmaximize',
  panelOpenInMain: 'panel:openInMain',
  panelMerge: 'panel:merge',
  docUpdated: 'doc:updated',
  openPath: 'app:openPath',
  terminalData: 'terminal:data',
  terminalExit: 'terminal:exit',
  aiDelta: 'ai:delta',
  aiDone: 'ai:done',
  aiError: 'ai:error',
  aiAgentStep: 'ai:agent-step',
} as const
