import type { Metadata } from 'next'
import { UndoProvider } from '@/components/UndoProvider'
import { RendererTelemetry } from '@/components/RendererTelemetry'
import { I18nProvider } from '@/i18n'
import './globals.css'

export const metadata: Metadata = {
  title: 'Leazy IDE',
  description: 'Local-first desktop IDE and file manager',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" className="dark" data-theme-preset="warm-dark">
      <body className="bg-bg-base text-fg font-sans antialiased">
        <I18nProvider>
          <UndoProvider>{children}</UndoProvider>
        </I18nProvider>
        <RendererTelemetry />
      </body>
    </html>
  )
}