import { mkdir, writeFile } from 'node:fs/promises';
import { z } from 'zod';

import { origin, siteName, socialImage } from './placement-seo.mjs';
const college = 'K. J. Somaiya College of Engineering (KJSCE / KJSSE)';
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

export async function buildPlacementSearch(output, input = '[]') {
  const parsed = approvedPages.safeParse(JSON.parse(input));
  if (!parsed.success) throw new Error('Invalid approved placement search export. Check its fields and limits.');
  const entries = parsed.data.map(entry => ({...entry, path: '/placements/'+entry.year+'/'+entry.key.replaceAll('_','-')+'/'}));
  if (new Set(entries.map(entry=>entry.path)).size !== entries.length) throw new Error('Duplicate placement search page.');
  const indexPath = '/placements/';
  async function page(path, title, description, body, indexable = true) {
    const directory = new URL('.'+path,output);
    await mkdir(directory,{recursive:true});
    await writeFile(new URL('index.html',directory),`<!doctype html>
<html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} | ${siteName}</title><meta name="description" content="${escape(description)}">
<link rel="canonical" href="${origin+path}">${indexable?'':'<meta name="robots" content="noindex">'}
<meta property="og:type" content="website"><meta property="og:locale" content="en_IN">
<meta property="og:site_name" content="${siteName}"><meta property="og:url" content="${origin+path}">
<meta property="og:title" content="${escape(title)} | ${siteName}"><meta property="og:description" content="${escape(description)}">
<meta property="og:image" content="${origin+socialImage}"><meta property="og:image:alt" content="Placd: KJSCE placement statistics and firsthand interview experiences.">
<meta name="twitter:card" content="summary_large_image">
<style>:root{color-scheme:light dark}body{font:1rem/1.6 system-ui;max-width:48rem;margin:3rem auto;padding:0 1.25rem}li{margin:.3rem 0}small{font-size:.875em}.company-link{display:inline-block;padding:.65rem 1rem;border:1px solid currentColor;border-radius:.45rem;font-weight:650;text-decoration:none}.company-link:hover{text-decoration:underline}</style>
</head><body><header><a href="/">Placement Stats KJSCE</a></header><main>${body}</main></body></html>`);
  }
  for(const entry of entries) {
    const heading=entry.company+' placement results · Class of '+entry.year;
    const dashboard='/#'+entry.year+'/company/'+encodeURIComponent(entry.key);
    const related = entries.filter(other=>other.key===entry.key && other.year!==entry.year);
    const otherYears = related.length ? '<nav aria-label="Other batches"><h2>Other batches at '+escape(entry.company)+'</h2><ul>'+related.map(other=>'<li><a href="'+other.path+'">Class of '+other.year+'</a></li>').join('')+'</ul></nav>' : '';
    await page(entry.path,entry.company+' KJSCE placement results '+entry.year, 'See approved on-campus selections for '+entry.company+' from the KJSCE Class of '+entry.year+'.',
      '<p><a href="/placements/'+entry.year+'/">Class of '+entry.year+' results</a></p><h1>'+escape(heading)+'</h1><p>'+escape(college)+
      '</p><p><a class="company-link" href="'+dashboard+'">Open '+escape(entry.company)+' in Placement Stats →</a></p>'+
      '<h2>On-campus selections approved for public listing</h2><ul>'+
      [...new Set(entry.candidates)].map(name=>'<li>'+candidateLabel(name)+'</li>').join('')+
      '</ul>'+otherYears);
  }
  const batches = [];
  for (const year of [2027,2026,2025]) {
    const rows = entries.filter(entry=>entry.year===year).sort((a,b)=>a.company.localeCompare(b.company));
    if (!rows.length) continue;
    const path = '/placements/'+year+'/';
    const title = 'Class of '+year+' placement results';
    batches.push({path,title});
    await page(path,'KJSCE placement results '+year, 'Browse companies with approved public on-campus placement results for the KJSCE Class of '+year+'.',
      '<p><a href="/placements/">All batches</a></p><h1>'+title+'</h1><p>'+escape(college)+'</p>'+
      '<p>Browse '+rows.length+' companies with approved public listings from reviewed on-campus placement announcements. Coverage is limited to those listings.</p><ul>'+
      rows.map(entry=>'<li><a href="'+entry.path+'">'+escape(entry.company)+'</a></li>').join('')+'</ul>');
  }
  const list = batches.length ? '<ul>'+batches.map(batch=>'<li><a href="'+batch.path+'">'+batch.title+'</a></li>').join('')+'</ul>' : '';
  await page(indexPath,'KJSCE placement results by batch','Public on-campus placement results from '+college,
    '<h1>Placement results</h1><p>'+escape(college)+'</p>'+(list||'<p>No results have been approved for public listing yet.</p>'),entries.length>0);
  const paths=['/',...(entries.length?[indexPath,...batches.map(batch=>batch.path),...entries.map(entry=>entry.path)]:[])];
  await writeFile(new URL('sitemap.xml',output),'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+paths.map(path=>'  <url><loc>'+origin+path+'</loc></url>').join('\n')+'\n</urlset>\n');
  return entries.length;
}
