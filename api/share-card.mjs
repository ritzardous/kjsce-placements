import { readFile } from 'node:fs/promises';
import { createElement as h } from 'react';
import { ImageResponse } from '@vercel/og';
import { origin } from '../scripts/placement-seo.mjs';

const read = path => readFile(new URL('../' + path, import.meta.url));
const readJson = async path => JSON.parse(await read(path));
const years = ['2025', '2026', '2027'];
const normalize = key => key.replaceAll('_', '-');
const [brands, ...batches] = await Promise.all([
  readJson('src/data/company-logos.json'),
  ...years.map(year => readJson('data/placements-' + year + '.json')),
]);
const companies = new Map(batches.flatMap((batch, index) => batch.placements.map(({ company }) =>
  [years[index] + '/' + normalize(company.normalized_name), company.name])));
const logos = new Map(brands.flatMap(brand => brand.aliases.map(alias => [normalize(alias), brand])));
const escape = value => value.replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function cardDetails(params) {
  const view = params.get('view');
  if (view === 'procedures') return {
    view, heading: 'Company Procedures', kicker: 'ALUMNI EXPERIENCES',
    description: 'Firsthand interview rounds, assessments and advice from KJSCE alumni.',
    destination: '/#procedures', query: new URLSearchParams({ view }),
  };
  const year = params.get('year') ?? '';
  const key = params.get('key') ?? '';
  if (!/^[a-z0-9][a-z0-9_-]{0,119}$/.test(key)) return null;
  if (view !== 'invite' && (view !== 'company' || !years.includes(year))) return null;
  const normalized = normalize(key);
  const logo = logos.get(normalized);
  const fallbackName = normalized.split('-').filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
  if (view === 'invite') {
    const aliases = [normalized, ...(logo?.aliases ?? []).map(normalize)];
    const company = [...years].reverse().flatMap(batch => aliases.map(alias => companies.get(batch + '/' + alias))).find(Boolean) ?? fallbackName;
    return {
      view, heading: company, title: 'Share your ' + company + ' interview experience',
      kicker: 'AN INVITATION FOR ALUMNI',
      description: 'Tell KJSCE students about the hiring rounds, the questions you faced, and what helped you prepare.',
      destination: '/#procedures/contribute?' + new URLSearchParams({ company: normalized, name: company }),
      query: new URLSearchParams({ view, key: normalized, v: '3' }),
      logo,
    };
  }
  const heading = companies.get(year + '/' + normalized) ?? fallbackName;
  return {
    view, heading, kicker: 'PLACEMENT RESULTS',
    description: 'See the selected candidates and placement results for ' + heading + ' · Class of ' + year + '.',
    destination: '/#' + year + '/company/' + encodeURIComponent(key),
    query: new URLSearchParams({ view, year, key, v: '3' }),
    logo: logos.get(normalized), year,
  };
}

async function imageSource(path) {
  if (!path || !/^\/(?:apple-touch-icon\.png|social\/placd-wordmark\.png|company-logos\/[\w.-]+\.(?:png|jpe?g|svg))$/i.test(path)) return;
  const mime = path.endsWith('.svg') ? 'svg+xml' : /\.jpe?g$/i.test(path) ? 'jpeg' : 'png';
  try {
    return 'data:image/' + mime + ';base64,' + (await read('public' + path)).toString('base64');
  } catch {
    return undefined;
  }
}

const box = (style, ...children) => h('div', { style: { display: 'flex', ...style } }, ...children);
const [mark, wordmark] = await Promise.all([
  imageSource('/apple-touch-icon.png'),
  imageSource('/social/placd-wordmark.png'),
]);

// Two alumni in conversation, drawn in the same ink and blue as the card.
const conversation = 'data:image/svg+xml;base64,' + Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="332" height="302" viewBox="0 0 332 302" fill="none">
  <circle cx="166" cy="151" r="127" fill="#e4e8ff"/>
  <path d="M43 169C33 143 38 112 55 85M264 66c25 25 38 60 34 94M270 233c-25 30-63 47-102 47" stroke="#8293ef" stroke-width="2" stroke-linecap="round" stroke-dasharray="2 8"/>
  <path d="M52 252c21 10 49 13 72 9m88-183c30-13 62-16 91-5" stroke="#2445eb" stroke-width="2" stroke-linecap="round"/>
  <path d="M122 37h76a37 37 0 0 1 37 37v5a37 37 0 0 1-37 37h-39l-27 23 5-23h-15a37 37 0 0 1-37-37v-5a37 37 0 0 1 37-37Z" fill="#2445eb"/>
  <path d="M124 66h70m-70 20h46" stroke="#f5f4eb" stroke-width="4" stroke-linecap="round"/>
  <path d="M221 98h31a27 27 0 0 1 27 27v3a27 27 0 0 1-27 27h-3l3 17-20-17h-11a27 27 0 0 1-27-27v-3a27 27 0 0 1 27-27Z" fill="#f5f4eb" stroke="#171c19" stroke-width="2.5" stroke-linejoin="round"/>
  <circle cx="222" cy="126" r="3" fill="#2445eb"/><circle cx="236" cy="126" r="3" fill="#2445eb"/><circle cx="250" cy="126" r="3" fill="#2445eb"/>
  <path d="M42 233c4-22 26-37 48-37h27c22 0 44 15 48 37" stroke="#171c19" stroke-width="3" stroke-linecap="round"/>
  <path d="M53 232c5-15 20-26 41-26h18c21 0 36 11 41 26" fill="#2445eb"/>
  <circle cx="103" cy="165" r="29" fill="#f5f4eb" stroke="#171c19" stroke-width="3"/>
  <path d="M77 153c6-17 20-22 31-18 10 2 17 7 22 16-12 4-23 3-32-4-6 5-13 7-21 6Z" fill="#171c19"/>
  <path d="M167 240c4-20 23-35 46-35h24c22 0 41 15 45 35" fill="#f5f4eb" stroke="#171c19" stroke-width="3" stroke-linecap="round"/>
  <circle cx="225" cy="178" r="26" fill="#f5f4eb" stroke="#171c19" stroke-width="3"/>
  <path d="M201 170c5-16 19-21 29-18 8 2 15 7 19 15-11-3-19-4-27 1-6 4-13 4-21 2Z" fill="#2445eb"/>
  <path d="M50 116v18m-9-9h18m224 63v24m-12-12h24M258 42v16m-8-8h16" stroke="#2445eb" stroke-width="2" stroke-linecap="round"/>
  <circle cx="74" cy="74" r="3" fill="#2445eb"/><circle cx="149" cy="253" r="3" fill="#2445eb"/>
</svg>`).toString('base64');

async function renderCard(card, src) {
  const procedures = card.view === 'procedures';
  const invitation = card.view === 'invite';
  const accent = '#2445eb';
  const logoBackground = src ? card.logo?.background ?? '#fff' : '#fff';
  const tile = procedures
    ? h('img', { src: conversation, width: 326, height: 296 })
    : src
      ? h('img', { src, width: 232, height: 164, style: { objectFit: 'contain' } })
      : box({ fontSize: 80, color: accent }, card.heading.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase());
  const element = box({
    width: 1200, height: 630, position: 'relative', background: invitation ? '#edf0ff' : '#f5f4eb', borderTop: '12px solid ' + accent, color: '#151b18',
  },
    box({ position: 'absolute', left: 64, top: 48, width: 1072, justifyContent: 'space-between', alignItems: 'center' },
      box({ gap: 14, alignItems: 'center', fontWeight: 700, fontSize: 31 },
        mark ? h('img', { src: mark, width: 52, height: 52 }) : null,
        wordmark ? h('img', { src: wordmark, width: 149, height: 33, style: { objectFit: 'contain' } }) : 'placd.xyz'),
      box({ fontSize: 22, color: accent, fontWeight: 700 }, 'KJSCE')),
    box({ position: 'absolute', left: 64, top: 150, width: 1072, height: 350, alignItems: 'center', gap: 38 },
      box({ width: 700, flexDirection: 'column', gap: 16 },
        box({ fontSize: 21, color: accent, fontWeight: 700, letterSpacing: 3 }, card.kicker),
        invitation && box({ fontSize: 66, fontWeight: 700, lineHeight: 1.05 }, 'How did it go?'),
        box({ fontSize: invitation ? 33 : card.heading.length > 80 ? 35 : card.heading.length > 45 ? 50 : 70, fontWeight: 700, lineHeight: 1.05, overflowWrap: 'break-word' }, card.heading),
        box({ fontSize: 27, color: '#45534a' }, procedures
          ? 'Assessments, interview rounds and what helped'
          : invitation ? 'Share your interview experience' : 'Selected candidates · Class of ' + card.year)),
      box({ width: 326, height: 252, flexShrink: 0, alignItems: 'center', justifyContent: 'center',
        background: procedures ? 'transparent' : logoBackground,
        border: procedures ? 'none' : '1px solid #b1b9b1',
        borderRadius: invitation ? 26 : 0, boxShadow: invitation ? '10px 10px 0 #2445eb' : 'none',
      }, tile)),
    box({ position: 'absolute', left: 64, bottom: 48, width: 1072, borderTop: '1px solid #b1b9b1', paddingTop: 20, fontSize: 20 },
      procedures ? 'Firsthand accounts from KJSCE alumni' : invitation ? 'Help the next batch prepare' : 'Explore the placement results on Placd'));
  return new ImageResponse(element, { width: 1200, height: 630 });
}

function shareHtml(card) {
  const title = escape((card.title ?? card.heading) + ' | Placd');
  const description = escape(card.description);
  const url = escape(origin + '/share/card?' + card.query);
  const image = escape(origin + '/api/share-card?' + card.query + '&image=1');
  const destination = escape(card.destination);
  return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, follow">
<title>${title}</title><meta name="description" content="${description}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Placd">
<meta property="og:url" content="${url}"><meta property="og:title" content="${title}">
<meta property="og:description" content="${description}"><meta property="og:image" content="${image}">
<meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${description}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}"><meta name="twitter:image" content="${image}">
<meta name="twitter:image:alt" content="${description}">
</head><body><h1>${title}</h1><p>${description}</p>
<a id="open-placd" href="${destination}">Open in Placd</a>
<script>location.replace(document.getElementById('open-placd').href)</script>
</body></html>`;
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.statusCode = 405;
    return res.end();
  }
  const params = new URL(req.url, origin).searchParams;
  const card = cardDetails(params);
  if (!card) {
    res.statusCode = 404;
    return res.end('Share card not found.');
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const image = params.get('image') === '1';
  const fallback = async () => read('public/social/placd-preview.png');
  if (image) {
    let png;
    try {
      const logo = await imageSource(card.logo?.file);
      try {
        png = Buffer.from(await (await renderCard(card, logo)).arrayBuffer());
      } catch (error) {
        if (!logo) throw error;
        png = Buffer.from(await (await renderCard(card)).arrayBuffer());
      }
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400');
    } catch {
      png = await fallback();
      res.setHeader('Cache-Control', 'public, max-age=60');
    }
    res.setHeader('Content-Type', 'image/png');
    return res.end(req.method === 'HEAD' ? undefined : png);
  }
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.end(req.method === 'HEAD' ? undefined : shareHtml(card));
}
