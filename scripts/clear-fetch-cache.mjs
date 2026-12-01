/**
 * Prebuild step: deletes Next.js's persistent fetch cache (`.next/cache/fetch-cache`).
 *
 * The site reads its content from Supabase with plain `fetch` during `next build`. Next caches
 * those GET responses on disk and reuses them on later builds, so edits made in the dashboard
 * (phone, email, articles…) never reached the exported HTML until someone deleted `.next`.
 * Clearing it first guarantees every build publishes the live database content.
 */
import {rm} from 'node:fs/promises';
import path from 'node:path';

await rm(path.resolve(import.meta.dirname, '../.next/cache/fetch-cache'), {recursive: true, force: true});
console.log('✓ cleared .next/cache/fetch-cache (build reads live Supabase content)');
