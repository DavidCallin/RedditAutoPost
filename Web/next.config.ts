import type { NextConfig } from 'next';

/**
 * NEXT_STANDALONE=1 : compilation autonome pour la version Desktop (serveur embarqué dans Electron),
 * dans un dossier à part pour ne pas toucher au .next du site.
 */
const desktop = process.env.NEXT_STANDALONE === '1';

/**
 * process.cwd() dans le code fait tracer tout le dossier : on n'embarque ni le .next du site, ni données, ni secrets.
 * Les motifs s'appliquent n'importe où dans le chemin (node_modules compris) : rester précis.
 */
const nonEmbarques = ['.next/**', '.env*', '*.db', '*.db-journal', 'uploads/**', 'public/screenshots/**', 'tsconfig.tsbuildinfo'];

const nextConfig: NextConfig = {
  ...(desktop
    ? { output: 'standalone' as const, distDir: '.next-desktop', outputFileTracingRoot: process.cwd(),
        outputFileTracingExcludes: { '*': nonEmbarques } }
    : {}),
  experimental: {
    serverActions: {
      bodySizeLimit: '2mb',
    },
  },
};

export default nextConfig;
