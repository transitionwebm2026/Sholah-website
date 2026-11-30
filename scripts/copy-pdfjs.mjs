// pdf.js for the research-PDF viewer and the dashboard's PDF upload (src/lib/pdf.ts), copied from
// node_modules/pdfjs-dist to public/pdfjs/<version>/ and served as-is: the viewer imports it at
// runtime, so it never goes through the bundler. Runs before `npm run dev` and `npm run build`.
//
// - pdf.min.js + pdf.worker.min.js: the legacy build (also runs on older Safari / Chrome), renamed
//   from .mjs because Apache serves .mjs without a JavaScript type.
// - standard_fonts/, cmaps/, wasm/: fetched only by PDFs that need them (fonts not embedded in the
//   file, CJK text, JPEG 2000 / JBIG2 images).
// The version folder changes with every pdfjs-dist upgrade, so long browser caching never mixes
// versions; older folders are removed. public/pdfjs is git-ignored.

import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'node_modules/pdfjs-dist');
const OUT = path.join(ROOT, 'public/pdfjs');
const {version} = JSON.parse(await fs.readFile(path.join(SRC, 'package.json'), 'utf8'));
const dest = path.join(OUT, version);

for (const entry of await fs.readdir(OUT).catch(() => [])) {
  if (entry !== version) await fs.rm(path.join(OUT, entry), {recursive: true, force: true});
}

const done = await fs.stat(path.join(dest, 'pdf.worker.min.js')).then(
  () => true,
  () => false
);
if (!done) {
  await fs.mkdir(dest, {recursive: true});
  for (const dir of ['standard_fonts', 'cmaps', 'wasm']) {
    // quickjs-eval runs scripts embedded in PDFs, which the viewer leaves off.
    await fs.cp(path.join(SRC, dir), path.join(dest, dir), {recursive: true, filter: (src) => !/quickjs/i.test(src)});
  }
  await fs.copyFile(path.join(SRC, 'legacy/build/pdf.min.mjs'), path.join(dest, 'pdf.min.js'));
  // Last, so an interrupted copy is redone next time.
  await fs.copyFile(path.join(SRC, 'legacy/build/pdf.worker.min.mjs'), path.join(dest, 'pdf.worker.min.js'));
}
console.log(`[pdfjs] ${done ? 'up to date' : 'copied'}: ${path.relative(ROOT, dest)}`);
