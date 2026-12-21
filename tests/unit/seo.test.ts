import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('public search metadata describes the site and uses its canonical origin', () => {
  const html = readFileSync('index.html', 'utf8');
  const app = readFileSync('src/app/App.tsx', 'utf8');
  assert.match(html, /<title>KJSCE Placement Stats &amp; Interview Experiences \| Placd<\/title>/);
  assert.match(html, /<meta name="description" content="Explore KJSCE \/ KJSSE \(K\. J\. Somaiya College \/ School of Engineering, Mumbai\)/);
  assert.match(html, /<link rel="canonical" href="https:\/\/placd\.xyz\/" \/>/);
  assert.match(app, /'KJSCE Placement Stats & Interview Experiences \| Placd'/);

  assert.match(html, /<head itemscope itemtype="https:\/\/schema\.org\/WebSite">/);
  assert.match(html, /itemprop="name" content="Placd"/);
  assert.match(html, /itemprop="alternateName" content="placd.xyz"/);
  assert.match(html, /itemprop="alternateName" content="Placement Stats KJSCE"/);
  assert.match(html, /itemprop="url" href="https:\/\/placd\.xyz\/"/);
  assert.match(html, /property="og:site_name" content="Placd"/);
  assert.match(html, /name="twitter:image" content="https:\/\/placd\.xyz\/social\/placd-preview\.png"/);
  const image = readFileSync('public/social/placd-preview.png');
  assert.equal(image.readUInt32BE(16), 1200);
  assert.equal(image.readUInt32BE(20), 630);
});

test('the sitemap lists only the public canonical landing page', () => {
  const sitemap = readFileSync('public/sitemap.xml', 'utf8');
  assert.deepEqual(
    [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => url),
    ['https://placd.xyz/'],
  );
  assert.match(readFileSync('public/robots.txt', 'utf8'), /Sitemap: https:\/\/placd\.xyz\/sitemap\.xml/);
});
