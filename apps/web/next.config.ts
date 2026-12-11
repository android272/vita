import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Vita keeps its own AGENTS.md. Do not let `next dev` rewrite one.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
  transpilePackages: ['@vita/core', '@vita/ui'],
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
