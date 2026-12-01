/**
 * Postbuild step: writes `out/image-manifest.json`, a map of every exported page to the first
 * images it shows ({"/ar/services/": ["/media/…jpg", …]}). The browser uses it (see
 * `components/ui/InstantNav.tsx`) to download a page's pictures while the visitor is still on
 * another page or hovering the link, so they are already cached when the page opens.
 *
 * It reads the exported HTML, so it never goes out of sync with what each page really renders,
 * including images that come from Supabase Storage.
 */
import {readdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';

const OUT = path.resolve(import.meta.dirname, '../out');
const PER_PAGE = 10;

async function* htmlFiles(dir) {
  for (const entry of await readdir(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(full);
    else if (entry.name === 'index.html') yield full;
  }
}

const decode = (value) => value.replace(/&amp;/g, '&');
const manifest = {};

for (const locale of ['ar', 'en']) {
  for await (const file of htmlFiles(path.join(OUT, locale))) {
    const html = await readFile(file, 'utf8');
    const urls = [];
    for (const [, src] of html.matchAll(/<img\b[^>]*?\ssrc="([^"]+)"/g)) {
      const url = decode(src);
      // Brand logos are already in the cache from the header; data: URIs need no request.
      if (url.startsWith('data:') || url.startsWith('/media/brand/') || urls.includes(url)) continue;
      urls.push(url);
    }
    if (!urls.length) continue;
    const route = `/${path.relative(OUT, path.dirname(file)).split(path.sep).join('/')}/`;
    manifest[route] = urls.slice(0, PER_PAGE);
  }
}

// Top-level pages first (they are what gets warmed on idle), articles last.
const sorted = Object.fromEntries(
  Object.entries(manifest).sort(([a], [b]) => a.split('/').length - b.split('/').length || a.localeCompare(b))
);
await writeFile(path.join(OUT, 'image-manifest.json'), JSON.stringify(sorted));
console.log(`✓ image-manifest.json: ${Object.keys(sorted).length} pages`);
