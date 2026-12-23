// QuickBucks: one Next.js app at the repo root serves the pages and the API (port 3000).
// pdfjs-dist reads statement PDFs and exceljs writes the .xlsx export on the server; both load as plain Node packages,
// not bundled (docs/api-contract.md, "Extraction module").

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['pdfjs-dist', 'exceljs'],
  // The project root is the repo root (L2). Without this, Next looks for a lockfile further up.
  turbopack: { root },
  // Next 16 writes an AGENTS.md at the project root on start. This repo keeps no
  // generated files at its root (docs/scope.md, "Nothing is committed"), so both are off.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
