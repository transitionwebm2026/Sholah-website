'use client';

import {BookOpen, Download, FileText} from 'lucide-react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import {useTranslations} from 'next-intl';
import {useCallback, useRef, useState, type CSSProperties} from 'react';
import {Container} from '@/components/ui/Container';
import {Section} from '@/components/ui/Section';
import {SectionHeading} from '@/components/ui/SectionHeading';
import type {ArticlesViewData, PublicationView} from '@/lib/cms/views';
import {loadPdfjs} from '@/lib/pdf';
import {formatBytes} from '@/lib/utils';

// The viewer (and pdf.js with it) loads when a book is first hovered or opened.
const loadReader = () => import('./PdfReader');
const PdfReader = dynamic(loadReader, {ssr: false});
const preload = () => {
  void loadReader();
  loadPdfjs().catch(() => {});
};

/**
 * A closed book in 3D: the cover image, the page block along the fore-edge (thicker for longer
 * papers) and a back cover. On hover the book turns towards the visitor and its cover opens a
 * little. Always left to right, like the PDFs themselves.
 */
function Book({cover, pages}: {cover: string | null; pages: number | null}) {
  const depth = Math.round(Math.min(30, 12 + (pages ?? 0) * 0.5));
  return (
    <div dir="ltr" className="relative mx-auto aspect-[17/24] w-[68%] [perspective:1600px]" style={{'--depth': `${depth}px`} as CSSProperties}>
      <div className="absolute inset-x-[6%] -bottom-6 h-10 rounded-[50%] bg-black/60 blur-xl transition duration-700 group-hover:scale-x-90 group-hover:opacity-60 motion-reduce:transition-none" />
      <div className="absolute inset-0 [transform-style:preserve-3d] [transform:rotateY(-26deg)] transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:[transform:rotateY(-12deg)_translateY(-10px)] motion-reduce:transition-none">
        {/* Back cover */}
        <div className="absolute inset-0 rounded-[3px_8px_8px_3px] bg-navy-950 shadow-[24px_30px_50px_-12px_rgba(0,0,0,0.7)] [transform:translateZ(calc(var(--depth)*-1))]" />
        {/* Page block along the fore-edge */}
        <div className="absolute inset-y-[1.4%] left-[calc(100%-3px)] w-[var(--depth)] origin-left bg-[repeating-linear-gradient(90deg,#f6f3ec_0_2px,#ddd6c6_2px_3px)] [transform:rotateY(90deg)]" />
        {/* First page, seen when the cover opens */}
        <div className="absolute inset-y-[1.4%] right-[3px] left-0 rounded-r-[5px] bg-gradient-to-r from-[#e2dccd] via-[#f7f4ee] to-[#fdfcf9] [transform:translateZ(-1px)]" />
        {/* Cover */}
        <div className="absolute inset-0 origin-left overflow-hidden rounded-[3px_8px_8px_3px] bg-navy-800 transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:[transform:rotateY(-24deg)] motion-reduce:transition-none">
          {cover ? (
            <Image src={cover} alt="" fill sizes="(min-width: 640px) 230px, 60vw" className="object-cover object-top" />
          ) : (
            <div className="grid size-full place-items-center border border-gold-400/40 bg-gradient-to-br from-navy-700 via-navy-800 to-navy-950">
              <FileText aria-hidden strokeWidth={1.2} className="size-11 text-gold-400" />
            </div>
          )}
          {/* Spine crease and a soft gloss */}
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(0,0,0,0.38)_0%,rgba(255,255,255,0.22)_2.2%,rgba(0,0,0,0.14)_4.5%,transparent_9%)]" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/20 via-transparent to-black/25" />
        </div>
      </div>
    </div>
  );
}

function BookCard({publication, onOpen}: {publication: PublicationView; onOpen: () => void}) {
  const t = useTranslations('Publications');
  const stats = [
    publication.pages ? {label: t('pages'), value: String(publication.pages)} : null,
    publication.size ? {label: t('size'), value: formatBytes(publication.size)} : null,
    {label: t('format'), value: 'PDF'}
  ].filter((s): s is {label: string; value: string} => s !== null);

  return (
    <article className="group relative flex h-full flex-col" onPointerEnter={preload}>
      <button
        type="button"
        onClick={onOpen}
        onFocus={preload}
        aria-label={t('browseLabel', {title: publication.title})}
        className="relative z-10 block w-full cursor-pointer rounded-3xl pb-2 outline-none focus-visible:ring-2 focus-visible:ring-gold-400"
      >
        <Book cover={publication.cover} pages={publication.pages} />
      </button>

      <div className="-mt-24 flex flex-1 flex-col items-center rounded-3xl bg-white/[0.06] px-6 pt-32 pb-6 text-center shadow-luxe ring-1 ring-white/10 backdrop-blur-sm">
        {publication.tag && (
          <span dir="ltr" className="relative z-10 rounded-full bg-gold-400/15 px-3 py-1 text-xs font-semibold tracking-wide text-gold-200 ring-1 ring-gold-400/30">
            {publication.tag}
          </span>
        )}
        <h3 dir="auto" title={publication.title} className="relative z-10 mt-4 line-clamp-5 text-[1.05rem] leading-snug font-bold text-balance">
          {publication.title}
        </h3>
        {publication.description && <p className="relative z-10 mt-3 line-clamp-4 text-sm leading-relaxed text-white/65">{publication.description}</p>}
        {/* Keeps the stats and buttons of neighbouring cards on one line. */}
        <div className="min-h-5 flex-1" />

        <dl
          className="relative z-10 mt-5 grid w-full divide-x divide-white/10 rounded-2xl border border-white/10 bg-white/[0.03] py-3 rtl:divide-x-reverse"
          style={{gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))`}}
        >
          {stats.map((s) => (
            <div key={s.label} className="flex flex-col items-center gap-0.5 px-2">
              <dt className="text-[11px] text-white/50">{s.label}</dt>
              <dd dir="ltr" className="text-sm font-bold text-gold-200">
                {s.value}
              </dd>
            </div>
          ))}
        </dl>

        <div className="relative z-10 mt-4 flex w-full gap-3">
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-gold-400 px-5 py-3 text-sm font-bold text-navy-950 shadow-gold transition hover:scale-[1.03] hover:bg-gold-300 motion-reduce:transition-none"
          >
            <BookOpen aria-hidden className="size-[17px]" /> {t('browse')}
          </button>
          <a
            href={publication.file}
            download
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${t('download')}: ${publication.title}`}
            title={t('download')}
            className="inline-flex items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-bold text-gold-200 ring-1 ring-white/20 transition hover:bg-white/10 hover:text-gold-400"
          >
            <Download aria-hidden className="size-[17px]" />
            <span className="sr-only sm:not-sr-only">PDF</span>
          </a>
        </div>
      </div>
    </article>
  );
}

/**
 * The research PDFs as a shelf of 3D books under the articles. Each opens in a full-screen
 * flipbook (pdf.js) or downloads. Everything comes from the dashboard: heading, order, files.
 */
export function PublicationsLibrary({library}: {library: ArticlesViewData['library']}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const open = library.items.find((item) => item.id === openId) ?? null;

  const show = (id: string) => {
    openerRef.current = document.activeElement as HTMLElement | null;
    setOpenId(id);
  };
  const close = useCallback(() => {
    setOpenId(null);
    openerRef.current?.focus?.();
  }, []);

  if (library.items.length === 0) return null;

  return (
    <Section id="publications" labelledBy={library.title ? 'publications-title' : undefined} tone="brand">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-grid opacity-60" />
        <div className="fx-float absolute -top-40 left-1/2 size-[40rem] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgb(223_165_129/0.18),transparent_65%)]" />
      </div>
      <Container>
        {library.title && <SectionHeading id="publications-title" eyebrow={library.eyebrow} title={library.title} description={library.description} />}
        <ul className="mx-auto mt-20 flex max-w-[76rem] flex-wrap justify-center gap-x-8 gap-y-20">
          {library.items.map((item) => (
            <li key={item.id} data-reveal className="w-full max-w-[22rem] sm:w-[calc(50%-1rem)] sm:max-w-none lg:w-[calc((100%-4rem)/3)]">
              <BookCard publication={item} onOpen={() => show(item.id)} />
            </li>
          ))}
        </ul>
      </Container>

      {open && <PdfReader key={open.id} publication={open} onClose={close} />}
    </Section>
  );
}
