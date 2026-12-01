/**
 * Builds the link-preview image (WhatsApp, Facebook, X, Telegram…) from a photo of the doctor.
 *
 * It centre-crops the photo to 1200×630 (the 1.91:1 ratio every platform shows as a large card) and
 * writes `public/og/dr-ahmed-shoulah.jpg`. The title and description under the picture are
 * the page's own meta tags, so the image is the photo alone.
 *
 * Usage:
 *   npm run images:og                       uses the photo below (the live home-page hero)
 *   npm run images:og -- path/or/url.jpg    uses another photo (a landscape photo, at least 1200 px wide)
 *
 * WhatsApp/Facebook cache an image by its URL for days, so when you replace the picture also give it a
 * NEW file name: change `OUTPUT` below and `ogImage` in `src/lib/site.ts` together.
 */
import sharp from 'sharp';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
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

const OUTPUT = 'public/og/dr-ahmed-shoulah.jpg';

const jpeg = await sharp(input)
  .resize({width: 1200, height: 630, fit: 'cover', position: 'centre', kernel: 'lanczos3'})
  .sharpen({sigma: 0.4})
  // Baseline (not progressive) JPEG with full colour detail: the most compatible with link scrapers.
  .jpeg({quality: 88, progressive: false, optimiseCoding: true, chromaSubsampling: '4:4:4'})
  .toBuffer();

const file = path.join(ROOT, OUTPUT);
await mkdir(path.dirname(file), {recursive: true});
await writeFile(file, jpeg);
console.log('✓', OUTPUT, `(${Math.round(jpeg.length / 1024)} KB, from ${width}×${height})`);
