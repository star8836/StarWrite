/** @type {import('next').NextConfig} */
const isDevelopment = process.env.NODE_ENV !== 'production';
const scriptPolicy = isDevelopment
  ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
  : "script-src 'self' 'unsafe-inline'";
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  // Next.js 开发运行时依赖动态脚本和热更新；本地调试不下发 CSP，
  // 生产构建仍使用严格策略。
  ...(!isDevelopment ? [{
    key: 'Content-Security-Policy',
    value: `default-src 'self'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; ${scriptPolicy}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: http: https:; media-src 'self' blob: http: https:; connect-src 'self' https: wss:`,
  }] : []),
];

const nextConfig = {
  output: 'standalone',
  // Prevent a production build from replacing the React chunks used by the
  // running LAN development server.
  distDir: isDevelopment ? '.next-dev' : '.next',
  allowedDevOrigins: ['127.0.0.1', 'localhost', '0.0.0.0', '192.168.0.101', '192.168.0.102', '192.168.0.103', '192.168.0.104', '192.168.0.105'],
  experimental: {
    // Next.js buffers rewritten request bodies and otherwise truncates them at 10 MB.
    // Keep this above the trusted administrator upload range; ordinary-user quotas
    // are still enforced by the backend before a file is accepted.
    proxyClientMaxBodySize: process.env.NEXT_PROXY_UPLOAD_LIMIT || '128mb',
  },
  images: {
    remotePatterns: [
      { protocol: 'http', hostname: 'localhost' },
      { protocol: 'http', hostname: '127.0.0.1' },
    ],
  },
  turbopack: { root: __dirname },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: 'http://127.0.0.1:8080/api/:path*',
      },
      {
        source: '/uploads/:path*',
        destination: 'http://127.0.0.1:8080/uploads/:path*',
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
