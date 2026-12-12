import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const TEMPLATE = new URL('./service-worker.js', import.meta.url);

// Files of the public folder that every page uses.
const PUBLIC_FILES = ['/favicon.ico', '/icons/icon-192.png', '/manifest.webmanifest'];

// Staff pages need the internet anyway, so their code and words are not saved ahead.
const isStaff = (chunk) => /[\\/]src[\\/]staff[\\/]|tagalog-staff/.test(chunk.facadeModuleId ?? chunk.fileName);

// Fonts for the alphabets the site is written in; the others are only fetched if a page needs them.
const SAVED_FONT = /-(latin|latin-ext)-[\w-]*\.woff2$/;
const IMAGE = /\.(webp|png|jpe?g|svg|gif|avif)$/;

const path = (fileName) => `/${fileName}`;

/**
 * The files the service worker saves when it is installed: the page, the code of
 * every public page with what it imports, the styles, fonts and images.
 */
export function precacheList(bundle) {
  const files = new Set();
  const take = (fileName) => {
    const item = bundle[fileName];
    if (!item || files.has(fileName)) return;
    files.add(fileName);
    if (item.type !== 'chunk') return;
    for (const css of item.viteMetadata?.importedCss ?? []) files.add(css);
    for (const imported of item.imports) take(imported);
    for (const loaded of item.dynamicImports) if (bundle[loaded] && !isStaff(bundle[loaded])) take(loaded);
  };
  for (const item of Object.values(bundle)) if (item.type === 'chunk' && item.isEntry) take(item.fileName);

  // What the page itself links to, in case the styles were not listed with a chunk.
  const html = bundle['index.html'];
  const source = typeof html?.source === 'string' ? html.source : String(html?.source ?? '');
  for (const [, fileName] of source.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)) files.add(fileName);

  for (const item of Object.values(bundle)) {
    if (item.type === 'asset' && (SAVED_FONT.test(item.fileName) || IMAGE.test(item.fileName))) files.add(item.fileName);
  }
  files.delete('index.html');
  return ['/', ...[...files].sort().map(path)];
}

/** The service worker as served: what the build knows, then the worker itself. */
export function fillWorker(template, build) {
  return `self.__OMSU_BUILD__ = ${JSON.stringify(build)};\n${template}`;
}

/** Writes sw.js next to the built site. Only on build: the development server has no service worker. */
export function serviceWorker() {
  let config;
  return {
    name: 'omsu-guide-service-worker',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    writeBundle(options, bundle) {
      const precache = [...precacheList(bundle), ...PUBLIC_FILES];
      const assets = [...Object.keys(bundle).filter((name) => name.startsWith('assets/')).map(path), ...PUBLIC_FILES];
      const hash = createHash('sha256').update(JSON.stringify(precache));
      // Files of the public folder keep their names when they change, so their contents count too.
      for (const file of PUBLIC_FILES) hash.update(readFileSync(join(config.publicDir, file)));
      const build = {
        version: hash.digest('hex').slice(0, 12),
        api: config.env.VITE_API_URL || '/api/v1',
        precache,
        assets,
      };
      const outDir = options.dir ?? config.build.outDir;
      writeFileSync(join(outDir, 'sw.js'), fillWorker(readFileSync(TEMPLATE, 'utf8'), build));
      config.logger.info(`sw.js saves ${precache.length} files for offline use (version ${build.version}).`);
    },
  };
}
