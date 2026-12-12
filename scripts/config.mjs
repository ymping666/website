import { fileURLToPath } from 'node:url';

// Node sends the bilingual catalog to Python as UTF-8 JSON. Windows otherwise
// decodes stdin using the system code page, corrupting Unicode test fixtures.
process.env.PYTHONIOENCODING = 'utf-8';

export const siteRoot = fileURLToPath(new URL('../site/', import.meta.url));
export const sitePreview = process.env.SITE_PREVIEW === '1';
export const pythonCommand = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');

export function siteBase(raw = process.env.SITE_BASE || '/') {
  const path = raw.replace(/^\/+|\/+$/g, '');
  if (path.split('/').some(part => part === '.' || part === '..') || /[\\?#\s]/.test(path)) {
    throw new Error('SITE_BASE must be a URL path such as / or /website/');
  }
  return path ? `/${path}/` : '/';
}
