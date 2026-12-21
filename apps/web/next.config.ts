import type { NextConfig } from 'next';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  // Self-contained server for the production image. `next dev` is unchanged.
  output: 'standalone',
  // Trace workspace packages from the monorepo root so the image runs
  // `node apps/web/server.js` and can see @vita/ui and @vita/core.
  outputFileTracingRoot: path.join(appDir, '../..'),
  poweredByHeader: false,
  // Vita keeps its own AGENTS.md. Do not let `next dev` rewrite one.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
  transpilePackages: ['@vita/core', '@vita/ui', '@vita/units'],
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
