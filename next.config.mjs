import path from 'path';
/** @type {import('next').NextConfig} */

const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  distDir: 'dist/render',
  output: 'export',
  assetPrefix: './',
  basePath: '',
  pageExtensions: ['ts', 'tsx', 'js', 'jsx'],
  turbopack: {},
   // 自定义 webpack 配置（可选）
  webpack: (config, { buildId, dev, isServer, defaultLoaders, webpack }) => {
    // 自定义 webpack 配置
    if (!dev && !isServer) {
      config.output.path = path.join(__dirname, 'dist', 'render');
    }
    return config;
  },
  
  // 重写和重定向
  // async rewrites() {
  //   return [
  //     {
  //       source: '/api/:path*',
  //       destination: 'https://api.example.com/:path*',
  //     },
  //   ];
  // }
}

export default nextConfig
