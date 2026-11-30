'use client';

/* eslint-disable @next/next/no-img-element -- pages are blob: images drawn by pdf.js */

import {AlertTriangle, BookOpen, ChevronLeft, ChevronRight, Download, Maximize2, Minimize2, X, ZoomIn, ZoomOut} from 'lucide-react';
import {useLocale, useTranslations} from 'next-intl';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject
} from 'react';
import {createPortal} from 'react-dom';
import type {PublicationView} from '@/lib/cms/views';
import {LONG_PAGE_ASPECT, openPdf, pageAspect, renderPage, type PdfDocument} from '@/lib/pdf';
import {cn} from '@/lib/utils';

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

// Pages are drawn at one of these widths (device pixels), so resizing the window doesn't redraw
// them all; the screen's pixel ratio is capped at 2 to save memory.
const STEPS = [240, 360, 480, 720, 960, 1280, 1600, 2000, 2400];
const step = (px: number) => STEPS.find((s) => s >= px) ?? STEPS[STEPS.length - 1];
const ZOOMS = [1, 1.6, 2.4];
const THUMB_H = 64;
const EASE = 'cubic-bezier(0.45, 0.05, 0.25, 1)';
const HIDDEN: CSSProperties = {backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden'};
/** Width of a long web page (a single tall PDF page) before zooming, in CSS pixels. */
const LONG_WIDTH = 640;

type Job = {page: number; width: number};
type PageImages = {
  /** The image drawn at `width`, else the closest wider one, else the widest so far. */
  src(page: number, width: number): string | null;
  /** Draws these pages next, in this order (replaces the previous list). */
  focus(jobs: Job[]): void;
  /** Queues a thumbnail, drawn after the pages. */
  thumb(job: Job): void;
};

// -----------------------------------------------------------------------------
// Data
// -----------------------------------------------------------------------------

/** The PDF document, its first page's aspect ratio (and every page's, for long web pages) and the download progress. */
function usePdf(url: string) {
  const [state, setState] = useState<{
    doc: PdfDocument | null;
    aspect: number | null;
    /** Only for a long web page saved as PDF: every page's width ÷ height. */
    aspects: number[] | null;
    progress: number | null;
    failed: boolean;
  }>({doc: null, aspect: null, aspects: null, progress: null, failed: false});

  useEffect(() => {
    let alive = true;
    let task: {destroy(): void} | null = null;
    openPdf(url, (progress) => alive && setState((s) => ({...s, progress})))
      .then(async (t) => {
        task = t;
        if (!alive) return t.destroy();
        const doc = await t.promise;
        const aspect = pageAspect(await doc.getPage(1));
        let aspects: number[] | null = null;
        if (aspect < LONG_PAGE_ASPECT) {
          aspects = await Promise.all(Array.from({length: doc.numPages}, async (_, i) => pageAspect(await doc.getPage(i + 1))));
        }
        if (alive) setState({doc, aspect, aspects, progress: 1, failed: false});
      })
      .catch((error: unknown) => {
        if (!alive) return;
        console.error('[publications] could not open', url, error);
        setState((s) => ({...s, failed: true}));
      });
    return () => {
      alive = false;
      task?.destroy();
    };
  }, [url]);

  return state;
}

/**
 * Pages drawn to images, one at a time: the pages around the current view first (`focus` replaces
 * that list on every turn), then thumbnails as they scroll into view.
 */
type PageImageStore = PageImages & {
  /** Starts drawing; the returned function stops it and frees the images. */
  start(): () => void;
};

function createPageImages(doc: PdfDocument, onChange: () => void): PageImageStore {
  const cache = new Map<number, Map<number, string>>(); // page → (width → object URL)
  let main: Job[] = [];
  let thumbs: Job[] = [];
  let busy = false;
  let dead = true;
  const has = ({page, width}: Job) => cache.get(page)?.has(width) ?? false;

  const pump = async (): Promise<void> => {
    if (busy || dead) return;
    const job = main.shift() ?? thumbs.shift();
    if (!job) return;
    busy = true;
    try {
      if (!has(job)) {
        const blob = await renderPage(await doc.getPage(job.page), job.width);
        if (!dead) {
          if (!cache.has(job.page)) cache.set(job.page, new Map());
          cache.get(job.page)?.set(job.width, URL.createObjectURL(blob));
          onChange();
        }
      }
    } catch (error) {
      if (!dead) console.warn(`[publications] page ${job.page} could not be drawn`, error);
    } finally {
      busy = false;
      void pump();
    }
  };

  return {
    src(page, width) {
      const sizes = cache.get(page);
      if (!sizes) return null;
      const exact = sizes.get(width);
      if (exact) return exact;
      const widths = [...sizes.keys()].sort((a, b) => a - b);
      return sizes.get(widths.find((w) => w >= width) ?? widths[widths.length - 1]) ?? null;
    },
    focus(jobs) {
      main = jobs.filter((j) => !has(j));
      void pump();
    },
    thumb(job) {
      if (has(job) || thumbs.some((j) => j.page === job.page && j.width === job.width)) return;
      thumbs.push(job);
      void pump();
    },
    start() {
      dead = false;
      return () => {
        dead = true;
        main = [];
        thumbs = [];
        cache.forEach((sizes) => sizes.forEach((url) => URL.revokeObjectURL(url)));
        cache.clear();
      };
    }
  };
}

function usePageImages(doc: PdfDocument | null): PageImages | null {
  const [, setVersion] = useState(0);
  const store = useMemo(() => (doc ? createPageImages(doc, () => setVersion((v) => v + 1)) : null), [doc]);
  useEffect(() => store?.start(), [store]);
  return store;
}

function useSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({width: 0, height: 0});
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const observer = new ResizeObserver(([entry]) => setSize({width: entry.contentRect.width, height: entry.contentRect.height}));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

// -----------------------------------------------------------------------------
// Pages
// -----------------------------------------------------------------------------

/** A page lying flat in the book. `spine`: the side of the binding, shaded. */
function Sheet({page, src, label, spine, style}: {page: number | null; src: string | null | undefined; label: string; spine?: 'left' | 'right'; style: CSSProperties}) {
  if (!page) return null;
  return (
    <div className="overflow-hidden bg-white shadow-[0_30px_60px_-20px_rgba(0,0,0,0.8)]" style={style}>
      {src ? (
        <img key={page} src={src} alt={label} draggable={false} className="size-full animate-[pub-fade_0.35s_ease-out] object-fill" />
      ) : (
        <div className="size-full animate-pulse bg-[linear-gradient(100deg,#fff_30%,#efede7_50%,#fff_70%)]" />
      )}
      {spine && (
        <div
          className={cn(
            'pointer-events-none absolute inset-y-0 w-[14%] from-black/25 via-black/5 to-transparent',
            spine === 'right' ? 'right-0 bg-gradient-to-l' : 'left-0 bg-gradient-to-r'
          )}
        />
      )}
    </div>
  );
}

/** One side of the turning leaf, darkened while it stands up. */
function Face({src, back}: {src: string | null | undefined; back?: boolean}) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-white" style={back ? {...HIDDEN, transform: 'rotateY(180deg)'} : HIDDEN}>
      {src && <img src={src} alt="" draggable={false} className="size-full object-fill" />}
      <div data-shade className="absolute inset-0 bg-gradient-to-r from-black/40 via-black/15 to-black/30 opacity-0" />
    </div>
  );
}

type Flip = {from: number; to: number; dir: number; id: number; spread: boolean};

/**
 * The page being turned. Two pages side by side: the right page turns over the spine onto the left
 * (and back). One page: it lifts away to reveal the next, or the previous one comes down over it.
 */
function Leaf({flip, spread, pageW, pageH, front, back, onDone}: {flip: Flip; spread: boolean; pageW: number; pageH: number; front: string | null | undefined; back: string | null | undefined; onDone: () => void}) {
  const ref = useRef<HTMLDivElement>(null);
  const forward = flip.dir > 0;
  const from = spread || forward ? 0 : -90;
  const to = spread ? (forward ? -180 : 180) : forward ? -90 : 0;

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const timing = {duration: spread ? 800 : 500, easing: EASE, fill: 'forwards' as const};
    const turn = el.animate([{transform: `rotateY(${from}deg)`}, {transform: `rotateY(${to}deg)`}], timing);
    // The shade peaks when the leaf stands up (90°).
    const shades = [...el.querySelectorAll('[data-shade]')].map((shade) =>
      shade.animate(spread ? [{opacity: 0}, {opacity: 1, offset: 0.5}, {opacity: 0}] : [{opacity: 0}, {opacity: 1}], timing)
    );
    turn.onfinish = onDone;
    return () => {
      turn.cancel();
      shades.forEach((a) => a.cancel());
    };
    // One turn per leaf: a new turn mounts a new leaf.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={ref}
      className="absolute top-0 z-20 [transform-style:preserve-3d]"
      style={{left: spread && forward ? pageW : 0, width: pageW, height: pageH, transform: `rotateY(${from}deg)`, transformOrigin: spread && !forward ? 'right center' : 'left center'}}
    >
      <Face src={front} />
      {spread && <Face src={back} back />}
    </div>
  );
}

function Thumb({page, aspect, width, images, active, label, onPick, rootRef}: {page: number; aspect: number; width: number; images: PageImages | null; active: boolean; label: string; onPick: () => void; rootRef: RefObject<HTMLElement | null>}) {
  const ref = useRef<HTMLButtonElement>(null);
  const src = images?.src(page, width);

  useEffect(() => {
    const el = ref.current;
    if (src || !images || !el) return undefined;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && images.thumb({page, width}), {
      root: rootRef.current,
      rootMargin: '0px 200px'
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [src, images, page, width, rootRef]);

  useEffect(() => {
    if (active) ref.current?.scrollIntoView({block: 'nearest', inline: 'center', behavior: 'smooth'});
  }, [active]);

  return (
    <button
      ref={ref}
      type="button"
      onClick={onPick}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative shrink-0 overflow-hidden rounded-md bg-white transition',
        active ? 'opacity-100 ring-2 ring-gold-400 ring-offset-2 ring-offset-navy-950' : 'opacity-45 hover:opacity-90'
      )}
      style={{width: Math.round(THUMB_H * aspect), height: THUMB_H}}
    >
      {src && <img src={src} alt="" draggable={false} className="size-full object-fill" />}
      <span className="absolute inset-x-0 bottom-0 bg-navy-950/70 text-[10px] leading-4 font-bold text-white">{page}</span>
    </button>
  );
}

const toolClass =
  'grid size-10 shrink-0 place-items-center rounded-full bg-white/10 text-gold-200 ring-1 ring-white/15 transition hover:bg-white/20 hover:text-gold-400 disabled:pointer-events-none disabled:opacity-35';

function ToolButton({label, onClick, disabled, href, children}: {label: string; onClick?: () => void; disabled?: boolean; href?: string; children: ReactNode}) {
  if (href) {
    return (
      <a href={href} download target="_blank" rel="noopener noreferrer" aria-label={label} title={label} className={toolClass}>
        {children}
      </a>
    );
  }
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className={toolClass}>
      {children}
    </button>
  );
}

// -----------------------------------------------------------------------------
// Viewer
// -----------------------------------------------------------------------------

/**
 * Full-screen flipbook for one PDF (lazy-loaded by PublicationsLibrary).
 * Portrait PDFs open as a book with two pages side by side on wide screens; landscape PDFs (already
 * two-page spreads) and phones show one page at a time; a long web page saved as PDF is read by
 * scrolling. Turn pages with the arrows, the keyboard, a swipe, a tap on either side of the book or
 * the page strip; zoom and full screen from the toolbar. The book always reads left to right, like
 * the PDFs themselves.
 */
export default function PdfReader({publication, onClose}: {publication: PublicationView; onClose: () => void}) {
  const t = useTranslations('Publications');
  const dir = useLocale() === 'ar' ? 'rtl' : 'ltr';
  const {doc, aspect, aspects, progress, failed} = usePdf(publication.file);
  const images = usePageImages(doc);

  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const stage = useSize(stageRef);

  const [page, setPage] = useState(1);
  const [turning, setFlip] = useState<Flip | null>(null); // view indexes
  const [zoom, setZoom] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  // This viewer only ever renders in the browser (it is loaded on click), so these can be read right away.
  const [canFullscreen] = useState(() => !!document.fullscreenEnabled && !!document.documentElement.requestFullscreen);
  const [dpr] = useState(() => Math.min(window.devicePixelRatio || 1, 2));
  const [reduceMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const numPages = doc?.numPages ?? 0;
  const long = aspects !== null;
  const ratio = aspect && !long ? aspect : 0.75;
  const spread = !!aspect && !long && aspect < 1 && stage.width >= 720 && numPages > 1;

  // A view is what is open at once: [page] or [left, right] with the cover alone on the right.
  const views = useMemo<Array<Array<number | null>>>(() => {
    if (!numPages) return [];
    if (!spread) return Array.from({length: numPages}, (_, i) => [i + 1]);
    const list: Array<Array<number | null>> = [[null, 1]];
    for (let p = 2; p <= numPages; p += 2) list.push([p, p + 1 <= numPages ? p + 1 : null]);
    return list;
  }, [numPages, spread]);
  const current = Math.max(0, views.findIndex((v) => v.includes(page)));
  const view = views[current] ?? [];

  // Page size: as large as the stage allows (minus room for the side arrows), times the zoom.
  const sideRoom = stage.width >= 640 ? 136 : 16;
  const cols = spread ? 2 : 1;
  let pageH = Math.max(0, stage.height - 32);
  let pageW = pageH * ratio;
  if (pageW * cols > stage.width - sideRoom) {
    pageW = Math.max(0, (stage.width - sideRoom) / cols);
    pageH = pageW / ratio;
  }
  pageW = Math.floor(pageW * ZOOMS[zoom]);
  pageH = Math.floor(pageH * ZOOMS[zoom]);
  const longW = Math.floor(Math.min(Math.max(stage.width - 32, 0), LONG_WIDTH) * ZOOMS[zoom]);
  const renderW = step((long ? longW : pageW) * dpr);
  const thumbW = step(THUMB_H * ratio * dpr);

  // ---- navigation ----------------------------------------------------------
  const live = useRef({views, current, zoom, spread});
  useEffect(() => {
    live.current = {views, current, zoom, spread};
  });

  const go = useCallback(
    (target: number) => {
      const {views: list, current: from, zoom: z, spread: sp} = live.current;
      if (!list.length) return;
      const to = clamp(target, 0, list.length - 1);
      if (to === from) return;
      setPage(list[to].find(Boolean) ?? 1);
      // A turn already running is replaced by this one.
      setFlip(reduceMotion || z > 0 ? null : {from, to, dir: Math.sign(to - from), id: Math.random(), spread: sp});
    },
    [reduceMotion]
  );
  const next = useCallback(() => go(live.current.current + 1), [go]);
  const prev = useCallback(() => go(live.current.current - 1), [go]);
  const endFlip = useCallback((id: number) => setFlip((f) => (f && f.id === id ? null : f)), []);
  // Switching between one and two pages (resizing, rotating a tablet) renumbers the views: a turn started before that is dropped.
  const flip = turning && turning.spread === spread ? turning : null;

  // Draw the open pages first, then the next and previous views (a long page: all of them, in order).
  useEffect(() => {
    if (!images || !views.length) return;
    if (long) {
      images.focus(views.flat().map((p) => ({page: p as number, width: renderW})));
      return;
    }
    const order = [current, current + 1, current - 1, current + 2, current - 2].filter((i) => i >= 0 && i < views.length);
    images.focus(
      order
        .flatMap((i) => views[i])
        .filter((p): p is number => p !== null)
        .map((p) => ({page: p, width: renderW}))
    );
  }, [images, views, current, renderW, long]);

  // ---- window: scroll lock, keys, focus, full screen ------------------------
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    rootRef.current?.focus();
    const onFullscreen = () => setFullscreen(document.fullscreenElement === rootRef.current);
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('fullscreenchange', onFullscreen);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const zoomIn = () => setZoom((z) => Math.min(z + 1, ZOOMS.length - 1));
      const keys: Record<string, () => void> = {
        Escape: () => (live.current.zoom > 0 ? setZoom(0) : onClose()),
        '+': zoomIn,
        '=': zoomIn,
        '-': () => setZoom((z) => Math.max(z - 1, 0))
      };
      // A long page is scrolled, so the arrow keys are left to the browser.
      if (!long) {
        Object.assign(keys, {
          ArrowRight: next,
          PageDown: next,
          ArrowLeft: prev,
          PageUp: prev,
          Home: () => go(0),
          End: () => go(Infinity)
        });
      }
      if (!keys[e.key]) return;
      e.preventDefault();
      keys[e.key]();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, next, prev, onClose, long]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else rootRef.current?.requestFullscreen().catch(() => {});
  };

  // Zooming keeps the middle of the page in view.
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    if (!long) el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  }, [zoom, long]);

  // ---- pointer: swipe or tap to turn; drag to pan when zoomed --------------
  const gesture = useRef<{x: number; y: number; left: number; top: number; moved: boolean} | null>(null);
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = stageRef.current;
    if (long || e.button !== 0 || !el) return;
    gesture.current = {x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false};
    if (zoom > 0 && e.pointerType === 'mouse') el.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    const el = stageRef.current;
    if (!g || !el) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) g.moved = true;
    if (zoom > 0 && e.pointerType === 'mouse') {
      el.scrollLeft = g.left - dx;
      el.scrollTop = g.top - dy;
    }
  };
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g || zoom > 0) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) next();
      else prev();
    } else if (!g.moved && bookRef.current) {
      const r = bookRef.current.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        if (e.clientX > r.left + r.width / 2) next();
        else prev();
      }
    }
  };

  // ---- what is on the table ------------------------------------------------
  const src = (p: number | null | undefined) => (p ? images?.src(p, renderW) : null);
  const pageLabel = (p: number | null) => t('page', {page: p ?? 0});
  let left: number | null = null;
  let right: number | null = null;
  let single: number | null = null;
  let front: number | null = null;
  let back: number | null = null;
  if (flip) {
    const from = views[flip.from] ?? [];
    const to = views[flip.to] ?? [];
    const forward = flip.dir > 0;
    if (spread) {
      left = (forward ? from[0] : to[0]) ?? null;
      right = (forward ? to[1] : from[1]) ?? null;
      front = (forward ? from[1] : from[0]) ?? null;
      back = (forward ? to[0] : to[1]) ?? null;
    } else {
      single = (forward ? to[0] : from[0]) ?? null;
      front = (forward ? from[0] : to[0]) ?? null;
    }
  } else if (spread) {
    [left = null, right = null] = view;
  } else {
    single = view[0] ?? null;
  }
  // A closed book (front or back cover alone) is centred on its one page.
  const shift = spread && !zoom ? (view[0] == null ? -pageW / 2 : view[1] == null ? pageW / 2 : 0) : 0;

  const shown = view.filter((p): p is number => p !== null);
  const position = !long && shown.length ? `${shown.join('–')} / ${numPages}` : '';
  const ready = !!doc && (long ? longW > 0 : pageW > 0);
  const title = publication.title;

  return createPortal(
    <div
      ref={rootRef}
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      className="fixed inset-0 z-[100] flex animate-[pub-fade_0.3s_ease-out] flex-col motion-reduce:animate-none bg-navy-950/95 text-white outline-none backdrop-blur-xl"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_500px_at_50%_45%,rgba(26,91,192,0.35),transparent_70%)]" />

      {/* Toolbar */}
      <header className="relative z-10 flex items-center gap-2 border-b border-white/10 px-3 py-2.5 sm:gap-3 sm:px-5">
        <div className="min-w-0 flex-1">
          <h2 dir="auto" className="truncate text-sm font-bold sm:text-base">
            {title}
          </h2>
          {publication.tag && <p className="truncate text-xs text-white/55">{publication.tag}</p>}
        </div>
        {position && (
          <span dir="ltr" className="hidden rounded-full bg-white/[0.07] px-3 py-1.5 text-xs font-bold text-gold-200 sm:block">
            {position}
          </span>
        )}
        <span className="sr-only" aria-live="polite">
          {!long && shown.length ? t('pageOf', {page: shown.join('–'), total: numPages}) : ''}
        </span>
        {ready && (
          <>
            <ToolButton label={t('zoomOut')} onClick={() => setZoom((z) => Math.max(z - 1, 0))} disabled={zoom === 0}>
              <ZoomOut aria-hidden className="size-[18px]" />
            </ToolButton>
            <ToolButton label={t('zoomIn')} onClick={() => setZoom((z) => Math.min(z + 1, ZOOMS.length - 1))} disabled={zoom === ZOOMS.length - 1}>
              <ZoomIn aria-hidden className="size-[18px]" />
            </ToolButton>
            {canFullscreen && (
              <ToolButton label={fullscreen ? t('exitFullscreen') : t('fullscreen')} onClick={toggleFullscreen}>
                {fullscreen ? <Minimize2 aria-hidden className="size-[18px]" /> : <Maximize2 aria-hidden className="size-[18px]" />}
              </ToolButton>
            )}
          </>
        )}
        <ToolButton label={t('download')} href={publication.file}>
          <Download aria-hidden className="size-[18px]" />
        </ToolButton>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('close')}
          title={t('close')}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-gold-400 text-navy-950 transition hover:rotate-90 hover:bg-gold-300"
        >
          <X aria-hidden className="size-5" />
        </button>
      </header>

      {/* Book */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={stageRef}
          dir="ltr"
          className={cn('no-scrollbar absolute inset-0 select-none', long ? 'overflow-auto' : zoom ? 'cursor-grab overflow-auto active:cursor-grabbing' : 'overflow-hidden')}
          style={{touchAction: long || zoom ? 'pan-x pan-y pinch-zoom' : 'pan-y pinch-zoom'}}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (gesture.current = null)}
        >
          {ready && long && aspects && (
            <div className="mx-auto flex w-max min-w-full flex-col items-center gap-5 px-4 py-6">
              {aspects.map((a, i) => (
                <Sheet key={i} page={i + 1} src={src(i + 1)} label={pageLabel(i + 1)} style={{position: 'relative', width: longW, height: Math.round(longW / a)}} />
              ))}
            </div>
          )}
          {ready && !long && (
            <div className="flex min-h-full w-max min-w-full items-center justify-center p-4">
              <div
                ref={bookRef}
                className="relative shrink-0 animate-[pub-book-in_0.5s_ease-out] [perspective:2600px] motion-reduce:animate-none"
                style={{
                  width: cols * pageW,
                  height: pageH,
                  transform: `translateX(${shift}px)`,
                  transition: reduceMotion ? 'none' : 'transform 0.8s cubic-bezier(0.45, 0.05, 0.25, 1)'
                }}
              >
                {spread ? (
                  <>
                    <Sheet page={left} src={src(left)} label={pageLabel(left)} spine="right" style={{position: 'absolute', top: 0, left: 0, width: pageW, height: pageH}} />
                    <Sheet page={right} src={src(right)} label={pageLabel(right)} spine="left" style={{position: 'absolute', top: 0, left: pageW, width: pageW, height: pageH}} />
                  </>
                ) : (
                  <Sheet page={single} src={src(single)} label={pageLabel(single)} style={{position: 'absolute', top: 0, left: 0, width: pageW, height: pageH}} />
                )}
                {flip && (
                  <Leaf key={flip.id} flip={flip} spread={spread} pageW={pageW} pageH={pageH} front={src(front)} back={src(back)} onDone={() => endFlip(flip.id)} />
                )}
              </div>
            </div>
          )}
        </div>

        {/* Opening / failed */}
        {!doc && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 p-6 text-center">
            {failed ? (
              <>
                <AlertTriangle aria-hidden strokeWidth={1.4} className="size-11 text-gold-400" />
                <p className="max-w-sm leading-relaxed text-white/75">{t('error')}</p>
                <a
                  href={publication.file}
                  download
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full bg-gold-400 px-6 py-3 text-sm font-bold text-navy-950 transition hover:scale-105 hover:bg-gold-300"
                >
                  <Download aria-hidden className="size-[17px]" /> {t('download')}
                </a>
              </>
            ) : (
              <>
                <div className="relative grid aspect-[17/24] h-[min(46vh,22rem)] place-items-center overflow-hidden rounded-md bg-navy-800 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.8)]">
                  {publication.cover ? (
                    <img src={publication.cover} alt="" className="size-full animate-pulse object-cover [animation-duration:2.4s]" />
                  ) : (
                    <BookOpen aria-hidden strokeWidth={1.2} className="size-14 text-gold-400" />
                  )}
                </div>
                <div className="w-56">
                  <div className="h-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={cn('h-full rounded-full bg-gradient-to-r from-gold-600 via-gold-300 to-gold-400 transition-[width] duration-300', progress == null && 'w-1/3 animate-pulse')}
                      style={progress == null ? undefined : {width: `${Math.round(progress * 100)}%`}}
                    />
                  </div>
                  <p className="mt-3 text-sm text-white/60">
                    {t('loading')}
                    {progress != null && (
                      <span dir="ltr" className="ms-1 font-semibold text-gold-200">
                        {Math.round(progress * 100)}%
                      </span>
                    )}
                  </p>
                </div>
              </>
            )}
          </div>
        )}

        {/* Side arrows (the book reads left to right) */}
        {ready && !long && views.length > 1 && (
          <>
            <button
              type="button"
              onClick={prev}
              disabled={current === 0}
              aria-label={t('previous')}
              className="absolute top-1/2 left-2 z-10 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-gold-300 ring-1 ring-white/15 backdrop-blur transition hover:scale-110 hover:bg-gold-400 hover:text-navy-950 disabled:pointer-events-none disabled:opacity-0 sm:left-5 sm:size-14"
            >
              <ChevronLeft aria-hidden className="size-6" />
            </button>
            <button
              type="button"
              onClick={next}
              disabled={current === views.length - 1}
              aria-label={t('next')}
              className="absolute top-1/2 right-2 z-10 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-gold-300 ring-1 ring-white/15 backdrop-blur transition hover:scale-110 hover:bg-gold-400 hover:text-navy-950 disabled:pointer-events-none disabled:opacity-0 sm:right-5 sm:size-14"
            >
              <ChevronRight aria-hidden className="size-6" />
            </button>
          </>
        )}

        {ready && (
          <p
            dir={dir}
            className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 animate-[pub-hint_4.5s_ease-out_0.6s_both] rounded-full motion-reduce:animate-none bg-navy-950/85 px-4 py-2 text-xs whitespace-nowrap text-white/80 ring-1 ring-white/15 backdrop-blur"
          >
            {long ? t('hintLong') : t('hint')}
          </p>
        )}
      </div>

      {/* Page strip */}
      {ready && !long && numPages > 1 && (
        <div ref={stripRef} dir="ltr" className="no-scrollbar relative z-10 hidden gap-2 overflow-x-auto border-t border-white/10 px-4 py-3 [@media(min-height:520px)]:flex">
          <div className="mx-auto flex gap-2">
            {Array.from({length: numPages}, (_, i) => i + 1).map((p) => (
              <Thumb
                key={p}
                page={p}
                aspect={ratio}
                width={thumbW}
                images={images}
                active={view.includes(p)}
                label={pageLabel(p)}
                onPick={() => go(views.findIndex((v) => v.includes(p)))}
                rootRef={stripRef}
              />
            ))}
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
