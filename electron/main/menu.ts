import { Menu, type BrowserWindow, type MenuItemConstructorOptions } from 'electron'
import { EV } from '@shared/channels'
import type { AppCommand } from '@shared/ipc.types'

function sendCommand(win: BrowserWindow | null, command: AppCommand): void {
  if (win && !win.isDestroyed()) {
    win.webContents.send(EV.appCommand, { command })
  }
}

export function setupMenu(getWindow: () => BrowserWindow | null): void {
  const cmd = (command: AppCommand) => () => sendCommand(getWindow(), command)

  const template: MenuItemConstructorOptions[] = [
      {
        label: '文件',
        submenu: [
          { label: '打开工作区…', accelerator: 'CmdOrCtrl+O', click: cmd('open-workspace') },
          { label: '打开文件…', accelerator: 'CmdOrCtrl+Shift+O', click: cmd('open-file') },
          { type: 'separator' },
        { label: '新建文件', accelerator: 'CmdOrCtrl+N', click: cmd('new-file') },
        { label: '新建文件夹', accelerator: 'CmdOrCtrl+Shift+N', click: cmd('new-folder') },
        { type: 'separator' },
        { label: '保存', accelerator: 'CmdOrCtrl+S', click: cmd('save') },
        { label: '全部保存', accelerator: 'CmdOrCtrl+Shift+S', click: cmd('save-all') },
        { type: 'separator' },
        { label: '关闭标签', accelerator: 'CmdOrCtrl+W', click: cmd('close-tab') },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
        { type: 'separator' },
        { label: '查找…', accelerator: 'CmdOrCtrl+F', click: cmd('find-in-files') },
      ],
    },
    {
      label: '视图',
      submenu: [
        { label: '刷新', accelerator: 'CmdOrCtrl+R', click: cmd('refresh') },
        { label: '切换主题', accelerator: 'CmdOrCtrl+Shift+T', click: cmd('toggle-theme') },
        { type: 'separator' },
        { role: 'reload', label: '重载窗口' },
        { role: 'toggleDevTools', label: '开发者工具' },
        { type: 'separator' },
        { role: 'resetZoom', label: '重置缩放' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全屏' },
      ],
    },
    {
      label: '标签',
      submenu: [
        { label: '下一个标签', accelerator: 'CmdOrCtrl+Tab', click: cmd('next-tab') },
        { label: '上一个标签', accelerator: 'CmdOrCtrl+Shift+Tab', click: cmd('prev-tab') },
      ],
    },
    {
      label: '窗口',
      role: 'windowMenu',
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '关于 Leazy IDE',
          click: cmd('open-settings'),
        },
      ],
    },
  ]

  const menu = Menu.buildFromTemplate(template)
  Menu.setApplicationMenu(menu)
}