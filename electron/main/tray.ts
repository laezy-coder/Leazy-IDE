import { Tray, Menu, nativeImage, app, type BrowserWindow } from 'electron'
import { join } from 'node:path'
import { EV } from '@shared/channels'
import * as persistence from './services/persistence.service'

let tray: Tray | null = null

export function createTray(getWindow: () => BrowserWindow | null): Tray {
  const iconPath = join(__dirname, '../../resources/tray-icon.png')
  const icon = nativeImage.createFromPath(iconPath)
  if (!icon.isEmpty()) icon.resize({ width: 16, height: 16 })
  tray = new Tray(icon)
  tray.setToolTip('Leazy IDE')
  updateTrayMenu(getWindow)

  tray.on('click', () => {
    const win = getWindow()
    if (!win || win.isDestroyed()) return
    if (win.isVisible() && win.isFocused()) {
      win.hide()
    } else {
      win.show()
      win.focus()
    }
  })

  return tray
}

function updateTrayMenu(getWindow: () => BrowserWindow | null): void {
  if (!tray) return
  void persistence.listRecentWorkspaces(10).then((res) => {
    if (!tray || tray.isDestroyed()) return
    const wsItems = res.ok
      ? res.data.map((w) => ({
          label: w.name.length > 40 ? w.name.slice(0, 37) + '…' : w.name,
          click: () => {
            const win = getWindow()
            if (!win || win.isDestroyed()) return
            win.show()
            win.focus()
            win.webContents.send(EV.appCommand, { command: 'open-workspace' })
          },
        }))
      : []

    const menu = Menu.buildFromTemplate([
      {
        label: '显示主窗口',
        click: () => {
          const w = getWindow()
          if (w && !w.isDestroyed()) { w.show(); w.focus() }
        },
      },
      { type: 'separator' },
      ...(wsItems.length > 0
        ? [{ label: '最近工作区', enabled: false } as Electron.MenuItemConstructorOptions, ...wsItems, { type: 'separator' } as Electron.MenuItemConstructorOptions]
        : []),
      { label: '退出', click: () => app.quit() },
    ])
    tray.setContextMenu(menu)
  })
}

export function destroyTray(): void {
  if (tray && !tray.isDestroyed()) tray.destroy()
  tray = null
}