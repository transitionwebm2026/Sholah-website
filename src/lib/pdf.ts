import pdfjsPackage from 'pdfjs-dist/package.json';

/**
 * pdf.js for the research-PDF viewer and the dashboard's PDF upload.
 *
 * It runs as shipped from public/pdfjs/<version>/ (scripts/copy-pdfjs.mjs) and is imported only when
 * a PDF is opened: with its worker it is about 1.8 MB, so it is in no page's initial JavaScript and
 * never goes through the bundler.
 */
const BASE = `/pdfjs/${pdfjsPackage.version}/`;

/** The few parts of pdf.js the site uses. */
export type PdfViewport = {width: number; height: number};
export type PdfPage = {
  getViewport(options: {scale: number}): PdfViewport;
  render(options: {canvas: HTMLCanvasElement; viewport: PdfViewport; transform?: number[]}): {promise: Promise<void>};
};
export type PdfDocument = {
  numPages: number;
  getPage(number: number): Promise<PdfPage>;
  getDownloadInfo(): Promise<{length: number}>;
};
export type PdfTask = {promise: Promise<PdfDocument>; destroy(): void; onProgress?: (progress: {loaded: number; total: number}) => void};
type PdfLib = {GlobalWorkerOptions: {workerSrc: string}; getDocument(options: Record<string, unknown>): PdfTask};

let pdfjs: Promise<PdfLib> | null = null;

/** Loads pdf.js (once); also used to fetch it ahead, e.g. when a book is hovered. */
export function loadPdfjs(): Promise<PdfLib> {
  if (!pdfjs) {
    const loading = (import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${BASE}pdf.min.js`) as Promise<PdfLib>).then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = `${BASE}pdf.worker.min.js`;
      return lib;
    });
    // Offline or blocked: let the next attempt try again.
    loading.catch(() => {
      pdfjs = null;
    });
    pdfjs = loading;
  }
  return pdfjs;
}

/**
 * Starts loading a PDF and returns pdf.js's loading task: `await task.promise` for the document,
 * `task.destroy()` to cancel and free it. `onProgress(fraction)` reports the download (null while
 * the size is unknown).
 */
export async function openPdf(url: string, onProgress?: (fraction: number | null) => void): Promise<PdfTask> {
  const lib = await loadPdfjs();
  const task = lib.getDocument({
    url,
    cMapUrl: `${BASE}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${BASE}standard_fonts/`,
    wasmUrl: `${BASE}wasm/`
  });
  if (onProgress) task.onProgress = ({loaded, total}) => onProgress(total ? Math.min(1, loaded / total) : null);
  return task;
}

/** Width ÷ height of a pdf.js page. */
export function pageAspect(page: PdfPage): number {
  const {width, height} = page.getViewport({scale: 1});
  return width / height;
}

/** Below this width ÷ height a page is a long web page saved as PDF, not a sheet of paper. */
export const LONG_PAGE_ASPECT = 0.5;

/** Canvases above this many pixels fail on phones (iOS Safari allows about 16.7 million). */
const MAX_PIXELS = 12_000_000;

/**
 * Draws a page about `width` device pixels wide (less when that would be too many pixels for a
 * canvas) and returns it as an image Blob.
 * `half: 'right'` keeps only the right half (the front cover of a two-page spread).
 * `crop` keeps only the top of the page, shaped width ÷ height = `crop` (long web pages).
 */
export async function renderPage(
  page: PdfPage,
  width: number,
  {half, crop, type = 'image/jpeg', quality = 0.9}: {half?: 'right' | null; crop?: number; type?: string; quality?: number} = {}
): Promise<Blob> {
  const base = page.getViewport({scale: 1});
  const fullWidth = half ? width * 2 : width;
  let scale = fullWidth / base.width;
  const outW = half ? base.width / 2 : base.width;
  const outH = crop ? outW / crop : base.height;
  scale = Math.min(scale, Math.sqrt(MAX_PIXELS / (outW * outH)));
  const viewport = page.getViewport({scale});

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(outW * scale);
  canvas.height = Math.round(Math.min(outH * scale, viewport.height));
  const transform = half === 'right' ? [1, 0, 0, 1, -viewport.width / 2, 0] : undefined;
  await page.render({canvas, viewport, transform}).promise;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  canvas.width = canvas.height = 0; // frees the bitmap now (Safari keeps it otherwise)
  if (!blob) throw new Error('The page could not be drawn.');
  return blob;
}

/**
 * Page count, size in bytes and (with `cover`) a cover image: the first page, its right half when
 * it is a two-page spread (front and back cover side by side), or the top of a long web page.
 */
export async function inspectPdf(url: string, {cover = true}: {cover?: boolean} = {}) {
  const task = await openPdf(url);
  try {
    const doc = await task.promise;
    const {length} = await doc.getDownloadInfo();
    let image: Blob | null = null;
    if (cover) {
      const page = await doc.getPage(1);
      const aspect = pageAspect(page);
      image = await renderPage(page, 900, {
        half: aspect > 1.2 ? 'right' : null,
        crop: aspect < LONG_PAGE_ASPECT ? 17 / 24 : undefined,
        quality: 0.86
      });
    }
    return {pages: doc.numPages, bytes: length || null, cover: image};
  } finally {
    task.destroy();
  }
}
