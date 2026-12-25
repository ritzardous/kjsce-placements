import { mkdir, writeFile } from 'node:fs/promises';
import { z } from 'zod';

import { origin, siteName, socialImage } from './placement-seo.mjs';
const college = 'KJ Somaiya School of Engineering (KJSSE), formerly KJ Somaiya College of Engineering (KJSCE), Mumbai';
const label = z.string().trim().min(1).max(160);
const approvedPages = z.array(z.object({
  year: z.union([z.literal(2025), z.literal(2026), z.literal(2027)]),
  company: label,
  key: z.string().regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/).max(120),
  candidates: z.array(label).min(1).max(1000),
}).strict()).max(1000);
const escape = value => String(value).replace(/[&<>"']/g, character =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character]);

function candidateLabel(name) {
  const words = name.trim().split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word));
  if (words.length <= 2) return escape(name);
  const shortName = words[0]+' '+words.at(-1);
  return escape(shortName)+' <small>(listed as '+escape(name)+')</small>';
}

function renderBreadcrumbs(items) {
  return '<nav class="breadcrumbs" aria-label="Breadcrumb"><ol itemscope itemtype="https://schema.org/BreadcrumbList">' +
    items.map((item, i) => {
      const pos = i + 1;
      const inner = item.path
        ? '<a itemprop="item" href="'+item.path+'"><span itemprop="name">'+escape(item.name)+'</span></a>'
        : '<span itemprop="name" aria-current="page">'+escape(item.name)+'</span>';
      return '<li itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">'+inner+'<meta itemprop="position" content="'+pos+'"></li>';
    }).join('') +
    '</ol></nav>';
}

export async function buildPlacementSearch(output, input = '[]', imagePath = socialImage) {
  const parsed = approvedPages.safeParse(JSON.parse(input));
  if (!parsed.success) throw new Error('Invalid approved placement search export. Check its fields and limits.');
  const entries = parsed.data.map(entry => ({...entry, path: '/placements/'+entry.year+'/'+entry.key.replaceAll('_','-')+'/'}));
  if (new Set(entries.map(entry=>entry.path)).size !== entries.length) throw new Error('Duplicate placement search page.');
  const indexPath = '/placements/';
  const imageUrl = origin + imagePath;
  const imageAlt = 'Placd: KJSCE placement statistics and firsthand interview experiences.';
  async function page(path, title, description, body, indexable = true, breadcrumbs = []) {
    const directory = new URL('.'+path,output);
    await mkdir(directory,{recursive:true});
    const fullTitle = title + ' | ' + siteName;
    const crumbHtml = breadcrumbs.length ? renderBreadcrumbs(breadcrumbs) : '';
    await writeFile(new URL('index.html',directory),`<!doctype html>
<html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" type="image/x-icon" sizes="16x16 32x32 48x48" href="/favicon.ico?v=2">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png?v=2">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png?v=2">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=2">
<title>${escape(fullTitle)}</title><meta name="description" content="${escape(description)}">
<link rel="canonical" href="${origin+path}">${indexable?'':'<meta name="robots" content="noindex">'}
<meta property="og:type" content="website"><meta property="og:locale" content="en_IN">
<meta property="og:site_name" content="${siteName}"><meta property="og:url" content="${origin+path}">
<meta property="og:title" content="${escape(fullTitle)}"><meta property="og:description" content="${escape(description)}">
<meta property="og:image" content="${imageUrl}"><meta property="og:image:secure_url" content="${imageUrl}">
<meta property="og:image:type" content="image/png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escape(imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escape(fullTitle)}"><meta name="twitter:description" content="${escape(description)}">
<meta name="twitter:image" content="${imageUrl}"><meta name="twitter:image:alt" content="${escape(imageAlt)}">
<style>:root{color-scheme:light dark}body{font:1rem/1.6 system-ui;max-width:48rem;margin:3rem auto;padding:0 1.25rem}li{margin:.3rem 0}small{font-size:.875em}.breadcrumbs ol{list-style:none;display:flex;flex-wrap:wrap;gap:.4rem;padding:0;margin:1rem 0 0;font-size:.875rem;opacity:.85}.breadcrumbs li+li::before{content:"/";margin-right:.4rem}.company-link{display:inline-block;padding:.65rem 1rem;border:1px solid currentColor;border-radius:.45rem;font-weight:650;text-decoration:none}.company-link:hover{text-decoration:underline}footer{margin-top:3rem;padding-top:1rem;border-top:1px solid color-mix(in srgb,currentColor 20%,transparent);font-size:.875rem;display:flex;flex-wrap:wrap;gap:1rem}</style>
</head><body><header><a href="/">Placd</a>${crumbHtml}</header><main>${body}</main><footer><a href="/">placd.xyz (Placement Stats KJSCE)</a><a href="/placements/">All placement batches</a></footer></body></html>`);
  }
  for(const entry of entries) {
    const heading=entry.company+' placement results at KJ Somaiya · Class of '+entry.year;
    const dashboard='/#'+entry.year+'/company/'+encodeURIComponent(entry.key);
    const uniqueCandidates=[...new Set(entry.candidates)];
    const count=uniqueCandidates.length;
    const countLabel=count+' approved on-campus '+(count===1?'selection':'selections');
    const related = entries.filter(other=>other.key===entry.key && other.year!==entry.year);
    const otherYears = related.length ? '<nav aria-label="Other batches"><h2>Other batches at '+escape(entry.company)+'</h2><ul>'+related.map(other=>'<li><a href="'+other.path+'">Class of '+other.year+'</a></li>').join('')+'</ul></nav>' : '';
    await page(
      entry.path,
      entry.company+' placement results at KJSCE ('+entry.year+')',
      countLabel+' at '+entry.company+' for the KJ Somaiya (KJSCE / KJSSE) Class of '+entry.year+'. Browse the on-campus results on Placd.',
      '<h1>'+escape(heading)+'</h1><p>'+escape(college)+
      '</p><p><a class="company-link" href="'+dashboard+'">Open '+escape(entry.company)+' in Placd →</a></p>'+
      '<h2>On-campus selections approved for public listing ('+count+')</h2><ul>'+
      uniqueCandidates.map(name=>'<li>'+candidateLabel(name)+'</li>').join('')+
      '</ul>'+otherYears,
      true,
      [
        { name: 'Home', path: '/' },
        { name: 'Placements', path: indexPath },
        { name: 'Class of ' + entry.year, path: '/placements/' + entry.year + '/' },
        { name: entry.company },
      ],
    );
  }
  const batches = [];
  for (const year of [2027,2026,2025]) {
    const rows = entries.filter(entry=>entry.year===year).sort((a,b)=>a.company.localeCompare(b.company));
    if (!rows.length) continue;
    const totalSelections = rows.reduce((sum, entry) => sum + new Set(entry.candidates).size, 0);
    const path = '/placements/'+year+'/';
    const title = 'Class of '+year+' placement results at KJ Somaiya';
    batches.push({path,title,companies:rows.length,selections:totalSelections});
    await page(
      path,
      'KJSCE placement results '+year,
      'Browse '+rows.length+' companies and '+totalSelections+' approved on-campus selections for KJSCE / KJSSE (Somaiya, Mumbai) Class of '+year+' on Placd.',
      '<h1>'+title+'</h1><p>'+escape(college)+'</p>'+
      '<p>Browse '+rows.length+' companies and '+totalSelections+' approved public listings from reviewed on-campus placement announcements. Coverage is limited to those listings.</p><ul>'+
      rows.map(entry=>'<li><a href="'+entry.path+'">'+escape(entry.company)+'</a></li>').join('')+'</ul>',
      true,
      [
        { name: 'Home', path: '/' },
        { name: 'Placements', path: indexPath },
        { name: 'Class of ' + year },
      ],
    );
  }
  const list = batches.length ? '<ul>'+batches.map(batch=>'<li><a href="'+batch.path+'">'+batch.title+'</a> ('+batch.companies+' companies, '+batch.selections+' listings)</li>').join('')+'</ul>' : '';
  await page(
    indexPath,
    'KJ Somaiya placement results by company and batch',
    'Browse public KJ Somaiya (KJSCE / KJSSE) on-campus placement results by company and graduating batch on Placd.',
    '<h1>KJ Somaiya placement results by company and batch</h1><p>'+escape(college)+'</p>'+(list||'<p>No results have been approved for public listing yet.</p>'),
    entries.length>0,
    [
      { name: 'Home', path: '/' },
      { name: 'Placements' },
    ],
  );
  const paths=['/',...(entries.length?[indexPath,...batches.map(batch=>batch.path),...entries.map(entry=>entry.path)]:[])];
  await writeFile(new URL('sitemap.xml',output),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+paths.map(path=>'  <url><loc>'+origin+path+'</loc></url>').join('\n')+'\n</urlset>\n');
  return entries.length;
}
