import type { Metadata } from 'next'
import { UndoProvider } from '@/components/UndoProvider'
import './globals.css'

export const metadata: Metadata = {
  title: 'Leazy IDE',
  description: '本地优先的桌面级 IDE + 文件管理器',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" className="dark" data-theme-preset="warm-dark">
      <body className="bg-bg-base text-fg font-sans antialiased">
        <UndoProvider>{children}</UndoProvider>
      </body>
    </html>
  )
}