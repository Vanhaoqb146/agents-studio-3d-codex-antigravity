import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { PROJECT_ROOT } from '../config.ts';

const MIME_BY_EXT: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

export function resolveDistAssetPath(distDir: string, requestUrlPath: string): string | null {
  const cleanUrl = requestUrlPath.split('?')[0]?.split('#')[0] ?? '/';
  if (cleanUrl.startsWith('/api/') || cleanUrl === '/api' || cleanUrl.startsWith('/ws')) {
    return null;
  }

  let decodedPath = '/';
  try {
    decodedPath = decodeURIComponent(cleanUrl);
  } catch {
    return null;
  }

  const relativePath = decodedPath.replace(/^\/+/, '');
  const realDist = fs.realpathSync(distDir);
  const candidate = relativePath ? path.resolve(realDist, relativePath) : path.join(realDist, 'index.html');

  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    const realCandidate = fs.realpathSync(candidate);
    if (realCandidate === realDist || realCandidate.startsWith(`${realDist}${path.sep}`)) {
      return realCandidate;
    }
    return null;
  }

  // SPA fallback only for extensionless client routes
  if (!path.extname(relativePath)) {
    const indexHtml = path.join(realDist, 'index.html');
    return fs.existsSync(indexHtml) ? indexHtml : null;
  }

  return null;
}

export function registerStaticWebAssets(
  app: FastifyInstance,
  distDirOverride?: string,
): boolean {
  const distDir = distDirOverride ?? path.join(PROJECT_ROOT, 'apps', 'web', 'dist');
  const indexFile = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexFile)) {
    return false;
  }

  app.setNotFoundHandler((req, reply) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return reply.code(404).send({ error: 'Endpoint không tồn tại.' });
    }
    const assetPath = resolveDistAssetPath(distDir, req.url);
    if (!assetPath) {
      return reply.code(404).send({ error: 'Không tìm thấy tài nguyên yêu cầu.' });
    }
    const ext = path.extname(assetPath).toLowerCase();
    const mime = MIME_BY_EXT[ext] ?? 'application/octet-stream';
    reply.header('Content-Type', mime);
    reply.header(
      'Cache-Control',
      ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    );
    return reply.send(fs.createReadStream(assetPath));
  });

  return true;
}
