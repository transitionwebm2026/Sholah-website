'use client';

import {usePathname, useRouter} from 'next/navigation';
import {useEffect} from 'react';

/*
 * Makes the static site feel instant:
 *
 *  1. Right after the page has loaded, and only on a fast connection, the browser quietly
 *     downloads the pictures of the main pages and turns every lazy image on the current page
 *     into a normal one, so nothing pops in while scrolling.
 *  2. Pointing at (or touching / focusing) any internal link prefetches that page and its
 *     pictures, so by the time the click lands everything is already in the cache. This also
 *     covers links <Link> never prefetches by itself, such as the ones inside the mobile menu.
 *
 * The page → pictures map comes from `/image-manifest.json`, generated at build time by
 * `scripts/build-image-manifest.mjs`. Without it (dev server) only the page prefetch runs.
 */

type Manifest = Record<string, string[]>;
type Connection = {saveData?: boolean; effectiveType?: string};

const requested = new Set<string>();
let manifestPromise: Promise<Manifest> | undefined;

function getManifest() {
  manifestPromise ??= fetch('/image-manifest.json')
    .then((response) => (response.ok ? (response.json() as Promise<Manifest>) : {}))
    .catch(() => ({}));
  return manifestPromise;
}

function connection(): Connection | undefined {
  return (navigator as Navigator & {connection?: Connection}).connection;
}

/** Never spend the visitor's data: skip on Data Saver and on 2G/3G. */
function dataIsCheap() {
  const c = connection();
  return !c?.saveData && !/^(slow-2g|2g|3g)$/.test(c?.effectiveType ?? '');
}

function download(url: string, done?: () => void) {
  if (requested.has(url)) return done?.();
  requested.add(url);
  const image = new Image();
  image.decoding = 'async';
  image.onload = image.onerror = () => done?.();
  image.src = url;
}

function whenIdle(callback: () => void) {
  if ('requestIdleCallback' in window) window.requestIdleCallback(callback, {timeout: 3000});
  else setTimeout(callback, 1200);
}

export function InstantNav() {
  const router = useRouter();
  const pathname = usePathname();

  // 1. Warm the other pages' pictures once the browser is idle.
  useEffect(() => {
    if (!dataIsCheap()) return;
    let cancelled = false;

    const warm = () =>
      whenIdle(async () => {
        const manifest = await getManifest();
        if (cancelled) return;
        const locale = pathname.split('/')[1];
        const queue = Object.entries(manifest)
          // Top-level pages only (`/ar/services/`); article pages are warmed on hover instead.
          .filter(([route]) => route.startsWith(`/${locale}/`) && route.split('/').filter(Boolean).length <= 2)
          .flatMap(([, urls]) => urls)
          .filter((url) => !requested.has(url));

        // Two downloads at a time, so the current page is never starved.
        const next = () => {
          const url = queue.shift();
          if (url && !cancelled) download(url, next);
        };
        next();
        next();
      });

    if (document.readyState === 'complete') warm();
    else window.addEventListener('load', warm, {once: true});
    return () => {
      cancelled = true;
      window.removeEventListener('load', warm);
    };
  }, [pathname]);

  // 1b. Lazy images of the current page start downloading now instead of when scrolled near.
  useEffect(() => {
    if (!dataIsCheap()) return;
    const run = () =>
      whenIdle(() => document.querySelectorAll<HTMLImageElement>('img[loading="lazy"]').forEach((img) => (img.loading = 'eager')));
    if (document.readyState === 'complete') run();
    else window.addEventListener('load', run, {once: true});
    return () => window.removeEventListener('load', run);
  }, [pathname]);

  // 2. Prefetch on hover / touch / focus.
  useEffect(() => {
    const handled = new Set<string>();

    const prefetch = (event: Event) => {
      if (event instanceof PointerEvent && event.pointerType !== 'mouse') return; // touchstart covers touch
      const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.target === '_blank' || anchor.origin !== location.origin || anchor.hasAttribute('download')) return;
      const route = anchor.pathname.endsWith('/') ? anchor.pathname : `${anchor.pathname}/`;
      if (route === location.pathname || handled.has(route)) return;
      handled.add(route);

      router.prefetch(route);
      if (!connection()?.saveData) {
        void getManifest().then((manifest) => manifest[route]?.forEach((url) => download(url)));
      }
    };

    const options = {passive: true, capture: true} as const;
    document.addEventListener('pointerover', prefetch, options);
    document.addEventListener('touchstart', prefetch, options);
    document.addEventListener('focusin', prefetch, options);
    return () => {
      document.removeEventListener('pointerover', prefetch, options);
      document.removeEventListener('touchstart', prefetch, options);
      document.removeEventListener('focusin', prefetch, options);
    };
  }, [router]);

  return null;
}
