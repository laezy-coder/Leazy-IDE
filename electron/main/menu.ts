import { Menu, type BrowserWindow, type MenuItemConstructorOptions } from 'electron'
import { EV } from '@shared/channels'
import type { AppCommand } from '@shared/ipc.types'
import { m } from './i18n'

function sendCommand(win: BrowserWindow | null, command: AppCommand): void {
  if (win && !win.isDestroyed()) {
    win.webContents.send(EV.appCommand, { command })
  }
}

let getWindowRef: (() => BrowserWindow | null) | null = null

export function setupMenu(getWindow: () => BrowserWindow | null): void {
  getWindowRef = getWindow
  rebuildMenu()
}

/** 语言切换后重新生成原生菜单。 */
export function rebuildMenu(): void {
  const getWindow = getWindowRef
  if (!getWindow) return
  const cmd = (command: AppCommand) => () => sendCommand(getWindow(), command)

  const template: MenuItemConstructorOptions[] = [
    {
      label: m('menu.file'),
      submenu: [
        { label: m('menu.openWorkspace'), accelerator: 'CmdOrCtrl+O', click: cmd('open-workspace') },
        { label: m('menu.openFile'), accelerator: 'CmdOrCtrl+Shift+O', click: cmd('open-file') },
        { type: 'separator' },
        { label: m('menu.newFile'), accelerator: 'CmdOrCtrl+N', click: cmd('new-file') },
        { label: m('menu.newFolder'), accelerator: 'CmdOrCtrl+Shift+N', click: cmd('new-folder') },
        { type: 'separator' },
        { label: m('menu.save'), accelerator: 'CmdOrCtrl+S', click: cmd('save') },
        { label: m('menu.saveAll'), accelerator: 'CmdOrCtrl+Shift+S', click: cmd('save-all') },
        { type: 'separator' },
        { label: m('menu.closeTab'), accelerator: 'CmdOrCtrl+W', click: cmd('close-tab') },
      ],
    },
    {
      label: m('menu.edit'),
      submenu: [
        { role: 'undo', label: m('menu.undo') },
        { role: 'redo', label: m('menu.redo') },
        { type: 'separator' },
        { role: 'cut', label: m('menu.cut') },
        { role: 'copy', label: m('menu.copy') },
        { role: 'paste', label: m('menu.paste') },
        { role: 'selectAll', label: m('menu.selectAll') },
        { type: 'separator' },
        { label: m('menu.find'), accelerator: 'CmdOrCtrl+F', click: cmd('find-in-files') },
      ],
    },
    {
      label: m('menu.view'),
      submenu: [
        { label: m('menu.refresh'), accelerator: 'CmdOrCtrl+R', click: cmd('refresh') },
        { label: m('menu.toggleTheme'), accelerator: 'CmdOrCtrl+Shift+T', click: cmd('toggle-theme') },
        { type: 'separator' },
        { role: 'reload', label: m('menu.reloadWindow') },
        { role: 'toggleDevTools', label: m('menu.devTools') },
        { type: 'separator' },
        { role: 'resetZoom', label: m('menu.resetZoom') },
        { role: 'zoomIn', label: m('menu.zoomIn') },
        { role: 'zoomOut', label: m('menu.zoomOut') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: m('menu.fullscreen') },
      ],
    },
    {
      label: m('menu.tabs'),
      submenu: [
        { label: m('menu.nextTab'), accelerator: 'CmdOrCtrl+Tab', click: cmd('next-tab') },
        { label: m('menu.prevTab'), accelerator: 'CmdOrCtrl+Shift+Tab', click: cmd('prev-tab') },
      ],
    },
    {
      label: m('menu.window'),
      role: 'windowMenu',
    },
    {
      label: m('menu.help'),
      submenu: [
        { label: m('menu.exportDiagnostics'), click: cmd('export-diagnostics') },
        { type: 'separator' },
        { label: m('menu.about'), click: cmd('open-settings') },
      ],
    },
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
