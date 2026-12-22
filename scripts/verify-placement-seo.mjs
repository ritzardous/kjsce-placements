import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { origin, siteName } from './placement-seo.mjs';
const live = process.argv.includes('--live');
const output = new URL('../dist/', import.meta.url);
async function read(path, indexable = true) {
  if (!live) return readFile(new URL('.'+path+(path.endsWith('/')?'index.html':''),output),'utf8');
  const response = await fetch(origin+path,{redirect:'manual',signal:AbortSignal.timeout(15000)});
  assert.equal(response.status,200,'Unexpected HTTP status for '+path);
  if (indexable) assert.doesNotMatch(response.headers.get('x-robots-tag')??'',/noindex/i,path);
  return response.text();
}
const robots = await read('/robots.txt');
assert(robots.split(/\r?\n/).includes('Sitemap: '+origin+'/sitemap.xml'),'Robots sitemap origin mismatch');
const sitemap = await read('/sitemap.xml');
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match=>match[1]);
assert(urls.includes(origin+'/'),'Sitemap must include the homepage');
assert.equal(new Set(urls).size,urls.length,'Duplicate sitemap URLs');
const share = await read('/share/', false);
assert.match(share, /<meta name="robots" content="noindex, follow"/);
assert(share.includes('rel="canonical" href="'+origin+'/"'),'Share page must canonicalize to the homepage');
assert(share.includes('property="og:url" content="'+origin+'/share/"'),'Share Open Graph URL mismatch');
for(let i=0;i<urls.length;i+=8) {
  await Promise.all(urls.slice(i,i+8).map(async url=>{
    assert(url.startsWith(origin+'/'),'Unexpected sitemap origin');
    const path=url.slice(origin.length);
    assert(/^\/$|^\/placements\/(?:202[5-7]\/(?:[a-z0-9-]+\/)?)?$/.test(path),'Unexpected sitemap path');
    const html=await read(path);
    assert(html.includes('rel="canonical" href="'+url+'"'),'Canonical mismatch for '+path);
    assert.doesNotMatch(html,/<meta[^>]+name=["']robots["'][^>]+noindex/i,path);
    assert(html.includes('property="og:url" content="'+url+'"'),'Open Graph URL mismatch for '+path);
    assert(html.includes('property="og:site_name" content="'+siteName+'"'),'Site name mismatch for '+path);
    assert.match(html, path === '/' ? /<title>Placd \| [^<]+<\/title>/ : /<title>[^<]+ \| Placd<\/title>/, path);
    if (path === '/') {
      const image = html.match(/property="og:image" content="([^"]+)"/)?.[1];
      assert(image?.startsWith(origin+'/social/'),'Homepage social image must use the canonical host');
      assert(html.includes('name="twitter:image" content="'+image+'"'),'Twitter and Open Graph images differ');
      assert(html.includes('itemtype="https://schema.org/WebSite"'),'Missing homepage WebSite structured data');
      assert(html.includes('itemprop="name" content="'+siteName+'"'),'Structured site name mismatch');
      assert(html.includes('itemprop="url" href="'+url+'"'),'Structured site URL mismatch');
    }
    if(path.startsWith('/placements/')) {
      assert.doesNotMatch(html,/<script\b/i,path);
      assert(html.includes('itemtype="https://schema.org/BreadcrumbList"'),path);
      assert(html.includes('rel="icon"'),path);
      assert(html.includes('name="twitter:title"'),path);
      assert(html.includes('KJ Somaiya School of Engineering (KJSSE)'),path);
      assert(html.includes('KJ Somaiya College of Engineering (KJSCE)'),path);
      assert(html.includes('property="og:image:width" content="1200"'),path);
      const year=path.split('/')[2];
      if(year) assert(html.includes('Class of '+year),path);
      if(path.split('/')[3]) assert(html.includes('class="company-link"'),path);
    }
  }));
}
console.log('Verified '+urls.length+' sitemap URLs'+(live?' in production.':' in the build.'));
