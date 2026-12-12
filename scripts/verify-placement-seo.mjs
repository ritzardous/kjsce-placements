import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const origin = 'https://kjsce-placements.vercel.app';
const live = process.argv.includes('--live');
const output = new URL('../dist/', import.meta.url);
async function read(path) {
  if (!live) return readFile(new URL('.'+path+(path.endsWith('/')?'index.html':''),output),'utf8');
  const response = await fetch(origin+path,{redirect:'manual',signal:AbortSignal.timeout(15000)});
  assert.equal(response.status,200,'Unexpected HTTP status for '+path);
  assert.doesNotMatch(response.headers.get('x-robots-tag')??'',/noindex/i,path);
  return response.text();
}
const sitemap = await read('/sitemap.xml');
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match=>match[1]);
assert(urls.includes(origin+'/'),'Sitemap must include the homepage');
assert.equal(new Set(urls).size,urls.length,'Duplicate sitemap URLs');
for(let i=0;i<urls.length;i+=8) {
  await Promise.all(urls.slice(i,i+8).map(async url=>{
    assert(url.startsWith(origin+'/'),'Unexpected sitemap origin');
    const path=url.slice(origin.length);
    assert(/^\/$|^\/placements\/(?:202[5-7]\/(?:[a-z0-9-]+\/)?)?$/.test(path),'Unexpected sitemap path');
    const html=await read(path);
    assert(html.includes('rel="canonical" href="'+url+'"'),'Canonical mismatch for '+path);
    assert.doesNotMatch(html,/<meta[^>]+name=["']robots["'][^>]+noindex/i,path);
    if(path.startsWith('/placements/')) {
      assert.doesNotMatch(html,/<script\b/i,path);
      const year=path.split('/')[2];
      if(year) assert(html.includes('Class of '+year),path);
      if(path.split('/')[3]) assert(html.includes('class="company-link"'),path);
    }
  }));
}
console.log('Verified '+urls.length+' sitemap URLs'+(live?' in production.':' in the build.'));
