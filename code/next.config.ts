import type { NextConfig } from 'next'
import orbitRoutes from './orbit-search/routes.json'

const orbitPages = [...orbitRoutes, '/orbit/private']

const nextConfig: NextConfig = {
  /*
   * PGlite는 WASM과 데이터 파일을 런타임에 자기 경로 기준으로 찾는다.
   * 번들러가 건드리면 그 경로가 깨져 "path argument ... Received an instance of URL"이 난다.
   * API route(node 조건)에서는 통과하고 서버 컴포넌트(react-server 조건)에서만 터져
   * 원인이 잘 보이지 않는다.
   */
  serverExternalPackages: ['@electric-sql/pglite'],
  async redirects() {
    return [
      { source: '/learn', destination: '/', permanent: true },
      { source: '/pmp/:path*', destination: '/learn/pmp', permanent: false },
      ...orbitPages.map((path) => ({
        source: `${path}/index.html`,
        destination: path,
        permanent: true,
      })),
    ]
  },
  async rewrites() {
    return orbitPages.map((path) => ({
      source: path,
      destination: `${path}/index.html`,
    }))
  },
  async headers() {
    return [{
      source: '/starskein-sql/worker.mjs',
      headers: [{
        key: 'Content-Security-Policy',
        value: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'none'; worker-src 'self'",
      }],
    }, {
      source: '/orbit/private',
      headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
    }]
  },
}

export default nextConfig
