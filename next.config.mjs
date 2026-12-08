/** @type {import('next').NextConfig} */
const isProd = process.env.NODE_ENV === 'production'

const nextConfig = {
  output: 'export',
  // 静态导出由 Electron 以 file:// 加载；相对前缀才能让 /_next 资源正确解析。
  assetPrefix: isProd ? './' : undefined,
  reactStrictMode: true,
  images: { unoptimized: true },
  eslint: { ignoreDuringBuilds: true },
}

export default nextConfig