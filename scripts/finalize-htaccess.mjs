/**
 * Postbuild step: turns the `@@…@@` markers in `out/.htaccess` into real rules for the production
 * domain, so the redirects always agree with the canonical URLs / sitemap (both come from
 * NEXT_PUBLIC_SITE_URL).
 *
 *   @@CANONICAL_REDIRECTS@@  one-hop 301 to the canonical https host for http://, and for the
 *                            www / non-www variant that is NOT canonical
 *   @@HSTS@@                 Strict-Transport-Security (only when the canonical URL is https)
 *
 * Only the domain family (example.com + www.example.com) is redirected, so Hostinger's temporary
 * preview URL and the server's IP keep working before DNS is switched.
 */
import nextEnv from '@next/env';
import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const FILE = path.join(ROOT, 'out/.htaccess');

// Same files, same precedence as `next build` (.env.production.local, .env.local, .env.production, .env).
nextEnv.loadEnvConfig(ROOT, false, {info: () => {}, error: console.error});

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let site;
try {
  site = new URL(process.env.NEXT_PUBLIC_SITE_URL || '');
} catch {
  site = null;
}

const placeholder = !site || /(^|\.)example\.(com|org|net)$/i.test(site.hostname);
let redirects;
let hsts;

if (placeholder) {
  const note = '# Redirects/HSTS NOT generated: NEXT_PUBLIC_SITE_URL is missing or still example.com.';
  redirects = note;
  hsts = note;
  console.warn(
    '\n⚠  NEXT_PUBLIC_SITE_URL is not set to the real domain.\n' +
      '   Canonical URLs, hreflang, sitemap.xml and OG tags in this build point at www.example.com,\n' +
      '   and the HTTPS / www redirects were skipped. Set it in .env.production and rebuild before uploading.\n'
  );
} else {
  const host = site.hostname.toLowerCase();
  const family = escapeRegex(host.replace(/^www\./, ''));
  const target = `https://${host}%{REQUEST_URI}`;
  const https = site.protocol === 'https:';

  redirects = [
    `# Canonical host: ${https ? 'https://' : 'http://'}${host}`,
    ...(https
      ? [
          '# http:// → https:// (one hop, straight to the canonical host)',
          `RewriteCond %{HTTP_HOST} ^(www\\.)?${family}$ [NC]`,
          'RewriteCond %{HTTPS} off',
          'RewriteCond %{HTTP:X-Forwarded-Proto} !https [NC]',
          `RewriteRule ^ ${target} [R=301,L]`,
          ''
        ]
      : []),
    `# ${host.startsWith('www.') ? 'apex → www' : 'www → apex'}`,
    `RewriteCond %{HTTP_HOST} ^(www\\.)?${family}$ [NC]`,
    `RewriteCond %{HTTP_HOST} !^${escapeRegex(host)}$ [NC]`,
    `RewriteRule ^ ${(https ? 'https' : 'http')}://${host}%{REQUEST_URI} [R=301,L]`
  ]
    .map((line) => (line ? `  ${line}` : line))
    .join('\n')
    .trimStart();

  hsts = https
    ? 'Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"'
    : '# HSTS skipped: the canonical URL is not https.';
  console.log(`✓ out/.htaccess: canonical host ${host}${https ? ' (HTTPS redirect + HSTS on)' : ''}`);
}

const original = await readFile(FILE, 'utf8');
const result = original.replace('# @@CANONICAL_REDIRECTS@@', redirects).replace('# @@HSTS@@', hsts);
if (/# @@[A-Z_]+@@/.test(result)) throw new Error('out/.htaccess still contains an unfilled @@marker@@');
await writeFile(FILE, result);
