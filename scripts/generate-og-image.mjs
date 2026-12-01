/**
 * Builds the link-preview image (WhatsApp, Facebook, X, Telegram…) from a photo of the doctor.
 *
 * It centre-crops the photo to 1200×630 (the 1.91:1 ratio every platform shows as a large card) and
 * writes `public/images/og-ar.jpg` and `og-en.jpg`. The title and description under the picture are
 * the page's own meta tags, so the image is the photo alone.
 *
 * Usage:
 *   npm run images:og                       uses the photo below (the live home-page hero)
 *   npm run images:og -- path/or/url.jpg    uses another photo (a landscape photo, at least 1200 px wide)
 *
 * After regenerating, bump `?v=` on the og:image URL in `src/lib/seo.ts`, so WhatsApp/Facebook
 * drop the preview they cached.
 */
import sharp from 'sharp';
import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEFAULT_SOURCE = 'https://ggeijkkjtdeghjwwpfui.supabase.co/storage/v1/object/public/images/heroes/1794317924077-file.webp';
const source = process.argv[2] || DEFAULT_SOURCE;

async function load(input) {
  if (/^https?:\/\//i.test(input)) {
    const response = await fetch(input);
    if (!response.ok) throw new Error(`Could not download ${input} (${response.status})`);
    return Buffer.from(await response.arrayBuffer());
  }
  return readFile(path.resolve(ROOT, input));
}

const input = await load(source);
const {width = 0, height = 0} = await sharp(input).metadata();
if (width < 1200) console.warn(`⚠ The photo is only ${width}px wide: it will be upscaled and look soft.`);

const jpeg = await sharp(input)
  .resize({width: 1200, height: 630, fit: 'cover', position: 'centre', kernel: 'lanczos3'})
  .sharpen({sigma: 0.4})
  // 4:4:4 keeps colour detail (the default 4:2:0 smears fine edges such as glasses and text).
  .jpeg({quality: 90, mozjpeg: true, chromaSubsampling: '4:4:4'})
  .toBuffer();

for (const locale of ['ar', 'en']) {
  const file = path.join(ROOT, `public/images/og-${locale}.jpg`);
  await writeFile(file, jpeg);
  console.log('✓', path.relative(ROOT, file), `(${Math.round(jpeg.length / 1024)} KB, from ${width}×${height})`);
}
